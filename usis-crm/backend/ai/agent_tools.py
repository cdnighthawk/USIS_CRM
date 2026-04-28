"""Tool registry for Grok agent mode.

Provides controlled read/write tools with permission-aware execution and
structured audit logging hooks.
"""
from __future__ import annotations

import json
import os
from typing import Any, Callable, Dict, List, Optional

import requests
from openai import OpenAI

from utils.db import get_db_connection


DESTRUCTIVE_TOOLS = {"create_ai_template", "update_ai_template", "delete_ai_template", "rename_drawing"}


class ToolRegistry:
    """Maps tool names to backend operations used by Grok tool-calling."""

    def __init__(
        self,
        *,
        user_id: int,
        user_email: str,
        can_edit_templates: bool,
        template_runner: Callable[[int, int, Dict[str, Any]], Dict[str, Any]],
        template_getter: Callable[[int], Optional[Dict[str, Any]]],
        template_lister: Callable[[Optional[int], Optional[str], bool], List[Dict[str, Any]]],
        template_creator: Callable[[Dict[str, Any], int], Dict[str, Any]],
        template_updater: Callable[[int, Dict[str, Any], int], Dict[str, Any]],
        template_deleter: Callable[[int, int], Dict[str, Any]],
        audit_logger: Callable[[str, int, int, Dict[str, Any]], None],
        tool_call_logger: Optional[Callable[[str, Dict[str, Any], Dict[str, Any]], None]] = None,
    ) -> None:
        self.user_id = user_id
        self.user_email = user_email
        self.can_edit_templates = can_edit_templates
        self.template_runner = template_runner
        self.template_getter = template_getter
        self.template_lister = template_lister
        self.template_creator = template_creator
        self.template_updater = template_updater
        self.template_deleter = template_deleter
        self.audit_logger = audit_logger
        self.tool_call_logger = tool_call_logger

        self.sync_api_base = os.getenv("CONSTRUCTION_SYNC_API_BASE", "http://localhost:8000/api").rstrip("/")
        self.grok_api_key = os.getenv("GROK_API_KEY") or os.getenv("OPENAI_API_KEY")
        self.grok_model = os.getenv("GROK_MODEL", "grok-4-1-fast-non-reasoning")

        self._tools = {
            "list_projects": self.list_projects,
            "get_project": self.get_project,
            "list_files": self.list_files,
            "list_drawings": self.list_drawings,
            "rename_drawing": self.rename_drawing,
            "list_ai_templates": self.list_ai_templates,
            "get_ai_template": self.get_ai_template,
            "create_ai_template": self.create_ai_template,
            "update_ai_template": self.update_ai_template,
            "delete_ai_template": self.delete_ai_template,
            "run_template_on_project": self.run_template_on_project,
            "run_default_pre_bid": self.run_default_pre_bid,
            "extract_bid_items": self.extract_bid_items,
            "extract_bid_items_batch": self.extract_bid_items_batch,
            "suggest_template_improvements": self.suggest_template_improvements,
            "generate_estimate_report": self.generate_estimate_report,
            "list_sync_jobs": self.list_sync_jobs,
            "trigger_sync": self.trigger_sync,
        }

    @staticmethod
    def tool_schemas() -> List[Dict[str, Any]]:
        return [
            {
                "type": "function",
                "function": {
                    "name": "list_projects",
                    "description": "List all projects the user has access to.",
                    "parameters": {"type": "object", "properties": {}},
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_project",
                    "description": "Get details for one project by ID.",
                    "parameters": {
                        "type": "object",
                        "properties": {"project_id": {"type": "integer"}},
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_files",
                    "description": "List files/documents for a project with optional filters.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "category": {"type": "string"},
                            "current_only": {"type": "boolean"},
                            "limit": {"type": "integer"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_ai_templates",
                    "description": "List AI templates, optionally by task type and project scope.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "task_type": {"type": "string"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "get_ai_template",
                    "description": "Get a specific AI template by ID.",
                    "parameters": {
                        "type": "object",
                        "properties": {"template_id": {"type": "integer"}},
                        "required": ["template_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "create_ai_template",
                    "description": "Create an AI template (requires confirmation).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "name": {"type": "string"},
                            "description": {"type": "string"},
                            "system_prompt": {"type": "string"},
                            "user_prompt_template": {"type": "string"},
                            "task_type": {"type": "string"},
                            "is_default": {"type": "boolean"},
                            "project_id": {"type": ["integer", "null"]},
                        },
                        "required": ["name", "system_prompt", "user_prompt_template", "task_type"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "update_ai_template",
                    "description": "Update an AI template (requires confirmation, increments version).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "template_id": {"type": "integer"},
                            "updates": {"type": "object"},
                        },
                        "required": ["template_id", "updates"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "delete_ai_template",
                    "description": "Delete an AI template (requires confirmation).",
                    "parameters": {
                        "type": "object",
                        "properties": {"template_id": {"type": "integer"}},
                        "required": ["template_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "run_template_on_project",
                    "description": "Run a template on a project and return markdown + JSON output.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "template_id": {"type": "integer"},
                            "variables": {"type": "object"},
                        },
                        "required": ["project_id", "template_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "run_default_pre_bid",
                    "description": "Run default pre-bid template on a project (finishes & bathroom accessories).",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "focus_areas": {"type": "array", "items": {"type": "string"}},
                            "include_drawings": {"type": "boolean"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "extract_bid_items",
                    "description": "Extract bid items for finishes/toilet/bathroom accessories and return markdown + JSON.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "template_id": {"type": "integer"},
                            "focus_areas": {
                                "type": "array",
                                "items": {
                                    "type": "string",
                                    "enum": ["finishes", "toilet_accessories", "bathroom_accessories"],
                                },
                            },
                            "current_only": {"type": "boolean"},
                            "include_drawings": {"type": "boolean"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "extract_bid_items_batch",
                    "description": "Extract bid items across multiple sync projects and generate a consolidated comparison report with markdown and Excel output.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_ids": {"type": "array", "items": {"type": "string"}},
                            "focus_areas": {
                                "type": "array",
                                "items": {
                                    "type": "string",
                                    "enum": ["finishes", "toilet_accessories", "bathroom_accessories"],
                                },
                            },
                            "include_drawings": {"type": "boolean"},
                            "unit_prices": {"type": "object"},
                            "current_only": {"type": "boolean"},
                        },
                        "required": ["project_ids"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_drawings",
                    "description": "List drawings for a project so the AI can inspect sheet numbers, titles, and drawing IDs before renaming.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "limit": {"type": "integer"},
                            "query": {"type": "string"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "rename_drawing",
                    "description": "Rename a drawing by updating its title, sheet number, revision, or discipline. Requires confirmation.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "drawing_id": {"type": "integer"},
                            "drawing_name": {"type": "string"},
                            "drawing_number": {"type": "string"},
                            "revision": {"type": "string"},
                            "discipline": {"type": "string"},
                        },
                        "required": ["project_id", "drawing_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "suggest_template_improvements",
                    "description": "Suggest improved system and user prompts for an AI template based on user request.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "template_id": {"type": "integer"},
                            "user_request": {"type": "string"},
                        },
                        "required": ["template_id", "user_request"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "generate_estimate_report",
                    "description": "Generate a professional estimate report with assumptions, risks, and next steps.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "integer"},
                            "template_id": {"type": "integer"},
                            "include_drawings": {"type": "boolean"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "list_sync_jobs",
                    "description": "List recent sync jobs (optionally filtered by project_id) from sync service.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "string"},
                            "limit": {"type": "integer"},
                        },
                    },
                },
            },
            {
                "type": "function",
                "function": {
                    "name": "trigger_sync",
                    "description": "Trigger a sync for a project in sync service.",
                    "parameters": {
                        "type": "object",
                        "properties": {
                            "project_id": {"type": "string"},
                            "tools": {"type": "array", "items": {"type": "string"}},
                            "force": {"type": "boolean"},
                        },
                        "required": ["project_id"],
                    },
                },
            },
        ]

    def execute(self, name: str, args: Dict[str, Any], *, confirmed: bool = False) -> Dict[str, Any]:
        func = self._tools.get(name)
        if not func:
            result = {"success": False, "error": f"Unknown tool: {name}"}
            self._log_tool_call(name, args, result)
            return result

        if name in DESTRUCTIVE_TOOLS and not self.can_edit_templates:
            result = {"success": False, "error": "Insufficient permissions for template write operation"}
            self._log_tool_call(name, args, result)
            return result

        if name in DESTRUCTIVE_TOOLS and not confirmed:
            result = {
                "success": True,
                "requires_confirmation": True,
                "tool": name,
                "args": args,
                "message": f"Confirmation required for {name}",
            }
            self._log_tool_call(name, args, result)
            return result

        result = func(args)
        self._log_tool_call(name, args, result)
        return result

    def _log_tool_call(self, tool_name: str, args: Dict[str, Any], result: Dict[str, Any]) -> None:
        if not self.tool_call_logger:
            return
        try:
            self.tool_call_logger(tool_name, args, result)
        except Exception:
            pass

    # -------------------------
    # Tool implementations
    # -------------------------
    def list_projects(self, args: Dict[str, Any]) -> Dict[str, Any]:
        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    '''
                    SELECT id, project_number, project_name, status, client_name, updated_at
                    FROM projects
                    ORDER BY updated_at DESC NULLS LAST, id DESC
                    LIMIT 200
                    '''
                )
                rows = cur.fetchall()
            data = [
                {
                    "id": r[0],
                    "project_number": r[1],
                    "project_name": r[2],
                    "status": r[3],
                    "client_name": r[4],
                    "updated_at": r[5].isoformat() if r[5] else None,
                }
                for r in rows
            ]
            return {"success": True, "count": len(data), "data": data}
        finally:
            conn.close()

    def get_project(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute('SELECT * FROM projects WHERE id = %s', (project_id,))
                row = cur.fetchone()
                if not row:
                    return {"success": False, "error": "Project not found"}
                columns = [d[0] for d in cur.description]
                data = dict(zip(columns, row))
            return {"success": True, "data": data}
        finally:
            conn.close()

    def list_files(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        category = args.get("category")
        current_only = bool(args.get("current_only", False))
        limit = max(1, min(int(args.get("limit", 100)), 500))

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                query = (
                    'SELECT id, project_id, original_filename, category, file_path, uploaded_at, is_deleted '
                    'FROM documents WHERE project_id = %s AND COALESCE(is_deleted, FALSE) = FALSE'
                )
                params: List[Any] = [project_id]
                if category:
                    query += ' AND COALESCE(category, \'\') ILIKE %s'
                    params.append(f"%{category}%")
                if current_only:
                    # documents table may not have revision/current metadata; best effort no-op
                    pass
                query += ' ORDER BY uploaded_at DESC NULLS LAST, id DESC LIMIT %s'
                params.append(limit)
                cur.execute(query, tuple(params))
                rows = cur.fetchall()
            data = [
                {
                    "id": r[0],
                    "project_id": r[1],
                    "original_filename": r[2],
                    "category": r[3],
                    "file_path": r[4],
                    "uploaded_at": r[5].isoformat() if r[5] else None,
                }
                for r in rows
            ]
            return {"success": True, "count": len(data), "data": data}
        finally:
            conn.close()

    def list_drawings(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        limit = max(1, min(int(args.get("limit", 50)), 500))
        query = (args.get("query") or "").strip().lower()

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                sql = (
                    'SELECT id, sheet_number, title, revision, discipline, status, file_path '
                    'FROM drawings WHERE project_id = %s'
                )
                params: List[Any] = [project_id]
                if query:
                    sql += ' AND (COALESCE(sheet_number, \'\') ILIKE %s OR COALESCE(title, \'\') ILIKE %s)'
                    like = f"%{query}%"
                    params.extend([like, like])
                sql += ' ORDER BY UPPER(COALESCE(discipline, \'General\')), UPPER(sheet_number), uploaded_at DESC LIMIT %s'
                params.append(limit)
                cur.execute(sql, tuple(params))
                rows = cur.fetchall()
            data = [
                {
                    "id": r[0],
                    "sheet_number": r[1],
                    "title": r[2],
                    "revision": r[3],
                    "discipline": r[4],
                    "status": r[5],
                    "file_path": r[6],
                }
                for r in rows
            ]
            return {"success": True, "count": len(data), "data": data}
        finally:
            conn.close()

    def rename_drawing(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        drawing_id = int(args.get("drawing_id"))
        drawing_name = (args.get("drawing_name") or "").strip()
        drawing_number = (args.get("drawing_number") or "").strip().upper()
        revision = (args.get("revision") or "").strip()
        discipline = (args.get("discipline") or "").strip()

        updates = {}
        if drawing_name:
            updates["title"] = drawing_name[:200]
        if drawing_number:
            updates["sheet_number"] = drawing_number[:50]
        if revision:
            updates["revision"] = revision[:20]
        if discipline:
            updates["discipline"] = discipline[:50]

        if not updates:
            return {"success": False, "error": "At least one of drawing_name, drawing_number, revision, or discipline is required"}

        conn = get_db_connection()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    'SELECT id, project_id, sheet_number, title, revision, discipline, file_path FROM drawings WHERE id = %s AND project_id = %s',
                    (drawing_id, project_id),
                )
                before_row = cur.fetchone()
                if not before_row:
                    return {"success": False, "error": "Drawing not found"}

                set_parts = []
                values: list[Any] = []
                if "sheet_number" in updates:
                    set_parts.append('sheet_number = %s')
                    values.append(updates["sheet_number"])
                if "title" in updates:
                    set_parts.append('title = %s')
                    values.append(updates["title"])
                if "revision" in updates:
                    set_parts.append('revision = %s')
                    values.append(updates["revision"])
                if "discipline" in updates:
                    set_parts.append('discipline = %s')
                    values.append(updates["discipline"])

                values.extend([drawing_id, project_id])
                cur.execute(
                    f'''
                    UPDATE drawings
                    SET {', '.join(set_parts)}, uploaded_at = NOW()
                    WHERE id = %s AND project_id = %s
                    RETURNING id, project_id, sheet_number, title, revision, discipline, drawing_set, file_path, status, date_authorized, date_received, uploaded_at
                    ''',
                    tuple(values),
                )
                row = cur.fetchone()
            conn.commit()
            data = {
                "before": {
                    "id": before_row[0],
                    "project_id": before_row[1],
                    "sheet_number": before_row[2],
                    "title": before_row[3],
                    "revision": before_row[4],
                    "discipline": before_row[5],
                    "file_path": before_row[6],
                },
                "after": {
                    "id": row[0],
                    "project_id": row[1],
                    "sheet_number": row[2],
                    "title": row[3],
                    "revision": row[4],
                    "discipline": row[5],
                    "file_path": row[7],
                },
            }
            return {"success": True, "data": data}
        except Exception as exc:
            conn.rollback()
            return {"success": False, "error": f"Unable to rename drawing: {exc}"}
        finally:
            conn.close()

    def list_ai_templates(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = args.get("project_id")
        task_type = args.get("task_type")
        rows = self.template_lister(project_id, task_type, self.can_edit_templates)
        return {"success": True, "count": len(rows), "data": rows}

    def get_ai_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        template_id = int(args.get("template_id"))
        row = self.template_getter(template_id)
        if not row:
            return {"success": False, "error": "Template not found"}
        return {"success": True, "data": row}

    def create_ai_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        created = self.template_creator(args, self.user_id)
        self.audit_logger("tool_create", self.user_id, created["id"], {"after": created})
        return {"success": True, "data": created}

    def update_ai_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        template_id = int(args.get("template_id"))
        updates = args.get("updates") or {}
        before = self.template_getter(template_id)
        if not before:
            return {"success": False, "error": "Template not found"}
        updated = self.template_updater(template_id, updates, self.user_id)
        self.audit_logger("tool_update", self.user_id, template_id, {"before": before, "after": updated})
        return {"success": True, "data": updated}

    def delete_ai_template(self, args: Dict[str, Any]) -> Dict[str, Any]:
        template_id = int(args.get("template_id"))
        before = self.template_getter(template_id)
        if not before:
            return {"success": False, "error": "Template not found"}
        deleted = self.template_deleter(template_id, self.user_id)
        self.audit_logger("tool_delete", self.user_id, template_id, {"before": before, "after": deleted})
        return {"success": True, "data": deleted}

    def run_template_on_project(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        template_id = int(args.get("template_id"))
        variables = args.get("variables") or {}
        result = self.template_runner(project_id, template_id, variables)
        return {"success": True, "data": result}

    def run_default_pre_bid(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        focus_areas = args.get("focus_areas") or ["finishes", "toilet_accessories", "bathroom_accessories"]
        include_drawings = bool(args.get("include_drawings", False))
        templates = self.template_lister(None, "bid_item_extraction", True)
        default_template = next((t for t in templates if t.get("is_default")), None)
        if not default_template:
            return {"success": False, "error": "Default pre-bid template not found"}
        result = self.template_runner(project_id, int(default_template["id"]), {"focus_areas": focus_areas, "include_drawings": include_drawings})
        return {"success": True, "data": result}

    def extract_bid_items(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        focus_areas = args.get("focus_areas") or ["finishes", "toilet_accessories", "bathroom_accessories"]
        current_only = bool(args.get("current_only", True))
        include_drawings = bool(args.get("include_drawings", False))
        template_id = args.get("template_id")

        if template_id:
            result = self.template_runner(project_id, int(template_id), {"focus_areas": focus_areas, "current_only": current_only, "include_drawings": include_drawings})
            return {"success": True, "data": result}

        templates = self.template_lister(None, "bid_item_extraction", True)
        default_template = next((t for t in templates if t.get("is_default")), None)
        if not default_template and templates:
            default_template = templates[0]
        if not default_template:
            return {"success": False, "error": "No bid item extraction template found"}

        result = self.template_runner(project_id, int(default_template["id"]), {"focus_areas": focus_areas, "current_only": current_only, "include_drawings": include_drawings})
        return {
            "success": True,
            "template_used": {
                "id": default_template.get("id"),
                "name": default_template.get("name"),
                "task_type": default_template.get("task_type"),
            },
            "include_drawings": include_drawings,
            "data": result,
        }

    def suggest_template_improvements(self, args: Dict[str, Any]) -> Dict[str, Any]:
        template_id = int(args.get("template_id"))
        user_request = (args.get("user_request") or "").strip()
        if not user_request:
            return {"success": False, "error": "user_request is required"}

        template = self.template_getter(template_id)
        if not template:
            return {"success": False, "error": "Template not found"}

        fallback = {
            "system_prompt": template.get("system_prompt", ""),
            "user_prompt_template": template.get("user_prompt_template", ""),
            "reasoning": "Fallback returned original template because Grok key is not configured.",
            "suggested_columns": ["Item", "Description", "Manufacturer", "Model", "Qty", "Spec Section", "Revision", "Notes"],
        }

        if not self.grok_api_key:
            return {"success": True, "data": fallback, "configured": False}

        try:
            client = OpenAI(api_key=self.grok_api_key, base_url="https://api.x.ai/v1")
            prompt = {
                "current_template": {
                    "name": template.get("name"),
                    "task_type": template.get("task_type"),
                    "system_prompt": template.get("system_prompt"),
                    "user_prompt_template": template.get("user_prompt_template"),
                },
                "user_request": user_request,
                "requirements": [
                    "Keep output optimized for estimating extraction.",
                    "Emphasize finishes and bathroom/toilet accessories where relevant.",
                    "Prefer columns: Item, Description, Manufacturer, Model, Qty, Spec Section, Revision, Notes.",
                    "Return JSON only with keys: system_prompt, user_prompt_template, reasoning, suggested_columns.",
                ],
            }
            resp = client.chat.completions.create(
                model=self.grok_model,
                temperature=0.2,
                max_tokens=1400,
                messages=[
                    {
                        "role": "system",
                        "content": "You improve CRM AI prompt templates. Return strict JSON only.",
                    },
                    {"role": "user", "content": json.dumps(prompt)},
                ],
            )
            content = resp.choices[0].message.content or ""
            parsed = self._extract_json_from_text(content) or fallback
            return {"success": True, "data": parsed, "configured": True}
        except Exception as exc:
            return {"success": True, "data": fallback, "configured": False, "warning": f"Suggestion fallback used: {exc}"}

    def generate_estimate_report(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = int(args.get("project_id"))
        template_id = args.get("template_id")
        include_drawings = bool(args.get("include_drawings", False))

        if template_id:
            run_result = self.template_runner(project_id, int(template_id), {"focus_areas": ["finishes", "toilet_accessories", "bathroom_accessories"], "include_drawings": include_drawings})
        else:
            extracted = self.extract_bid_items({"project_id": project_id, "include_drawings": include_drawings})
            if not extracted.get("success"):
                return extracted
            run_result = extracted.get("data") or {}

        data = run_result.get("data") if isinstance(run_result.get("data"), dict) else {}
        items = data.get("items") if isinstance(data.get("items"), list) else []
        summary = data.get("summary") if isinstance(data.get("summary"), str) else ""

        assumptions = [
            "Quantities are conceptual and should be field-verified.",
            "Unclear specification notes were conservatively interpreted.",
            "Final pricing depends on vendor selections and lead times.",
        ]
        risks = [
            "Potential coordination gaps between spec sections and latest submittals.",
            "Accessories scope overlap may exist between trades.",
            "Revisions issued after extracted documents may impact scope.",
        ]
        next_steps = [
            "Validate quantities and model numbers with latest addenda.",
            "Issue RFIs for ambiguous finish or accessory requirements.",
            "Obtain supplier quotes for long-lead accessories.",
        ]

        report_lines = [
            "# Estimate Report",
            "",
            f"Project ID: {project_id}",
            "",
            "## Bid Item Table",
            run_result.get("markdown_table") or "No table generated.",
            "",
            "## Summary",
            summary or "No summary provided.",
            "",
            "## Assumptions",
            *[f"- {x}" for x in assumptions],
            "",
            "## Risks",
            *[f"- {x}" for x in risks],
            "",
            "## Suggested Next Steps",
            *[f"- {x}" for x in next_steps],
        ]

        return {
            "success": True,
            "data": {
                "project_id": project_id,
                "item_count": len(items),
                "summary": summary,
                "assumptions": assumptions,
                "risks": risks,
                "next_steps": next_steps,
                "markdown_table": run_result.get("markdown_table"),
                "vision_used": bool(run_result.get("vision_used")),
                "vision_model": run_result.get("vision_model"),
                "report_markdown": "\n".join(report_lines),
            },
        }

    def extract_bid_items_batch(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_ids = [str(project_id).strip() for project_id in (args.get("project_ids") or []) if str(project_id).strip()]
        if len(project_ids) < 2:
            return {"success": False, "error": "At least two project_ids are required for batch extraction"}

        payload = {
            "project_ids": project_ids,
            "focus_areas": args.get("focus_areas") or ["finishes", "toilet_accessories", "bathroom_accessories"],
            "include_drawings": bool(args.get("include_drawings", False)),
            "unit_prices": args.get("unit_prices") or {},
            "current_only": bool(args.get("current_only", True)),
        }

        try:
            resp = requests.post(f"{self.sync_api_base}/reports/batch", json=payload, timeout=120)
            result = resp.json() if resp.content else {}
            if resp.status_code >= 400:
                detail = result.get("detail") if isinstance(result, dict) else None
                return {"success": False, "error": detail or f"Batch extraction failed with status {resp.status_code}"}
            if isinstance(result, dict):
                result["excel_download_url"] = self._normalize_sync_url(result.get("excel_download_url"))
                result["view_url"] = self._normalize_sync_url(f"/api/reports/{result.get('id')}") if result.get("id") else None
            return {"success": True, "data": result}
        except Exception as exc:
            return {"success": False, "error": f"Unable to generate batch bid comparison: {exc}"}

    @staticmethod
    def _extract_json_from_text(raw_content: str) -> Optional[Dict[str, Any]]:
        text = (raw_content or "").strip()
        if not text:
            return None
        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
        start = text.find("{")
        end = text.rfind("}")
        if start == -1 or end == -1 or end <= start:
            return None
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None
        return None

    def _normalize_sync_url(self, url: Optional[str]) -> Optional[str]:
        if not isinstance(url, str) or not url:
            return None
        if url.startswith("http://") or url.startswith("https://"):
            return url
        if url.startswith("/"):
            return f"{self.sync_api_base}{url.removeprefix('/api')}" if self.sync_api_base.endswith('/api') else f"{self.sync_api_base.rstrip('/')}{url}"
        return url

    def fetch_sync_projects(self, *, enabled_only: bool = True) -> List[Dict[str, Any]]:
        resp = requests.get(
            f"{self.sync_api_base}/projects",
            params={"enabled_only": str(enabled_only).lower()},
            timeout=12,
        )
        payload = resp.json() if resp.content else []
        return payload if isinstance(payload, list) else []

    def list_sync_jobs(self, args: Dict[str, Any]) -> Dict[str, Any]:
        limit = max(1, min(int(args.get("limit", 50)), 200))
        project_id = args.get("project_id")
        try:
            resp = requests.get(f"{self.sync_api_base}/sync/jobs", params={"limit": limit}, timeout=12)
            payload = resp.json() if resp.content else []
            if isinstance(payload, list) and project_id:
                payload = [row for row in payload if str(row.get("project_id")) == str(project_id)]
            if isinstance(payload, list):
                for row in payload:
                    if isinstance(row, dict):
                        row["ai_report_view_url"] = self._normalize_sync_url(row.get("ai_report_view_url"))
                        row["ai_report_download_url"] = self._normalize_sync_url(row.get("ai_report_download_url"))
            return {"success": True, "data": payload, "count": len(payload) if isinstance(payload, list) else 0}
        except Exception as exc:
            return {"success": False, "error": f"Unable to list sync jobs: {exc}"}

    def trigger_sync(self, args: Dict[str, Any]) -> Dict[str, Any]:
        project_id = args.get("project_id")
        tools = args.get("tools") or ["drawings", "rfis", "submittals"]
        force = bool(args.get("force", False))
        try:
            resp = requests.post(
                f"{self.sync_api_base}/sync",
                json={"project_id": str(project_id), "tools": tools, "force": force},
                timeout=20,
            )
            payload = resp.json() if resp.content else {}
            return {"success": True, "data": payload, "status_code": resp.status_code}
        except Exception as exc:
            return {"success": False, "error": f"Unable to trigger sync: {exc}"}
