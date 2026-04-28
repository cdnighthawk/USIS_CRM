// Core Types
export interface User {
  id: number;
  email: string;
  full_name: string;
  firstName?: string;
  lastName?: string;
}

export interface Project {
  id: number;
  name: string;
  description?: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Communication {
  id: number;
  project_id: number;
  type: string;
  content: string;
  created_at: string;
}

export interface Estimate {
  id: number;
  bcId?: string;
  project_id?: number;
  amount?: number;
  status?: string;
  created_at?: string;
  projectId?: number;
  projectNumber?: string;
  projectName?: string;
  clientName?: string;
  gcName?: string;
  submissionState?: string;
  outcomeState?: string;
  dueDate?: string;
  estimatedValue?: number;
  trade?: string;
  trades?: string[];
  marketSector?: string;
  createdAt?: string;
  bcSyncStatus?: string;
  bcSyncError?: string;
  proposalType?: string;
  proposalSubmittedAt?: string;
  proposalTotal?: number;
  city?: string;
  state?: string;
}

export interface Material {
  id: number;
  item_code: string;
  item_name: string;
  description?: string;
  manufacturer?: string;
  manufacturer_part_number?: string;
  unit_of_measure: string;
  unit_cost: number;
  unit_sell_price: number;
  markup_percent: number;
  stock_quantity: number;
  reorder_point: number;
  estimated_install_time_hours: number;
  cost_code?: string;
  category?: string;
  is_active: boolean;
  notes?: string;
}

export interface Submittal {
  id: number;
  project_id: number;
  title: string;
  status: string;
  submitted_date: string;
}

export interface DashboardMetrics {
  total_projects: number;
  active_projects: number;
  completed_projects: number;
  total_estimates: number;
}

export interface ApiResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
}

export type {
  EmployeeOnboardingStatus,
  OnboardingDocumentType,
  OnboardingDocumentStatus,
  OnboardingQuestionType,
} from './onboarding';

export type {
  LeadAttachment,
  LeadAiReviewSummary,
  LeadBid,
  LeadFormPayload,
  LeadLatestReview,
  LeadListResponse,
  LeadReviewRecord,
  LeadSeverity,
  LeadStatus,
} from './lead';

export type {
  ChangeOrder,
  ChangeOrderFormPayload,
  ChangeOrderLineItem,
  ChangeOrderListResponse,
  ChangeOrderStatus,
} from './changeOrder';

export type {
  OnboardingChecklistSummary,
  OnboardingDocument,
  OnboardingQuestion,
  OnboardingAnswer,
  OnboardingAuditLog,
  EmployeeOnboarding,
  EmployeeOnboardingDetail,
  SaveOnboardingAnswersPayload,
} from './onboarding';