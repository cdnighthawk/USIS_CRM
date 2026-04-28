export type ScheduleTaskStatus = 'planned' | 'in_progress' | 'blocked' | 'done' | 'cancelled';

export interface ScheduleTaskTemplate {
  id?: number | null;
  name: string;
  trade_type?: string | null;
  default_duration_days?: number;
  sequence_order?: number;
  is_critical?: boolean;
  template_json?: Record<string, any>;
}

export interface ScheduleTask {
  id?: number | null;
  project_schedule_id?: number | null;
  project_id: number;
  task_template_id?: number | null;
  title: string;
  description?: string;
  trade_type?: string | null;
  status?: ScheduleTaskStatus;
  sequence_order?: number;
  duration_days?: number;
  start_offset_days?: number;
  start_date?: string | null;
  end_date?: string | null;
  source_type?: string;
  source_ref_type?: string | null;
  source_ref_id?: number | null;
  lead_bid_id?: number | null;
  punch_item_id?: number | null;
  change_order_id?: number | null;
  dependency_ids?: number[];
  task_meta?: Record<string, any>;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface ProjectSchedule {
  id?: number | null;
  project_id: number;
  summary?: string;
  generated_from_ai?: boolean;
  generated_at?: string | null;
  updated_at?: string | null;
  delay_days?: number;
  source_ai_review_summary?: Record<string, any>;
  schedule_json?: ScheduleTask[];
  tasks?: ScheduleTask[];
}

export interface GenerateScheduleResponse {
  summary: string;
  delay_days: number;
  tasks: ScheduleTask[];
  generated_from_ai?: boolean;
}

export interface ScheduleTaskMutationPayload {
  title: string;
  description?: string;
  trade_type?: string;
  status?: ScheduleTaskStatus;
  sequence_order?: number;
  duration_days?: number;
  start_offset_days?: number;
  source_type?: string;
  source_ref_type?: string;
  source_ref_id?: number;
  lead_bid_id?: number;
  punch_item_id?: number;
  change_order_id?: number;
  dependency_ids?: number[];
  task_meta?: Record<string, any>;
}
