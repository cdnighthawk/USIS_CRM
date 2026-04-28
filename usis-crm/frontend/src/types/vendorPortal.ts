export type VendorPortalItemKind = 'lead' | 'bid' | 'change_order' | 'rfp' | 'document' | 'message';

export type VendorPortalUrgency = 'low' | 'medium' | 'high' | 'critical';

export interface VendorPortalCompany {
  id: number;
  company_name: string;
  company_type?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  notes?: string | null;
  portal_access_enabled?: boolean;
  portal_token?: string | null;
  portal_invited_at?: string | null;
  portal_last_accessed_at?: string | null;
}

export interface VendorPortalOpportunity {
  id: string;
  kind: VendorPortalItemKind;
  title: string;
  status: string;
  due_date?: string | null;
  urgency?: VendorPortalUrgency;
  source_label?: string | null;
  description?: string | null;
  amount?: number | null;
  quote_total?: number | null;
  rfp_vendor_id?: number | null;
  rfp_id?: number | null;
  attachment_count?: number | null;
  last_activity_at?: string | null;
}

export interface VendorPortalDocument {
  id: number;
  project_id?: number | null;
  original_filename: string;
  file_path?: string | null;
  file_size?: number | null;
  content_type?: string | null;
  category?: string | null;
  description?: string | null;
  version?: number | null;
  uploaded_at?: string | null;
  metadata?: Record<string, any>;
  linked_entity_type?: string | null;
  linked_entity_id?: number | null;
}

export interface VendorPortalMessage {
  id: number;
  message_type: string;
  subject?: string | null;
  message: string;
  status: string;
  attachments?: Array<Record<string, any>>;
  response_message?: string | null;
  created_at?: string | null;
  responded_at?: string | null;
  rfp_id?: number | null;
  rfp_vendor_id?: number | null;
}

export interface VendorPortalLineItem {
  id: number;
  description: string;
  quantity: number;
  specifications?: string | null;
  sort_order?: number | null;
}

export interface VendorPortalQuoteRow {
  rfp_line_item_id: number;
  unit_price: number;
  total_price: number;
  lead_time: string;
  notes: string;
}

export interface VendorPortalQuotePayload {
  notes?: string;
  lead_time?: string;
  items: VendorPortalQuoteRow[];
}

export interface VendorPortalRfpDetail {
  rfp_vendor_id: number;
  rfp_id: number;
  vendor_company_id?: number | null;
  vendor_status: string;
  vendor_token?: string | null;
  contact_email?: string | null;
  title: string;
  description?: string | null;
  due_date?: string | null;
  rfp_status: string;
  is_expired?: boolean;
  line_items: VendorPortalLineItem[];
  existing_quote?: {
    id?: number;
    total_price?: number;
    lead_time?: string | null;
    notes?: string | null;
    attachment_url?: string | null;
    submitted_at?: string | null;
    items?: Array<Partial<VendorPortalQuoteRow>>;
  } | null;
}

export interface VendorPortalDashboardPayload {
  company: VendorPortalCompany;
  portal_url: string;
  rfps: VendorPortalOpportunity[];
  documents: VendorPortalDocument[];
  messages: VendorPortalMessage[];
  items?: VendorPortalOpportunity[];
}

export interface VendorPortalRouteParams {
  token: string;
}

export interface VendorPortalTokenState {
  token: string;
  companyName?: string | null;
  portalUrl?: string | null;
}
