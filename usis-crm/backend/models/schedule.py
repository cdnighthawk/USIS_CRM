from __future__ import annotations

from dataclasses import dataclass, field, asdict
from datetime import date, datetime
from typing import Any, Dict, List, Optional


@dataclass(slots=True)
class TaskTemplate:
    id: Optional[int]
    name: str
    trade_type: Optional[str] = None
    default_duration_days: int = 1
    sequence_order: int = 0
    is_critical: bool = False
    template_json: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class ScheduleTask:
    id: Optional[int]
    project_schedule_id: Optional[int]
    project_id: int
    title: str
    description: str = ''
    trade_type: Optional[str] = None
    status: str = 'planned'
    sequence_order: int = 0
    duration_days: int = 1
    start_offset_days: int = 0
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    source_type: str = 'ai'
    source_ref_type: Optional[str] = None
    source_ref_id: Optional[int] = None
    lead_bid_id: Optional[int] = None
    punch_item_id: Optional[int] = None
    change_order_id: Optional[int] = None
    dependency_ids: List[int] = field(default_factory=list)
    task_meta: Dict[str, Any] = field(default_factory=dict)
    created_at: Optional[str] = None
    updated_at: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class ProjectSchedule:
    id: Optional[int]
    project_id: int
    summary: str = ''
    generated_from_ai: bool = False
    generated_at: Optional[str] = None
    updated_at: Optional[str] = None
    delay_days: int = 0
    source_ai_review_summary: Dict[str, Any] = field(default_factory=dict)
    schedule_json: List[Dict[str, Any]] = field(default_factory=list)
    tasks: List[ScheduleTask] = field(default_factory=list)

    def to_dict(self) -> Dict[str, Any]:
        return {
            **asdict(self),
            'tasks': [task.to_dict() for task in self.tasks],
        }

    @classmethod
    def from_rows(
        cls,
        schedule_row: Optional[Dict[str, Any]],
        task_rows: Optional[List[Dict[str, Any]]] = None,
    ) -> 'ProjectSchedule':
        task_rows = task_rows or []
        tasks = [
            ScheduleTask(
                id=row.get('id'),
                project_schedule_id=row.get('project_schedule_id'),
                project_id=row.get('project_id'),
                title=row.get('title') or 'Task',
                description=row.get('description') or '',
                trade_type=row.get('trade_type'),
                status=row.get('status') or 'planned',
                sequence_order=int(row.get('sequence_order') or 0),
                duration_days=int(row.get('duration_days') or 1),
                start_offset_days=int(row.get('start_offset_days') or 0),
                start_date=row.get('start_date').isoformat() if isinstance(row.get('start_date'), date) else row.get('start_date'),
                end_date=row.get('end_date').isoformat() if isinstance(row.get('end_date'), date) else row.get('end_date'),
                source_type=row.get('source_type') or 'ai',
                source_ref_type=row.get('source_ref_type'),
                source_ref_id=row.get('source_ref_id'),
                lead_bid_id=row.get('lead_bid_id'),
                punch_item_id=row.get('punch_item_id'),
                change_order_id=row.get('change_order_id'),
                dependency_ids=row.get('dependency_ids') or [],
                task_meta=row.get('task_meta') or {},
                created_at=row.get('created_at').isoformat() if isinstance(row.get('created_at'), datetime) else row.get('created_at'),
                updated_at=row.get('updated_at').isoformat() if isinstance(row.get('updated_at'), datetime) else row.get('updated_at'),
            )
            for row in task_rows
        ]
        if not schedule_row:
            return cls(id=None, project_id=0, tasks=tasks)
        return cls(
            id=schedule_row.get('id'),
            project_id=schedule_row.get('project_id'),
            summary=schedule_row.get('summary') or '',
            generated_from_ai=bool(schedule_row.get('generated_from_ai')),
            generated_at=schedule_row.get('generated_at').isoformat() if isinstance(schedule_row.get('generated_at'), datetime) else schedule_row.get('generated_at'),
            updated_at=schedule_row.get('updated_at').isoformat() if isinstance(schedule_row.get('updated_at'), datetime) else schedule_row.get('updated_at'),
            delay_days=int(schedule_row.get('delay_days') or 0),
            source_ai_review_summary=schedule_row.get('source_ai_review_summary') or {},
            schedule_json=schedule_row.get('schedule_json') or [],
            tasks=tasks,
        )
