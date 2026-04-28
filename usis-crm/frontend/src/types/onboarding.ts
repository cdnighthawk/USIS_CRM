export type EmployeeOnboardingStatus =
  | 'draft'
  | 'in_progress'
  | 'pending_review'
  | 'completed'
  | 'rejected';

export type OnboardingDocumentType =
  | 'i9'
  | 'w4'
  | 'ca_de4'
  | 'direct_deposit'
  | 'emergency_contact'
  | 'handbook_ack'
  | 'nda'
  | 'benefits_enrollment'
  | 'custom_questionnaire'
  | 'offer_letter'
  | 'other';

export type OnboardingDocumentStatus = 'pending' | 'completed' | 'verified';

export type OnboardingQuestionType = 'text' | 'yes_no' | 'multiple_choice' | 'date' | 'number';

export interface OnboardingChecklistSummary {
  total_documents: number;
  completed_documents: number;
  verified_documents: number;
  pending_documents: number;
  completion_percent: number;
}

export interface OnboardingDocument {
  id: number;
  onboarding_id: number;
  document_type: OnboardingDocumentType;
  file_path?: string | null;
  status: OnboardingDocumentStatus;
  completed_at?: string | null;
  verified_by?: number | null;
  signature_data?: string | null;
  metadata?: Record<string, any> | null;
  notes?: string | null;
}

export interface OnboardingQuestion {
  id: number;
  question_text: string;
  question_type: OnboardingQuestionType;
  options?: string[] | null;
  is_required: boolean;
  sort_order: number;
  active: boolean;
}

export interface OnboardingAnswer {
  id: number;
  onboarding_id: number;
  question_id: number;
  answer_text?: string | null;
  answer_value?: any;
  answered_at?: string | null;
  question?: OnboardingQuestion;
}

export interface OnboardingAuditLog {
  id: number;
  onboarding_id: number;
  actor_user_id?: number | null;
  actor_email?: string | null;
  action: string;
  entity_type?: string | null;
  entity_id?: number | null;
  metadata?: Record<string, any> | null;
  created_at?: string | null;
}

export interface EmployeeOnboarding {
  id: number;
  contact_id: number;
  contact_name?: string | null;
  contact_email?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  status: EmployeeOnboardingStatus;
  hire_date?: string | null;
  start_date?: string | null;
  position_title?: string | null;
  department?: string | null;
  supervisor_contact_id?: number | null;
  supervisor_name?: string | null;
  i9_completed_at?: string | null;
  w4_completed_at?: string | null;
  state_tax_completed_at?: string | null;
  new_hire_reported_at?: string | null;
  notes?: string | null;
  created_by?: number | null;
  created_at?: string | null;
  updated_at?: string | null;
  checklist?: OnboardingChecklistSummary;
}

export interface EmployeeOnboardingDetail extends EmployeeOnboarding {
  documents: OnboardingDocument[];
  answers: OnboardingAnswer[];
  audit_logs: OnboardingAuditLog[];
}

export interface SaveOnboardingAnswersPayload {
  answers: Array<{
    question_id: number;
    answer_text?: string | null;
    answer_value?: any;
  }>;
}
