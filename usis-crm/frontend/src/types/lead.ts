export type LeadStatus = 'INVITED' | 'SUBMITTED' | 'AWARDED' | 'LOST';

export type LeadSeverity = 'critical' | 'major' | 'minor' | 'observation' | 'none';

export interface LeadAttachment {
  data_url?: string;
  url?: string;
  path?: string;
  file_path?: string;
  name?: string;
  label?: string;
  mime_type?: string;
}

export interface LeadAiReviewSummary {
  lead_id?: number;
  lead_number?: string;
  title?: string;
  provider?: string;
  model?: string;
  severity?: LeadSeverity;
  win_probability?: number;
  review_text?: string;
  summary?: string | Record<string, any> | null;
  [key: string]: any;
}

export interface LeadLatestReview {
  annotationId?: number | null;
  drawingId?: number | null;
  createdAt?: string | null;
  severity?: LeadSeverity;
  summary?: any;
  reviewText?: string | null;
  raw?: any;
}

export interface LeadBid {
  id: number;
  leadNumber: string;
  title: string;
  clientName?: string | null;
  gcCompanyId?: number | null;
  gcCompanyName?: string | null;
  gcCompanyType?: string | null;
  gcContactId?: number | null;
  gcContactEmail?: string | null;
  status: LeadStatus;
  estimatedValue: number;
  winProbability: number;
  dueDate?: string | null;
  submittedAt?: string | null;
  awardedAt?: string | null;
  lostAt?: string | null;
  isGovernmentProject?: boolean;
  isPrevailingWage?: boolean;
  requiresDbe?: boolean;
  requiresBonds?: boolean;
  attachedDrawings: LeadAttachment[];
  scopeNotes?: string | null;
  aiReviewSummary?: LeadAiReviewSummary | Record<string, any>;
  aiSeverity?: LeadSeverity;
  latestAiReview?: LeadLatestReview | null;
  daysUntilDue?: number | null;
  projectId?: number | null;
  projectName?: string | null;
  projectNumber?: string | null;
  projectStage?: string | null;
  projectStatus?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface LeadReviewRecord {
  id: number;
  action_type?: string;
  description?: string | null;
  created_at?: string;
  metadata?: Record<string, any> | null;
}

export interface LeadFormPayload {
  title: string;
  clientName?: string;
  gcCompanyId?: number | null;
  gcContactId?: number | null;
  dueDate?: string | null;
  estimatedValue?: number;
  isGovernmentProject?: boolean;
  isPrevailingWage?: boolean;
  requiresDbe?: boolean;
  requiresBonds?: boolean;
  scopeNotes?: string;
  attachedDrawings?: LeadAttachment[];
  queueAiReview?: boolean;
}

export interface LeadListResponse {
  success: boolean;
  data: LeadBid[];
  total?: number;
  count?: number;
  limit?: number;
  offset?: number;
}
