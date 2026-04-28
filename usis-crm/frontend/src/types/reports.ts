export type ReportTypeId =
  | 'estimate_quote_pdf'
  | 'purchase_order_pdf'
  | 'bid_comparison'
  | 'takeoff_summary'
  | 'project_status'
  | 'onboarding_summary'
  | 'job_cost_variance'
  | 'custom_blank'
  | 'overview'
  | 'ai_metrics'
  | 'financial_variance'
  | 'bid_performance'
  | 'quality_safety'
  | 'predictive';

export type ReportsTabId = 'overview' | 'ai_insights' | 'financial_variance' | 'bid_performance' | 'quality_safety' | 'predictive';

export interface ReportsFilters {
  project_id?: number;
  start_date?: string;
  end_date?: string;
  trade?: string;
  gc?: string;
  severity?: string;
}

export interface ReportGenerationParameters {
  project_id?: number;
  drawing_id?: number;
  rfp_id?: number;
  onboarding_id?: number;
  status?: string;
  start_date?: string;
  end_date?: string;
  [key: string]: any;
}

export interface ReportGenerationRequest {
  template_id?: string;
  template_format?: 'html' | 'layout_json';
  content?: string;
  layout_config?: Record<string, any>;
  data?: Record<string, any>;
  parameters?: ReportGenerationParameters;
  preview_only?: boolean;
}

export interface ReportGeneratedFileMeta {
  pdfUrl?: string | null;
  pdfFilename?: string;
  excelUrl?: string | null;
  excelFilename?: string;
}

export interface BidComparisonVendorQuote {
  vendor_id: number;
  vendor_name: string;
  total_price: number;
  line_count: number;
  is_winner?: boolean;
}

export interface BidComparisonLineItem {
  line_item_id: number;
  description: string;
  quantity: number;
  specifications?: string;
  sort_order?: number;
}

export interface BidComparisonMatrixRow extends BidComparisonLineItem {
  quotes: Array<{
    vendor_id: number;
    vendor_name: string;
    unit_price: number;
    total_price: number;
    lead_time?: string;
    notes?: string;
  }>;
  winner_vendor_id?: number | null;
}

export interface BidComparisonData {
  rfp: {
    id: number;
    title: string;
    description?: string;
    due_date?: string;
    status?: string;
    project_id?: number;
  };
  vendor_quotes: BidComparisonVendorQuote[];
  line_items: BidComparisonLineItem[];
  comparison_matrix: BidComparisonMatrixRow[];
  winning_bids: Array<{
    line_item_id: number;
    line_description: string;
    winner_vendor_id: number;
    winner_vendor_name: string;
    winner_total_price: number;
  }>;
}

export interface TakeoffSummaryItem {
  takeoff_item_id: number;
  drawing_id?: number;
  sheet_number?: string;
  drawing_title?: string;
  job_cost_code: string;
  job_cost_code_title: string;
  type: string;
  unit: string;
  quantity: number;
  page_number?: number;
}

export interface TakeoffSummaryGroup {
  job_cost_code: string;
  title: string;
  item_count: number;
  total_quantity: number;
}

export interface TakeoffSummaryData {
  project_id?: number;
  drawing_id?: number;
  items: TakeoffSummaryItem[];
  grouped_by_job_cost_code: TakeoffSummaryGroup[];
  totals: {
    cost_code_count: number;
    item_count: number;
    total_quantity: number;
  };
  scale_info?: Record<string, any>;
}

export interface ReportPreviewPayload {
  report_type: string;
  reference_id: number;
  template_id: string;
  context: Record<string, any>;
  layout_config: Record<string, any>;
  preview_html: string;
}

export interface ReportContextSelection {
  referenceId: number;
  parameters: ReportGenerationParameters;
}

export interface ReportShareCreateRequest {
  template_id?: string;
  expires_in_days?: number | 'never';
  password?: string;
  parameters?: ReportGenerationParameters;
}

export interface ReportShareItem {
  id: number;
  report_type: string;
  reference_id: number;
  template_id?: string;
  token: string;
  share_url: string;
  parameters?: ReportGenerationParameters;
  expires_at?: string | null;
  is_password_protected: boolean;
  view_count: number;
  last_viewed_at?: string | null;
  created_at?: string | null;
}

export interface ReportKpiMetric {
  label: string;
  value: number | string;
  trend?: string;
  color?: string;
}

export interface ReportChartPoint {
  label: string;
  value: number;
  [key: string]: any;
}

export interface ReportsOverviewPayload {
  kpis: {
    project_count: number;
    project_value: number;
    avg_win_probability: number;
    co_variance: number;
    open_punch_items: number;
    critical_punch_items: number;
    ai_reviews: number;
    vendor_response_rate: number;
    lead_wins: number;
    lead_losses: number;
  };
}

export interface ReportsAiMetricsPayload {
  summary: {
    total_reviews: number;
    critical_major_pct: number;
    critical_major_count: number;
  };
  severity_counts: Record<string, number>;
  common_violations: Array<{ label: string; count: number }>;
  trade_breakdown: Array<{ trade: string; count: number }>;
  heatmap: Array<{ month: string; [key: string]: any }>;
}

export interface ReportsPunchStatsPayload {
  summary: {
    total: number;
    open: number;
    resolved: number;
    critical: number;
    avg_resolution_hours: number;
  };
  by_trade: Array<{ trade: string; count: number }>;
  by_severity: Array<{ severity: string; count: number }>;
}

export interface ReportsFinancialVariancePayload {
  summary: {
    count: number;
    total_original: number;
    total_revised: number;
    variance: number;
    approved_count: number;
    draft_count: number;
    submitted_count: number;
  };
}

export interface ReportsBidPerformancePayload {
  summary: {
    lead_count: number;
    wins: number;
    losses: number;
    win_rate: number;
    avg_win_probability: number;
    avg_prediction_error: number;
  };
  segments: {
    government: number;
    private: number;
  };
}

export interface ReportsVendorActivityPayload {
  summary: {
    sent: number;
    responded: number;
    response_rate: number;
    avg_quote_turnaround_hours: number;
  };
}

export interface ReportsPredictivePayload {
  overview: ReportsOverviewPayload;
  ai_metrics: ReportsAiMetricsPayload;
  punch_list: ReportsPunchStatsPayload;
  financial_variance: ReportsFinancialVariancePayload;
  bid_performance: ReportsBidPerformancePayload;
  vendor_activity: ReportsVendorActivityPayload;
  narrative: string;
}
