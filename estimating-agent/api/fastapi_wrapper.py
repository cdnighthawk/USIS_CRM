"""
FastAPI wrapper for EstimatingPipeline (website integration).

Run locally:
  pip install fastapi uvicorn python-multipart
  uvicorn api.fastapi_wrapper:app --reload --host 0.0.0.0 --port 8000

Integrate with an existing site:
  - From your backend, POST multipart/form-data to this service with field ``file`` (zip).
  - Optionally send ``task_settings`` as a JSON string of booleans matching config/task_settings.json keys.
  - Parse the JSON response for ``project_summary``, ``sections_to_bid``, and ``full_reports``.
  - For downloads, either persist ``pipeline_result_json_base64`` server-side (when present) or call
    a separate export endpoint you add that writes Markdown/Excel to object storage.

CORS is permissive by default for dev; tighten ``allow_origins`` for production.
"""

from __future__ import annotations

import base64
import json
import logging
import tempfile
import traceback
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from config.presets import TaskPipelineSettings, load_task_settings
from core.pipeline import EstimatingPipeline

logger = logging.getLogger(__name__)

_MAX_B64_BYTES = 400_000

app = FastAPI(title="Estimating Agent API", version="0.1.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/process-package")
async def process_package(
    file: UploadFile = File(..., description="BuildingConnected (or similar) zip export"),
    task_settings: str | None = Form(
        default=None,
        description="Optional JSON object of task booleans (see config/task_settings.json)",
    ),
) -> dict[str, Any]:
    """
    Run full pipeline on uploaded zip. Returns structured JSON suitable for a SPA or backend consumer.
    """
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Upload a .zip file.")

    task_settings: TaskPipelineSettings | None = None
    if task_settings and task_settings.strip():
        try:
            raw = json.loads(task_settings)
            if isinstance(raw, dict):
                base = load_task_settings().model_dump()
                allowed = set(TaskPipelineSettings.model_fields.keys())
                for k, v in raw.items():
                    if k in allowed and isinstance(v, bool):
                        base[k] = v
                task_settings = TaskPipelineSettings(**base)
        except json.JSONDecodeError as e:
            raise HTTPException(status_code=400, detail=f"Invalid task_settings JSON: {e}") from e

    try:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            zip_path = tmp_path / Path(file.filename).name
            content = await file.read()
            zip_path.write_bytes(content)

            pipeline = EstimatingPipeline(work_dir=tmp_path / "work", task_settings=task_settings)
            result = pipeline.run(zip_path)

            payload = result.model_dump(mode="json")
            raw_json = json.dumps(payload, ensure_ascii=False)
            b64: str | None = None
            if len(raw_json.encode("utf-8")) <= _MAX_B64_BYTES:
                b64 = base64.standard_b64encode(raw_json.encode("utf-8")).decode("ascii")

            sections_to_bid = [s.model_dump() for s in result.final_sections]
            full_reports = [r.model_dump(mode="json") for r in result.section_reports]

            return {
                "ok": True,
                "project_summary": result.project_summary,
                "sections_to_bid": sections_to_bid,
                "full_reports": full_reports,
                "warnings": result.warnings,
                "bid_package_scan": result.bid_package_scan,
                "ingest": result.ingest,
                "downloads": {
                    "pipeline_result_json_base64": b64,
                    "note": "When base64 is null, response is too large; add a server-side export or S3 upload step.",
                },
            }
    except HTTPException:
        raise
    except Exception as e:
        logger.exception("process-package failed")
        raise HTTPException(
            status_code=500,
            detail=json.dumps(
                {
                    "detail": str(e),
                    "error_type": type(e).__name__,
                    "traceback": traceback.format_exc(),
                }
            ),
        ) from e


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
