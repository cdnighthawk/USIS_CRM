"""
Per-section task runner: modular steps from extract → structured summary → unit-cost placeholders.

Task order is fixed by FULL_TASK_PIPELINE. Enable/disable steps via config.presets.TaskPipelineSettings.

LLM / vision hooks: replace heuristic extractions (submittals, alternates, go/no-go) with
structured LLM output on ``report.extracted_text_sample``; use vision models on raster drawing
sheets for richer drawing references when text extraction is thin.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Callable
from pathlib import Path
from typing import Protocol

from pydantic import BaseModel, Field

from config.presets import PresetSpecSection, TaskPipelineSettings
from core.extractor import extract_pdf_text_pymupdf, extract_tables_pdfplumber
from core.utils import guess_section_title_line

logger = logging.getLogger(__name__)


class SectionLocation(BaseModel):
    """Where the section body was found in the spec PDF."""

    page_from: int
    page_to: int
    confidence: str = Field(default="heuristic", description="How pages were chosen")


class UnitPriceBreakdownPlaceholder(BaseModel):
    """Placeholder fields for future cost DB / Excel integration."""

    labor: str = Field(default="—")
    material: str = Field(default="—")
    equipment: str = Field(default="—")
    subcontractor: str = Field(default="—")
    overhead: str = Field(default="—")
    profit: str = Field(default="—")
    notes: str = Field(default="")


class StructuredBidSummary(BaseModel):
    """Structured mini-bid summary (rule-based; LLM can overwrite/expand later)."""

    scope_overview: str = ""
    key_requirements: list[str] = Field(default_factory=list)
    drawing_references_summary: str = ""
    quantity_flags_summary: str = ""
    submittals_qa_summary: str = ""
    alternates_allowances_summary: str = ""
    risk_ambiguity_summary: str = ""
    go_no_go_considerations: list[str] = Field(default_factory=list)
    go_no_go_flags: list[str] = Field(
        default_factory=list,
        description="Heuristic red flags (licensing, schedule, access, etc.).",
    )
    key_takeaways: list[str] = Field(
        default_factory=list,
        description="Short bullets for quick estimator review.",
    )


class SectionTaskReport(BaseModel):
    """Rich output for one spec section after all enabled tasks run."""

    section_number: str
    title: str
    reasoning: str
    source_label: str = Field(default="", description="Bid package vs preset (set by pipeline).")

    location: SectionLocation | None = None
    extracted_text_sample: str = ""
    tables_note: str = ""

    referenced_drawings: list[str] = Field(default_factory=list)
    quantity_flags: list[str] = Field(default_factory=list)
    ambiguities: list[str] = Field(default_factory=list)

    mandatory_submittals: list[str] = Field(default_factory=list)
    product_data: list[str] = Field(default_factory=list)
    samples_mockups: list[str] = Field(default_factory=list)
    qa_requirements: list[str] = Field(default_factory=list)

    alternates: list[str] = Field(default_factory=list)
    allowances: list[str] = Field(default_factory=list)
    unit_prices_bid_options: list[str] = Field(default_factory=list)

    bonding_insurance: list[str] = Field(default_factory=list)
    warranty_requirements: list[str] = Field(default_factory=list)
    schedule_requirements: list[str] = Field(default_factory=list)

    cost_drivers: list[str] = Field(default_factory=list)
    special_conditions: list[str] = Field(default_factory=list)
    exclusions: list[str] = Field(default_factory=list)
    owner_furnished: list[str] = Field(default_factory=list)

    structured_summary: StructuredBidSummary = Field(default_factory=StructuredBidSummary)
    mini_summary: str = Field(
        default="",
        description="Flattened narrative for quick read / Markdown (mirrors structured blocks).",
    )
    unit_price_fields: UnitPriceBreakdownPlaceholder = Field(
        default_factory=UnitPriceBreakdownPlaceholder
    )

    task_log: list[str] = Field(default_factory=list)
    task_timings_sec: dict[str, float] = Field(default_factory=dict)


class SectionTaskContext(BaseModel):
    """Inputs passed to each task step."""

    spec_pdf: Path
    section_number: str
    title_guess: str
    full_spec_text: str
    page_count: int
    model_config = {"arbitrary_types_allowed": True}


class SectionTask(Protocol):
    def __call__(self, ctx: SectionTaskContext, report: SectionTaskReport) -> None: ...


# Quantity / units (TON, LB, GAL, MBF, etc.) — core tokens; extras from config/quantity_flag_words.json
_BASE_QTY_UNITS_CORE = (
    r"SF|SQ\.?\s*FT\.?|GSF|NSF|LF|LN\.?\s*FT\.?|CY|CF|SY|SQ\.?\s*YD\.?|"
    r"EA|EACH|LS|TON|TNS?|LB|LBS?|GAL|MGAL|MBF|CFM|AMP|KW|MBH|HR|HRS|DAY|DAYS"
)


def _quantity_units_pattern(extra_tokens: list[str]) -> re.Pattern[str]:
    extra = "|".join(re.escape(t.strip()) for t in extra_tokens if t.strip())
    core = _BASE_QTY_UNITS_CORE
    if extra:
        core = f"{core}|{extra}"
    return re.compile(
        rf"\b(\d{{1,6}}(?:,\d{{3}})*(?:\.\d+)?)\s*({core})\b",
        re.IGNORECASE,
    )

# Drawing references: A-101, S.201, Sheet MEP-2.03, Detail 3/A-501
_DRAWING_PATTERNS = [
    re.compile(
        r"\b(?:sheet|dwg\.?|drawing)\s*[:\s]*([A-Z]{1,5})\s*[-.]?\s*(\d{1,4}(?:\.\d+)?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b([A-Z]{1,5})\s*[-.](\d{1,4}(?:\.\d+)?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\bdetail\s*[:\s]*(\d{1,3})\s*/\s*([A-Z]{1,5})\s*[-.]?\s*(\d{1,4}(?:\.\d+)?)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:elevation|elev\.?|section)\s*[:\s]*([A-Z]{1,5})\s*[-.]?\s*(\d{1,4}(?:\.\d+)?)\b",
        re.IGNORECASE,
    ),
]

_AMBIGUITY_TERMS = re.compile(
    r"\b(?:verify\s+in\s+field|by\s+others|not\s+shown|TBD|T\.B\.D\.|coordination\s+required|"
    r"contractor\s+shall\s+confirm|as\s+indicated\s+on\s+drawings?|"
    r"not\s+included\s+in\s+contract|see\s+structural|see\s+architect)\b",
    re.IGNORECASE,
)

_SUBMIT_SHOP_PRODUCT = re.compile(
    r"\b(?:submittal|submit(?:ted|tal)?|shop\s+drawings?|working\s+drawings?|"
    r"product\s+data|manufacturer's?\s+data|SD\s*#|LEED)\b",
    re.IGNORECASE,
)
_SUBMIT_SAMPLES = re.compile(
    r"\b(?:samples?|mock[-\s]?ups?|mockups?|field\s+samples?)\b",
    re.IGNORECASE,
)
_SUBMIT_CERT = re.compile(
    r"\b(?:certification|certificate|MSDS|SDS|test\s+reports?|material\s+certificates?)\b",
    re.IGNORECASE,
)
_QA_LINE = re.compile(
    r"\b(?:quality\s+assurance|QA/QC|QC|testing\s+laboratory|special\s+inspector|"
    r"ASTM|ACI\s+field|floor\s+flatness|FF/FL|warranty\s+inspection|"
    r"third[-\s]?party\s+testing|independent\s+testing)\b",
    re.IGNORECASE,
)

_ALTERNATE_NO = re.compile(
    r"\b(?:alternate\s+no\.?|alt\.?\s*no\.?|alternate\s*#|additive\s+alternate|"
    r"deductive\s+alternate|deductive)\b",
    re.IGNORECASE,
)
_ALLOWANCE_LINE = re.compile(
    r"\b(?:allowance|cash\s+allowance|allow\.?)\b",
    re.IGNORECASE,
)
_UNIT_PRICE_LINE = re.compile(
    r"\b(?:unit\s+price|unit\s+prices|u\.?p\.?|up\s*#|bid\s+unit\s+price|"
    r"unit\s+price\s+item|schedule\s+of\s+unit\s+prices)\b",
    re.IGNORECASE,
)

_BOND_PERF_PAY = re.compile(
    r"\b(?:performance\s+bond|payment\s+bond|bid\s+bond|surety|bonding)\b",
    re.IGNORECASE,
)
_BOND_INS = re.compile(
    r"\b(?:insurance|general\s+liability|workers\s+comp(?:ensation)?|umbrella|"
    r"professional\s+liability|OCIP|CCIP|wrap-?up|builder's?\s+risk)\b",
    re.IGNORECASE,
)
_WARRANTY = re.compile(
    r"\b(?:warranty|guarantee|extended\s+warranty|manufacturer\s+warranty)\b",
    re.IGNORECASE,
)
_SCHEDULE = re.compile(
    r"\b(?:time\s+of\s+completion|milestone|phasing|substantial\s+completion|"
    r"final\s+completion|working\s+days|calendar\s+days|construction\s+schedule|"
    r"liquidated\s+damages|LDs?|sequencing|night\s+work|after\s+hours)\b",
    re.IGNORECASE,
)
_SUBSTANTIAL_DATE = re.compile(
    r"\b(?:substantial\s+completion|final\s+completion)\b.{0,80}?\b("
    r"\d{1,2}[/-]\d{1,2}[/-]\d{2,4}|"
    r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4})\b",
    re.IGNORECASE | re.DOTALL,
)
_LD_AMOUNT = re.compile(
    r"\bliquidated\s+damages\b.{0,60}?\$?\s*[\d,]+(?:\.\d{2})?\b(?:\s*(?:per\s+day|/day))?",
    re.IGNORECASE | re.DOTALL,
)

_COST_EXCL = re.compile(
    r"\b(?:owner\s+furnished|OFCI|OFNP|UFCI|by\s+owner|contractor\s+not\s+responsible|"
    r"excluded|exclusion|not\s+in\s+scope|by\s+others|furnished\s+by\s+others|"
    r"prevailing\s+wage|PLA|project\s+labor\s+agreement|"
    r"confined\s+space|lead\s+abatement|hazmat|OSHA)\b",
    re.IGNORECASE,
)

_LICENSE_SPECIALTY = re.compile(
    r"\b(?:licensed\s+(?:electrical|plumbing|HVAC|fire\s+protection|fire\s+suppression|"
    r"low\s+voltage|alarm|elevator|boiler|asbestos|lead)\s+contractor|"
    r"registered\s+professional\s+engineer|PE\s+seal|NIC\s+certified|"
    r"state\s+license\s+required|contractor\s+license\s+class)\b",
    re.IGNORECASE,
)
_EQUIP_SPECIAL = re.compile(
    r"\b(?:crane|tower\s+crane|pile\s+driver|laser\s+screed|concrete\s+pump\s+truck|"
    r"shotcrete|hydrodemolition|robotic\s+demolition|aerial\s+work\s+platform|"
    r"bridge\s+jacking|long\s+reach\s+excavator)\b",
    re.IGNORECASE,
)
_ACCESS_MEANS = re.compile(
    r"\b(?:occupied\s+(?:building|facility)|after\s+hours\s+only|no\s+weekend\s+work|"
    r"restricted\s+access|escorted\s+access|security\s+clearance|"
    r"means\s+and\s+methods\s+shall\s+not\s+disrupt|"
    r"infection\s+control|ICRA|clean\s+room)\b",
    re.IGNORECASE,
)
_SCHEDULE_AGGRESSIVE = re.compile(
    r"\b(?:\d{1,3}\s*(?:calendar|working)\s+days|"
    r"concurrent\s+with|fast\s*track|accelerat|"
    r"must\s+be\s+completed\s+within\s+\d{1,3}\s+days)\b",
    re.IGNORECASE,
)

_GO_NO_GO = re.compile(
    r"\b(?:NIC|CWI|factory\s+certified\s+installer|manufacturer\s+trained|"
    r"union\s+only|spray\s+applied|epoxy\s+installer)\b",
    re.IGNORECASE,
)

# Prevailing wage, union, off-hours, hazmat abatement (common subcontractor go/no-go signals)
_SUB_RED_FLAGS = re.compile(
    r"\b(?:prevailing\s+wage|Davis-Bacon|DBRA|living\s+wage|"
    r"PLA\b|project\s+labor\s+agreement|"
    r"union\s+(?:labor|workforce|jurisdiction|scale|hall|membership)|"
    r"signatory\s+to\s+(?:the\s+)?union|craft\s+union|"
    r"off[-\s]?hours?|after[-\s]?hours|night\s+work|weekend\s+work|graveyard|"
    r"hazardous\s+materials?\s+abatement|asbestos\s+abatement|lead\s+abatement|"
    r"mold\s+remediation|HAZWOPER|containment\s+area)\b",
    re.IGNORECASE,
)


def _dedupe_preserve(seq: list[str], cap: int) -> list[str]:
    seen: set[str] = set()
    out: list[str] = []
    for x in seq:
        k = x.strip()
        if not k or k in seen:
            continue
        seen.add(k)
        out.append(k)
        if len(out) >= cap:
            break
    return out


def _lines_matching(blob: str, rx: re.Pattern[str], cap: int = 40) -> list[str]:
    hits: list[str] = []
    for line in blob.splitlines():
        if rx.search(line) and 5 < len(line.strip()) < 400:
            hits.append(line.strip())
    return _dedupe_preserve(hits, cap)


def _lines_matching_phrases(blob: str, phrases: list[str], cap: int = 40) -> list[str]:
    """Case-insensitive substring match for configurable keyword lists."""
    cleaned = [p for p in phrases if (p or "").strip()]
    if not cleaned:
        return []
    hits: list[str] = []
    for line in blob.splitlines():
        st = line.strip()
        if not (5 < len(st) < 400):
            continue
        low = st.lower()
        if any(c.lower() in low for c in cleaned):
            hits.append(st)
    return _dedupe_preserve(hits, cap)


def _collect_drawing_refs(blob: str) -> list[str]:
    refs: list[str] = []
    for pat in _DRAWING_PATTERNS:
        for m in pat.finditer(blob):
            g = m.groups()
            if len(g) == 2:
                refs.append(f"{g[0].upper()} {g[1]}")
            elif len(g) == 3:
                refs.append(f"Detail {g[0]} on {g[1].upper()}-{g[2]}")
    return _dedupe_preserve(refs, 120)


def locate_section_pages(full_text: str, section_number: str, page_count: int) -> SectionLocation | None:
    """Narrow pages using ``---PAGE n---`` markers when present."""
    if "---PAGE " in full_text:
        pages = full_text.split("---PAGE ")
        hits: list[int] = []
        compact = section_number.replace(" ", "")
        for chunk in pages[1:]:
            head = chunk[:40]
            try:
                page_idx = int(head.split("---", 1)[0].strip())
            except ValueError:
                continue
            body = chunk
            if section_number in body or compact in body.replace(" ", ""):
                hits.append(page_idx)
        if hits:
            return SectionLocation(
                page_from=min(hits),
                page_to=max(hits),
                confidence="page_markers",
            )
    return SectionLocation(page_from=0, page_to=max(0, page_count - 1), confidence="full_document_fallback")


def task_extract_text_and_tables(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    loc = report.location
    if loc is None:
        report.task_log.append("extract: skipped (no location)")
        return
    text, _n = extract_pdf_text_pymupdf(ctx.spec_pdf, page_from=loc.page_from, page_to=loc.page_to)
    report.extracted_text_sample = text[:16000]
    if ctx.spec_pdf.exists():
        tbls = extract_tables_pdfplumber(ctx.spec_pdf, loc.page_from)
        if tbls:
            report.tables_note = f"Found {len(tbls)} table(s) on page {loc.page_from} (sampled)."
            report.task_log.append("extract: pdfplumber tables sampled")
        else:
            report.tables_note = "No tables on first page of range (or pdfplumber unavailable)."
    report.task_log.append(f"extract: pages {loc.page_from}-{loc.page_to}")


def task_find_drawing_refs(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    blob = report.extracted_text_sample or ctx.full_spec_text
    report.referenced_drawings = _collect_drawing_refs(blob)
    report.task_log.append(f"drawings: {len(report.referenced_drawings)} refs")


def task_quantity_flags(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    from config.config_manager import load_quantity_flag_words

    blob = report.extracted_text_sample or ctx.full_spec_text
    flags: list[str] = []
    pat = _quantity_units_pattern(load_quantity_flag_words())
    for m in pat.finditer(blob):
        flags.append(f"{m.group(1)} {m.group(2).upper()}")
    report.quantity_flags = _dedupe_preserve(flags, 120)
    report.task_log.append(f"qty_flags: {len(report.quantity_flags)}")
    # Future LLM: normalize to takeoff line items / trade-specific UOM rules


def task_ambiguities(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    blob = report.extracted_text_sample or ctx.full_spec_text
    amb: list[str] = []
    for m in _AMBIGUITY_TERMS.finditer(blob):
        amb.append(m.group(0))
    report.ambiguities = _dedupe_preserve(amb, 60)
    report.task_log.append(f"ambiguity: {len(report.ambiguities)} phrases")
    # Future LLM: classify severity / draft RFI text


def task_submittals_qa(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    from config.config_manager import load_submittal_keywords

    blob = report.extracted_text_sample or ctx.full_spec_text
    custom = _lines_matching_phrases(blob, load_submittal_keywords(), 50)
    shop = _dedupe_preserve(_lines_matching(blob, _SUBMIT_SHOP_PRODUCT, 45) + custom, 60)
    samples = _lines_matching(blob, _SUBMIT_SAMPLES, 35)
    certs = _lines_matching(blob, _SUBMIT_CERT, 30)
    qa_lines = _lines_matching(blob, _QA_LINE, 45)

    report.mandatory_submittals = _dedupe_preserve(
        [ln for ln in shop if not _SUBMIT_SAMPLES.search(ln) and "product data" not in ln.lower()][:40]
        + [ln for ln in shop if "shop" in ln.lower() or "submit" in ln.lower() or "submittal" in ln.lower()][:40],
        45,
    )
    report.product_data = _dedupe_preserve(
        [ln for ln in shop if "product" in ln.lower() or "manufacturer" in ln.lower()] + certs,
        40,
    )
    report.samples_mockups = _dedupe_preserve(samples, 30)
    report.qa_requirements = qa_lines
    report.task_log.append(
        f"submittals_qa: shop/sub={len(report.mandatory_submittals)} "
        f"prod={len(report.product_data)} samples={len(report.samples_mockups)} qa={len(report.qa_requirements)}"
    )
    # Future LLM: split PART 1 / PART 2 submittal matrix into structured rows


def task_alternates_allowances(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    blob = report.extracted_text_sample or ctx.full_spec_text
    alt_hits = _lines_matching(blob, _ALTERNATE_NO, 40)
    allow_hits = _lines_matching(blob, _ALLOWANCE_LINE, 35)
    up_hits = _lines_matching(blob, _UNIT_PRICE_LINE, 35)
    # Catch "Alternate" lines that did not match the strict pattern
    for line in blob.splitlines():
        low = line.lower()
        if "alternate" in low and line.strip() not in alt_hits and 10 < len(line) < 350:
            if re.search(r"alternate|additive|deductive|bid\s+option", low):
                alt_hits.append(line.strip())
    report.alternates = _dedupe_preserve(alt_hits, 40)
    report.allowances = _dedupe_preserve(allow_hits, 30)
    report.unit_prices_bid_options = _dedupe_preserve(up_hits, 30)
    report.task_log.append(
        f"alternates: alt={len(report.alternates)} allow={len(report.allowances)} up={len(report.unit_prices_bid_options)}"
    )


def task_bonding_insurance_schedule(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    blob = report.extracted_text_sample or ctx.full_spec_text
    bonds = _lines_matching(blob, _BOND_PERF_PAY, 25)
    ins = _lines_matching(blob, _BOND_INS, 30)
    report.bonding_insurance = _dedupe_preserve(bonds + ins, 45)
    report.warranty_requirements = _lines_matching(blob, _WARRANTY, 25)
    sched = _lines_matching(blob, _SCHEDULE, 40)
    for m in _SUBSTANTIAL_DATE.finditer(blob):
        s = m.group(0).replace("\n", " ").strip()
        if s not in sched:
            sched.append(s[:220])
    for m in _LD_AMOUNT.finditer(blob):
        s = m.group(0).replace("\n", " ").strip()
        if s not in sched:
            sched.append(s[:220])
    report.schedule_requirements = _dedupe_preserve(sched, 45)
    report.task_log.append(
        f"bond/sched: bond_ins={len(report.bonding_insurance)} sched={len(report.schedule_requirements)}"
    )


def task_evaluate_go_no_go(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    """
    Heuristic red-flag scan. Future LLM: classify risk vs company profile (crews, licenses, backlog).
    """
    blob = report.extracted_text_sample or ctx.full_spec_text
    flags: list[str] = []

    for ln in _lines_matching(blob, _LICENSE_SPECIALTY, 15):
        flags.append(f"Specialty licensing / certification language: {ln[:160]}")
    for ln in _lines_matching(blob, _EQUIP_SPECIAL, 12):
        flags.append(f"Special equipment implied: {ln[:160]}")
    for ln in _lines_matching(blob, _ACCESS_MEANS, 15):
        flags.append(f"Access / phasing / occupied constraints: {ln[:160]}")
    for ln in _lines_matching(blob, _SCHEDULE_AGGRESSIVE, 12):
        flags.append(f"Aggressive schedule / concurrency: {ln[:160]}")
    for m in _LD_AMOUNT.finditer(blob):
        flags.append(f"Liquidated damages referenced: {m.group(0)[:160]}")
    if report.schedule_requirements and len(report.schedule_requirements) > 8:
        flags.append("Dense schedule requirements — review milestones and penalties holistically.")

    for ln in _lines_matching(blob, _SUB_RED_FLAGS, 25):
        flags.append(f"Labor / wage / union / off-hours / hazmat signal: {ln[:200]}")

    for m in _GO_NO_GO.finditer(blob):
        flags.append(f"Installer / qualification keyword: {m.group(0)}")

    from config.config_manager import get_section_heuristics

    for phrase, sev in get_section_heuristics().go_no_go_flags:
        pl = phrase.lower()
        for line in blob.splitlines():
            stp = line.strip()
            if not (5 < len(stp) < 400):
                continue
            if pl in stp.lower():
                flags.append(f"[{sev.upper()}] Config red flag ({phrase}): {stp[:160]}")

    report.structured_summary.go_no_go_flags = _dedupe_preserve(flags, 35)
    report.task_log.append(f"go_no_go: {len(report.structured_summary.go_no_go_flags)} flags")


def task_cost_drivers_exclusions(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    blob = report.extracted_text_sample or ctx.full_spec_text
    raw = _lines_matching(blob, _COST_EXCL, 50)
    for ln in raw:
        low = ln.lower()
        if "owner" in low or "ofci" in low or "ufci" in low or "furnished" in low:
            report.owner_furnished.append(ln)
        elif "excl" in low or "not in scope" in low or "not responsible" in low:
            report.exclusions.append(ln)
        elif "prevailing" in low or "pla" in low or "osha" in low or "hazmat" in low or "confined" in low:
            report.special_conditions.append(ln)
        else:
            report.cost_drivers.append(ln)
    report.owner_furnished = _dedupe_preserve(report.owner_furnished, 25)
    report.exclusions = _dedupe_preserve(report.exclusions, 25)
    report.special_conditions = _dedupe_preserve(report.special_conditions, 25)
    report.cost_drivers = _dedupe_preserve(report.cost_drivers, 30)
    report.task_log.append("cost_excl: tagged lines")


def task_structured_summary(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    """
    Build StructuredBidSummary + mini_summary narrative.
    Future LLM: replace with structured JSON from an LLM using the same schema for richer prose.
    """
    ss = report.structured_summary
    ss.scope_overview = (
        f"Section {ctx.section_number} — {report.title or ctx.title_guess}. "
        f"Source: {report.source_label or 'n/a'}."
    )
    ss.key_requirements = [
        "Review PART 1 (General), PART 2 (Products), PART 3 (Execution) in extracted text.",
        f"Tables note: {report.tables_note}",
    ]
    ss.drawing_references_summary = (
        f"{len(report.referenced_drawings)} drawing/detail/elevation references flagged; "
        "confirm against drawing index."
    )
    ss.quantity_flags_summary = (
        f"{len(report.quantity_flags)} quantity/unit callouts; validate field measurements."
    )
    ss.submittals_qa_summary = (
        f"Submittals/samples: {len(report.mandatory_submittals) + len(report.samples_mockups)} lines; "
        f"QA/testing: {len(report.qa_requirements)} lines."
    )
    ss.alternates_allowances_summary = (
        f"Alternates/options: {len(report.alternates)}; Allowances: {len(report.allowances)}; "
        f"Unit prices: {len(report.unit_prices_bid_options)}."
    )
    ss.risk_ambiguity_summary = (
        f"{len(report.ambiguities)} ambiguity phrases; "
        f"{len(report.special_conditions)} special condition / compliance callouts."
    )
    gng: list[str] = []
    blob = report.extracted_text_sample or ctx.full_spec_text
    for m in _GO_NO_GO.finditer(blob):
        gng.append(m.group(0))
    ss.go_no_go_considerations = _dedupe_preserve(gng, 20)
    if report.owner_furnished:
        ss.go_no_go_considerations.append("Owner-furnished / by-others items present — confirm scope boundary.")
    if report.bonding_insurance and len(report.bonding_insurance) > 5:
        ss.go_no_go_considerations.append("Heavy bonding/insurance language — verify limits with broker.")
    # Merge structured flags (from task_evaluate_go_no_go) into considerations for narrative
    for f in ss.go_no_go_flags[:15]:
        if f not in ss.go_no_go_considerations:
            ss.go_no_go_considerations.append(f[:200])

    takeaways: list[str] = [
        f"{len(report.referenced_drawings)} drawing/detail callouts — reconcile to drawing index.",
        f"{len(report.quantity_flags)} quantity/UOM hits — field-verify before bid.",
        f"Submittals: {len(report.mandatory_submittals)} shop/submit lines; "
        f"{len(report.samples_mockups)} sample/mock-up; QA lines: {len(report.qa_requirements)}.",
        f"Commercial: {len(report.alternates)} alternate refs, {len(report.allowances)} allowances, "
        f"{len(report.unit_prices_bid_options)} unit-price lines.",
        f"Risk: {len(report.ambiguities)} ambiguity phrases; {len(ss.go_no_go_flags)} go/no-go flags.",
    ]
    if report.schedule_requirements:
        takeaways.append("Schedule / LD language present — align with production calendar.")
    if ss.go_no_go_flags:
        takeaways.append("Review go/no-go flags for licensing, equipment, access, and schedule fit.")
    ss.key_takeaways = takeaways[:12]
    report.structured_summary = ss

    lines = [
        f"## Scope\n{ss.scope_overview}",
        "### Key takeaways\n" + "\n".join(f"- {x}" for x in ss.key_takeaways),
        f"## Drawings\n{ss.drawing_references_summary}",
        f"## Quantities\n{ss.quantity_flags_summary}",
        f"## Submittals & QA\n{ss.submittals_qa_summary}",
        f"## Alternates / allowances / unit prices\n{ss.alternates_allowances_summary}",
        f"## Risk / ambiguity\n{ss.risk_ambiguity_summary}",
        "### Go / No-Go flags\n" + "\n".join(f"- {x}" for x in ss.go_no_go_flags[:25])
        if ss.go_no_go_flags
        else "### Go / No-Go flags\n- (none — see considerations)",
        "## Go / No-Go considerations\n"
        + (
            "\n".join(f"- {x}" for x in ss.go_no_go_considerations)
            if ss.go_no_go_considerations
            else "- (none flagged — manual review)"
        ),
    ]
    report.mini_summary = "\n\n".join(lines)
    report.task_log.append("structured_summary: built")


def task_unit_price_breakdown(ctx: SectionTaskContext, report: SectionTaskReport) -> None:
    """Placeholder row-level estimate structure; swap for database / estimating system."""
    report.unit_price_fields = UnitPriceBreakdownPlaceholder(
        labor="TBD",
        material="TBD",
        equipment="TBD",
        subcontractor="TBD",
        overhead="TBD",
        profit="TBD",
        notes="Populate from cost library or Excel export.",
    )
    report.task_log.append("unit_price_breakdown: placeholder")


# (task_name, settings_key, function)
_TASK_SPECS: list[tuple[str, str, Callable[[SectionTaskContext, SectionTaskReport], None]]] = [
    ("extract_text_tables", "extract_text_and_tables", task_extract_text_and_tables),
    ("drawing_refs", "identify_drawing_refs", task_find_drawing_refs),
    ("quantity_flags", "flag_quantities", task_quantity_flags),
    ("ambiguities", "flag_ambiguities", task_ambiguities),
    ("submittals_qa", "extract_submittals_qa", task_submittals_qa),
    ("alternates_allowances", "check_alternates_allowances", task_alternates_allowances),
    ("bonding_insurance_schedule", "check_bonding_schedule", task_bonding_insurance_schedule),
    ("cost_drivers_exclusions", "identify_cost_drivers", task_cost_drivers_exclusions),
    ("evaluate_go_no_go", "evaluate_go_no_go", task_evaluate_go_no_go),
    ("structured_summary", "generate_summary", task_structured_summary),
    ("unit_price_breakdown", "unit_price_placeholders", task_unit_price_breakdown),
]


def build_pipeline_from_settings(settings: TaskPipelineSettings) -> list[Callable[[SectionTaskContext, SectionTaskReport], None]]:
    out: list[Callable[[SectionTaskContext, SectionTaskReport], None]] = []
    for name, key, fn in _TASK_SPECS:
        if getattr(settings, key, True):
            out.append(fn)
    return out


FULL_TASK_PIPELINE: list[Callable[[SectionTaskContext, SectionTaskReport], None]] = [fn for _, _, fn in _TASK_SPECS]


def guess_title_from_spec(full_text: str, section_number: str) -> str:
    """CSI title from spec text (en-dash titles, SECTION lines)."""
    t = guess_section_title_line(full_text, section_number)
    return t


def build_section_report(
    spec_pdf: Path,
    section_number: str,
    reasoning: str,
    full_spec_text: str,
    page_count: int,
    preset: PresetSpecSection | None,
    *,
    source_label: str = "",
    tasks: list[Callable[[SectionTaskContext, SectionTaskReport], None]] | None = None,
    task_settings: TaskPipelineSettings | None = None,
) -> SectionTaskReport:
    title = guess_title_from_spec(full_spec_text, section_number)
    if not title and preset:
        title = preset.title
    loc = locate_section_pages(full_spec_text, section_number, page_count)
    report = SectionTaskReport(
        section_number=section_number,
        title=title or "(title not detected)",
        reasoning=reasoning,
        source_label=source_label,
        location=loc,
    )
    ctx = SectionTaskContext(
        spec_pdf=spec_pdf,
        section_number=section_number,
        title_guess=title,
        full_spec_text=full_spec_text,
        page_count=page_count,
    )
    if tasks is not None:
        pipeline = tasks
    elif task_settings is not None:
        pipeline = build_pipeline_from_settings(task_settings)
    else:
        pipeline = FULL_TASK_PIPELINE

    for step in pipeline:
        t0 = time.perf_counter()
        name = getattr(step, "__name__", str(step))
        try:
            step(ctx, report)
        except Exception as e:
            logger.exception("Task step failed: %s", step)
            report.task_log.append(f"ERROR {name}: {e}")
        report.task_timings_sec[name] = round(time.perf_counter() - t0, 4)
    return report
