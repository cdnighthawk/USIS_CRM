export type PunchItemStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'DEFERRED';

export type PunchItemSeverity = 'critical' | 'major' | 'minor' | 'observation';

export interface PunchItemPhoto {
  filename?: string;
  original_filename?: string;
  path?: string;
  content_type?: string | null;
}

export interface PunchItem {
  id: number;
  punch_number: string;
  project_id: number;
  lead_bid_id?: number | null;
  change_order_id?: number | null;
  ai_review_id?: number | null;
  source_type: string;
  title?: string | null;
  status: PunchItemStatus;
  severity: PunchItemSeverity;
  trade_type?: string | null;
  trade_name?: string | null;
  location?: string | null;
  sheet_number?: string | null;
  description: string;
  assigned_company_id?: number | null;
  assigned_contact_id?: number | null;
  due_date?: string | null;
  resolved_at?: string | null;
  resolution_notes?: string | null;
  photos?: PunchItemPhoto[];
  ai_summary?: Record<string, any>;
  created_from_ai?: boolean;
  vendor_visible?: boolean;
  created_by?: number | null;
  updated_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  is_deleted?: boolean;
}

export interface PunchListStats {
  open_count: number;
  resolved_count: number;
  critical_count: number;
}

export interface PunchListResponse {
  items: PunchItem[];
  stats: PunchListStats;
}

export interface PunchItemFormPayload {
  description: string;
  status?: PunchItemStatus;
  severity?: PunchItemSeverity;
  title?: string;
  trade_type?: string;
  trade_name?: string;
  location?: string;
  sheet_number?: string;
  assigned_company_id?: number | null;
  assigned_contact_id?: number | null;
  due_date?: string | null;
  resolution_notes?: string | null;
  vendor_visible?: boolean;
  photos?: PunchItemPhoto[];
  ai_summary?: Record<string, any>;
  lead_bid_id?: number | null;
  change_order_id?: number | null;
  ai_review_id?: number | null;
  created_from_ai?: boolean;
}

export interface PunchItemResolvePayload {
  resolution_notes?: string;
  photos?: PunchItemPhoto[];
  status?: PunchItemStatus;
}

export interface DailySafetyLog {
  id: number;
  project_id: number;
  log_date: string;
  weather?: string | null;
  crew_count?: number | null;
  notes?: string | null;
  ai_summary?: Record<string, any>;
  created_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
}
