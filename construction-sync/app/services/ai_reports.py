"""Auto-generated AI report artifacts for post-sync estimating workflows."""
from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional
import importlib
import base64
import json
import os
import re
import uuid

import httpx

from app.core.config import settings
from app.core.logging_config import get_logger
from app.db.models import AIReport, Project, SyncJob, SyncedFile

logger = get_logger(__name__)

_DEFAULT_FOCUS_AREAS = ["finishes", "toilet_accessories", "bathroom_accessories"]


_ESTIMATING_KEYWORDS = {
    "finish",
    "finishes",
    "toilet",
    "bathroom",
    "accessory",
    "accessories",
    "grab",
    "bar",
    "mirror",
    "dispenser",
    "partition",
    "specialties",
}

_DRAWING_KEYWORDS = {
    "finish",
    "schedule",
    "interior",
    "architect",
    "architectural",
    "restroom",
    "toilet",
    "bathroom",
    "accessory",
    "elevation",
    "legend",
    "room finish",
    "a-",
}


def _slugify(value: str) -> str:
    safe = re.sub(r"[^a-zA-Z0-9\-\s_]", "", (value or "").strip().lower())
    return re.sub(r"\s+", "-", safe).strip("-") or "project"


def _read_text(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        # PDF parsing is optional here; file metadata still contributes to extraction.
        return ""

    if suffix in {".txt", ".md", ".csv", ".json"}:
        try:
            return path.read_text(encoding="utf-8", errors="ignore")
        except Exception:
            return ""

    return ""


def _build_markdown(items: List[Dict[str, Any]]) -> str:
    if not items:
        return (
            "| Item | Description | Manufacturer | Model | Qty | Spec Section | Revision | Notes |\n"
            "|---|---|---|---|---:|---|---|---|\n"
            "| No bid items found | - | - | - | - | - | - | - |"
        )

    lines = [
        "| Item | Description | Manufacturer | Model | Qty | Spec Section | Revision | Notes |",
        "|---|---|---|---|---:|---|---|---|",
    ]
    for item in items:
        lines.append(
            "| {item} | {description} | {manufacturer} | {model} | {quantity} | {spec_section} | {revision} | {notes} |".format(
                item=str(item.get("item", "")).replace("|", "/"),
                description=str(item.get("description", "")).replace("|", "/"),
                manufacturer=str(item.get("manufacturer", "")).replace("|", "/"),
                model=str(item.get("model", "")).replace("|", "/"),
                quantity=str(item.get("quantity", "")),
                spec_section=str(item.get("spec_section", "")).replace("|", "/"),
                revision=str(item.get("revision", "")).replace("|", "/"),
                notes=str(item.get("notes", "")).replace("|", "/"),
            )
        )
    return "\n".join(lines)


def _safe_float(value: Any) -> Optional[float]:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    text = str(value).strip().replace(",", "")
    text = re.sub(r"[^0-9.\-]", "", text)
    if not text:
        return None
    try:
        return float(text)
    except Exception:
        return None


def _normalize_lookup_key(value: Any) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9]+", " ", str(value or "").lower())).strip()


def _resolve_unit_price(item: Dict[str, Any], unit_prices: Optional[Dict[str, Any]]) -> Optional[float]:
    if not isinstance(unit_prices, dict) or not unit_prices:
        return None
    normalized_prices = {_normalize_lookup_key(key): value for key, value in unit_prices.items()}
    candidate_keys = [
        item.get("model"),
        item.get("item"),
        item.get("description"),
        item.get("spec_section"),
    ]
    for candidate in candidate_keys:
        normalized = _normalize_lookup_key(candidate)
        if not normalized:
            continue
        if normalized in normalized_prices:
            return _safe_float(normalized_prices.get(normalized))
    return None


