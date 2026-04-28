# AI Features Guide (Grok + Prompt Templates)

## Overview

The CRM now supports user-editable AI prompt templates for structured workflows, including pre-bid extraction for finishes and toilet/bathroom accessories.

## New capabilities

- Template management APIs under `/api/ai/templates`
- Versioned template updates
- Role-protected editing (`admin` or `ai_template_editor` / permission flag)
- Workflow execution endpoint: `/api/ai/grok/use-template`
- Agent mode endpoint: `/api/ai/grok/agent`
- Specialized estimating tools in agent mode:
  - `extract_bid_items`
  - `extract_bid_items_batch`
  - `suggest_template_improvements`
  - `generate_estimate_report`
- Jinja2 variable rendering for template prompts
- Bid-focused file context collection from `D:\Website files`
- Dual-format response:
  - Markdown table
  - Structured JSON payload

## Default workflow template

A seeded default template is created automatically:
- **Name:** Pre-Bid Finishes & Bathroom Accessories
- **Task type:** `bid_item_extraction`
- **Purpose:** Extract bid-ready items for Divisions 09/10 and bathroom accessories

## API reference

### List templates
`GET /api/ai/templates`

Optional query params:
- `project_id`
- `task_type`

### Get template
`GET /api/ai/templates/{template_id}`

### Create template (editor/admin)
`POST /api/ai/templates`

Body example:
```json
{
  "name": "Pre-Bid Finishes & Bathroom Accessories",
  "description": "Bid-item extraction for finishes and restroom accessories",
  "system_prompt": "You are a senior estimator...",
  "user_prompt_template": "Project {{project_name}} focus: {{focus_areas}}",
  "task_type": "bid_item_extraction",
  "is_default": true,
  "project_id": null
}
```

### Update template (editor/admin)
`PUT /api/ai/templates/{template_id}`

- Increments `version`
- Supports changing default template per task type/scope

### Delete template (editor/admin)
`DELETE /api/ai/templates/{template_id}`

### Execute template with Grok
`POST /api/ai/grok/use-template`

Body example:
```json
{
  "project_id": 93,
  "template_id": 1,
  "variables": {
    "focus_areas": ["finishes", "toilet_accessories", "grab bar"]
  }
}
```

Response includes:
- `markdown_table`
- `data` (structured JSON)
- `files_considered`
- `rendered_prompt`

### Agentic tool-calling mode
`POST /api/ai/grok/agent`

Body example:
```json
{
  "session_id": "agent-1733255520000",
  "project_id": 93,
  "message": "List templates, then prepare to update template 2 name to 'Division 10 Focus'"
}
```

Agent response includes:
- `reply`
- `session_id`
- `tool_events` (tool name + status/result)
- `confirmation_required` flag
- `pending_action` for destructive operations

When a destructive write is requested, the assistant pauses and requires an explicit confirmation user message (`yes`) before execution.

### New specialized estimating tools

#### extract_bid_items
Parameters:
- `project_id` (required)
- `focus_areas` (optional: `finishes`, `toilet_accessories`, `bathroom_accessories`)
- `current_only` (optional, default `true`)
- `template_id` (optional)
- `include_drawings` (optional, default `false`)

Behavior:
- Finds relevant specs/submittals under local project files
- Can optionally analyze current drawing sheets/images for finish schedules, legends, restroom elevations, and accessory callouts
- Runs default pre-bid template unless a template is provided
- Returns clean markdown table + structured JSON

#### suggest_template_improvements
Parameters:
- `template_id`
- `user_request`

Behavior:
- Reviews current template content
- Suggests improved `system_prompt` and `user_prompt_template`
- Includes reasoning + recommended columns

#### generate_estimate_report
Parameters:
- `project_id`
- `template_id` (optional)
- `include_drawings` (optional, default `false`)

Behavior:
- Runs extraction and formats a professional report including:
  - assumptions
  - risks
  - next steps

#### extract_bid_items_batch
Parameters:
- `project_ids` (required, array of sync-project UUIDs)
- `focus_areas` (optional)
- `include_drawings` (optional, default `false`)
- `unit_prices` (optional JSON object)
- `current_only` (optional, default `true`)

Behavior:
- Runs bid-item extraction for each selected sync project
- Optionally uses drawing images and unit price hints
- Produces a consolidated comparison report with variance-aware rows
- Persists markdown and Excel artifacts in the sync-report store
- Returns report links for viewing/downloading the batch output

## Frontend workflow UI

Navigate to **AI Templates** in the sidebar (visible to admin / AI Template Editor).

