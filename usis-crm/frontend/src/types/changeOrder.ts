export type ChangeOrderStatus = 'draft' | 'submitted' | 'approved';

export interface ChangeOrderLineItem {
  id?: number;
  itemNumber?: string | null;
  description?: string | null;
  quantity?: number;
  uom?: string | null;
  unitPrice?: number;
  extendedAmount?: number;
  jobCostCodeId?: number | null;
  resourceType?: string | null;
  taxCode?: string | null;
  orderIndex?: number;
  notes?: string | null;
  [key: string]: any;
}

export interface ChangeOrder {
  id: number;
  projectId?: number | null;
  leadBidId?: number | null;
  coNumber: string;
  coOrderNumber?: number;
  title?: string | null;
  description?: string | null;
  status: ChangeOrderStatus;
  statusDate?: string | null;
  dateIssued?: string | null;
  cprReference?: string | null;
  sourceEstimateId?: number | null;
  originalAmount?: number;
  approvedAmount?: number;
  revisedAmount?: number;
  aiTriggerId?: number | null;
  overheadPercent?: number;
  profitPercent?: number;
  netChange?: number;
  reason?: Record<string, any>;
  lineItemChanges?: ChangeOrderLineItem[];
  scopeOfWork?: string | null;
  notes?: string | null;
  attachments?: Array<Record<string, any>>;
  items?: ChangeOrderLineItem[];
  createdBy?: number | null;
  updatedBy?: number | null;
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface ChangeOrderFormPayload {
  projectId?: number;
  leadBidId?: number | null;
  coNumber?: string;
  coOrderNumber?: number;
  title?: string;
  description?: string;
  status?: ChangeOrderStatus | 'draft' | 'submitted' | 'approved' | 'pending' | 'rejected';
  originalAmount?: number;
  revisedAmount?: number;
  approvedAmount?: number;
  aiTriggerId?: number | null;
  reason?: Record<string, any>;
  lineItemChanges?: ChangeOrderLineItem[];
  items?: ChangeOrderLineItem[];
  scopeOfWork?: string;
  notes?: string;
  attachments?: Array<Record<string, any>>;
  dateIssued?: string | null;
  sourceEstimateId?: number | null;
}

export interface ChangeOrderListResponse {
  success: boolean;
  data: ChangeOrder[];
  count?: number;
  total?: number;
}
