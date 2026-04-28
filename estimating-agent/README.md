# Estimating Agent

Python tool for **BuildingConnected** plan packages: ingest a zip (or folder), detect **bid packages / scopes** in the specification book, decide which **CSI sections** you will bid (or fall back to a **preset list**), then run a **repeatable task pipeline** per section (text + tables, drawing references, quantity flags, ambiguity flags, summary — plus a placeholder for future cost data).

## Setup

Requires **Python 3.11+**.

```bash
cd estimating-agent
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
source .venv/bin/activate

pip install -r requirements.txt
```

## Manual testing workflow

Use this before wiring the tool into a website so you can trust bid-package detection, presets, and go/no-go heuristics on real GC packages.

1. **Download a project** from BuildingConnected (or your source) and save the **zip** somewhere easy to path to (e.g. `C:\Downloads\ProjectName.zip`).

2. **Run the CLI** (full logs, open summary when done):

   ```bash
   python main.py --input "C:\Downloads\ProjectName.zip" --verbose --open-report
   python main.py --input "D:\BC_downloads\YourProject.zip" --verbose
   ```

   Or use the UI:

   ```bash
   streamlit run streamlit_app.py
   ```

3. **Find outputs.** Each run creates a subfolder under `outputs/` named like **`ProjectName_YYYYMMDD_HHMM`** containing:

   - `summary.md` — full human-readable report (key takeaways, go/no-go flags, per-section detail)
   - `processing.log` — timestamps and levels for ingest, spec extraction progress, bid-package scan, and each section (`--verbose` = DEBUG)
   - `pipeline_result.json` — full structured result
   - `full_report.xlsx` — Excel workbook (unless you pass `--no-excel` on the CLI)
   - `raw_bid_package_scan.txt` — debug dump for tuning bid-package detection

4. **Review quality:**

   - Did it correctly **identify bid packages**, or **fall back to presets** with a clear reason in logs / warnings?
   - Are **sections to bid** reasonable for your trade mix?
   - Do per-section reports have useful **key_takeaways** and **go_no_go_flags**?
   - Note **false positives/negatives** (noise in flags, missed Division 00 tables, scanned PDFs with no text).

5. **Repeat on 2–3 real downloads** and tune JSON under `config/` (or use the Streamlit **Configuration** tab), `config/task_settings.json`, or code in `core/bid_package_detector.py` / `core/section_processor.py` as needed.

**CLI flags (manual testing):**

| Flag | Purpose |
|------|---------|
| `--verbose` / `-v` | DEBUG on console and in `processing.log` |
| `--no-excel` | Skip `full_report.xlsx` for a faster run |
| `--open-report` | Open `summary.md` with the OS default app after success |
| `--out-dir` | Base folder for dated run subfolders (default: `outputs`) |

## How to customize (GUI + JSON)

- **Streamlit process sheet:** open **Process overview** in the sidebar (`pages/00_Process_overview.py`), then **Configuration & tuning** (step 0) or use the direct **10_Configuration** page. Edit tables for preset CSI sections, bid-package keywords, go/no-go phrases (with severity), submittal/QA phrases, and extra quantity units. **Save all changes** writes `config/*.json`; the **next** **Run estimation** loads them automatically (no restart). **Reload from disk** / **Reset all to defaults** behave as in the UI.
- **Files on disk** (same data the GUI edits):
  - `config/preset_spec_sections.json` — preset sections when bid-package detection is weak
  - `config/bid_package_keywords.json` — Division 00 / ITB phrases for package tables
  - `config/go_no_go_red_flags.json` — `{ "phrase", "severity": "high"|"medium" }` rows (additive to built-in heuristics)
  - `config/submittal_keywords.json` — extra submittal/QA substring hints
  - `config/quantity_flag_words.json` — extra UOM tokens for quantity scanning
  - `config/excluded_bid_divisions.json` — two-digit CSI divisions never included in sections to bid (default **`["20"]`**)
- **Task on/off:** `config/task_settings.json` or Streamlit task checkboxes (unchanged).
- **PDF filename hints** (spec vs drawings vs addenda): still in `config/presets.py` (`SpecBookFilenameHints`, etc.).

Legacy note: `PRESET_SPEC_SECTIONS` in `config/presets.py` mirrors the **default template**; runtime loads from `preset_spec_sections.json` via `get_preset_sections()`.

## CLI (summary)

```bash
python main.py --input path\to\package.zip --verbose
python main.py --input path\to\package.zip --no-excel
```

## GUI usage (Streamlit)

Internal tool for manual QA on real packages (e.g. Fontana USD): same `EstimatingPipeline` as the CLI, with tables for classification and bid detection, progress during ingest → extraction → bid scan → sections, and a **Logs** tab backed by `processing.log`. Use **Zip archive**, **Folder upload** (Chrome/Edge folder picker), or **Local path on this PC** (paste full path to a zip or folder on the machine running Streamlit — e.g. under `Downloads`) in the sidebar.

```bash
cd estimating-agent
streamlit run streamlit_app.py
```

**Sidebar:** zip upload, **Verbose logging** (DEBUG to console + `processing.log`), **Skip Excel on disk**, task checkboxes from `config/task_settings.json` (Reload / Reset), **Run estimation**.

**Pages:** **Process overview** lists every pipeline step with links to dedicated pages (how it works + where to change settings). **Configuration & tuning** holds the editable `config/*.json` tables. The **Estimating Agent** home page is for upload, run progress, and result tabs (**Upload & classification**, **Bid package detection**, **Quick review**, **Full reports**, **Logs**, etc.).

Large uploads: default Streamlit cap is **20 GB** (`20480` MB) in `.streamlit/config.toml` under `[server]` → `maxUploadSize` (tunable; each upload is buffered in RAM). On **low‑RAM** machines, lower this value. For multi‑GB **folders** without zipping, use the **CLI**: `python main.py --input "D:\path\to\folder"` — no Streamlit upload limit.

CLI behavior is unchanged; outputs still land under `outputs/<ProjectSlug>_YYYYMMDD_HHMM/`.

## HTTP API (optional)

```bash
uvicorn api.fastapi_wrapper:app --host 127.0.0.1 --port 8000
```

See `api/fastapi_wrapper.py` module docstring for `POST /process-package`.

## Project layout

| Path | Role |
|------|------|
| `main.py` | CLI entry |
| `streamlit_app.py` | Web UI |
| `core/extractor.py` | Zip ingest, PDF classification, PyMuPDF text + optional pdfplumber tables |
| `core/bid_package_detector.py` | Keyword windows + CSI section extraction; ambiguity notes |
| `core/section_processor.py` | Modular per-section tasks |
| `core/pipeline.py` | `EstimatingPipeline` orchestration |
| `core/drawing_review.py` | After spec: drawing PDF inventory + spec callout → file matching |
| `core/run_output.py` | Dated run folder + artifact writes |
| `core/report_export.py` | Markdown + Excel export |
| `config/presets.py` | Preset sections + configurable keywords |
| `config/task_settings.json` | Per-task toggles |
| `outputs/` | Default reports and extraction work dirs |

## Extending the task list

In `core/section_processor.py`, add a task function and register it in `_TASK_SPECS`. Mirror any new boolean in `TaskPipelineSettings` and `config/task_settings.json`.

**Future hooks (called out in code):**

- **LLM**: richer bid-package / table parsing; smarter summaries; quantity normalization.
- **Drawing analysis**: rendered PDF pages or external CV APIs.
- **Cost database**: replace unit-price placeholders with your catalog or Excel join.

## Quick sanity check

```bash
python -c "from core.pipeline import EstimatingPipeline; print('ok')"
```