Features:
- list templates
- edit system prompt and user prompt template
- set default
- test against selected project
- view markdown + JSON output

Navigate to **AI Agent** in the sidebar for conversational tool-calling mode:
- multi-turn session continuity via `session_id`
- tool-call status timeline
- one-click confirm/cancel for pending destructive actions
- quick action button: **Extract Bid Items**
- multi-select sync project picker for batch comparisons
- **Run Batch Estimate** button when 2+ sync projects are selected
- optional checkbox: **Include drawing images for analysis**
- generated output card with:
  - **Copy Table as CSV**
  - **Save as Report**
  - **Download Excel** (when a persisted AI report is available)
  - **Vision used** badge when drawing analysis contributed to the result
  - comparison table highlighting rows with differences across projects
- recent activity panel for persisted batch reports

## Security & audit

- Edit APIs are permission-gated
- Agent mode is permission-gated (`admin` or `ai_template_editor`)
- Rendering uses sandboxed Jinja2 + strict variable handling
- Template create/update/run actions are written to `activity_log` for audit
- Tool writes require explicit confirmation before execution

## Notes

- Grok execution requires `GROK_API_KEY` (or fallback environment key path already configured)
- Drawing analysis requires the Grok vision model configuration and accessible drawing PDFs/images in the project file tree
- Local file context depends on project files under `D:\Website files\projects\{project_slug}`
- Agent mode exposes read/write tools with strict safeguards; do not grant editor role broadly.

## Vision support for drawings

- Use `include_drawings: true` when finish schedules, legends, elevations, or accessory tags live on drawings instead of in specs alone.
- The system limits image count and only uses likely relevant current drawing files to control latency and token cost.
- If drawing analysis fails or no suitable images are found, extraction falls back to text-only processing automatically.
- Vision-enabled results include metadata such as whether vision was used, model name, and image count.

## Batch estimating across projects

- Batch mode compares extracted bid items across multiple sync projects in one run.
- The agent can auto-trigger batch extraction for prompts like:
  - `Compare finishes across all active projects.`
  - `Run batch bid item extraction on Project A, Project B, and Project C.`
  - `Compare bathroom accessories across these selected projects and include drawings.`
- Batch reports are saved under `D:\Website files\reports\batch` with markdown and Excel artifacts.
- The comparison report highlights rows where item presence, quantity, or estimated pricing differs between projects.

Limitations / cost notes:
- Batch runs can be expensive when many projects are selected, especially with `include_drawings: true`.
- Prefer 2-5 projects per batch run for faster response and more readable comparison output.
- If unit prices are supplied, they are treated as hints and matched heuristically to extracted items.
- Batch reports are anchored to one sync project record for storage, but the JSON payload includes all compared project ids.

Example prompts:
- `Extract bid items for this project and include drawings.`
- `Look at the drawings for finishes and bathroom accessories, then generate the table.`
- `Generate an estimate report and use drawing images if available.`

## Example agent conversations (estimating)

### Example 1: quick extraction
User:
`Extract bid items for this project and give me the finishes and bathroom accessories table.`

Agent behavior:
- defaults to `extract_bid_items`
- returns markdown table + JSON bid items

### Example 2: improve template wording
User:
`Improve template 1 to include hardware finishes and manufacturer/model emphasis.`

Agent behavior:
- calls `suggest_template_improvements`
- returns suggested prompts
- if user asks to apply update, agent requests confirmation before `update_ai_template`

### Example 3: generate report
User:
`Generate an estimate report for project 93.`

Agent behavior:
- calls `generate_estimate_report`
- returns report markdown with assumptions, risks, and next steps

### Example 4: drawing-aware extraction
User:
`Extract bid items for this project, include drawings, and look for finish schedules on the sheets.`

Agent behavior:
- enables drawing-image analysis
- merges text and drawing findings
- shows a **Vision used** badge when drawing interpretation contributed

### Example 5: batch comparison
User:
`Compare finishes across all active projects and generate a batch estimate report.`

Agent behavior:
- resolves the active sync projects
- runs `extract_bid_items_batch`
- returns a consolidated comparison table
- provides report and Excel links for the persisted batch artifact

## Export instructions

- Auto-generated sync reports now persist three formats when available:
  - Markdown (`.md`)
  - JSON (`.json`)
  - Excel (`.xlsx`)
- In the AI Agent output card:
  - use **Copy Table as CSV** to paste directly into Excel or Sheets
  - use **Save as Report** to download markdown summary
  - use **Download Excel** to fetch the real workbook when a persisted report exists
- Recent sync badges marked **AI Report Generated** include:
  - view report link
  - Excel download link
