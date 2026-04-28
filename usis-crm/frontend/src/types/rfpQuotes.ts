export interface ProjectSpecVendor {
  id: number;
  contact_id: number;
  contact_name: string;
  contact_email?: string;
  job_title?: string;
  is_employee: boolean;
  company_id?: number;
  company_name?: string;
  status: 'approved' | 'preferred' | 'disqualified';
  notes?: string;
  approved_at?: string;
  created_by?: number;
}

export interface ProjectSpecVendorGroup {
  project_job_cost_code_id: number;
  job_cost_code: {
    code: string;
    title?: string;
    level?: number;
  };
  vendors: ProjectSpecVendor[];
}

export interface RFPVendorQuoteItem {
  id: number;
  rfp_line_item_id: number;
  line_item_description: string;
  line_item_quantity: number;
  line_item_specifications?: string;
  line_item_sort_order: number;
  contact_id: number;
  contact_name: string;
  contact_email?: string;
  vendor_company_id?: number;
  vendor_company_name?: string;
  unit_price: number;
  quantity: number;
  total_price: number;
  lead_time_days?: number;
  notes?: string;
  is_no_bid: boolean;
  received_at?: string;
}

export interface QuoteComparisonLineQuote {
  vendor_id: number;
  vendor_name: string;
  contact_id?: number;
  contact_name?: string;
  unit_price: number;
  quantity: number;
  total_price: number;
  lead_time_days?: number;
  notes?: string;
  is_no_bid?: boolean;
  received_at?: string;
  status?: string;
}

export interface QuoteComparisonLineItem {
  line_item_id: number;
  description: string;
  quantity: number;
  specifications?: string;
  lowest_total_price?: number | null;
  highest_total_price?: number | null;
  quotes: QuoteComparisonLineQuote[];
}

export interface QuoteComparisonVendorSummary {
  vendor_id: number;
  vendor_name: string;
  total_price: number;
  quote_count: number;
  no_bid_count: number;
  status?: string;
}

export interface QuoteComparisonStats {
  quotes_received: number;
  vendors_quoted: number;
  average_total: number;
  min_total: number;
  max_total: number;
}

export interface QuoteComparisonData {
  rfp: any;
  summary: QuoteComparisonVendorSummary[];
  line_items: QuoteComparisonLineItem[];
  statistics?: QuoteComparisonStats;
}
