"""
Human-in-the-loop stepped pipeline (temporary dev aid).

Each phase mutates ``SteppedRunContext`` and returns a small display payload for UI / logs.
Phases are designed to run **once** each per run (guarded by ``done_phases``).
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from config.presets import PresetSpecSection, TaskPipelineSettings, get_preset_sections
from core.bid_package_detector import BidPackageScanResult, detect_bid_packages_from_classified_sources
from core.drawing_review import build_drawing_review_payload
from core.extractor import IngestResult, PdfFileType, build_marked_pages, ingest_package
from core.pipeline import (
    EstimatingPipeline,
    FinalSectionToBid,
    PipelineResult,
    build_full_spec_text_with_page_markers,
)
from core.section_processor import SectionTaskReport, build_section_report
from core.spec_splitter import extract_section_text, find_csi_section_starts
from core.spec_toc import build_spec_toc_payload
from core.utils import canonicalize_section_number

logger = logging.getLogger(__name__)

STEP_TITLES: list[str] = [
    "1. Ingest & classify package",
    "2. Spec PDF, TOC & front matter",
    "3. Bid package detection & section shortlist",
    "4. CSI section boundaries in spec",
    "5. Per-section extract & analyze",
    "6. Drawing review & final assembly",
]

LAST_PHASE = len(STEP_TITLES) - 1


@dataclass
class SteppedRunContext:
    """Mutable state carried across Streamlit reruns (must stay picklable)."""

    source_path: Path
    work_dir: Path
    done_phases: list[int] = field(default_factory=list)
    ingest: IngestResult | None = None
    pdf_for_spec: Path | None = None
    doc_page_count: int = 0
    bid_doc_paths: list[Path] = field(default_factory=list)
    n_drawing_pdfs: int = 0
    spec_toc: dict[str, Any] = field(default_factory=dict)
    title_pages: int = 0
    title_context_text: str = ""
    scan: BidPackageScanResult | None = None
    final: list[FinalSectionToBid] = field(default_factory=list)
    starts: list[tuple[str, str, int]] = field(default_factory=list)
    reports: list[SectionTaskReport] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    timing_ingest: float = 0.0
    timing_bid_scan: float = 0.0
    timing_boundaries: float = 0.0
    timing_sections: float = 0.0
    timing_drawing_review: float = 0.0
    timing_toc_front: float = 0.0
    pages_extracted_sum: int = 0
    spec_truncated: bool = False
    t_all_start: float = 0.0
    final_pipeline_result: PipelineResult | None = None


def execute_stepped_phase(
    phase: int,
    pipeline: EstimatingPipeline,
    ctx: SteppedRunContext,
    *,
    presets: list[PresetSpecSection] | None = None,
    task_settings: TaskPipelineSettings | None = None,
    task_overrides: list[Callable[..., None]] | None = None,
    section_progress: Callable[[int, int, str], None] | None = None,
    stage_callback: Callable[[str, float], None] | None = None,
) -> dict[str, Any]:
    """
    Run a single phase if not already recorded in ``ctx.done_phases``.

    Returns keys: ``title``, ``summary_md``, ``details`` (JSON-friendly), ``fatal``,
    ``early_pipeline_result`` (optional), ``pipeline_result`` (phase 6 only).
    """
    presets = presets if presets is not None else get_preset_sections()
    settings = task_settings or pipeline.task_settings

    def _stage(label: str, frac: float) -> None:
        if stage_callback is not None:
            stage_callback(label, max(0.0, min(1.0, frac)))

    if phase == 0:
        if 0 not in ctx.done_phases:
            ctx.t_all_start = time.perf_counter()
            _stage("Ingesting package and classifying PDFs…", 0.05)
            t0 = time.perf_counter()
            ctx.ingest = ingest_package(
                ctx.source_path,
                pipeline.work_dir,
                spec_hints=pipeline.spec_hints.hints,
                drawing_hints=pipeline.drawing_hints.hints,
                addenda_hints=pipeline.addenda_hints.hints,
                bid_keywords=pipeline.keywords.phrases,
            )
            ctx.timing_ingest = time.perf_counter() - t0
            ctx.warnings = list(ctx.ingest.errors)
            ctx.n_drawing_pdfs = sum(1 for p in ctx.ingest.pdfs if p.file_type == PdfFileType.DRAWING_SET)
            if ctx.n_drawing_pdfs == 0 and ctx.ingest.pdfs:
                ctx.warnings.append(
                    "No PDFs were classified as drawings — the drawing set may use nonstandard names, "
                    "or sheets may only live in the spec book. This is a hint only, not a failure."
                )
            if ctx.ingest.spec_book is None:
                ctx.warnings.append(
                    "No spec book PDF was identified from filenames; using the largest PDF in the package as a fallback. "
                    "Verify that file is actually the project manual."
                )
                ctx.pdf_for_spec = pipeline._fallback_pdf(ctx.ingest)
            else:
                ctx.pdf_for_spec = ctx.ingest.spec_book.path
            if ctx.pdf_for_spec is not None and not ctx.pdf_for_spec.exists():
                ctx.pdf_for_spec = None
            ctx.bid_doc_paths = [p.path for p in ctx.ingest.pdfs if p.file_type == PdfFileType.BID_PACKAGE_DOC]
            ctx.done_phases.append(0)

        summary = (
            f"- **Files:** {len(ctx.ingest.all_files) if ctx.ingest else 0}  \n"
            f"- **PDFs:** {len(ctx.ingest.pdfs) if ctx.ingest else 0}  \n"
            f"- **Drawing-set PDFs (guess):** {ctx.n_drawing_pdfs}  \n"
            f"- **Spec PDF:** `{ctx.pdf_for_spec}` \n"
            f"- **Ingest time (s):** {ctx.timing_ingest:.2f}"
        )
        details = pipeline._ingest_summary(ctx.ingest) if ctx.ingest else {}
        if ctx.pdf_for_spec is None:
            summary += "\n\n**No specification PDF available — pipeline cannot continue.**"
            early = PipelineResult(
                ingest=details,
                project_summary=pipeline._empty_project_summary(""),
                warnings=ctx.warnings + ["No PDF available for spec extraction."],
                drawing_review={},
                spec_toc={},
            )
            return {
                "phase": 0,
                "title": STEP_TITLES[0],
                "summary_md": summary,
                "details": details,
                "fatal": True,
                "early_pipeline_result": early,
                "pipeline_result": None,
            }

        return {
            "phase": 0,
            "title": STEP_TITLES[0],
            "summary_md": summary,
            "details": details,
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": None,
        }

    if ctx.pdf_for_spec is None or not ctx.pdf_for_spec.exists():
        early = PipelineResult(
            ingest=pipeline._ingest_summary(ctx.ingest) if ctx.ingest else {},
            project_summary=pipeline._empty_project_summary(""),
            warnings=ctx.warnings + ["No PDF available for spec extraction."],
            drawing_review={},
            spec_toc={},
        )
        return {
            "phase": phase,
            "title": STEP_TITLES[phase],
            "summary_md": "Missing spec PDF — cannot run this phase.",
            "details": {},
            "fatal": True,
            "early_pipeline_result": early,
            "pipeline_result": None,
        }

    if phase == 1:
        if 1 not in ctx.done_phases:
            _stage("Building spec table of contents (bookmarks + text scan)…", 0.12)
            t0 = time.perf_counter()
            try:
                import fitz
            except ImportError as e:
                raise RuntimeError("PyMuPDF required.") from e

            _doc = fitz.open(ctx.pdf_for_spec)
            ctx.doc_page_count = _doc.page_count
            _doc.close()

            ctx.spec_toc = build_spec_toc_payload(
                ctx.pdf_for_spec,
                doc_page_count=ctx.doc_page_count,
                max_text_scan_pages=min(140, max(1, ctx.doc_page_count)),
            )
            ctx.title_pages = min(200, ctx.doc_page_count) - 1
            if ctx.title_pages < 0:
                ctx.title_pages = 0
            _stage("Reading spec front matter (title / Division 00 context)…", 0.16)
            ctx.title_context_text, _ = build_marked_pages(ctx.pdf_for_spec, 0, ctx.title_pages)
            ctx.timing_toc_front = time.perf_counter() - t0
            ctx.done_phases.append(1)

        summary = (
            f"- **Spec pages:** {ctx.doc_page_count}  \n"
            f"- **TOC rows (merged):** {ctx.spec_toc.get('entry_count', 0)}  \n"
            f"- **Title / front-matter pages read:** {ctx.title_pages + 1}  \n"
            f"- **Phase time (s):** {ctx.timing_toc_front:.2f}"
        )
        return {
            "phase": 1,
            "title": STEP_TITLES[1],
            "summary_md": summary,
            "details": {
                "spec_pdf": str(ctx.pdf_for_spec),
                "spec_toc_counts": {
                    "bookmarks": ctx.spec_toc.get("bookmark_row_count"),
                    "text_parsed": ctx.spec_toc.get("text_parsed_row_count"),
                },
                "title_context_chars": len(ctx.title_context_text or ""),
            },
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": None,
        }

    if phase == 2:
        if 2 not in ctx.done_phases:
            _stage("Detecting bid packages (ITB PDFs + spec text)…", 0.22)
            t_scan = time.perf_counter()

            def _full_spec_for_bid_fallback() -> str:
                t, _, _, _ = build_full_spec_text_with_page_markers(
                    ctx.pdf_for_spec,  # type: ignore[arg-type]
                    max_pages=pipeline.max_spec_pages,
                )
                return t

            ctx.scan = detect_bid_packages_from_classified_sources(
                ctx.bid_doc_paths,
                ctx.pdf_for_spec,  # type: ignore[arg-type]
                pipeline.keywords.phrases,
                spec_sample_pages=420,
                bid_file_sample_pages=55,
                full_spec_text_provider=_full_spec_for_bid_fallback,
            )
            ctx.timing_bid_scan = time.perf_counter() - t_scan
            final, decide_warnings = pipeline._decide_sections(ctx.scan, presets, ctx.title_context_text)
            ctx.final = final
            ctx.warnings.extend(decide_warnings)
            ctx.warnings.extend(ctx.scan.ambiguity_notes)
            for note in ctx.scan.confidence_notes:
                if note not in ctx.warnings:
                    ctx.warnings.append(note)
            ctx.done_phases.append(2)

        assert ctx.scan is not None
        pkg_names = [p.name for p in (ctx.scan.packages or [])][:20]
        pkg_preview = "; ".join(pkg_names) if pkg_names else "—"
        if len(ctx.scan.packages or []) > 20:
            pkg_preview += f" … (+{len(ctx.scan.packages) - 20} more — see **Step details** or Bid tab)"
        summary = (
            f"- **Bid scan confidence:** {ctx.scan.confidence_level}  \n"
            f"- **Packages detected:** {len(ctx.scan.packages)}  \n"
            f"- **Names (preview):** {pkg_preview}  \n"
            f"- **Sections to bid:** {len(ctx.final)}  \n"
            f"- **Preset fallback recommended:** {ctx.scan.recommend_preset_fallback}  \n"
            f"- **Scan time (s):** {ctx.timing_bid_scan:.2f}"
        )
        details = {
            "keyword_hits": ctx.scan.keyword_hits,
            "primary_source": ctx.scan.primary_source,
            "packages_detected": [
                {
                    "name": p.name,
                    "section_numbers": p.section_numbers,
                    "section_count": len(p.section_numbers),
                    "excerpt": (p.excerpt or "")[:500],
                }
                for p in (ctx.scan.packages or [])
            ],
            "sections_to_bid": [f"{s.section_number} — {s.title}" for s in ctx.final[:40]],
        }
        return {
            "phase": 2,
            "title": STEP_TITLES[2],
            "summary_md": summary,
            "details": details,
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": None,
        }

    if phase == 3:
        if 3 not in ctx.done_phases:
            _stage("Scanning specification for CSI section boundaries…", 0.31)
            t0 = time.perf_counter()
            ctx.starts = find_csi_section_starts(
                ctx.pdf_for_spec,  # type: ignore[arg-type]
                max_pages=pipeline.max_spec_pages,
            )
            ctx.timing_boundaries = time.perf_counter() - t0
            ctx.done_phases.append(3)

        summary = (
            f"- **Unique CSI starts found:** {len(ctx.starts)}  \n"
            f"- **Scan time (s):** {ctx.timing_boundaries:.2f}"
        )
        details = {"sample_starts": [{"section": a, "title": b, "page": c} for a, b, c in ctx.starts[:25]]}
        return {
            "phase": 3,
            "title": STEP_TITLES[3],
            "summary_md": summary,
            "details": details,
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": None,
        }

    if phase == 4:
        if 4 not in ctx.done_phases:
            preset_map = {canonicalize_section_number(p.section_number): p for p in presets}
            n = len(ctx.final)
            ctx.pages_extracted_sum = 0
            ctx.spec_truncated = bool(
                pipeline.max_spec_pages is not None and ctx.doc_page_count > pipeline.max_spec_pages
            )
            _stage(f"Per-section tasks ({n} section(s))…", 0.34)
            t0_sec = time.perf_counter()
            ctx.reports = []
            for i, sec in enumerate(ctx.final):
                if stage_callback is not None:
                    frac = 0.35 + 0.58 * ((i + 1) / max(n, 1))
                    stage_callback(
                        f"Section {i + 1}/{n}: {sec.section_number} — extract & analyze…",
                        min(frac, 0.97),
                    )
                if section_progress is not None:
                    section_progress(i, n, sec.section_number)
                p = preset_map.get(canonicalize_section_number(sec.section_number))
                slice_text, p0, p1, used_fb = extract_section_text(
                    ctx.pdf_for_spec,  # type: ignore[arg-type]
                    sec.section_number,
                    ctx.starts,
                    ctx.doc_page_count,
                )
                ctx.pages_extracted_sum += p1 - p0 + 1
                if p1 - p0 + 1 >= 449:
                    ctx.spec_truncated = True
                ctx.reports.append(
                    build_section_report(
                        ctx.pdf_for_spec,  # type: ignore[arg-type]
                        sec.section_number,
                        sec.reasoning,
                        slice_text,
                        ctx.doc_page_count,
                        p,
                        source_label=sec.source,
                        tasks=task_overrides,
                        task_settings=settings if task_overrides is None else None,
                    )
                )
                if used_fb:
                    logger.info(
                        "Section %s: CSI boundary miss — used page search fallback (%d–%d)",
                        sec.section_number,
                        p0,
                        p1,
                    )
            ctx.timing_sections = time.perf_counter() - t0_sec
            ctx.done_phases.append(4)

        summary = (
            f"- **Section reports built:** {len(ctx.reports)}  \n"
            f"- **Pages extracted (sum of ranges):** {ctx.pages_extracted_sum}  \n"
            f"- **Section phase time (s):** {ctx.timing_sections:.2f}"
        )
        details = {
            "reports": [
                {
                    "section": r.section_number,
                    "title": r.title,
                    "mini_summary_len": len((r.mini_summary or "").strip()),
                }
                for r in ctx.reports
            ]
        }
        return {
            "phase": 4,
            "title": STEP_TITLES[4],
            "summary_md": summary,
            "details": details,
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": None,
        }

    if phase == 5:
        if 5 not in ctx.done_phases:
            _stage("Drawing set review (inventory + spec sheet references)…", 0.96)
            assert ctx.ingest is not None
            t0 = time.perf_counter()
            drawing_review = build_drawing_review_payload(ctx.ingest, ctx.reports)
            ctx.timing_drawing_review = time.perf_counter() - t0

            bid_mode = "bid_packages" if any("Bid Package" in (s.source or "") for s in ctx.final) else "preset_fallback"
            t_all = ctx.t_all_start or time.perf_counter()
            project_summary = {
                "spec_pdf_path": str(ctx.pdf_for_spec),
                "spec_page_count": ctx.doc_page_count,
                "spec_pages_extracted": ctx.pages_extracted_sum,
                "title_context_pages": ctx.title_pages + 1,
                "spec_text_truncated": ctx.spec_truncated,
                "per_section_extraction_used": True,
                "bid_scan_primary_source": ctx.scan.primary_source if ctx.scan else "",
                "bid_scan_source_confidence": ctx.scan.source_confidence_score if ctx.scan else 0,
                "timing_seconds_bid_scan": round(ctx.timing_bid_scan, 4),
                "timing_seconds_section_boundaries": round(ctx.timing_boundaries, 4),
                "drawing_pdf_count": ctx.n_drawing_pdfs,
                "section_count": len(ctx.final),
                "bid_source_mode": bid_mode,
                "bid_package_confidence": ctx.scan.confidence_level if ctx.scan else "low",
                "bid_package_recommend_preset_fallback": ctx.scan.recommend_preset_fallback if ctx.scan else True,
                "general_bid_language_detected": ctx.scan.general_bid_language_detected if ctx.scan else False,
                "detected_packages_count": len(ctx.scan.packages) if ctx.scan else 0,
                "keyword_hits": ctx.scan.keyword_hits if ctx.scan else {},
                "estimated_time_savings": (
                    "Manual triage avoided: approximately 45 minutes per project "
                    "(ingest, Division 00 scan, section shortlist, first-pass spec notes)."
                ),
                "timing_seconds_ingest": round(ctx.timing_ingest, 4),
                "timing_seconds_spec_extract": round(ctx.timing_toc_front + ctx.timing_sections, 4),
                "timing_seconds_sections": round(ctx.timing_sections, 4),
                "timing_seconds_drawing_review": round(ctx.timing_drawing_review, 4),
                "drawing_review_refs_matched": len(drawing_review.get("ref_matches") or []),
                "drawing_review_refs_unmatched": len(drawing_review.get("unmatched_refs") or []),
                "spec_toc_entries": ctx.spec_toc.get("entry_count", 0),
                "spec_toc_bookmarks": ctx.spec_toc.get("bookmark_row_count", 0),
                "spec_toc_text_parsed": ctx.spec_toc.get("text_parsed_row_count", 0),
                "timing_seconds_total": round(time.perf_counter() - t_all, 4),
            }

            ctx.final_pipeline_result = PipelineResult(
                ingest=pipeline._ingest_summary(ctx.ingest),
                bid_package_scan=ctx.scan.model_dump() if ctx.scan else {},
                project_summary=project_summary,
                final_sections=ctx.final,
                section_reports=ctx.reports,
                warnings=ctx.warnings,
                drawing_review=drawing_review,
                spec_toc=ctx.spec_toc,
            )
            ctx.done_phases.append(5)
            _stage("Pipeline complete — results ready", 1.0)

        result = ctx.final_pipeline_result
        assert result is not None
        dr = result.drawing_review or {}
        ps = result.project_summary
        summary = (
            f"- **Drawing review refs matched:** {len(dr.get('ref_matches') or [])}  \n"
            f"- **Warnings:** {len(ctx.warnings)}  \n"
            f"- **Total wall time (approx):** {ps.get('timing_seconds_total', 0):.2f}s"
        )
        return {
            "phase": 5,
            "title": STEP_TITLES[5],
            "summary_md": summary,
            "details": {
                "warnings_head": ctx.warnings[:15],
                "drawing_review_notes": (dr.get("notes") or [])[:8],
            },
            "fatal": False,
            "early_pipeline_result": None,
            "pipeline_result": result,
        }

    raise ValueError(f"Invalid phase {phase}")