def _apply_unit_prices(items: List[Dict[str, Any]], unit_prices: Optional[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not items:
        return []
    priced: List[Dict[str, Any]] = []
    for item in items:
        row = dict(item)
        quantity = _safe_float(row.get("quantity"))
        unit_price = _resolve_unit_price(row, unit_prices)
        if unit_price is not None:
            row["unit_price"] = round(unit_price, 2)
            if quantity is not None:
                row["extended_price"] = round(quantity * unit_price, 2)
        priced.append(row)
    return priced


def _extract_json_payload(raw_content: str) -> Optional[Dict[str, Any]]:
    text = (raw_content or "").strip()
    if not text:
        return None
    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    match = re.search(r"\{[\s\S]*\}", text)
    if not match:
        return None
    try:
        parsed = json.loads(match.group(0))
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        return None
    return None


def _write_excel_report(items: List[Dict[str, Any]], destination: Path) -> bool:
    """Write bid items to a real XLSX workbook using pandas/openpyxl when available."""
    try:
        pd = importlib.import_module("pandas")
    except Exception as exc:
        logger.warning("Excel export skipped; pandas not available", error=str(exc), path=str(destination))
        return False

    rows = [
        {
            "Item": item.get("item", ""),
            "Description": item.get("description", ""),
            "Manufacturer": item.get("manufacturer", ""),
            "Model": item.get("model", ""),
            "Qty": item.get("quantity", ""),
            "Unit": item.get("unit", ""),
            "Unit Price": item.get("unit_price", ""),
            "Extended Price": item.get("extended_price", ""),
            "Spec Section": item.get("spec_section", ""),
            "Revision": item.get("revision", ""),
            "Notes": item.get("notes", ""),
        }
        for item in items
    ]
    df = pd.DataFrame(rows or [{
        "Item": "No bid items found",
        "Description": "",
        "Manufacturer": "",
        "Model": "",
        "Qty": "",
        "Unit": "",
        "Unit Price": "",
        "Extended Price": "",
        "Spec Section": "",
        "Revision": "",
        "Notes": "",
    }])
    destination.parent.mkdir(parents=True, exist_ok=True)
    df.to_excel(destination, index=False, engine="openpyxl")
    return True


def _merge_bid_items(base_items: List[Dict[str, Any]], new_items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    seen: set[str] = set()
    for item in [*(base_items or []), *(new_items or [])]:
        key = "|".join(
            [
                str(item.get("item", "")).strip().lower(),
                str(item.get("description", "")).strip().lower(),
                str(item.get("model", "")).strip().lower(),
                str(item.get("spec_section", "")).strip().lower(),
            ]
        )
        if key in seen:
            continue
        seen.add(key)
        merged.append(item)
    return merged


def _comparison_key(item: Dict[str, Any]) -> str:
    return "|".join(
        [
            _normalize_lookup_key(item.get("item")),
            _normalize_lookup_key(item.get("model")),
            _normalize_lookup_key(item.get("description")),
            _normalize_lookup_key(item.get("spec_section")),
        ]
    )


def _build_comparison_rows(project_results: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    comparison: Dict[str, Dict[str, Any]] = {}
    for project in project_results:
        project_id = str(project.get("project_id"))
        project_name = project.get("project_name") or project_id
        for item in project.get("items") or []:
            key = _comparison_key(item)
            if not key.strip("|"):
                continue
            entry = comparison.setdefault(
                key,
                {
                    "comparison_key": key,
                    "item": item.get("item") or item.get("description") or "Item",
                    "description": item.get("description") or item.get("item") or "",
                    "manufacturer": item.get("manufacturer") or "",
                    "model": item.get("model") or "",
                    "spec_section": item.get("spec_section") or "",
                    "projects": {},
                },
            )
            entry["projects"][project_id] = {
                "project_name": project_name,
                "quantity": item.get("quantity"),
                "unit": item.get("unit"),
                "unit_price": item.get("unit_price"),
                "extended_price": item.get("extended_price"),
                "notes": item.get("notes"),
                "present": True,
            }

    rows: List[Dict[str, Any]] = []
    for entry in comparison.values():
        project_values = list((entry.get("projects") or {}).values())
        quantities = {_safe_float(v.get("quantity")) for v in project_values if _safe_float(v.get("quantity")) is not None}
        costs = {_safe_float(v.get("extended_price")) for v in project_values if _safe_float(v.get("extended_price")) is not None}
        project_count = len(entry.get("projects") or {})
        variance = len(quantities) > 1 or len(costs) > 1 or project_count != len(project_results)
        total_costs = [c for c in costs if c is not None]
        row = {
            **entry,
            "variance": variance,
            "project_count": project_count,
            "min_extended_price": min(total_costs) if total_costs else None,
            "max_extended_price": max(total_costs) if total_costs else None,
        }
        rows.append(row)

    rows.sort(key=lambda r: (not bool(r.get("variance")), str(r.get("item") or "").lower()))
    return rows


def _build_batch_markdown(project_results: List[Dict[str, Any]], comparison_rows: List[Dict[str, Any]]) -> str:
    project_headers = [project.get("project_name") or str(project.get("project_id")) for project in project_results]
    lines = [
        "# Batch Bid Comparison Report",
        "",
        f"Generated: {datetime.utcnow().isoformat()}",
        f"Projects: {', '.join(project_headers)}",
        "",
    ]
    if not comparison_rows:
        lines.append("No comparison rows were generated.")
        return "\n".join(lines)

    headers = ["Item", "Description", "Spec Section", *[f"{name} Qty" for name in project_headers], *[f"{name} Cost" for name in project_headers], "Variance"]
    divider = ["---", "---", "---", *(["---:"] * len(project_headers)), *(["---:"] * len(project_headers)), "---"]
    lines.append("| " + " | ".join(headers) + " |")
    lines.append("| " + " | ".join(divider) + " |")

    project_lookup = {str(project.get("project_id")): project.get("project_name") or str(project.get("project_id")) for project in project_results}
    ordered_ids = [str(project.get("project_id")) for project in project_results]

    for row in comparison_rows[:150]:
        qty_cells: List[str] = []
        cost_cells: List[str] = []
        for project_id in ordered_ids:
            project_item = (row.get("projects") or {}).get(project_id) or {}
            qty_cells.append(str(project_item.get("quantity") or "—").replace("|", "/"))
            cost_value = _safe_float(project_item.get("extended_price"))
            cost_cells.append(f"${cost_value:,.2f}" if cost_value is not None else "—")
        lines.append(
            "| {item} | {description} | {spec_section} | {qty_cells} | {cost_cells} | {variance} |".format(
                item=str(row.get("item") or "").replace("|", "/"),
                description=str(row.get("description") or "").replace("|", "/"),
                spec_section=str(row.get("spec_section") or "").replace("|", "/"),
                qty_cells=" | ".join(qty_cells),
                cost_cells=" | ".join(cost_cells),
                variance="Yes" if row.get("variance") else "No",
            )
        )

    lines.extend(["", "## Project Summaries", ""])
    for project in project_results:
        lines.extend(
            [
                f"### {project.get('project_name')} ({project.get('project_id')})",
                f"- Extracted items: {len(project.get('items') or [])}",
                f"- Source files considered: {project.get('source_file_count', 0)}",
                f"- Vision used: {'Yes' if project.get('vision_used') else 'No'}",
                f"- Estimated total: ${float(project.get('estimated_total') or 0):,.2f}",
                "",
            ]
        )

    return "\n".join(lines)


def _write_batch_excel_report(project_results: List[Dict[str, Any]], comparison_rows: List[Dict[str, Any]], destination: Path) -> bool:
    try:
        pd = importlib.import_module("pandas")
    except Exception as exc:
        logger.warning("Batch Excel export skipped; pandas not available", error=str(exc), path=str(destination))
        return False

    destination.parent.mkdir(parents=True, exist_ok=True)
    ordered_ids = [str(project.get("project_id")) for project in project_results]
    project_names = {str(project.get("project_id")): project.get("project_name") or str(project.get("project_id")) for project in project_results}

    summary_rows = [
        {
            "Project ID": project.get("project_id"),
            "Project Name": project.get("project_name"),
            "Source Files": project.get("source_file_count", 0),
            "Item Count": len(project.get("items") or []),
            "Estimated Total": project.get("estimated_total", 0),
            "Vision Used": bool(project.get("vision_used")),
            "Vision Model": project.get("vision_model") or "",
            "Vision Images": project.get("vision_images_count", 0),
        }
        for project in project_results
    ]

    comparison_export: List[Dict[str, Any]] = []
    for row in comparison_rows:
        base = {
            "Item": row.get("item"),
            "Description": row.get("description"),
            "Manufacturer": row.get("manufacturer"),
            "Model": row.get("model"),
            "Spec Section": row.get("spec_section"),
            "Variance": "Yes" if row.get("variance") else "No",
            "Min Extended Price": row.get("min_extended_price"),
            "Max Extended Price": row.get("max_extended_price"),
        }
        for project_id in ordered_ids:
            project_item = (row.get("projects") or {}).get(project_id) or {}
            project_name = project_names.get(project_id, project_id)
            base[f"{project_name} Qty"] = project_item.get("quantity")
            base[f"{project_name} Unit"] = project_item.get("unit")
            base[f"{project_name} Unit Price"] = project_item.get("unit_price")
            base[f"{project_name} Extended Price"] = project_item.get("extended_price")
        comparison_export.append(base)

    with pd.ExcelWriter(destination, engine="openpyxl") as writer:
        pd.DataFrame(summary_rows or [{"Project Name": "No projects"}]).to_excel(writer, sheet_name="Summary", index=False)
        pd.DataFrame(comparison_export or [{"Item": "No comparison rows"}]).to_excel(writer, sheet_name="Comparison", index=False)
        for project in project_results[:10]:
            rows = [
                {
                    "Item": item.get("item"),
                    "Description": item.get("description"),
                    "Manufacturer": item.get("manufacturer"),
                    "Model": item.get("model"),
                    "Qty": item.get("quantity"),
                    "Unit": item.get("unit"),
                    "Unit Price": item.get("unit_price"),
                    "Extended Price": item.get("extended_price"),
                    "Spec Section": item.get("spec_section"),
                    "Revision": item.get("revision"),
                    "Notes": item.get("notes"),
                }
                for item in (project.get("items") or [])
            ]
            sheet_name = re.sub(r"[^A-Za-z0-9 _-]", "", str(project.get("project_name") or project.get("project_id") or "Project"))[:31] or "Project"
            pd.DataFrame(rows or [{"Item": "No items found"}]).to_excel(writer, sheet_name=sheet_name, index=False)
    return True


def _extract_project_bid_items(
    *,
    db: Any,
    project: Project,
    focus_areas: List[str],
    current_only: bool,
    include_drawings: bool,
    unit_prices: Optional[Dict[str, Any]],
) -> Dict[str, Any]:
    records = (
        db.query(SyncedFile)
        .filter(
            SyncedFile.project_id == project.id,
            SyncedFile.tool.in_(["specifications", "submittals"]),
        )
        .order_by(SyncedFile.downloaded_at.desc())
        .limit(600)
        .all()
    )

    items = extract_bid_items(records, current_only=current_only, include_drawings=include_drawings)
    vision_info: Dict[str, Any] = {"vision_used": False, "vision_images_count": 0, "vision_model": None}
    if include_drawings:
        drawing_files = _select_relevant_drawing_files(_slugify(project.name), max_files=2)
        drawing_assets = _render_drawing_images(drawing_files, max_images=4, max_dimension=1400)
        vision_info = _vision_extract_bid_items(
            project_name=project.name,
            focus_areas=focus_areas,
            drawing_assets=drawing_assets,
            text_items=items,
        )
        items = _merge_bid_items(items, vision_info.get("items") or [])

    items = _apply_unit_prices(items, unit_prices)
    estimated_total = round(sum(_safe_float(item.get("extended_price")) or 0 for item in items), 2)
    return {
        "project_id": project.id,
        "project_name": project.name,
        "source_file_count": len(records),
        "focus_areas": focus_areas,
        "current_only": bool(current_only),
        "items": items,
        "estimated_total": estimated_total,
        "markdown_table": _build_markdown(items),
        "summary": vision_info.get("summary") or f"Extracted {len(items)} candidate bid items from {len(records)} source files.",
        "vision_used": bool(vision_info.get("vision_used")),
        "vision_model": vision_info.get("vision_model"),
        "vision_images_count": int(vision_info.get("vision_images_count") or 0),
    }


def _select_relevant_drawing_files(project_slug: str, *, max_files: int = 2) -> List[Path]:
    drawings_dir = Path(settings.data_root) / "projects" / project_slug / "drawings"
    if not drawings_dir.exists():
        return []

    candidates = [p for p in drawings_dir.rglob("*") if p.is_file() and p.suffix.lower() in {".pdf", ".png", ".jpg", ".jpeg"}]
    scored: List[tuple[int, float, Path]] = []
    for path in candidates:
        name = path.name.lower()
        score = sum(5 for keyword in _DRAWING_KEYWORDS if keyword in name)
        if name.endswith(".pdf"):
            score += 2
        scored.append((score, path.stat().st_mtime, path))

    scored.sort(key=lambda row: (row[0], row[1]), reverse=True)
    selected = [row[2] for row in scored[:max_files]]
    if selected:
        return selected
    return sorted(candidates, key=lambda p: p.stat().st_mtime, reverse=True)[:max_files]


def _to_data_url(content: bytes, mime_type: str) -> str:
    return f"data:{mime_type};base64,{base64.b64encode(content).decode('ascii')}"


def _render_drawing_images(paths: List[Path], *, max_images: int = 4, max_dimension: int = 1400) -> List[Dict[str, Any]]:
    assets: List[Dict[str, Any]] = []
    fitz_module = None
    try:
        fitz_module = importlib.import_module("fitz")
    except Exception:
        fitz_module = None

    for path in paths:
        if len(assets) >= max_images:
            break

        suffix = path.suffix.lower()
        if suffix in {".png", ".jpg", ".jpeg"}:
            raw = path.read_bytes()
            if len(raw) > 2_500_000:
                continue
            assets.append({"file": str(path), "page": 1, "data_url": _to_data_url(raw, f"image/{'jpeg' if suffix in {'.jpg', '.jpeg'} else 'png'}")})
            continue

        if suffix == ".pdf" and fitz_module is not None:
            try:
                document = fitz_module.open(str(path))
                for page_index in range(min(2, document.page_count)):
                    if len(assets) >= max_images:
                        break
                    page = document.load_page(page_index)
                    rect = page.rect
                    scale = min(max_dimension / max(rect.width, 1), max_dimension / max(rect.height, 1), 1.5)
                    matrix = fitz_module.Matrix(scale, scale)
                    pix = page.get_pixmap(matrix=matrix, alpha=False)
                    image_bytes = pix.tobytes("png")
                    if len(image_bytes) > 3_000_000:
                        continue
                    assets.append({
                        "file": str(path),
                        "page": page_index + 1,
                        "data_url": _to_data_url(image_bytes, "image/png"),
                    })
            except Exception as exc:
                logger.warning("Failed rendering drawing PDF for vision", file=str(path), error=str(exc))

    return assets[:max_images]


def _vision_extract_bid_items(
    *,
    project_name: str,
    focus_areas: List[str],
    drawing_assets: List[Dict[str, Any]],
    text_items: List[Dict[str, Any]],
) -> Dict[str, Any]:
    api_key = os.getenv("GROK_API_KEY") or os.getenv("OPENAI_API_KEY")
    if not api_key or not drawing_assets:
        return {"vision_used": False, "items": [], "summary": "Vision unavailable or no drawings selected."}

    prompt_text = (
        f"Project: {project_name}. Focus areas: {', '.join(focus_areas)}. "
        "Analyze the attached drawing images for finish schedules, finish legends, accessory callouts, restroom elevations, and notes. "
        "Return JSON only with keys: items, summary. Each item must include item, description, manufacturer, model, quantity, unit, spec_section, revision, notes. "
        f"Text-extracted candidate items for reference: {json.dumps(text_items[:20])}"
    )
    content = [{"type": "text", "text": prompt_text}]
    for asset in drawing_assets[:6]:
        content.append({"type": "image_url", "image_url": {"url": asset["data_url"]}})

    try:
        with httpx.Client(timeout=90) as client:
            response = client.post(
                "https://api.x.ai/v1/chat/completions",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={
                    "model": settings.grok_vision_model,
                    "temperature": 0.1,
                    "max_tokens": 1800,
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a senior estimator analyzing construction drawing images. Return strict JSON only.",
                        },
                        {"role": "user", "content": content},
                    ],
                },
            )
            response.raise_for_status()
            payload = response.json()
            raw_content = (((payload.get("choices") or [{}])[0].get("message") or {}).get("content") or "")
            parsed = _extract_json_payload(raw_content) or {}
            usage = payload.get("usage") or {}
            logger.info(
                "Vision extraction used",
                vision_model=settings.grok_vision_model,
                image_count=len(drawing_assets),
                prompt_tokens=usage.get("prompt_tokens"),
                completion_tokens=usage.get("completion_tokens"),
                total_tokens=usage.get("total_tokens"),
            )
            return {
                "vision_used": True,
                "vision_model": settings.grok_vision_model,
                "vision_images_count": len(drawing_assets),
                "items": parsed.get("items") if isinstance(parsed.get("items"), list) else [],
                "summary": parsed.get("summary") if isinstance(parsed.get("summary"), str) else raw_content[:1000],
                "usage": usage,
            }
    except Exception as exc:
        logger.warning("Vision extraction fallback to text-only", error=str(exc), vision_model=settings.grok_vision_model)
        return {"vision_used": False, "items": [], "summary": f"Vision fallback: {exc}"}


def extract_bid_items(files: List[SyncedFile], *, current_only: bool = True, include_drawings: bool = False) -> List[Dict[str, Any]]:
    """Extract bid-item candidates from synced specification/submittal files."""
    items: List[Dict[str, Any]] = []

    for f in files:
        if current_only and not bool(f.is_current):
            continue

        normalized_name = (f.file_name or "").lower()
        normalized_item = (f.item_name or "").lower()

        if not any(k in normalized_name or k in normalized_item for k in _ESTIMATING_KEYWORDS):
            # keep all specification files as candidate fallback
            if str(f.tool).lower() != "specifications":
                continue

        abs_path = Path(settings.data_root) / Path((f.file_path or "").replace("/", "\\"))
        text = _read_text(abs_path)

        section_match = re.search(r"\b(0?9|10)[-\s:.]*\d{2}\b", (text or "")[:1200], re.IGNORECASE)
        section = section_match.group(0) if section_match else (f.revision or "")

        items.append(
            {
                "item": f.item_name or Path(f.file_name or "item").stem,
                "description": (text.strip().splitlines()[0][:160] if text.strip() else (f.file_name or "")),
                "manufacturer": "",
                "model": "",
                "quantity": "",
                "unit": "",
                "spec_section": section,
                "revision": f.revision or "",
                "notes": f"Source: {f.file_name}",
            }
        )

        if len(items) >= 200:
            break

    return items


def generate_prebid_report_after_sync(
    *,
    db: Any,
    project: Project,
    sync_job: SyncJob,
    requested_tools: List[str],
    current_only: bool = True,
    include_drawings: Optional[bool] = None,
) -> Optional[AIReport]:
    """Generate and persist pre-bid estimate artifacts after successful sync."""
    if not settings.auto_run_prebid_after_sync:
        return None

    requested = {str(t).lower() for t in (requested_tools or [])}
    if not ({"specifications", "submittals"} & requested):
        return None

    include_drawings = settings.auto_run_with_vision if include_drawings is None else bool(include_drawings)

    records = (
        db.query(SyncedFile)
        .filter(
            SyncedFile.project_id == project.id,
            SyncedFile.tool.in_(["specifications", "submittals"]),
        )
        .order_by(SyncedFile.downloaded_at.desc())
        .limit(600)
        .all()
    )

    project_result = _extract_project_bid_items(
        db=db,
        project=project,
        focus_areas=_DEFAULT_FOCUS_AREAS,
        current_only=current_only,
        include_drawings=include_drawings,
        unit_prices=None,
    )
    items = project_result.get("items") or []
    vision_info: Dict[str, Any] = {
        "vision_used": bool(project_result.get("vision_used")),
        "vision_images_count": int(project_result.get("vision_images_count") or 0),
        "vision_model": project_result.get("vision_model"),
        "summary": project_result.get("summary"),
    }
    markdown_table = _build_markdown(items)

    payload = {
        "project_id": project.id,
        "project_name": project.name,
        "focus_areas": _DEFAULT_FOCUS_AREAS,
        "current_only": bool(current_only),
        "generated_at": datetime.utcnow().isoformat(),
        "template_used": "Pre-Bid Finishes & Bathroom Accessories",
        "vision_used": bool(vision_info.get("vision_used")),
        "vision_model": vision_info.get("vision_model"),
        "vision_images_count": int(vision_info.get("vision_images_count") or 0),
        "data": {
            "items": items,
            "summary": (
                vision_info.get("summary")
                or f"Auto-generated from {len(records)} source files; extracted {len(items)} candidate bid items."
            ),
        },
        "markdown_table": markdown_table,
    }

    project_slug = _slugify(project.name)
    reports_dir = Path(settings.data_root) / "projects" / project_slug / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)

    ts = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    md_name = f"bid_items_{ts}.md"
    json_name = f"bid_items_{ts}.json"
    excel_name = f"bid_items_{ts}.xlsx"

    md_path = reports_dir / md_name
    json_path = reports_dir / json_name
    excel_path = reports_dir / excel_name

    report_markdown = (
        f"# Auto-Generated Bid Items\n\n"
        f"Project: {project.name} ({project.id})\n"
        f"Sync Job: {sync_job.id}\n"
        f"Template: Pre-Bid Finishes & Bathroom Accessories\n"
        f"Vision used: {'Yes' if vision_info.get('vision_used') else 'No'}\n"
        f"Generated: {datetime.utcnow().isoformat()}\n\n"
        f"{markdown_table}\n"
    )

    md_path.write_text(report_markdown, encoding="utf-8")
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    excel_written = _write_excel_report(items, excel_path)

    rel_md = str(md_path.relative_to(Path(settings.data_root))).replace("\\", "/")
    rel_json = str(json_path.relative_to(Path(settings.data_root))).replace("\\", "/")
    rel_excel = str(excel_path.relative_to(Path(settings.data_root))).replace("\\", "/") if excel_written else None

    report = AIReport(
        id=str(uuid.uuid4()),
        project_id=project.id,
        sync_job_id=sync_job.id,
        report_type="prebid_bid_items",
        generated_by="auto-sync",
        template_used="Pre-Bid Finishes & Bathroom Accessories",
        file_path=rel_md,
        markdown_path=rel_md,
        json_path=rel_json,
        excel_path=rel_excel,
        json_file_path=rel_json,
        vision_used=bool(vision_info.get("vision_used")),
        vision_model=vision_info.get("vision_model"),
        vision_images_count=int(vision_info.get("vision_images_count") or 0),
    )
    db.add(report)
    db.flush()

    logger.info(
        "Auto pre-bid report generated",
        sync_job_id=sync_job.id,
        project_id=project.id,
        report_id=report.id,
        markdown_path=rel_md,
        json_path=rel_json,
        excel_path=rel_excel,
        vision_used=bool(vision_info.get("vision_used")),
        vision_model=vision_info.get("vision_model"),
        vision_images_count=int(vision_info.get("vision_images_count") or 0),
        extracted_items=len(items),
    )

    return report


def generate_batch_bid_report(
    *,
    db: Any,
    project_ids: List[str],
    focus_areas: Optional[List[str]] = None,
    include_drawings: bool = False,
    unit_prices: Optional[Dict[str, Any]] = None,
    current_only: bool = True,
) -> AIReport:
    """Generate and persist a consolidated batch bid comparison report across projects."""
    unique_ids = [str(project_id) for project_id in dict.fromkeys(project_ids or []) if str(project_id).strip()]
    if len(unique_ids) < 2:
        raise ValueError("At least two project_ids are required for batch estimating")

    focus = [str(area).strip() for area in (focus_areas or _DEFAULT_FOCUS_AREAS) if str(area).strip()]
    projects = db.query(Project).filter(Project.id.in_(unique_ids)).all()
    project_map = {project.id: project for project in projects}
    missing = [project_id for project_id in unique_ids if project_id not in project_map]
    if missing:
        raise ValueError(f"Unknown project_ids: {', '.join(missing)}")

    ordered_projects = [project_map[project_id] for project_id in unique_ids]
    project_results = [
        _extract_project_bid_items(
            db=db,
            project=project,
            focus_areas=focus,
            current_only=current_only,
            include_drawings=include_drawings,
            unit_prices=unit_prices,
        )
        for project in ordered_projects
    ]
    comparison_rows = _build_comparison_rows(project_results)
    markdown_content = _build_batch_markdown(project_results, comparison_rows)

    generated_at = datetime.utcnow()
    timestamp = generated_at.strftime("%Y%m%d_%H%M%S")
    reports_dir = Path(settings.data_root) / "reports" / "batch"
    reports_dir.mkdir(parents=True, exist_ok=True)
    md_path = reports_dir / f"batch_bid_items_{timestamp}.md"
    json_path = reports_dir / f"batch_bid_items_{timestamp}.json"
    excel_path = reports_dir / f"batch_bid_items_{timestamp}.xlsx"

    variance_count = sum(1 for row in comparison_rows if row.get("variance"))
    payload = {
        "project_ids": unique_ids,
        "project_names": [project.get("project_name") for project in project_results],
        "focus_areas": focus,
        "include_drawings": bool(include_drawings),
        "current_only": bool(current_only),
        "unit_prices": unit_prices or {},
        "generated_at": generated_at.isoformat(),
        "report_type": "batch",
        "summary": f"Compared {len(project_results)} projects with {len(comparison_rows)} consolidated rows and {variance_count} variances.",
        "projects": project_results,
        "comparison_rows": comparison_rows,
        "markdown_table": markdown_content,
        "vision_used": any(bool(project.get("vision_used")) for project in project_results),
        "vision_model": next((project.get("vision_model") for project in project_results if project.get("vision_model")), None),
        "vision_images_count": sum(int(project.get("vision_images_count") or 0) for project in project_results),
    }

    md_path.write_text(markdown_content, encoding="utf-8")
    json_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    excel_written = _write_batch_excel_report(project_results, comparison_rows, excel_path)

    rel_md = str(md_path.relative_to(Path(settings.data_root))).replace("\\", "/")
    rel_json = str(json_path.relative_to(Path(settings.data_root))).replace("\\", "/")
    rel_excel = str(excel_path.relative_to(Path(settings.data_root))).replace("\\", "/") if excel_written else None

    report = AIReport(
        id=str(uuid.uuid4()),
        project_id=ordered_projects[0].id,
        sync_job_id=None,
        report_type="batch",
        generated_by="api-batch",
        template_used="Batch Bid Comparison",
        file_path=rel_md,
        markdown_path=rel_md,
        json_path=rel_json,
        excel_path=rel_excel,
        json_file_path=rel_json,
        vision_used=bool(payload.get("vision_used")),
        vision_model=payload.get("vision_model"),
        vision_images_count=int(payload.get("vision_images_count") or 0),
    )
    db.add(report)
    db.flush()

    logger.info(
        "Batch bid comparison report generated",
        report_id=report.id,
        project_ids=unique_ids,
        focus_areas=focus,
        include_drawings=bool(include_drawings),
        markdown_path=rel_md,
        json_path=rel_json,
        excel_path=rel_excel,
        variance_count=variance_count,
    )
    return report
