"""
End-to-end pipeline: ingest → spec text → bid packages → section list → per-section reports.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field

from config.presets import (
    AddendaFilenameHints,
    BidPackageKeywords,
    DrawingFilenameHints,
    PresetSpecSection,
    SpecBookFilenameHints,
    TaskPipelineSettings,
    get_default_keywords,
    get_preset_sections,
    load_task_settings,
)
from core.bid_package_detector import (
    BidPackageScanResult,
    detect_bid_packages_from_classified_sources,
    sections_from_packages,
)
from core.extractor import IngestResult, PdfFileType, build_marked_pages, ingest_package
from core.drawing_review import build_drawing_review_payload
from core.section_processor import SectionTaskReport, build_section_report
from core.spec_splitter import extract_section_text, find_csi_section_starts
from core.spec_toc import build_spec_toc_payload
from config.config_manager import load_excluded_bid_divisions
from core.utils import canonicalize_section_number, csi_section_division, ensure_dir

logger = logging.getLogger(__name__)


def build_full_spec_text_with_page_markers(
    pdf_path: Path,
    max_pages: int | None = 12_000,
) -> tuple[str, int, int, bool]:
    """
    Extract text with ---PAGE n--- delimiters for section page location.

    Returns ``(text, doc_page_count, pages_extracted, truncated)``.
    ``max_pages`` caps extraction for very large spec books (default 12,000 pages); ``None`` = no cap.
    """
    try:
        import fitz
    except ImportError as e:
        raise RuntimeError("PyMuPDF required.") from e

    doc = fitz.open(pdf_path)
    try:
        doc_n = doc.page_count
        limit = doc_n if max_pages is None else min(doc_n, max_pages)
        truncated = limit < doc_n
        logger.info(
            "Spec text extraction starting: %s (document pages=%d, extracting=%d, truncated=%s)",
            pdf_path.name,
            doc_n,
            limit,
            truncated,
        )
        if truncated:
            logger.warning(
                "Spec PDF has %d pages; extracting first %d for text/bid-package scan (raise max_pages if needed).",
                doc_n,
                limit,
            )
        parts: list[str] = []
        progress_every = max(1, min(200, max(limit // 25, 1)))
        t_loop = time.perf_counter()
        for i in range(limit):
            page = doc.load_page(i)
            t = page.get_text("text") or ""
            parts.append(f"---PAGE {i}---\n{t}")
            if (i + 1) % progress_every == 0 or i + 1 == limit:
                logger.info(
                    "Spec PDF text extraction progress: %d/%d pages (%.1fs elapsed)",
                    i + 1,
                    limit,
                    time.perf_counter() - t_loop,
                )
        logger.info(
            "Spec text extraction finished: %d pages in %.2fs (~%d chars)",
            limit,
            time.perf_counter() - t_loop,
            len("\n".join(parts)),
        )
        return "\n".join(parts), doc_n, limit, truncated
    finally:
        doc.close()


class FinalSectionToBid(BaseModel):
    section_number: str
    title: str
    reasoning: str
    source: str = Field(
        default="",
        description='Human-readable origin, e.g. "Bid Package: Sitework" or "Preset Fallback"',
    )


class PipelineResult(BaseModel):
    ingest: dict[str, Any] = Field(default_factory=dict)
    bid_package_scan: dict[str, Any] = Field(default_factory=dict)
    project_summary: dict[str, Any] = Field(default_factory=dict)
    final_sections: list[FinalSectionToBid] = Field(default_factory=list)
    section_reports: list[SectionTaskReport] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    drawing_review: dict[str, Any] = Field(
        default_factory=dict,
        description="Drawing PDF inventory + spec callout → file matching (heuristic).",
    )
    spec_toc: dict[str, Any] = Field(
        default_factory=dict,
        description="Searchable table-of-contents index (bookmarks + early-page text parse).",
    )

    model_config = {"arbitrary_types_allowed": True}


class EstimatingPipeline:
    """
    Orchestrates ingestion, bid-package detection, fallback presets, and task runner.
    """

    def __init__(
        self,
        work_dir: Path | None = None,
        keywords: BidPackageKeywords | None = None,
        spec_hints: SpecBookFilenameHints | None = None,
        drawing_hints: DrawingFilenameHints | None = None,
        addenda_hints: AddendaFilenameHints | None = None,
        task_settings: TaskPipelineSettings | None = None,
        max_spec_pages: int | None = 12_000,
    ) -> None:
        self.work_dir = work_dir or Path("outputs") / "work"
        self.keywords = keywords or get_default_keywords()
        self.spec_hints = spec_hints or SpecBookFilenameHints()
        self.drawing_hints = drawing_hints or DrawingFilenameHints()
        self.addenda_hints = addenda_hints or AddendaFilenameHints()
        self.task_settings = task_settings or load_task_settings()
        self.max_spec_pages = max_spec_pages

    def run(
        self,
        source: Path,
        *,
        preset_sections: list[PresetSpecSection] | None = None,
        task_overrides: list[Callable[..., None]] | None = None,
        task_settings: TaskPipelineSettings | None = None,
        section_progress: Callable[[int, int, str], None] | None = None,
        stage_callback: Callable[[str, float], None] | None = None,
    ) -> PipelineResult:
        def _stage(label: str, frac: float) -> None:
            if stage_callback is not None:
                stage_callback(label, max(0.0, min(1.0, frac)))

        t_all = time.perf_counter()
        presets = preset_sections if preset_sections is not None else get_preset_sections()
        settings = task_settings or self.task_settings
        ensure_dir(self.work_dir)

        logger.info("Pipeline run starting: source=%s", source.resolve())

        _stage("Ingesting package and classifying PDFs…", 0.05)
        t0 = time.perf_counter()
        ingest = ingest_package(
            source,
            self.work_dir,
            spec_hints=self.spec_hints.hints,
            drawing_hints=self.drawing_hints.hints,
            addenda_hints=self.addenda_hints.hints,
            bid_keywords=self.keywords.phrases,
        )
        timing_ingest = time.perf_counter() - t0
        logger.info(
            "Ingest finished in %.2fs: root=%s files=%d pdfs=%d spec_book=%s",
            timing_ingest,
            ingest.root_dir,
            len(ingest.all_files),
            len(ingest.pdfs),
            ingest.spec_book.path.name if ingest.spec_book else None,
        )
        _stage("Package ingested — resolving specification PDF…", 0.09)

        warnings: list[str] = list(ingest.errors)
        n_drawing_pdfs = sum(1 for p in ingest.pdfs if p.file_type == PdfFileType.DRAWING_SET)
        if n_drawing_pdfs == 0 and ingest.pdfs:
            warnings.append(
                "No PDFs were classified as drawings — the drawing set may use nonstandard names, "
                "or sheets may only live in the spec book. This is a hint only, not a failure."
            )
        if ingest.spec_book is None:
            warnings.append(
                "No spec book PDF was identified from filenames; using the largest PDF in the package as a fallback. "
                "Verify that file is actually the project manual."
            )
            pdf_for_spec = self._fallback_pdf(ingest)
        else:
            pdf_for_spec = ingest.spec_book.path

        if pdf_for_spec is None or not pdf_for_spec.exists():
            logger.error("No PDF available for spec extraction; aborting pipeline early.")
            _stage("Stopped: no PDF for spec extraction", 1.0)
            return PipelineResult(
                ingest=self._ingest_summary(ingest),
                project_summary=self._empty_project_summary(str(pdf_for_spec) if pdf_for_spec else ""),
                warnings=warnings + ["No PDF available for spec extraction."],
                drawing_review={},
                spec_toc={},
            )

        bid_doc_paths = [p.path for p in ingest.pdfs if p.file_type == PdfFileType.BID_PACKAGE_DOC]

        try:
            import fitz
        except ImportError as e:
            raise RuntimeError("PyMuPDF required.") from e

        _doc = fitz.open(pdf_for_spec)
        doc_page_count = _doc.page_count
        _doc.close()

        _stage("Building spec table of contents (bookmarks + text scan)…", 0.12)
        spec_toc = build_spec_toc_payload(
            pdf_for_spec,
            doc_page_count=doc_page_count,
            max_text_scan_pages=min(140, max(1, doc_page_count)),
        )

        title_pages = min(200, doc_page_count) - 1
        if title_pages < 0:
            title_pages = 0
        t_spec0 = time.perf_counter()
        _stage("Reading spec front matter (title / Division 00 context)…", 0.16)
        title_context_text, _ = build_marked_pages(pdf_for_spec, 0, title_pages)

        _stage("Detecting bid packages (ITB PDFs + spec text)…", 0.22)

        t_scan = time.perf_counter()

        def _full_spec_for_bid_fallback() -> str:
            t, _, _, _ = build_full_spec_text_with_page_markers(
                pdf_for_spec,
                max_pages=self.max_spec_pages,
            )
            return t

        scan = detect_bid_packages_from_classified_sources(
            bid_doc_paths,
            pdf_for_spec,
            self.keywords.phrases,
            spec_sample_pages=420,
            bid_file_sample_pages=55,
            full_spec_text_provider=_full_spec_for_bid_fallback,
        )
        timing_bid_scan = time.perf_counter() - t_scan
        logger.info(
            "Bid-package scan done: source=%s conf=%s packages=%d keyword_hits=%s preset_fallback=%s (%.2fs)",
            scan.primary_source,
            scan.confidence_level,
            len(scan.packages),
            scan.keyword_hits,
            scan.recommend_preset_fallback,
            timing_bid_scan,
        )
        final, decide_warnings = self._decide_sections(scan, presets, title_context_text)
        warnings.extend(decide_warnings)
        warnings.extend(scan.ambiguity_notes)
        for note in scan.confidence_notes:
            if note not in warnings:
                warnings.append(note)

        _stage("Choosing sections to bid (packages + presets)…", 0.28)

        _stage("Scanning specification for CSI section boundaries…", 0.31)
        t_bound0 = time.perf_counter()
        starts = find_csi_section_starts(pdf_for_spec, max_pages=self.max_spec_pages)
        timing_boundaries = time.perf_counter() - t_bound0

        preset_map = {canonicalize_section_number(p.section_number): p for p in presets}

        reports: list[SectionTaskReport] = []
        t0_sec = time.perf_counter()
        n = len(final)
        pages_extracted_sum = 0
        spec_truncated = bool(self.max_spec_pages is not None and doc_page_count > self.max_spec_pages)
        logger.info("Section processing starting: %d section(s) to process", n)
        _stage(
            f"Per-section tasks: extract text, summarize, flags ({n} section(s))…",
            0.34,
        )
        for i, sec in enumerate(final):
            if stage_callback is not None:
                frac = 0.35 + 0.58 * ((i + 1) / max(n, 1))
                stage_callback(
                    f"Section {i + 1}/{n}: {sec.section_number} — extract & analyze…",
                    min(frac, 0.97),
                )
            if section_progress is not None:
                section_progress(i, n, sec.section_number)
            logger.info(
                "Section %d/%d: %s — starting tasks",
                i + 1,
                n,
                sec.section_number,
            )
            t_sec = time.perf_counter()
            p = preset_map.get(canonicalize_section_number(sec.section_number))
            slice_text, p0, p1, used_fb = extract_section_text(
                pdf_for_spec,
                sec.section_number,
                starts,
                doc_page_count,
            )
            pages_extracted_sum += p1 - p0 + 1
            if used_fb:
                logger.info("Section %s: CSI boundary miss — used page search fallback (%d–%d)", sec.section_number, p0, p1)
            if p1 - p0 + 1 >= 449:
                spec_truncated = True
            reports.append(
                build_section_report(
                    pdf_for_spec,
                    sec.section_number,
                    sec.reasoning,
                    slice_text,
                    doc_page_count,
                    p,
                    source_label=sec.source,
                    tasks=task_overrides,
                    task_settings=settings if task_overrides is None else None,
                )
            )
            logger.info(
                "Section %d/%d: %s — finished in %.2fs",
                i + 1,
                n,
                sec.section_number,
                time.perf_counter() - t_sec,
            )
        timing_sections = time.perf_counter() - t0_sec
        timing_spec = time.perf_counter() - t_spec0
        logger.info("All section reports built in %.2fs", timing_sections)

        for r in reports:
            excerpt_len = len((r.extracted_text_sample or "").strip())
            if excerpt_len < 120:
                logger.warning(
                    "Section %s has very little extracted spec text (%d chars) — "
                    "page range may be wrong, section sparse, or text is image-based.",
                    r.section_number,
                    excerpt_len,
                )

        _stage("Drawing set review (inventory + spec sheet references)…", 0.96)
        t_dr0 = time.perf_counter()
        drawing_review = build_drawing_review_payload(ingest, reports)
        timing_drawing_review = time.perf_counter() - t_dr0

        bid_mode = "bid_packages" if any("Bid Package" in (s.source or "") for s in final) else "preset_fallback"

        project_summary = {
            "spec_pdf_path": str(pdf_for_spec),
            "spec_page_count": doc_page_count,
            "spec_pages_extracted": pages_extracted_sum,
            "title_context_pages": title_pages + 1,
            "spec_text_truncated": spec_truncated,
            "per_section_extraction_used": True,
            "bid_scan_primary_source": scan.primary_source,
            "bid_scan_source_confidence": scan.source_confidence_score,
            "timing_seconds_bid_scan": round(timing_bid_scan, 4),
            "timing_seconds_section_boundaries": round(timing_boundaries, 4),
            "drawing_pdf_count": n_drawing_pdfs,
            "section_count": len(final),
            "bid_source_mode": bid_mode,
            "bid_package_confidence": scan.confidence_level,
            "bid_package_recommend_preset_fallback": scan.recommend_preset_fallback,
            "general_bid_language_detected": scan.general_bid_language_detected,
            "detected_packages_count": len(scan.packages),
            "keyword_hits": scan.keyword_hits,
            "estimated_time_savings": (
                "Manual triage avoided: approximately 45 minutes per project "
                "(ingest, Division 00 scan, section shortlist, first-pass spec notes)."
            ),
            "timing_seconds_ingest": round(timing_ingest, 4),
            "timing_seconds_spec_extract": round(timing_spec, 4),
            "timing_seconds_sections": round(timing_sections, 4),
            "timing_seconds_drawing_review": round(timing_drawing_review, 4),
            "drawing_review_refs_matched": len(drawing_review.get("ref_matches") or []),
            "drawing_review_refs_unmatched": len(drawing_review.get("unmatched_refs") or []),
            "spec_toc_entries": spec_toc.get("entry_count", 0),
            "spec_toc_bookmarks": spec_toc.get("bookmark_row_count", 0),
            "spec_toc_text_parsed": spec_toc.get("text_parsed_row_count", 0),
            "timing_seconds_total": round(time.perf_counter() - t_all, 4),
        }

        logger.info(
            "Pipeline complete: sections=%d mode=%s confidence=%s (%.2fs)",
            len(final),
            bid_mode,
            scan.confidence_level,
            project_summary["timing_seconds_total"],
        )
        _stage("Pipeline complete — results ready", 1.0)

        return PipelineResult(
            ingest=self._ingest_summary(ingest),
            bid_package_scan=scan.model_dump(),
            project_summary=project_summary,
            final_sections=final,
            section_reports=reports,
            warnings=warnings,
            drawing_review=drawing_review,
            spec_toc=spec_toc,
        )

    @staticmethod
    def _empty_project_summary(spec_path: str) -> dict[str, Any]:
        return {
            "spec_pdf_path": spec_path,
            "spec_page_count": 0,
            "spec_pages_extracted": 0,
            "spec_text_truncated": False,
            "drawing_pdf_count": 0,
            "section_count": 0,
            "bid_source_mode": "n/a",
            "bid_package_confidence": "low",
            "detected_packages_count": 0,
            "estimated_time_savings": (
                "Manual triage avoided: approximately 45 minutes per project (not run — no spec PDF)."
            ),
            "timing_seconds_ingest": 0.0,
            "timing_seconds_spec_extract": 0.0,
            "timing_seconds_sections": 0.0,
            "timing_seconds_total": 0.0,
        }

    def _ingest_summary(self, ingest: IngestResult) -> dict[str, Any]:
        return {
            "root_dir": str(ingest.root_dir),
            "file_count": len(ingest.all_files),
            "pdfs": [
                {
                    "path": str(p.path),
                    "category": p.category.value,
                    "file_type": p.file_type.value,
                    "detail": p.score_detail,
                    "likely_bid_package": p.likely_bid_package,
                    "likely_bid_package_reason": p.likely_bid_package_reason,
                }
                for p in ingest.pdfs
            ],
            "spec_book": str(ingest.spec_book.path) if ingest.spec_book else None,
        }

    def _fallback_pdf(self, ingest: IngestResult) -> Path | None:
        pdfs = [p.path for p in ingest.pdfs if p.path.exists()]
        if not pdfs:
            return None
        return max(pdfs, key=lambda x: x.stat().st_size)

    def _decide_sections(
        self,
        scan: BidPackageScanResult,
        presets: list[PresetSpecSection],
        title_context_text: str,
    ) -> tuple[list[FinalSectionToBid], list[str]]:
        extra_warnings: list[str] = []
        excluded_divs = load_excluded_bid_divisions()
        preset_map = {canonicalize_section_number(p.section_number): p for p in presets}

        def _filter_nums(nums: list[str]) -> tuple[list[str], list[str]]:
            kept: list[str] = []
            dropped: list[str] = []
            for n in nums:
                div = csi_section_division(n)
                if div is not None and div in excluded_divs:
                    dropped.append(canonicalize_section_number(n))
                else:
                    kept.append(n)
            return kept, dropped

        def _filter_presets(rows: list[PresetSpecSection]) -> tuple[list[PresetSpecSection], list[str]]:
            kept: list[PresetSpecSection] = []
            dropped_titles: list[str] = []
            for p in rows:
                div = csi_section_division(p.section_number)
                if div is not None and div in excluded_divs:
                    dropped_titles.append(f"{p.section_number} ({p.title})")
                else:
                    kept.append(p)
            return kept, dropped_titles

        if scan.recommend_preset_fallback and scan.packages:
            extra_warnings.append(
                "Bid package detection has low confidence or conflicting section assignments; "
                "using the company **preset** section list instead of detected packages. "
                f"Notes: {'; '.join(scan.confidence_notes) or 'see bid_package_scan'}"
            )

        use_packages = (
            scan.found_clear_packages
            and bool(scan.packages)
            and not scan.recommend_preset_fallback
        )

        if not use_packages:
            reasons: list[str] = []
            if scan.recommend_preset_fallback:
                reasons.extend(scan.confidence_notes)
            if scan.general_bid_language_detected:
                reasons.append("general_bid_or_all_trades_language")
            if not scan.packages:
                reasons.append("no_packages_extracted")
            if not reasons:
                reasons.append("bid_package_detector_recommendation")
            logger.warning("Using preset fallback due to: %s", "; ".join(reasons) or "unspecified")

        if use_packages:
            nums = sections_from_packages(scan.packages)
            nums, dropped_pkg = _filter_nums(nums)
            if dropped_pkg:
                divs_hit = sorted({csi_section_division(d) or "?" for d in dropped_pkg})
                extra_warnings.append(
                    f"Skipped {len(dropped_pkg)} CSI section(s) in excluded divisions {divs_hit} "
                    f"(see `config/excluded_bid_divisions.json`). Examples: {', '.join(dropped_pkg[:8])}"
                    + (" …" if len(dropped_pkg) > 8 else "")
                )
            if not nums:
                use_packages = False
                extra_warnings.append(
                    "After excluding divisions your company does not bid, no package CSI sections remained — "
                    "using preset list."
                )

        if use_packages:
            out: list[FinalSectionToBid] = []
            for n in nums:
                title = self._title_from_text(title_context_text, n)
                n_canon = canonicalize_section_number(n)
                pkg_names = [
                    p.name
                    for p in scan.packages
                    if any(canonicalize_section_number(s) == n_canon for s in p.section_numbers)
                ]
                pkg_label = (pkg_names[0] if pkg_names else "Bid package").strip()
                source = f"Bid Package: {pkg_label[:120]}"
                reason = f"Inferred from spec bid/trade package table or list ({pkg_label[:80]})."
                preset = preset_map.get(n_canon)
                if not title and preset:
                    title = preset.title
                out.append(
                    FinalSectionToBid(
                        section_number=n,
                        title=title or "(title not detected)",
                        reasoning=reason,
                        source=source,
                    )
                )
            return out, extra_warnings

        if scan.keyword_hits > 0 and not scan.packages:
            extra_warnings.append(
                "Bid-package keywords were found but no reliable CSI sections were extracted nearby; "
                "confirm Division 00 tables (may be scanned). Using preset list."
            )

        presets_use, dropped_presets = _filter_presets(presets)
        if dropped_presets:
            extra_warnings.append(
                f"Skipped {len(dropped_presets)} preset row(s) in excluded divisions: "
                f"{'; '.join(dropped_presets[:6])}" + (" …" if len(dropped_presets) > 6 else "")
            )

        if not presets_use:
            extra_warnings.append(
                "No preset sections remain after excluded-division filter — check "
                "`config/preset_spec_sections.json` and `config/excluded_bid_divisions.json`."
            )
            return [], extra_warnings

        return [
            FinalSectionToBid(
                section_number=p.section_number,
                title=p.title,
                reasoning="Company preset list (bid packages not used or unclear).",
                source="Preset Fallback",
            )
            for p in presets_use
        ], extra_warnings

    @staticmethod
    def _title_from_text(full_text: str, section_number: str) -> str:
        from core.utils import guess_section_title_line

        return guess_section_title_line(full_text, section_number)
