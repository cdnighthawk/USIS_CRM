import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Chip,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  FormControlLabel,
  FormGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import { Add, Clear, Delete, Edit, ExpandLess, ExpandMore, PictureAsPdf, Save } from '@mui/icons-material';
import * as XLSX from 'xlsx';
import api, { aiAgentApi, reportsApi, rfpsApi } from '../services/api';
import HighPerformancePdfViewer from './HighPerformancePdfViewer';
import PlanSwiftImportModal from './PlanSwiftImportModal';
import { useAuth } from '../hooks/useAuth';

interface JobCostCodeOption {
  id: number;
  code: string;
  title: string;
}

interface EstimateItem {
  id?: number;
  item_number?: string;
  description?: string;
  resource_type?: 'material' | 'labor' | 'equipment' | 'subcontractor' | 'other';
  planswift_type?: string;
  drawing_label?: string;
  planswift_location?: string;
  source_item?: string;
  product_number?: string;
  division?: string;
  labor_per?: number;
  labor_calc?: string;
  quantity: number;
  hours?: number;
  uom?: string;
  unit_cost: number;
  extended_cost?: number;
  markup_percent?: number;
  unit_sell?: number;
  extended_sell?: number;
  job_cost_code_id?: number | null;
  job_cost_code?: string;
  job_cost_code_title?: string;
  notes?: string;
  order_index?: number;
  created_at?: string;
  updated_at?: string;
  created_by_email?: string;
  updated_by_email?: string;
}

interface EstimateRecord {
  id?: number;
  project_id?: number;
  estimate_number?: string;
  revision_number: number;
  title: string;
  estimated_value: number;
  due_date?: string;
  submission_state: 'DRAFT' | 'IN_PROGRESS' | 'SUBMITTED' | 'APPROVED' | 'REJECTED';
  outcome_state: 'PENDING' | 'WON' | 'LOST';
  submission_date?: string;
  estimator?: string;
  estimate_date?: string;
  overall_markup_percent: number;
  material_markup_percent: number;
  labor_markup_percent: number;
  subcontractor_markup_percent: number;
  equipment_markup_percent: number;
  other_markup_percent: number;
  contingency_percent: number;
  overhead_percent: number;
  profit_percent: number;
  tax_rate_percent: number;
  tax_area_name?: string;
  tax_apply_material: number;
  tax_apply_labor: number;
  tax_apply_subcontractor: number;
  tax_apply_equipment: number;
  tax_apply_other: number;
  total_with_markup?: number;
  scope_of_work?: string;
  exclusions?: string;
  assumptions?: string;
  notes?: string;
  attachments?: string[];
  approved_at?: string;
  approved_by?: number;
  rejected_at?: string;
  rejected_by?: number;
  approval_notes?: string;
  approval_category?: string;
  install_location?: string;
  install_year?: number;
  items: EstimateItem[];
  revisions?: EstimateRevision[];
}

interface EstimateRevision {
  id: number;
  revision_number: number;
  import_source: string;
  imported_rows: number;
  imported_by?: string;
  notes?: string;
  created_at?: string;
}

interface ProjectTakeoffItem {
  id: number;
  drawing_id: number;
  drawing_sheet_number?: string;
  drawing_title?: string;
  estimate_id?: number | null;
  estimate_label?: string | null;
  type?: string;
  quantity: number;
  unit?: string;
  description?: string;
  page_number?: number;
  specifications?: string;
  specifications_label?: string;
  job_cost_code_id?: number | null;
  geometry?: Record<string, any>;
  color?: string;
  notes?: string;
  material_item_code?: string | null;
}

interface ProjectEstimateItem {
  estimate_id: number;
  estimate_label: string;
  item_number?: string;
  description?: string;
  quantity: number;
  uom?: string;
  resource_type?: string;
  source_item?: string;
  division?: string;
  drawing_label?: string;
  planswift_location?: string;
  product_number?: string;
  notes?: string;
}

interface ProjectEstimateOption {
  id: number;
  label: string;
}

interface AIDetectedBidItem {
  item?: string;
  description?: string;
  manufacturer?: string;
  model?: string;
  quantity?: string | number;
  unit?: string;
  spec_section?: string;
  revision?: string;
  notes?: string;
}

interface EstimateTabProps {
  projectId: number;
  jobCostCodes?: JobCostCodeOption[];
  onDataChanged?: () => Promise<void> | void;
  onConvertedToChangeOrder?: (changeOrderId: number) => void;
  standaloneJobItems?: boolean;
}

const parseNumber = (value: any): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const formatDateTime = (value?: string): string => {
  if (!value) return '-';
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
};

type ResourceCalcKey = 'material' | 'labor' | 'equipment' | 'subcontractor' | 'other';
type ResourceCalcDraft = Record<ResourceCalcKey, { conversion: number; unitCost: number }>;

const emptyResourceCalcDraft = (): ResourceCalcDraft => ({
  material: { conversion: 0, unitCost: 0 },
  labor: { conversion: 0, unitCost: 0 },
  equipment: { conversion: 0, unitCost: 0 },
  subcontractor: { conversion: 0, unitCost: 0 },
  other: { conversion: 0, unitCost: 0 },
});

const buildResourceCalcDraft = (items: EstimateItem[]): ResourceCalcDraft => {
  const sums: Record<ResourceCalcKey, { qty: number; cost: number; hours: number }> = {
    material: { qty: 0, cost: 0, hours: 0 },
    labor: { qty: 0, cost: 0, hours: 0 },
    equipment: { qty: 0, cost: 0, hours: 0 },
    subcontractor: { qty: 0, cost: 0, hours: 0 },
    other: { qty: 0, cost: 0, hours: 0 },
  };

  items.forEach((item) => {
    const rt = (item.resource_type || 'other').toLowerCase();
    const key: ResourceCalcKey = rt === 'material' || rt === 'labor' || rt === 'equipment' || rt === 'subcontractor' ? rt : 'other';
    const qty = parseNumber(item.quantity);
    const cost = parseNumber(item.extended_cost ?? qty * parseNumber(item.unit_cost));
    sums[key].qty += qty;
    sums[key].cost += cost;
    if (key === 'labor' || key === 'equipment') sums[key].hours += parseNumber(item.hours);
  });

  const draft = emptyResourceCalcDraft();
  (Object.keys(sums) as ResourceCalcKey[]).forEach((key) => {
    const row = sums[key];
    draft[key] = {
      conversion: row.qty > 0 ? ((key === 'labor' || key === 'equipment') ? row.hours / row.qty : 1) : 0,
      unitCost: row.qty > 0 ? row.cost / row.qty : 0,
    };
  });

  return draft;
};

const summarizeEstimateItems = (items: EstimateItem[]) => {
  const base: Record<string, { cost: number; sell: number; hours: number; qty: number }> = {
    material: { cost: 0, sell: 0, hours: 0, qty: 0 },
    labor: { cost: 0, sell: 0, hours: 0, qty: 0 },
    equipment: { cost: 0, sell: 0, hours: 0, qty: 0 },
    subcontractor: { cost: 0, sell: 0, hours: 0, qty: 0 },
    other: { cost: 0, sell: 0, hours: 0, qty: 0 },
  };

  items.forEach((item) => {
    const key = (item.resource_type || 'other').toLowerCase();
    const safeKey = base[key] ? key : 'other';
    const qty = parseNumber(item.quantity);
    const cost = parseNumber(item.extended_cost ?? parseNumber(item.quantity) * parseNumber(item.unit_cost));
    const sell = parseNumber(item.extended_sell ?? parseNumber(item.quantity) * parseNumber(item.unit_sell));
    base[safeKey].qty += qty;
    base[safeKey].cost += cost;
    base[safeKey].sell += sell;
    if (safeKey === 'labor' || safeKey === 'equipment') {
      base[safeKey].hours += parseNumber(item.hours);
    }
  });

  const grandCost = Object.values(base).reduce((s, v) => s + v.cost, 0);
  const grandSell = Object.values(base).reduce((s, v) => s + v.sell, 0);
  const totalHours = base.labor.hours + base.equipment.hours;
  const margin = grandSell > 0 ? ((grandSell - grandCost) / grandSell) * 100 : 0;

  return { byType: base, grandCost, grandSell, totalHours, margin };
};

const RESOURCE_TYPE_OPTIONS = [
  { value: 'material', label: 'Material (M)' },
  { value: 'labor', label: 'Labor (L)' },
  { value: 'equipment', label: 'Equipment (E)' },
  { value: 'subcontractor', label: 'Subcontractor (S)' },
  { value: 'other', label: 'Other (O)' },
];

const TAKEOFF_TYPE_OPTIONS = ['count', 'linear', 'area', 'volume'];

const emptyEstimate = (): EstimateRecord => ({
  estimate_number: '',
  revision_number: 1,
  title: 'Estimate',
  estimated_value: 0,
  estimate_date: new Date().toISOString().slice(0, 10),
  due_date: new Date().toISOString().slice(0, 10),
  submission_state: 'DRAFT',
  outcome_state: 'PENDING',
  submission_date: '',
  estimator: '',
  overall_markup_percent: 0,
  material_markup_percent: 0,
  labor_markup_percent: 0,
  subcontractor_markup_percent: 0,
  equipment_markup_percent: 0,
  other_markup_percent: 0,
  contingency_percent: 0,
  overhead_percent: 0,
  profit_percent: 0,
  tax_rate_percent: 0,
  tax_area_name: '',
  tax_apply_material: 1,
  tax_apply_labor: 0,
  tax_apply_subcontractor: 0,
  tax_apply_equipment: 0,
  tax_apply_other: 0,
  total_with_markup: 0,
  scope_of_work: '',
  exclusions: '',
  assumptions: '',
  notes: '',
  attachments: [],
  approval_category: 'STANDARD',
  install_location: '',
  install_year: new Date().getFullYear(),
  items: [],
  revisions: [],
});

const ESTIMATE_MARKUP_FIELDS: Array<keyof EstimateRecord> = [
  'overall_markup_percent',
  'material_markup_percent',
  'labor_markup_percent',
  'subcontractor_markup_percent',
  'equipment_markup_percent',
  'other_markup_percent',
  'contingency_percent',
  'overhead_percent',
  'profit_percent',
  'tax_rate_percent',
  'tax_apply_material',
  'tax_apply_labor',
  'tax_apply_subcontractor',
  'tax_apply_equipment',
  'tax_apply_other',
];

const EstimateTab: React.FC<EstimateTabProps> = ({ projectId, jobCostCodes = [], onDataChanged, onConvertedToChangeOrder, standaloneJobItems = false }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const [rows, setRows] = useState<EstimateRecord[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<EstimateRecord>(emptyEstimate());
  const [stateFilter, setStateFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exportingQuotePdf, setExportingQuotePdf] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approvalNotes, setApprovalNotes] = useState('');
  const [detailSubTab, setDetailSubTab] = useState(0);
  const [importOpen, setImportOpen] = useState(false);

  // markup defaults fetched from /estimates/markup-defaults (set in Tools/Markups page)
  const [markupDefaults, setMarkupDefaults] = useState<Partial<EstimateRecord>>({});
  useEffect(() => {
    api.get('/estimates/markup-defaults')
      .then((res) => { if (res?.data) setMarkupDefaults(res.data); })
      .catch(() => { /* silently ignore — estimates still work without defaults */ });
  }, []);
  useEffect(() => {
    if (!Object.keys(markupDefaults).length || selectedId) return;
    setForm((prev) => {
      const hasConfiguredMarkup = ESTIMATE_MARKUP_FIELDS.some((field) => parseNumber(prev[field]) !== 0);
      if (hasConfiguredMarkup) return prev;
      return { ...prev, ...markupDefaults };
    });
  }, [markupDefaults, selectedId]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [itemEditorOpen, setItemEditorOpen] = useState(false);
  const [itemEditorIndex, setItemEditorIndex] = useState<number | null>(null);
  const [itemDraft, setItemDraft] = useState<EstimateItem | null>(null);
  const [selectedEstimateItemIndexes, setSelectedEstimateItemIndexes] = useState<number[]>([]);
  const [jobItemsLoading, setJobItemsLoading] = useState(false);
  const [jobItemsLoaded, setJobItemsLoaded] = useState(false);
  const [jobItemsError, setJobItemsError] = useState<string | null>(null);
  const [jobItemsQuery, setJobItemsQuery] = useState('');
  const [finishCsvImporting, setFinishCsvImporting] = useState(false);
  const [finishCsvDialogOpen, setFinishCsvDialogOpen] = useState(false);
  const [finishCsvFile, setFinishCsvFile] = useState<File | null>(null);
  const [jobTakeoffItems, setJobTakeoffItems] = useState<ProjectTakeoffItem[]>([]);
  const [jobEstimateItems, setJobEstimateItems] = useState<ProjectEstimateItem[]>([]);
  const [jobEstimateOptions, setJobEstimateOptions] = useState<ProjectEstimateOption[]>([]);
  const [selectedJobEstimateItemKeys, setSelectedJobEstimateItemKeys] = useState<string[]>([]);
  const [selectedJobTakeoffItemIds, setSelectedJobTakeoffItemIds] = useState<number[]>([]);
  const [bulkTakeoffEstimateId, setBulkTakeoffEstimateId] = useState<string>('');
  const [bulkActionLoading, setBulkActionLoading] = useState(false);
  const [collapsedTakeoffEstimateKeys, setCollapsedTakeoffEstimateKeys] = useState<string[]>([]);
  const [collapsedTakeoffTypeKeys, setCollapsedTakeoffTypeKeys] = useState<string[]>([]);
  const [collapsedTakeoffLabelKeys, setCollapsedTakeoffLabelKeys] = useState<string[]>([]);
  const [takeoffAdjustDialogOpen, setTakeoffAdjustDialogOpen] = useState(false);
  const [takeoffAdjustTargets, setTakeoffAdjustTargets] = useState<number[]>([]);
  const [takeoffAdjustDraft, setTakeoffAdjustDraft] = useState<{
    estimate_id: string;
    type: string;
    quantity: string;
    unit: string;
    description: string;
    page_number: string;
    notes: string;
    job_cost_code_id: string;
    material_item_code: string;
  }>({
    estimate_id: '',
    type: '',
    quantity: '',
    unit: '',
    description: '',
    page_number: '',
    notes: '',
    job_cost_code_id: '',
    material_item_code: '',
  });
  const [drawingViewerOpen, setDrawingViewerOpen] = useState(false);
  const [viewerDrawingId, setViewerDrawingId] = useState<number | null>(null);
  const [viewerTakeoffId, setViewerTakeoffId] = useState<number | null>(null);
  const [viewerTakeoffPage, setViewerTakeoffPage] = useState<number | null>(null);
  const [aiDetectedItems, setAiDetectedItems] = useState<AIDetectedBidItem[]>([]);
  const [aiScanLoading, setAiScanLoading] = useState(false);
  const [resourceCalcDraft, setResourceCalcDraft] = useState<ResourceCalcDraft>(emptyResourceCalcDraft());
  const [projectLaborRate, setProjectLaborRate] = useState<number>(0);
  const [wageRateDetail, setWageRateDetail] = useState<Record<string, any> | null>(null);
  const [customLaborRate, setCustomLaborRate] = useState<string>('');
  const [isCustomRate, setIsCustomRate] = useState(false);
  const [editingRate, setEditingRate] = useState(false);
  const effectiveLaborRate = isCustomRate && customLaborRate ? parseNumber(customLaborRate) : projectLaborRate;
  const [projectInfo, setProjectInfo] = useState<Record<string, any> | null>(null);
  const [projectInfoLoading, setProjectInfoLoading] = useState(false);

  const loadProjectInfo = async () => {
    try {
      setProjectInfoLoading(true);
      const res = await api.get(`/projects/${projectId}`);
      const data = (res?.data?.data || res?.data || null) as Record<string, any> | null;
      setProjectInfo(data);
    } catch {
      setProjectInfo(null);
    } finally {
      setProjectInfoLoading(false);
    }
  };

  const estimateLabel = (estimateId: number, estimateNumber?: string | null, estimateTitle?: string | null): string => {
    const numberPart = (estimateNumber || '').trim() || String(estimateId);
    const titlePart = (estimateTitle || '').trim();
    return titlePart ? `${numberPart} — ${titlePart}` : numberPart;
  };

  const loadProjectItems = async () => {
    try {
      setJobItemsLoading(true);
      setJobItemsError(null);

      const [takeoffRes, estimateListRes] = await Promise.all([
        rfpsApi.listProjectTakeoffs(projectId),
        api.get(`/estimates/project/${projectId}`),
      ]);

      const rawTakeoffPayload = takeoffRes as any;
      const takeoffRows: ProjectTakeoffItem[] = Array.isArray(rawTakeoffPayload?.data?.data)
        ? rawTakeoffPayload.data.data
        : Array.isArray(rawTakeoffPayload?.data)
          ? rawTakeoffPayload.data
          : Array.isArray(rawTakeoffPayload?.items)
            ? rawTakeoffPayload.items
            : Array.isArray(rawTakeoffPayload)
              ? rawTakeoffPayload
              : [];
      setJobTakeoffItems(takeoffRows);
      setSelectedJobTakeoffItemIds([]);

      const estimates: EstimateRecord[] = Array.isArray(estimateListRes?.data)
        ? estimateListRes.data
        : [];
      setJobEstimateOptions(
        estimates
          .filter((x) => !!x.id)
          .map((row) => ({
            id: Number(row.id),
            label: estimateLabel(Number(row.id), row.estimate_number, row.title),
          }))
          .sort((a, b) => a.label.localeCompare(b.label))
      );

      const details = await Promise.all(
        estimates
          .filter((x) => !!x.id)
          .map(async (row) => {
            try {
              const detailRes = await api.get(`/estimates/${row.id}/detail`);
              const detail = detailRes?.data as EstimateRecord;
              return {
                estimate_id: Number(row.id),
                estimate_label: estimateLabel(Number(row.id), detail?.estimate_number ?? row.estimate_number, detail?.title ?? row.title),
                items: Array.isArray(detail?.items) ? detail.items : [],
              };
            } catch {
              return {
                estimate_id: Number(row.id),
                estimate_label: estimateLabel(Number(row.id), row.estimate_number, row.title),
                items: [] as EstimateItem[],
              };
            }
          })
      );

      const flattenedEstimateItems: ProjectEstimateItem[] = [];
      details.forEach((entry) => {
        entry.items.forEach((item) => {
          flattenedEstimateItems.push({
            estimate_id: entry.estimate_id,
            estimate_label: entry.estimate_label,
            item_number: item.item_number,
            description: item.description,
            quantity: parseNumber(item.quantity),
            uom: item.uom,
            resource_type: item.resource_type,
            source_item: item.source_item,
            division: item.division || item.job_cost_code,
            drawing_label: item.drawing_label,
            planswift_location: item.planswift_location,
            product_number: item.product_number,
            notes: item.notes,
          });
        });
      });

      setJobEstimateItems(flattenedEstimateItems);
      setSelectedJobEstimateItemKeys([]);
      setJobItemsLoaded(true);
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.message || e?.response?.data?.error || e?.message || 'Failed to load project items.');
      setJobTakeoffItems([]);
      setJobEstimateItems([]);
      setJobEstimateOptions([]);
      setJobItemsLoaded(false);
    } finally {
      setJobItemsLoading(false);
    }
  };

  const bulkDeleteSelectedTakeoffs = async () => {
    if (selectedJobTakeoffItemIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedJobTakeoffItemIds.length} selected takeoff item(s)?`)) return;
    try {
      setBulkActionLoading(true);
      setJobItemsError(null);
      const selectedItems = jobTakeoffItems.filter((item) => selectedJobTakeoffItemIds.includes(item.id));
      const idsByDrawing = new Map<number, number[]>();

      selectedItems.forEach((item) => {
        const drawingId = Number(item.drawing_id || 0);
        if (!drawingId) return;
        const existing = idsByDrawing.get(drawingId) || [];
        existing.push(item.id);
        idsByDrawing.set(drawingId, existing);
      });

      if (idsByDrawing.size === 0) {
        throw new Error('No valid takeoff items were selected for deletion');
      }

      for (const [drawingId, ids] of idsByDrawing.entries()) {
        const res = await api.post(`/drawings/${drawingId}/takeoffs/bulk-delete`, { ids });
        if (!res?.success) {
          throw new Error(res?.message || 'Failed to delete selected takeoff items');
        }
      }
      setSelectedJobTakeoffItemIds([]);
      await loadProjectItems();
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.message || e?.response?.data?.error || e?.message || 'Failed to delete selected takeoff items');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const bulkMoveSelectedTakeoffs = async () => {
    if (selectedJobTakeoffItemIds.length === 0) return;
    if (!bulkTakeoffEstimateId) {
      setJobItemsError('Select an estimate before changing the selected takeoff items.');
      return;
    }
    try {
      setBulkActionLoading(true);
      setJobItemsError(null);
      const res = await api.post(`/drawings/${projectId}/takeoffs/bulk-update`, {
        ids: selectedJobTakeoffItemIds,
        estimate_id: Number(bulkTakeoffEstimateId),
      });
      if (!res?.success) {
        throw new Error(res?.message || 'Failed to update selected takeoff items');
      }
      setSelectedJobTakeoffItemIds([]);
      await loadProjectItems();
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.message || e?.response?.data?.error || e?.message || 'Failed to update selected takeoff items');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const getCommonTakeoffValue = (items: ProjectTakeoffItem[], selector: (item: ProjectTakeoffItem) => any): string => {
    if (items.length === 0) return '';
    const first = selector(items[0]);
    const same = items.every((item) => String(selector(item) ?? '') === String(first ?? ''));
    return same ? String(first ?? '') : '';
  };

  const openTakeoffAdjustDialog = (items: ProjectTakeoffItem[]) => {
    if (items.length === 0) return;
    setTakeoffAdjustTargets(items.map((item) => item.id));
    setTakeoffAdjustDraft({
      estimate_id: getCommonTakeoffValue(items, (item) => item.estimate_id ?? ''),
      type: getCommonTakeoffValue(items, (item) => item.type || ''),
      quantity: getCommonTakeoffValue(items, (item) => item.quantity ?? ''),
      unit: getCommonTakeoffValue(items, (item) => item.unit || ''),
      description: getCommonTakeoffValue(items, (item) => item.description || ''),
      page_number: getCommonTakeoffValue(items, (item) => item.page_number ?? ''),
      notes: getCommonTakeoffValue(items, (item) => item.notes || ''),
      job_cost_code_id: getCommonTakeoffValue(items, (item) => item.job_cost_code_id ?? ''),
      material_item_code: getCommonTakeoffValue(items, (item) => item.material_item_code || ''),
    });
    setTakeoffAdjustDialogOpen(true);
  };

  const closeTakeoffAdjustDialog = () => {
    setTakeoffAdjustDialogOpen(false);
    setTakeoffAdjustTargets([]);
    setTakeoffAdjustDraft({
      estimate_id: '',
      type: '',
      quantity: '',
      unit: '',
      description: '',
      page_number: '',
      notes: '',
      job_cost_code_id: '',
      material_item_code: '',
    });
  };

  const saveTakeoffAdjustments = async () => {
    if (takeoffAdjustTargets.length === 0) return;
    try {
      setBulkActionLoading(true);
      setJobItemsError(null);

      const updates = takeoffAdjustTargets
        .map((id) => jobTakeoffItems.find((item) => item.id === id))
        .filter(Boolean)
        .map((item) => {
          const nextEstimateId = takeoffAdjustDraft.estimate_id !== '' ? Number(takeoffAdjustDraft.estimate_id) : item!.estimate_id ?? null;
          const nextType = takeoffAdjustDraft.type.trim() || (item!.type || '');
          const nextQuantity = takeoffAdjustDraft.quantity !== '' ? parseNumber(takeoffAdjustDraft.quantity) : parseNumber(item!.quantity);
          const nextUnit = takeoffAdjustDraft.unit.trim() || (item!.unit || '');
          const nextDescription = takeoffAdjustDraft.description.trim() || (item!.description || '');
          const nextPageNumber = takeoffAdjustDraft.page_number !== '' ? Math.max(1, parseInt(takeoffAdjustDraft.page_number, 10) || 1) : (item!.page_number || 1);
          const nextNotes = takeoffAdjustDraft.notes.trim() || (item!.notes || '');
          const nextJobCostCodeId = takeoffAdjustDraft.job_cost_code_id !== '' ? Number(takeoffAdjustDraft.job_cost_code_id) : (item!.job_cost_code_id ?? null);
          const nextMaterialItemCode = takeoffAdjustDraft.material_item_code.trim() || (item!.material_item_code || null);

          return {
            id: item!.id,
            estimate_id: Number.isFinite(nextEstimateId as number) ? nextEstimateId : null,
            job_cost_code_id: Number.isFinite(nextJobCostCodeId as number) ? nextJobCostCodeId : null,
            type: nextType,
            quantity: nextQuantity,
            unit: nextUnit,
            description: nextDescription,
            geometry: item!.geometry || {},
            color: item!.color || '#3b82f6',
            notes: nextNotes,
            page_number: nextPageNumber,
            material_item_code: nextMaterialItemCode,
          };
        });

      const res = await api.post(`/drawings/${projectId}/takeoffs`, {
        items: updates,
        replace: false,
      });
      if (!res?.success) {
        throw new Error(res?.message || 'Failed to update selected takeoff items');
      }

      closeTakeoffAdjustDialog();
      setSelectedJobTakeoffItemIds([]);
      await loadProjectItems();
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.message || e?.response?.data?.error || e?.message || 'Failed to update selected takeoff items');
    } finally {
      setBulkActionLoading(false);
    }
  };

  const runAIDrawingItemScan = async () => {
    try {
      setAiScanLoading(true);
      setJobItemsError(null);
      const sessionId = `estimate-items-${projectId}-${Date.now()}`;
      const res = await aiAgentApi.run({
        message: 'Extract bid items for this project and include drawing images for analysis. Return finishes and bathroom/toilet accessories items.',
        session_id: sessionId,
        project_id: projectId,
      });

      const payload = (res?.data || {}) as any;
      const toolEvents = Array.isArray(payload?.tool_events) ? payload.tool_events : [];
      let extracted: AIDetectedBidItem[] = [];

      for (let i = toolEvents.length - 1; i >= 0; i--) {
        const ev = toolEvents[i] || {};
        const result = ev?.result || {};
        const root = result?.data || result;
        const nested = root?.data || {};
        const items = Array.isArray(nested?.items)
          ? nested.items
          : Array.isArray(root?.items)
            ? root.items
            : [];
        if (items.length > 0) {
          extracted = items;
          break;
        }
      }

      setAiDetectedItems(extracted);
      setMessage(extracted.length > 0 ? `AI drawing scan found ${extracted.length} item${extracted.length === 1 ? '' : 's'}.` : 'AI drawing scan completed with no detected items.');
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.message || e?.response?.data?.error || e?.message || 'Failed to run AI drawing scan.');
    } finally {
      setAiScanLoading(false);
    }
  };

  const csvCell = (row: Record<string, any>, keys: string[]): string => {
    for (const key of keys) {
      const value = row[key];
      if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
    }
    return '';
  };

  const parseFinishScheduleCsv = (csvText: string): Array<Record<string, any>> => {
    const workbook = XLSX.read(csvText, { type: 'string' });
    const firstSheetName = workbook.SheetNames[0];
    if (!firstSheetName) return [];
    const sheet = workbook.Sheets[firstSheetName];
    const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: '' });

    return rows.map((rawRow, idx) => {
      const row = Object.fromEntries(
        Object.entries(rawRow || {}).map(([key, value]) => [String(key).trim().toLowerCase(), typeof value === 'string' ? value.trim() : value])
      ) as Record<string, any>;

      const room = csvCell(row, ['room', 'room name', 'area', 'space', 'location']);
      const finish = csvCell(row, ['finish', 'finish schedule', 'material', 'material finish', 'wall finish', 'floor finish', 'ceiling finish']);
      const description = csvCell(row, ['description', 'item', 'item description', 'name', 'title'])
        || [room, finish, csvCell(row, ['notes'])].filter(Boolean).join(' - ')
        || `Finish Item ${idx + 1}`;

      const quantityText = csvCell(row, ['quantity', 'qty', 'count', 'units']);
      const unitCostText = csvCell(row, ['unit_cost', 'unit cost', 'cost', 'price', 'extended cost']);
      const markupText = csvCell(row, ['markup_percent', 'markup', 'margin']);
      const drawingLabel = csvCell(row, ['drawing_label', 'sheet', 'sheet number', 'sheet_id', 'sheet id']);
      const division = csvCell(row, ['division', 'spec section', 'spec_section', 'cost code', 'cost_code', 'csi']);
      const sourceItem = csvCell(row, ['source_item', 'item', 'line item', 'finish', 'description']) || `CSV Row ${idx + 1}`;
      const productNumber = csvCell(row, ['product_number', 'product no', 'model', 'manufacturer part number', 'part number']);

      return {
        item_number: csvCell(row, ['item_number', 'item no', 'line', 'line number']) || String(idx + 1),
        description,
        resource_type: 'material',
        planswift_type: 'Takeoff',
        planswift_name: room || finish || description,
        planswift_location: room || csvCell(row, ['location']),
        drawing_label: drawingLabel,
        source_item: `finish-schedule:${sourceItem}`,
        product_number: productNumber || sourceItem,
        division,
        quantity: quantityText ? Number(quantityText) || 1 : 1,
        hours: 0,
        uom: csvCell(row, ['uom', 'unit', 'units']) || 'EA',
        unit_cost: unitCostText ? Number(unitCostText) || 0 : 0,
        extended_cost: 0,
        markup_percent: markupText ? Number(markupText) || 0 : 0,
        unit_sell: 0,
        extended_sell: 0,
        job_cost_code_id: null,
        notes: csvCell(row, ['notes', 'remarks', 'comment', 'comments']) || '',
        labor_cost: 0,
        material_cost: 0,
        labor_per: null,
        labor_calc: '',
      };
    });
  };

  const importFinishScheduleCsv = async (file: File) => {
    setFinishCsvImporting(true);
    setJobItemsError(null);
    try {
      let targetEstimateId = selectedId;

      if (!targetEstimateId) {
        const payload = {
          ...form,
          title: (form.title || 'New Estimate').trim() || 'New Estimate',
          estimate_date: form.estimate_date || new Date().toISOString().slice(0, 10),
          due_date: form.due_date || new Date().toISOString().slice(0, 10),
          estimated_value: parseNumber(form.estimated_value),
          total_with_markup: parseNumber(totalWithMarkup),
          attachments: form.attachments || [],
          items: [],
        };
        payload.estimate_number = '';

        const created = await api.post(`/estimates/project/${projectId}`, payload);
        const createdEstimate = created?.data as EstimateRecord | undefined;
        if (!createdEstimate?.id) {
          throw new Error('Failed to create draft estimate for finish CSV import.');
        }

        targetEstimateId = createdEstimate.id;
        setSelectedId(createdEstimate.id);
        const nextForm = {
          ...createdEstimate,
          attachments: Array.isArray(createdEstimate.attachments) ? createdEstimate.attachments : [],
          items: [],
          revisions: Array.isArray(createdEstimate.revisions) ? createdEstimate.revisions : [],
        } as EstimateRecord;
        nextForm.items = (createdEstimate.items || []).map((it, idx) => normalizeEstimateItem(nextForm, it, idx));
        setForm(nextForm);
      }

      const csvText = await file.text();
      const rows = parseFinishScheduleCsv(csvText);
      if (!rows.length) {
        throw new Error('CSV file has no data rows.');
      }

      const res = await api.post(`/estimates/${targetEstimateId}/planswift-import`, {
        rows,
        options: {
          pricing_mode: 'internal',
          sum_duplicates: true,
          replace_existing: false,
          imported_by: 'finish-schedule-csv',
          revision_notes: `Imported from ${file.name}`,
        },
      });

      const data = (res?.data || {}) as any;
      await loadOne(targetEstimateId, { skipAutoImport: true });
      await loadProjectItems();
      if (onDataChanged) await onDataChanged();
      setMessage(
        data?.data?.imported_rows != null
          ? `Imported ${data.data.imported_rows} finish schedule row${data.data.imported_rows === 1 ? '' : 's'} into Job Items.`
          : 'Imported finish schedule CSV into Job Items.'
      );
      setFinishCsvDialogOpen(false);
      setFinishCsvFile(null);
    } catch (e: any) {
      setJobItemsError(e?.response?.data?.error || e?.message || 'Failed to import finish schedule CSV.');
    } finally {
      setFinishCsvImporting(false);
    }
  };

  const inferResourceType = (value?: string): EstimateItem['resource_type'] => {
    const raw = String(value || '').trim().toLowerCase();
    if (!raw) return 'material';
    if (raw === 'count') return 'material';
    if (raw.startsWith('lab') || raw === 'l') return 'labor';
    if (raw.startsWith('mat') || raw === 'm') return 'material';
    if (raw.startsWith('eq') || raw === 'e') return 'equipment';
    if (raw.startsWith('sub') || raw === 's') return 'subcontractor';
    if (raw.startsWith('oth') || raw === 'o') return 'other';
    return 'material';
  };

  const getEstimateMarkupForType = (estimate: EstimateRecord, value?: string): number => {
    const resourceType = inferResourceType(value);
    const overall = parseNumber(estimate.overall_markup_percent);
    const typed =
      resourceType === 'material'
        ? parseNumber(estimate.material_markup_percent)
        : resourceType === 'labor'
          ? parseNumber(estimate.labor_markup_percent)
          : resourceType === 'subcontractor'
            ? parseNumber(estimate.subcontractor_markup_percent)
            : resourceType === 'equipment'
              ? parseNumber(estimate.equipment_markup_percent)
              : parseNumber(estimate.other_markup_percent);
    return typed !== 0 ? typed : overall;
  };

  const resolveItemMarkup = (estimate: EstimateRecord, item: EstimateItem): number => {
    // Keep item markup aligned with current estimate-level markup configuration.
    // This ensures "Adjust Takeoff Item" reflects changes made in Properties.
    return getEstimateMarkupForType(estimate, item.planswift_type || item.resource_type);
  };

  const normalizeEstimateItem = (estimate: EstimateRecord, item: EstimateItem, orderIndex: number): EstimateItem => {
    const quantity = parseNumber(item.quantity);
    const unitCost = parseNumber(item.unit_cost);
    const markup = resolveItemMarkup(estimate, item);
    const unitSell = unitCost * (1 + markup / 100);
    return {
      ...item,
      resource_type: inferResourceType(item.planswift_type || item.resource_type),
      extended_cost: quantity * unitCost,
      markup_percent: markup,
      unit_sell: unitSell,
      extended_sell: quantity * unitSell,
      order_index: orderIndex,
    };
  };

  // Map US state abbreviations to wage rate DB region names (must match wage_rates.region)
  const STATE_TO_REGION: Record<string, string> = {
    AK: 'Alaska', AZ: 'Arizona', CA: 'California', CO: 'Colorado',
    MT: 'Montana', NM: 'New Mexico', NV: 'Nevada',
    OR: 'Oregon', UT: 'Utah', WA: 'Washington', WY: 'Wyoming',
  };

  const extractZip = (value?: string): string => {
    const match = String(value || '').match(/\b(\d{5})(?:-\d{4})?\b/);
    return match ? match[1] : '';
  };

  const fetchWageRate = async (location: string, year: number): Promise<number> => {
    try {
      const zipFromLocation = extractZip(location) || extractZip(String(projectInfo?.location || ''));
      const state = String(projectInfo?.location_state || '').trim().toUpperCase();
      const res = await api.get('/estimates/wage-rates/applicable', {
        params: {
          location,
          zip: zipFromLocation || undefined,
          state: state || undefined,
          year,
          trade: 'Carpenter',
        },
      });
      const data = (res.data || {}) as Record<string, any>;
      const rate = parseNumber(data.total_billable_rate ?? data.subtotal_straight_ot ?? data.basic_hourly_rate ?? 0);
      if (rate > 0) setWageRateDetail(data);
      return rate;
    } catch {
      return 0;
    }
  };

  const lookupLaborRateByProjectLocation = async (): Promise<number> => {
    const location = String(form.install_location || '').trim();
    const year = Number(form.install_year) || new Date().getFullYear();
    if (!location) return 0;

    // 1. Try the install_location as typed
    const rate = await fetchWageRate(location, year);
    if (rate > 0) return rate;

    // 2. Try state abbreviation → region fallback from projectInfo
    const stateAbbrev = String(projectInfo?.location_state || '').trim().toUpperCase();
    if (stateAbbrev && STATE_TO_REGION[stateAbbrev]) {
      const rate2 = await fetchWageRate(STATE_TO_REGION[stateAbbrev], year);
      if (rate2 > 0) return rate2;
    }

    return 0;
  };

  const lookupMaterialPricing = async (item: EstimateItem): Promise<{ unitCost: number; laborPer: number }> => {
    const description = String(item.description || '').trim();
    const costCode = String(item.division || item.job_cost_code || '').trim();
    const productNumber = String(item.product_number || item.source_item || '').trim();
    if (!description && !costCode && !productNumber) return { unitCost: 0, laborPer: 0 };

    try {
      const res = await api.get('/estimates/material-pricing/applicable', {
        params: {
          description,
          cost_code: costCode,
          product_number: productNumber,
        },
      });
      const data = (res.data?.data || {}) as Record<string, any>;
      return {
        unitCost: parseNumber(data.unit_cost),
        laborPer: parseNumber(data.labor_per),
      };
    } catch {
      return { unitCost: 0, laborPer: 0 };
    }
  };

  const openItemEditor = (idx: number) => {
    const selected = normalizeEstimateItem(form, form.items[idx], idx);
    setItemEditorIndex(idx);
    setItemDraft(selected);
    setResourceCalcDraft(buildResourceCalcDraft(form.items));
    setItemEditorOpen(true);

    void (async () => {
      const laborRate = await lookupLaborRateByProjectLocation();
      if (laborRate <= 0) return;

      setResourceCalcDraft((prev) => ({
        ...prev,
        labor: {
          ...prev.labor,
          unitCost: laborRate,
        },
      }));

      setItemDraft((prev) => {
        if (!prev) return prev;
        const currentType = inferResourceType(prev.planswift_type || prev.resource_type);
        if (currentType !== 'labor') return prev;
        if (parseNumber(prev.unit_cost) > 0) return prev;
        return { ...prev, unit_cost: laborRate };
      });
    })();

    void (async () => {
      const material = await lookupMaterialPricing(selected);
      if (material.unitCost <= 0 && material.laborPer <= 0) return;

      setResourceCalcDraft((prev) => ({
        ...prev,
        material: {
          conversion: material.laborPer > 0 ? material.laborPer : prev.material.conversion,
          unitCost: material.unitCost > 0 ? material.unitCost : prev.material.unitCost,
        },
      }));

      setItemDraft((prev) => {
        if (!prev) return prev;
        const currentType = inferResourceType(prev.planswift_type || prev.resource_type);
        if (currentType !== 'material') return prev;

        const next = { ...prev };
        if (parseNumber(next.unit_cost) <= 0 && material.unitCost > 0) {
          next.unit_cost = material.unitCost;
        }
        if ((next.labor_per == null || parseNumber(next.labor_per) <= 0) && material.laborPer > 0) {
          next.labor_per = material.laborPer;
          const qtyLocal = parseNumber(next.quantity);
          if (qtyLocal > 0) {
            const h = Math.round(qtyLocal * material.laborPer * 100) / 100;
            next.hours = h;
            next.labor_calc = `${Math.round(qtyLocal * 10000) / 10000} x ${Math.round(material.laborPer * 10000) / 10000} = ${h}`;
          }
        }
        return next;
      });
    })();
  };

  const closeItemEditor = () => {
    setItemEditorOpen(false);
    setItemEditorIndex(null);
    setItemDraft(null);
    setResourceCalcDraft(emptyResourceCalcDraft());
  };

  const saveItemEditor = () => {
    if (itemEditorIndex === null || !itemDraft) return;
    const nextType = inferResourceType(itemDraft.planswift_type || itemDraft.resource_type);
    updateItem(itemEditorIndex, { ...itemDraft, resource_type: nextType });
    closeItemEditor();
  };

  const renderItemLink = (idx: number, value: any, fallback = '-') => (
    <Button
      size="small"
      variant="text"
      onClick={() => openItemEditor(idx)}
      sx={{ p: 0, minWidth: 0, textTransform: 'none', textDecoration: 'underline', justifyContent: 'flex-start' }}
    >
      {String(value ?? '').trim() || fallback}
    </Button>
  );

  const itemsSubtotal = useMemo(() => {
    return form.items.reduce((sum, item) => sum + parseNumber(item.quantity) * parseNumber(item.unit_cost), 0);
  }, [form.items]);

  const itemsSellSubtotal = useMemo(() => {
    return form.items.reduce((sum, item) => {
      const qty = parseNumber(item.quantity);
      const unitSell = parseNumber(item.unit_sell);
      return sum + qty * unitSell;
    }, 0);
  }, [form.items]);

  const taxAmount = useMemo(() => {
    const taxRate = parseNumber(form.tax_rate_percent);
    if (taxRate <= 0) return 0;
    const applies = (resourceType?: string) => {
      const rt = (resourceType || 'other').toLowerCase();
      if (rt === 'material') return parseNumber(form.tax_apply_material) > 0;
      if (rt === 'labor') return parseNumber(form.tax_apply_labor) > 0;
      if (rt === 'subcontractor') return parseNumber(form.tax_apply_subcontractor) > 0;
      if (rt === 'equipment') return parseNumber(form.tax_apply_equipment) > 0;
      return parseNumber(form.tax_apply_other) > 0;
    };
    const taxableSubtotal = form.items.reduce((sum, item) => {
      if (!applies(item.resource_type)) return sum;
      return sum + parseNumber(item.extended_sell ?? parseNumber(item.quantity) * parseNumber(item.unit_sell));
    }, 0);
    return taxableSubtotal * (taxRate / 100);
  }, [form.items, form.tax_rate_percent, form.tax_apply_material, form.tax_apply_labor, form.tax_apply_subcontractor, form.tax_apply_equipment, form.tax_apply_other]);

  const totalWithMarkup = useMemo(() => {
    const base = form.estimated_value || itemsSubtotal;
    const factor = 1 + parseNumber(form.contingency_percent) / 100 + parseNumber(form.overhead_percent) / 100 + parseNumber(form.profit_percent) / 100;
    const fromItems = itemsSellSubtotal > 0 ? itemsSellSubtotal : 0;
    return fromItems > 0 ? fromItems + taxAmount : base * factor;
  }, [form.estimated_value, form.contingency_percent, form.overhead_percent, form.profit_percent, itemsSubtotal, itemsSellSubtotal, taxAmount]);

  const resourceSummary = useMemo(() => {
    return summarizeEstimateItems(form.items);
  }, [form.items]);

  const fetchEstimates = async () => {
    try {
      setLoading(true);
      setError(null);
      const query = stateFilter === 'all' ? '' : `?submission_state=${stateFilter}`;
      const res = await api.get(`/estimates/project/${projectId}${query}`);
      setRows((res.data || []) as EstimateRecord[]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to load estimates.');
    } finally {
      setLoading(false);
    }
  };

  const loadOne = async (id: number, options?: { skipAutoImport?: boolean }) => {
    try {
      const res = await api.get(`/estimates/${id}/detail`);
      const data = res.data as EstimateRecord;
      const fallbackLocation = (projectInfo?.location_city || projectInfo?.location || '').trim();
      const fallbackYear = projectInfo?.expected_start_at
        ? new Date(projectInfo.expected_start_at).getFullYear()
        : new Date().getFullYear();
      setSelectedId(id);
      setDetailSubTab(2);
      setEditorOpen(true);
      const nextForm = {
        ...data,
        install_location: data.install_location || fallbackLocation,
        install_year: data.install_year || fallbackYear,
        attachments: Array.isArray(data.attachments) ? data.attachments : [],
        items: [],
        revisions: Array.isArray(data.revisions) ? data.revisions : [],
      } as EstimateRecord;
      nextForm.items = (data.items || []).map((it, idx) => normalizeEstimateItem(nextForm, it, idx));
      setForm(nextForm);
      setApprovalNotes(data.approval_notes || '');
      setMessage(null);
      setError(null);

      if (!options?.skipAutoImport) {
        try {
          const syncRes = await api.post(`/estimates/${id}/drawing-takeoffs-import`, {
            replace_existing: false,
            sync_existing: false,
          });
          const created = Number(syncRes?.data?.created || 0);
          if (created > 0) {
            await loadOne(id, { skipAutoImport: true });
            await fetchEstimates();
            if (onDataChanged) await onDataChanged();
            setMessage(`Auto-imported ${created} drawing takeoff ${created === 1 ? 'item' : 'items'} into this estimate.`);
          }
        } catch {
          // Keep estimate editor usable even if auto-import fails.
        }
      }
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to load estimate detail.');
    }
  };

  useEffect(() => {
    fetchEstimates();
  }, [projectId, stateFilter]);
  useEffect(() => {
    void loadProjectInfo();
  }, [projectId]);

  useEffect(() => {
    if (editorOpen && detailSubTab === 6) {
      void loadProjectInfo();
    }
  }, [editorOpen, detailSubTab]);

  useEffect(() => {
    if ((editorOpen && detailSubTab === 7 || standaloneJobItems) && !jobItemsLoaded && !jobItemsLoading) {
      void loadProjectItems();
    }
  }, [editorOpen, detailSubTab, jobItemsLoaded, jobItemsLoading, standaloneJobItems]);

  useEffect(() => {
    setJobItemsLoaded(false);
    setJobTakeoffItems([]);
    setJobEstimateItems([]);
    setAiDetectedItems([]);
    setSelectedJobTakeoffItemIds([]);
    setSelectedJobEstimateItemKeys([]);
    setJobItemsQuery('');
    setJobItemsError(null);
  }, [projectId]);

  useEffect(() => {
    let cancelled = false;
    setWageRateDetail(null);
    setIsCustomRate(false);
    setCustomLaborRate('');
    setEditingRate(false);
    void (async () => {
      const rate = await lookupLaborRateByProjectLocation();
      if (!cancelled) setProjectLaborRate(rate);
    })();
    return () => {
      cancelled = true;
    };
  }, [form.install_location, form.install_year]);

  const setField = (field: keyof EstimateRecord, value: any) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value } as EstimateRecord;
      if (
        field === 'overall_markup_percent' ||
        field === 'material_markup_percent' ||
        field === 'labor_markup_percent' ||
        field === 'subcontractor_markup_percent' ||
        field === 'equipment_markup_percent' ||
        field === 'other_markup_percent'
      ) {
        next.items = prev.items.map((item, idx) => normalizeEstimateItem(next, item, idx));
      }
      return next;
    });
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          item_number: `${prev.items.length + 1}`,
          description: '',
          resource_type: 'material',
          drawing_label: '',
          planswift_location: '',
          source_item: '',
          product_number: '',
          quantity: 0,
          hours: 0,
          uom: 'EA',
          unit_cost: 0,
          extended_cost: 0,
          markup_percent: prev.material_markup_percent || 0,
          unit_sell: 0,
          extended_sell: 0,
          job_cost_code_id: null,
          notes: '',
          order_index: prev.items.length,
        },
      ],
    }));
  };

  const updateItem = (idx: number, patch: Partial<EstimateItem>) => {
    setForm((prev) => {
      const items = [...prev.items];
      const next = { ...items[idx], ...patch };
      const qty = parseNumber(next.quantity);
      const unitCost = parseNumber(next.unit_cost);
      const effectiveResourceType = (next.resource_type || 'other').toLowerCase();
      const fallbackMarkup =
        effectiveResourceType === 'material'
          ? prev.material_markup_percent
          : effectiveResourceType === 'labor'
            ? prev.labor_markup_percent
            : effectiveResourceType === 'subcontractor'
              ? prev.subcontractor_markup_percent
              : effectiveResourceType === 'equipment'
                ? prev.equipment_markup_percent
                : effectiveResourceType === 'other'
                  ? prev.other_markup_percent
                  : prev.overall_markup_percent;
      // When resource_type changes but markup_percent isn't explicitly patched, pull from estimate defaults
      if ('resource_type' in patch && !('markup_percent' in patch)) {
        next.markup_percent = fallbackMarkup;
      }
      const markup = parseNumber(next.markup_percent ?? fallbackMarkup);
      next.extended_cost = qty * unitCost;
      next.unit_sell = unitCost * (1 + markup / 100);
      next.extended_sell = qty * parseNumber(next.unit_sell);
      items[idx] = next;
      return { ...prev, items };
    });
  };

  const moveItem = (idx: number, direction: -1 | 1) => {
    setForm((prev) => {
      const nextIndex = idx + direction;
      if (nextIndex < 0 || nextIndex >= prev.items.length) return prev;
      const items = [...prev.items];
      const [item] = items.splice(idx, 1);
      items.splice(nextIndex, 0, item);
      return { ...prev, items: items.map((it, i) => ({ ...it, order_index: i })) };
    });
  };

  const applyGlobalMarkupToAll = () => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        const qty = parseNumber(item.quantity);
        const unitCost = parseNumber(item.unit_cost);
        const markup = parseNumber(prev.overall_markup_percent);
        const unitSell = unitCost * (1 + markup / 100);
        return {
          ...item,
          markup_percent: markup,
          unit_sell: unitSell,
          extended_sell: qty * unitSell,
        };
      }),
    }));
  };

  const applyMarkupByType = (resourceType: string, percent: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if ((item.resource_type || '').toLowerCase() !== resourceType) return item;
        const qty = parseNumber(item.quantity);
        const unitCost = parseNumber(item.unit_cost);
        const unitSell = unitCost * (1 + percent / 100);
        return {
          ...item,
          markup_percent: percent,
          unit_sell: unitSell,
          extended_sell: qty * unitSell,
        };
      }),
    }));
  };

  const applyEstimateSpecificMarkups = () => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        const rt = (item.resource_type || 'other').toLowerCase();
        const markup =
          rt === 'material'
            ? parseNumber(prev.material_markup_percent)
            : rt === 'labor'
              ? parseNumber(prev.labor_markup_percent)
              : rt === 'subcontractor'
                ? parseNumber(prev.subcontractor_markup_percent)
                : rt === 'equipment'
                  ? parseNumber(prev.equipment_markup_percent)
                  : rt === 'other'
                    ? parseNumber(prev.other_markup_percent)
                    : parseNumber(prev.overall_markup_percent);
        const qty = parseNumber(item.quantity);
        const unitCost = parseNumber(item.unit_cost);
        const unitSell = unitCost * (1 + markup / 100);
        return {
          ...item,
          markup_percent: markup,
          unit_sell: unitSell,
          extended_sell: qty * unitSell,
        };
      }),
    }));
  };

  const removeItem = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, i) => i !== idx).map((it, i) => ({ ...it, order_index: i })),
    }));
    setSelectedEstimateItemIndexes((prev) => prev.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i)));
  };

  const bulkDeleteSelectedEstimateItems = () => {
    if (selectedEstimateItemIndexes.length === 0) return;
    setForm((prev) => ({
      ...prev,
      items: prev.items
        .filter((_, idx) => !selectedEstimateItemIndexes.includes(idx))
        .map((item, idx) => ({ ...item, order_index: idx })),
    }));
    setSelectedEstimateItemIndexes([]);
  };

  const resetForm = () => {
    setSelectedId(null);
    setDetailSubTab(2);
    setEditorOpen(true);
    setSelectedEstimateItemIndexes([]);
    const inferredLocation = (projectInfo?.location_city || projectInfo?.location || '').trim();
    const inferredYear = projectInfo?.expected_start_at
      ? new Date(projectInfo.expected_start_at).getFullYear()
      : new Date().getFullYear();
    setForm({
      ...emptyEstimate(),
      ...markupDefaults,
      estimate_number: `${String(rows.length + 1).padStart(3, '0')}`,
      title: 'New Estimate',
      estimator: user?.full_name || user?.email || '',
      install_location: inferredLocation,
      return {
        type: 'count',
        quantity: quantityText ? Number(quantityText) || 1 : 1,
        unit: csvCell(row, ['uom', 'unit', 'units']) || 'EA',
        description,
        geometry: {
          room,
          finish,
          drawing_label: drawingLabel,
          source_item: sourceItem,
          product_number: productNumber || sourceItem,
          division,
        },
        color: '#3b82f6',
        notes: csvCell(row, ['notes', 'remarks', 'comment', 'comments']) || '',
        page_number: 1,
        material_item_code: productNumber || null,
        job_cost_code_id: null,
      };

      await fetchEstimates();
          markup_percent: parseNumber(it.markup_percent),
          unit_sell: parseNumber(it.unit_sell),
          order_index: idx,
        })),
      };
        data?.count != null
          ? `Imported ${data.count} finish schedule row${data.count === 1 ? '' : 's'} into estimate items.`
          : `Imported finish schedule CSV into estimate items.`
      }

      let saveResponse: any = null;
      if (selectedId) {
        saveResponse = await api.put(`/estimates/${selectedId}`, payload);
      } else {
        saveResponse = await api.post(`/estimates/project/${projectId}`, payload);
      }

      setMessage(saveResponse?.message || saveResponse?.data?.message || 'Estimate saved successfully.');
      await fetchEstimates();
      if (onDataChanged) await onDataChanged();
      setEditorOpen(false);
      setSelectedId(null);
      setForm(emptyEstimate());
      setSelectedEstimateItemIndexes([]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to save estimate.');
    } finally {
      setSaving(false);
    }
  };

  const deleteEstimate = async () => {
    if (!selectedId) return;
    if (!window.confirm('Delete this estimate?')) return;

    try {
      setSaving(true);
      await api.delete(`/estimates/${selectedId}`);
      setMessage('Estimate deleted.');
      await fetchEstimates();
      if (onDataChanged) await onDataChanged();
      setEditorOpen(false);
      setSelectedId(null);
      setForm(emptyEstimate());
      setSelectedEstimateItemIndexes([]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to delete estimate.');
    } finally {
      setSaving(false);
    }
  };

  const convertToChangeOrder = async () => {
    if (!selectedId) return;

    try {
      setSaving(true);
      setError(null);
      const res = await api.post(`/estimates/${selectedId}/convert-to-change-order`);
      const changeOrderId = res?.data?.change_order?.id;
      setMessage(`Estimate converted to Change Order ${res?.data?.change_order?.co_number || ''}`.trim());
      if (onDataChanged) await onDataChanged();
      if (changeOrderId && onConvertedToChangeOrder) {
        onConvertedToChangeOrder(changeOrderId);
      }
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to convert estimate to change order.');
    } finally {
      setSaving(false);
    }
  };

  const convertToPrimeContract = async () => {
    if (!selectedId) return;
    try {
      setSaving(true);
      setError(null);
      await api.post(`/estimates/${selectedId}/convert-to-prime-contract`);
      setMessage('Estimate converted to Prime Contract values.');
      if (onDataChanged) await onDataChanged();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to convert estimate to prime contract.');
    } finally {
      setSaving(false);
    }
  };

  const exportEstimateQuotePdf = async () => {
    if (!selectedId) {
      setError('Select an estimate first.');
      return;
    }

    try {
      setExportingQuotePdf(true);
      setError(null);
      setMessage(null);

      const response = await reportsApi.downloadEstimateQuotePDF(selectedId);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const disposition =
        response.headers?.['content-disposition'] ||
        response.headers?.['Content-Disposition'] ||
        '';
      const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
      const fallbackName = form.estimate_number
        ? `Quote-${form.estimate_number}.pdf`
        : `Quote-EST-${selectedId}.pdf`;
      link.download = match?.[1]
        ? decodeURIComponent(match[1].replace(/"/g, '').trim())
        : fallbackName;

      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setMessage('Estimate quote PDF downloaded successfully.');
    } catch (e: any) {
      setError(e?.response?.data?.message || e.message || 'Failed to export estimate quote PDF.');
    } finally {
      setExportingQuotePdf(false);
    }
  };

  const openPlanSwiftImporter = async () => {
    if (selectedId) {
      setImportOpen(true);
      return;
    }

    // If user is on a new/unsaved estimate, auto-create a draft first so import can attach to it.
    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const payload = {
        ...form,
        title: (form.title || 'New Estimate').trim() || 'New Estimate',
        estimate_date: form.estimate_date || new Date().toISOString().slice(0, 10),
        due_date: form.due_date || new Date().toISOString().slice(0, 10),
        estimated_value: parseNumber(form.estimated_value),
        total_with_markup: parseNumber(totalWithMarkup),
        attachments: form.attachments || [],
        items: [],
      };
      payload.estimate_number = '';

      const created = await api.post(`/estimates/project/${projectId}`, payload);
      const createdEstimate = created?.data as EstimateRecord | undefined;
      if (!createdEstimate?.id) {
        throw new Error('Failed to create draft estimate for import.');
      }

      setSelectedId(createdEstimate.id);
      const nextForm = {
        ...createdEstimate,
        attachments: Array.isArray(createdEstimate.attachments) ? createdEstimate.attachments : [],
        items: [],
        revisions: Array.isArray(createdEstimate.revisions) ? createdEstimate.revisions : [],
      } as EstimateRecord;
      nextForm.items = (createdEstimate.items || []).map((it, idx) => normalizeEstimateItem(nextForm, it, idx));
      setForm(nextForm);
      setMessage('Draft estimate created. You can now import the PlanSwift takeoff.');
      await fetchEstimates();
      setImportOpen(true);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to prepare estimate for import.');
    } finally {
      setSaving(false);
    }
  };

  const importDrawingTakeoffs = async () => {
    let targetEstimateId = selectedId;

    if (!targetEstimateId) {
      try {
        setSaving(true);
        setError(null);
        setMessage(null);

        const payload = {
          ...form,
          title: (form.title || 'New Estimate').trim() || 'New Estimate',
          estimate_date: form.estimate_date || new Date().toISOString().slice(0, 10),
          due_date: form.due_date || new Date().toISOString().slice(0, 10),
          estimated_value: parseNumber(form.estimated_value),
          total_with_markup: parseNumber(totalWithMarkup),
          attachments: form.attachments || [],
          items: [],
        };
        payload.estimate_number = '';

        const created = await api.post(`/estimates/project/${projectId}`, payload);
        const createdEstimate = created?.data as EstimateRecord | undefined;
        if (!createdEstimate?.id) {
          throw new Error('Failed to create draft estimate for takeoff import.');
        }

        targetEstimateId = createdEstimate.id;
        setSelectedId(createdEstimate.id);
        const nextForm = {
          ...createdEstimate,
          attachments: Array.isArray(createdEstimate.attachments) ? createdEstimate.attachments : [],
          items: [],
          revisions: Array.isArray(createdEstimate.revisions) ? createdEstimate.revisions : [],
        } as EstimateRecord;
        nextForm.items = (createdEstimate.items || []).map((it, idx) => normalizeEstimateItem(nextForm, it, idx));
        setForm(nextForm);
      } catch (e: any) {
        setError(e?.response?.data?.error || e.message || 'Failed to prepare estimate for takeoff import.');
        setSaving(false);
        return;
      }
    }

    try {
      setSaving(true);
      setError(null);
      const res = await api.post(`/estimates/${targetEstimateId}/drawing-takeoffs-import`, {
        replace_existing: false,
      });
      const data = (res?.data || {}) as any;
      await loadOne(targetEstimateId as number, { skipAutoImport: true });
      await fetchEstimates();
      if (onDataChanged) await onDataChanged();
      setMessage(
        data?.message
          || `Drawing takeoffs imported (${data?.imported_rows || 0} rows; ${data?.created || 0} created, ${data?.updated || 0} updated).`
      );
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to import drawing takeoffs.');
    } finally {
      setSaving(false);
    }
  };

  const handlePlanSwiftImported = async ({ warnings, importedRows }: { warnings?: string[]; importedRows?: number }) => {
    if (selectedId) {
      await loadOne(selectedId);
    }
    await fetchEstimates();
    if (onDataChanged) await onDataChanged();
    const warnText = warnings && warnings.length ? ` Warnings: ${warnings.slice(0, 2).join(' | ')}` : '';
    setMessage(`PlanSwift import complete (${importedRows || 0} rows).${warnText}`.trim());
  };

  const filteredTakeoffItems = useMemo(() => {
    const q = jobItemsQuery.trim().toLowerCase();
    if (!q) return jobTakeoffItems;
    return jobTakeoffItems.filter((x) => [
      x.description || '',
      x.type || '',
      x.unit || '',
      x.estimate_label || '',
      x.specifications || '',
      x.specifications_label || '',
      x.drawing_sheet_number || '',
      x.drawing_title || '',
    ].some((v) => String(v).toLowerCase().includes(q)));
  }, [jobTakeoffItems, jobItemsQuery]);

  const filteredTakeoffItemIds = useMemo(() => filteredTakeoffItems.map((item) => item.id), [filteredTakeoffItems]);
  const selectedVisibleTakeoffCount = useMemo(
    () => filteredTakeoffItemIds.filter((id) => selectedJobTakeoffItemIds.includes(id)).length,
    [filteredTakeoffItemIds, selectedJobTakeoffItemIds]
  );
  const allVisibleTakeoffsSelected = filteredTakeoffItemIds.length > 0 && selectedVisibleTakeoffCount === filteredTakeoffItemIds.length;
  const someVisibleTakeoffsSelected = selectedVisibleTakeoffCount > 0 && !allVisibleTakeoffsSelected;

  const groupedTakeoffItems = useMemo(() => {
    const groups = new Map<string, { key: string; label: string; items: ProjectTakeoffItem[] }>();
    filteredTakeoffItems.forEach((item) => {
      const label = (item.estimate_label || 'Unassigned').trim() || 'Unassigned';
      const key = `${item.estimate_id ?? 'none'}:${label}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(item);
      } else {
        groups.set(key, { key, label, items: [item] });
      }
    });

    return Array.from(groups.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .map((group) => {
        const typeGroups = new Map<string, { label: string; items: ProjectTakeoffItem[] }>();
        group.items.forEach((item) => {
          const typeLabel = (item.type || 'Unspecified').trim() || 'Unspecified';
          const typeKey = typeLabel.toLowerCase();
          const existing = typeGroups.get(typeKey);
          if (existing) {
            existing.items.push(item);
          } else {
            typeGroups.set(typeKey, { label: typeLabel, items: [item] });
          }
        });
        return {
          ...group,
          typeGroups: Array.from(typeGroups.values()).sort((a, b) => a.label.localeCompare(b.label)),
        };
      });
  }, [filteredTakeoffItems]);

  const getTakeoffLabel = (item: ProjectTakeoffItem): string => {
    const label = (item.description || item.specifications_label || item.specifications || 'Unspecified').trim();
    return label || 'Unspecified';
  };

  const summarizeTakeoffItems = (items: ProjectTakeoffItem[]): string => {
    const labels = Array.from(
      new Set(
        items
          .map((item) => getTakeoffLabel(item))
          .map((label) => label.trim())
          .filter(Boolean)
      )
    );
    return labels.join(' • ') || 'Unspecified';
  };

  const getTakeoffDrawingLink = (item: ProjectTakeoffItem): string => {
    const drawingId = Number(item.drawing_id || 0);
    const takeoffId = Number(item.id || 0);
    const page = Number(item.page_number || 1);
    return `/project/${projectId}?context=estimates&tab=6&drawingId=${drawingId}&takeoffId=${takeoffId}&page=${page}`;
  };

  const openTakeoffDrawing = (item: ProjectTakeoffItem) => {
    navigate(getTakeoffDrawingLink(item));
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const drawingId = Number(params.get('drawingId') || 0);
    const takeoffId = Number(params.get('takeoffId') || 0);
    const page = Number(params.get('page') || 0);

    if (!drawingId) return;
    setViewerDrawingId(drawingId);
    setViewerTakeoffId(takeoffId || null);
    setViewerTakeoffPage(page || null);
    setDrawingViewerOpen(true);
  }, [location.search]);

  const closeDrawingViewer = () => {
    setDrawingViewerOpen(false);
    setViewerDrawingId(null);
    setViewerTakeoffId(null);
    setViewerTakeoffPage(null);
    navigate({ pathname: location.pathname, search: '?context=estimates&tab=6' }, { replace: true });
  };

  const getJobEstimateItemKey = (item: ProjectEstimateItem, idx: number): string =>
    `${item.estimate_id}:${item.item_number || ''}:${item.description || ''}:${item.source_item || ''}:${item.drawing_label || ''}:${idx}`;

  const filteredEstimateItems = useMemo(() => {
    const q = jobItemsQuery.trim().toLowerCase();
    if (!q) return jobEstimateItems;
    return jobEstimateItems.filter((x) => [
      x.estimate_label || '',
      x.item_number || '',
      x.description || '',
      x.resource_type || '',
      x.uom || '',
      x.source_item || '',
      x.division || '',
      x.drawing_label || '',
    ].some((v) => String(v).toLowerCase().includes(q)));
  }, [jobEstimateItems, jobItemsQuery]);

  const filteredFinishScheduleItems = useMemo(() => {
    const q = jobItemsQuery.trim().toLowerCase();
    const finishScheduleItems = jobEstimateItems.filter((x) => String(x.source_item || '').toLowerCase().startsWith('finish-schedule:'));
    if (!q) return finishScheduleItems;
    return finishScheduleItems.filter((x) => [
      x.estimate_label || '',
      x.item_number || '',
      x.description || '',
      x.planswift_location || '',
      x.source_item || '',
      x.division || '',
      x.drawing_label || '',
      x.product_number || '',
      x.notes || '',
    ].some((v) => String(v).toLowerCase().includes(q)));
  }, [jobEstimateItems, jobItemsQuery]);

  const filteredEstimateItemKeys = useMemo(
    () => filteredEstimateItems.map((item, idx) => getJobEstimateItemKey(item, idx)),
    [filteredEstimateItems]
  );
  const selectedVisibleEstimateCount = useMemo(
    () => filteredEstimateItemKeys.filter((key) => selectedJobEstimateItemKeys.includes(key)).length,
    [filteredEstimateItemKeys, selectedJobEstimateItemKeys]
  );
  const allVisibleEstimateItemsSelected = filteredEstimateItemKeys.length > 0 && selectedVisibleEstimateCount === filteredEstimateItemKeys.length;
  const someVisibleEstimateItemsSelected = selectedVisibleEstimateCount > 0 && !allVisibleEstimateItemsSelected;

  const filteredAIDetectedItems = useMemo(() => {
    const q = jobItemsQuery.trim().toLowerCase();
    if (!q) return aiDetectedItems;
    return aiDetectedItems.filter((x) => [
      x.item || '',
      x.description || '',
      x.manufacturer || '',
      x.model || '',
      x.spec_section || '',
      x.revision || '',
      x.notes || '',
      x.unit || '',
      String(x.quantity || ''),
    ].some((v) => String(v).toLowerCase().includes(q)));
  }, [aiDetectedItems, jobItemsQuery]);

  const takeoffAdjustDialog = (
    <Dialog open={takeoffAdjustDialogOpen} onClose={closeTakeoffAdjustDialog} fullWidth maxWidth="md">
      <DialogTitle>
        {takeoffAdjustTargets.length > 1
          ? `Adjust ${takeoffAdjustTargets.length} Takeoff Items`
          : 'Adjust Takeoff Item'}
      </DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={1.5} sx={{ mt: 0.5 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              fullWidth
              size="small"
              select
              label="Estimate"
              value={takeoffAdjustDraft.estimate_id}
              onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, estimate_id: e.target.value }))}
            >
              <MenuItem value="">Keep current</MenuItem>
              {jobEstimateOptions.map((estimate) => (
                <MenuItem key={estimate.id} value={String(estimate.id)}>{estimate.label}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              fullWidth
              size="small"
              select
              label="Type"
              value={takeoffAdjustDraft.type}
              onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, type: e.target.value }))}
            >
              <MenuItem value="">Keep current</MenuItem>
              {TAKEOFF_TYPE_OPTIONS.map((option) => (
                <MenuItem key={option} value={option}>{option}</MenuItem>
              ))}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField
              fullWidth
              size="small"
              type="number"
              label="Qty"
              value={takeoffAdjustDraft.quantity}
              onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, quantity: e.target.value }))}
            />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField fullWidth size="small" label="Unit" value={takeoffAdjustDraft.unit} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, unit: e.target.value }))} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField fullWidth size="small" type="number" label="Page" value={takeoffAdjustDraft.page_number} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, page_number: e.target.value }))} />
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <TextField fullWidth size="small" label="Cost Code ID" value={takeoffAdjustDraft.job_cost_code_id} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, job_cost_code_id: e.target.value }))} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth size="small" label="Description" value={takeoffAdjustDraft.description} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, description: e.target.value }))} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth size="small" label="Material Item Code" value={takeoffAdjustDraft.material_item_code} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, material_item_code: e.target.value }))} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth size="small" multiline minRows={3} label="Notes" value={takeoffAdjustDraft.notes} onChange={(e) => setTakeoffAdjustDraft((prev) => ({ ...prev, notes: e.target.value }))} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button onClick={closeTakeoffAdjustDialog}>Cancel</Button>
        <Button variant="contained" onClick={saveTakeoffAdjustments} disabled={bulkActionLoading}>
          {bulkActionLoading ? 'Saving…' : 'Save Changes'}
        </Button>
      </DialogActions>
    </Dialog>
  );

  if (standaloneJobItems) {
    return (
      <Box sx={{ p: 2 }}>
        <Stack spacing={1.5}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ xs: 'stretch', md: 'center' }}>
            <Typography variant="h6" sx={{ fontWeight: 600, color: 'text.primary' }}>Project Item Hub</Typography>
            <Stack direction="row" spacing={1}>
              <Button
                size="small"
                variant="outlined"
                disabled={finishCsvImporting}
                onClick={() => setFinishCsvDialogOpen(true)}
              >
                Import Finish CSV
              </Button>
              <Button size="small" variant="outlined" onClick={() => void loadProjectItems()} disabled={jobItemsLoading || aiScanLoading}>
                {jobItemsLoading ? 'Loading…' : 'Refresh Job Items'}
              </Button>
              <Button size="small" variant="outlined" onClick={() => void runAIDrawingItemScan()} disabled={jobItemsLoading || aiScanLoading}>
                {aiScanLoading ? 'Scanning Drawings…' : 'Run AI Drawing Scan'}
              </Button>
            </Stack>
          </Stack>
          <TextField
            fullWidth
            size="small"
            label="Search across project items"
            value={jobItemsQuery}
            onChange={(e) => setJobItemsQuery(e.target.value)}
            placeholder="Search description, estimate, drawing sheet, spec code, AI notes..."
          />
          {message && <Alert severity="success">{message}</Alert>}
          {jobItemsError && <Alert severity="error">{jobItemsError}</Alert>}
          {jobItemsLoading && <Alert severity="info">Loading project items…</Alert>}
          <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
            <Chip label={`Takeoff Items: ${jobTakeoffItems.length}`} color="secondary" variant="outlined" />
            <Chip label={`AI Detected: ${aiDetectedItems.length}`} color="success" variant="outlined" />
          </Stack>
          {groupedTakeoffItems.length === 0 ? (
            <Alert severity="info">No drawing takeoff items found for this project.</Alert>
          ) : groupedTakeoffItems.map((group) => {
            const isGroupCollapsed = collapsedTakeoffEstimateKeys.includes(group.key);
            const groupIds = group.items.map((item) => item.id);
            const selectedCount = groupIds.filter((id) => selectedJobTakeoffItemIds.includes(id)).length;
            const groupAllSelected = groupIds.length > 0 && selectedCount === groupIds.length;
            const groupSomeSelected = selectedCount > 0 && !groupAllSelected;

            return (
              <>
                <Paper key={`takeoff-group-${group.key}`} variant="outlined" sx={{ overflow: 'hidden' }}>
                <Box sx={{ px: 1.25, py: 0.9, bgcolor: 'action.hover', borderBottom: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <IconButton
                      size="small"
                      onClick={() => {
                        setCollapsedTakeoffEstimateKeys((prev) => (
                          prev.includes(group.key)
                            ? prev.filter((key) => key !== group.key)
                            : [...prev, group.key]
                        ));
                      }}
                    >
                      {isGroupCollapsed ? <ExpandMore fontSize="small" /> : <ExpandLess fontSize="small" />}
                    </IconButton>
                    <Checkbox
                      size="small"
                      checked={groupAllSelected}
                      indeterminate={groupSomeSelected}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedJobTakeoffItemIds((prev) => Array.from(new Set([...prev, ...groupIds])));
                        } else {
                          setSelectedJobTakeoffItemIds((prev) => prev.filter((id) => !groupIds.includes(id)));
                        }
                      }}
                    />
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                      {group.label}
                    </Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    {group.items.length} item{group.items.length === 1 ? '' : 's'}
                  </Typography>
                </Box>
                {!isGroupCollapsed && (
                  <>
                    {group === groupedTakeoffItems[0] && (
                      <Box sx={{ px: 1.25, py: 1, borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
                        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ xs: 'stretch', md: 'center' }} justifyContent="space-between">
                          <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                            <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Takeoff Bulk Actions</Typography>
                            <Chip size="small" label={`${selectedJobTakeoffItemIds.length} selected`} variant="outlined" />
                            <TextField
                              select
                              size="small"
                              label="Move to estimate"
                              value={bulkTakeoffEstimateId}
                              onChange={(e) => setBulkTakeoffEstimateId(e.target.value)}
                              sx={{ minWidth: 220 }}
                            >
                              <MenuItem value="">Select estimate…</MenuItem>
                              {jobEstimateOptions.map((estimate) => (
                                <MenuItem key={estimate.id} value={String(estimate.id)}>{estimate.label}</MenuItem>
                              ))}
                            </TextField>
                            <Button
                              size="small"
                              variant="outlined"
                              color="primary"
                              disabled={selectedJobTakeoffItemIds.length === 0 || bulkActionLoading}
                              onClick={bulkMoveSelectedTakeoffs}
                            >
                              Move Selected
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="primary"
                              disabled={selectedJobTakeoffItemIds.length === 0 || bulkActionLoading}
                              onClick={() => openTakeoffAdjustDialog(jobTakeoffItems.filter((item) => selectedJobTakeoffItemIds.includes(item.id)))}
                            >
                              Adjust Selected
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              disabled={selectedJobTakeoffItemIds.length === 0 || bulkActionLoading}
                              onClick={bulkDeleteSelectedTakeoffs}
                            >
                              Delete Selected
                            </Button>
                          </Stack>
                        </Stack>
                      </Box>
                    )}

                    <Table
                      size="small"
                      stickyHeader
                      sx={{
                        '& .MuiTableCell-root': {
                          fontSize: '0.7rem',
                        },
                      }}
                    >
                      <TableHead>
                        <TableRow>
                          <TableCell padding="checkbox">
                            <Checkbox
                              size="small"
                              checked={groupAllSelected}
                              indeterminate={groupSomeSelected}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedJobTakeoffItemIds((prev) => Array.from(new Set([...prev, ...groupIds])));
                                } else {
                                  setSelectedJobTakeoffItemIds((prev) => prev.filter((id) => !groupIds.includes(id)));
                                }
                              }}
                            />
                          </TableCell>
                          <TableCell>Label</TableCell>
                          <TableCell>Item</TableCell>
                          <TableCell align="right">Qty</TableCell><TableCell>Unit</TableCell>
                          <TableCell>Type</TableCell><TableCell>Spec</TableCell><TableCell>Actions</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {group.typeGroups.map((typeGroup) => {
                      const typeKey = `${group.label}:${typeGroup.label}`;
                      const isLinearType = String(typeGroup.label || '').trim().toLowerCase() === 'linear';
                      const isCollapsed = collapsedTakeoffTypeKeys.includes(typeKey);
                      const labelGroups = new Map<string, ProjectTakeoffItem[]>();
                      typeGroup.items.forEach((item) => {
                        const label = getTakeoffLabel(item);
                        const existing = labelGroups.get(label);
                        if (existing) existing.push(item);
                        else labelGroups.set(label, [item]);
                      });

                      return (
                        <React.Fragment key={`takeoff-type-${group.label}-${typeGroup.label}`}>
                          {!isLinearType && (
                            <TableRow>
                              <TableCell padding="checkbox" sx={{ bgcolor: 'action.hover', borderBottom: '1px solid', borderColor: 'divider' }}>
                                <IconButton
                                  size="small"
                                  onClick={() => {
                                    setCollapsedTakeoffTypeKeys((prev) => (
                                      prev.includes(typeKey)
                                        ? prev.filter((key) => key !== typeKey)
                                        : [...prev, typeKey]
                                    ));
                                  }}
                                >
                                  {isCollapsed ? <ExpandMore fontSize="small" /> : <ExpandLess fontSize="small" />}
                                </IconButton>
                              </TableCell>
                              <TableCell colSpan={7} sx={{ bgcolor: 'action.hover', fontWeight: 700, borderBottom: '1px solid', borderColor: 'divider' }}>
                                {typeGroup.label}
                              </TableCell>
                            </TableRow>
                          )}

                          {!isCollapsed && Array.from(labelGroups.entries()).map(([label, items]) => {
                            const labelKey = `${group.label}:${typeGroup.label}:${label}`;
                            const isLabelCollapsed = collapsedTakeoffLabelKeys.includes(labelKey);
                            const totalQty = items.reduce((sum, item) => sum + parseNumber(item.quantity), 0);
                            const totalSelected = items.filter((item) => selectedJobTakeoffItemIds.includes(item.id)).length;
                            const labelAllSelected = items.length > 0 && totalSelected === items.length;
                            const labelSomeSelected = totalSelected > 0 && !labelAllSelected;

                            return (
                              <React.Fragment key={`takeoff-label-${group.label}-${typeGroup.label}-${label}`}>
                                <TableRow>
                                  <TableCell padding="checkbox" sx={{ bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    <Checkbox
                                      size="small"
                                      indeterminate={labelSomeSelected}
                                      onChange={(e) => {
                                        if (e.target.checked) {
                                          setSelectedJobTakeoffItemIds((prev) => Array.from(new Set([...prev, ...items.map((item) => item.id)])));
                                        } else {
                                          setSelectedJobTakeoffItemIds((prev) => prev.filter((id) => !items.some((item) => item.id === id)));
                                        }
                                      }}
                                    />
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    <Stack direction="row" spacing={1} alignItems="center">
                                      <IconButton
                                        size="small"
                                        onClick={() => {
                                          setCollapsedTakeoffLabelKeys((prev) => (
                                            prev.includes(labelKey)
                                              ? prev.filter((key) => key !== labelKey)
                                              : [...prev, labelKey]
                                          ));
                                        }}
                                      >
                                        {isLabelCollapsed ? <ExpandMore fontSize="small" /> : <ExpandLess fontSize="small" />}
                                      </IconButton>
                                      <Box
                                        component="button"
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openTakeoffDrawing(items[0]);
                                        }}
                                        sx={{
                                          all: 'unset',
                                          cursor: 'pointer',
                                          color: 'inherit',
                                          textDecoration: 'none',
                                          fontWeight: 700,
                                        }}
                                      >
                                        {label}
                                      </Box>
                                    </Stack>
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    <Stack spacing={0.25}>
                                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                        {summarizeTakeoffItems(items)}
                                      </Typography>
                                      {items.length > 1 && (
                                        <Typography variant="caption" color="text.secondary">
                                          {items.length} items
                                        </Typography>
                                      )}
                                    </Stack>
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    {items[0]?.drawing_sheet_number || items[0]?.drawing_title || '-'}
                                  </TableCell>
                                  <TableCell align="right" sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    {totalQty.toLocaleString()}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    {items[0]?.unit || '-'}
                                  </TableCell>
                                  <TableCell sx={{ fontWeight: 700, bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    {typeGroup.label}
                                  </TableCell>
                                  <TableCell sx={{ bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }}>
                                    {items[0]?.specifications_label || items[0]?.specifications || '-'}
                                  </TableCell>
                                  <TableCell sx={{ bgcolor: 'background.default', borderBottom: '1px solid', borderColor: 'divider' }} />
                                </TableRow>

                                {!isLabelCollapsed && items.map((item) => (
                                  <TableRow key={`sti-${item.id}`} selected={selectedJobTakeoffItemIds.includes(item.id)}>
                                    <TableCell padding="checkbox">
                                      <Checkbox
                                        size="small"
                                        checked={selectedJobTakeoffItemIds.includes(item.id)}
                                        onChange={() => {
                                          setSelectedJobTakeoffItemIds((prev) => (
                                            prev.includes(item.id)
                                              ? prev.filter((id) => id !== item.id)
                                              : [...prev, item.id]
                                          ));
                                        }}
                                      />
                                    </TableCell>
                                    <TableCell sx={{ pl: 3 }}>
                                      <Box
                                        component="button"
                                        type="button"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          openTakeoffDrawing(item);
                                        }}
                                        sx={{
                                          all: 'unset',
                                          cursor: 'pointer',
                                          color: 'inherit',
                                          textDecoration: 'none',
                                        }}
                                      >
                                        {item.drawing_sheet_number || item.drawing_title || '-'}
                                      </Box>
                                    </TableCell>
                                    <TableCell>{item.description || '-'}</TableCell>
                                    <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                                    <TableCell>{item.unit || '-'}</TableCell>
                                    <TableCell>{item.type || '-'}</TableCell>
                                    <TableCell>{item.specifications_label || item.specifications || '-'}</TableCell>
                                    <TableCell align="right">
                                      <IconButton size="small" onClick={() => openTakeoffAdjustDialog([item])}>
                                        <Edit fontSize="small" />
                                      </IconButton>
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </React.Fragment>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                      </TableBody>
                    </Table>
                  </>
                )}
                </Paper>
                {takeoffAdjustDialog}
              </>
            );
          })}
          {filteredAIDetectedItems.length > 0 && (
            <Paper variant="outlined" sx={{ maxHeight: 300, overflow: 'auto' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Item</TableCell><TableCell>Description</TableCell><TableCell>Manufacturer</TableCell>
                    <TableCell>Model</TableCell><TableCell align="right">Qty</TableCell><TableCell>Unit</TableCell>
                    <TableCell>Spec Section</TableCell><TableCell>Notes</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredAIDetectedItems.map((item, idx) => (
                    <TableRow key={`sai-${idx}`}>
                      <TableCell>{item.item || '-'}</TableCell><TableCell>{item.description || '-'}</TableCell>
                      <TableCell>{item.manufacturer || '-'}</TableCell><TableCell>{item.model || '-'}</TableCell>
                      <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                      <TableCell>{item.unit || '-'}</TableCell><TableCell>{item.spec_section || '-'}</TableCell>
                      <TableCell>{item.notes || item.revision || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          )}
          <Dialog open={finishCsvDialogOpen} onClose={() => !finishCsvImporting && setFinishCsvDialogOpen(false)} maxWidth="sm" fullWidth>
            <DialogTitle>Import Finish Schedule CSV</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ pt: 1 }}>
                <Alert severity="info">
                  Select the CSV generated from the finish schedule. It will import into Job Items as a precursor record.
                </Alert>
                <Button component="label" variant="outlined" fullWidth>
                  {finishCsvFile ? finishCsvFile.name : 'Choose CSV file'}
                  <input
                    hidden
                    type="file"
                    accept=".csv,text/csv"
                    onChange={(e) => setFinishCsvFile(e.target.files?.[0] || null)}
                  />
                </Button>
                {finishCsvFile && <Typography variant="body2" color="text.secondary">Selected: {finishCsvFile.name}</Typography>}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setFinishCsvDialogOpen(false)} disabled={finishCsvImporting}>Cancel</Button>
              <Button
                variant="contained"
                disabled={!finishCsvFile || finishCsvImporting}
                onClick={() => finishCsvFile && void importFinishScheduleCsv(finishCsvFile)}
                startIcon={finishCsvImporting ? <CircularProgress size={14} color="inherit" /> : undefined}
              >
                {finishCsvImporting ? 'Importing…' : 'Import CSV to Job Items'}
              </Button>
            </DialogActions>
          </Dialog>
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 1 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>Estimate Management</Typography>
          <Typography variant="body2" color="text.secondary">
            Build estimate versions with line-item pricing, markup logic, and submission tracking.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip color="primary" label={`Loaded: ${rows.length}`} />
          <TextField
            size="small"
            select
            label="Submission State"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            sx={{ minWidth: 170 }}
          >
            <MenuItem value="all">All</MenuItem>
            <MenuItem value="DRAFT">Draft</MenuItem>
            <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
            <MenuItem value="SUBMITTED">Submitted</MenuItem>
            <MenuItem value="APPROVED">Approved</MenuItem>
            <MenuItem value="REJECTED">Rejected</MenuItem>
          </TextField>
          <Button variant="outlined" startIcon={<Add />} onClick={resetForm}>New Estimate</Button>
        </Stack>
      </Stack>

      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: 600 }}>Estimate List</Typography>
        <Paper variant="outlined" sx={{ maxHeight: 530, overflow: 'auto' }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Estimate #</TableCell>
                <TableCell>Title</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Value</TableCell>
                <TableCell align="center">Open</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {!loading && rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5}>No estimates found.</TableCell>
                </TableRow>
              )}
              {rows.map((row) => (
                <TableRow key={row.id} selected={row.id === selectedId} hover>
                  <TableCell>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => row.id && loadOne(row.id)}
                      sx={{ p: 0, minWidth: 0, textTransform: 'none', textDecoration: 'underline', justifyContent: 'flex-start' }}
                    >
                      {row.estimate_number || `${row.id}`}
                    </Button>
                  </TableCell>
                  <TableCell>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => row.id && loadOne(row.id)}
                      sx={{ p: 0, minWidth: 0, textTransform: 'none', textDecoration: 'underline', justifyContent: 'flex-start' }}
                    >
                      {row.title}
                    </Button>
                  </TableCell>
                  <TableCell><Chip size="small" label={row.submission_state} /></TableCell>
                  <TableCell align="right">${parseNumber(row.total_with_markup || row.estimated_value).toLocaleString()}</TableCell>
                  <TableCell align="center">
                    <IconButton size="small" onClick={() => row.id && loadOne(row.id)}>
                      <Edit fontSize="small" />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      </Paper>

      {editorOpen && (
      <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: 600 }}>
              {selectedId ? `Edit ${form.estimate_number || `${selectedId}`}` : 'New Estimate'}
            </Typography>

            <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 2 }}>
              <Tabs
                value={detailSubTab}
                onChange={(_, v) => setDetailSubTab(v)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{
                  '& .MuiTab-root': {
                    color: '#666',
                    fontSize: '0.9rem',
                    '&.Mui-selected': { color: 'primary.main' },
                  },
                  '& .MuiTabs-indicator': { backgroundColor: 'primary.main' },
                }}
              >
                <Tab value={1} label="Properties" />
                <Tab value={2} label="Items" />
                <Tab value={7} label="Job Items" />
                <Tab value={6} label="Project Information" />
                <Tab value={3} label="Scope of Work" />
                <Tab value={4} label="Costs" />
                <Tab value={5} label="Revisions" />
              </Tabs>
            </Box>

            <Box hidden={detailSubTab !== 1}>
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField fullWidth size="small" type="date" label="Estimate Date" InputLabelProps={{ shrink: true }} value={form.estimate_date || ''} onChange={(e) => setField('estimate_date', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Estimator" value={form.estimator || ''} onChange={(e) => setField('estimator', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Submission State" select value={form.submission_state} onChange={(e) => setField('submission_state', e.target.value)}>
                    <MenuItem value="DRAFT">Draft</MenuItem>
                    <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
                    <MenuItem value="SUBMITTED">Submitted</MenuItem>
                    <MenuItem value="APPROVED">Approved</MenuItem>
                    <MenuItem value="REJECTED">Rejected</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Approval Category" select value={form.approval_category || 'STANDARD'} onChange={(e) => setField('approval_category', e.target.value)}>
                    <MenuItem value="STANDARD">Standard</MenuItem>
                    <MenuItem value="BUDGET">Budget Override</MenuItem>
                    <MenuItem value="TECHNICAL">Technical Review</MenuItem>
                    <MenuItem value="SCHEDULE">Schedule Impact</MenuItem>
                    <MenuItem value="HIGH_VALUE">High Value (&gt;$100K)</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Outcome State" select value={form.outcome_state} onChange={(e) => setField('outcome_state', e.target.value)}>
                    <MenuItem value="PENDING">Pending</MenuItem>
                    <MenuItem value="WON">Won</MenuItem>
                    <MenuItem value="LOST">Lost</MenuItem>
                  </TextField>
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ xs: 'stretch', md: 'center' }}>
                      <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                        <Chip
                          size="small"
                          label={form.submission_state || 'DRAFT'}
                          color={form.submission_state === 'APPROVED' ? 'success' : form.submission_state === 'REJECTED' ? 'error' : 'default'}
                        />
                        <Chip
                          size="small"
                          label={form.approval_category || 'STANDARD'}
                          variant="outlined"
                        />
                        {form.approved_at && (
                          <Typography variant="caption" color="text.secondary">
                            Approved: {new Date(form.approved_at).toLocaleString()}
                          </Typography>
                        )}
                        {form.rejected_at && (
                          <Typography variant="caption" color="text.secondary">
                            Rejected: {new Date(form.rejected_at).toLocaleString()}
                          </Typography>
                        )}
                      </Stack>
                      <Stack direction="row" spacing={1}>
                        <Button variant="outlined" color="success" disabled={!selectedId || saving} onClick={() => applyApproval('approve')}>
                          Approve
                        </Button>
                        <Button variant="outlined" color="error" disabled={!selectedId || saving} onClick={() => applyApproval('reject')}>
                          Reject
                        </Button>
                      </Stack>
                    </Stack>
                    <TextField
                      fullWidth
                      size="small"
                      sx={{ mt: 1 }}
                      label="Approval Notes"
                      value={approvalNotes}
                      onChange={(e) => setApprovalNotes(e.target.value)}
                      placeholder="Optional note captured on approve/reject"
                    />
                  </Paper>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Install Location" value={form.install_location || ''} onChange={(e) => setField('install_location', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField fullWidth size="small" type="number" label="Install Year" value={form.install_year || new Date().getFullYear()} onChange={(e) => setField('install_year', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Labor Rate (DB)"
                    value={isCustomRate
                      ? `$${parseNumber(customLaborRate).toFixed(2)}/hr (custom)`
                      : projectLaborRate > 0
                        ? `$${parseNumber(projectLaborRate).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/hr`
                        : form.install_location ? 'No rate found' : ''}
                    InputProps={{ readOnly: true }}
                    helperText={isCustomRate ? 'Custom override' : form.install_location ? (projectLaborRate > 0 ? 'Auto from wage rate DB' : 'No matching wage rate in DB') : 'Set install location to load'}
                  />
                </Grid>

                {/* Wage Rate Detail Card */}
                {(wageRateDetail && projectLaborRate > 0) || isCustomRate ? (
                  <Grid size={{ xs: 12 }}>
                    <Paper variant="outlined" sx={{ p: 1.5, bgcolor: isCustomRate ? 'warning.50' : 'success.50', borderColor: isCustomRate ? 'warning.300' : 'success.200' }}>
                      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                        <Chip size="small" color={isCustomRate ? 'warning' : 'success'} label={isCustomRate ? 'Custom Rate' : (wageRateDetail?.trade || 'Carpenter')} />
                        {!isCustomRate && wageRateDetail && (
                          <Typography variant="caption" color="text.secondary">
                            {wageRateDetail.region}{wageRateDetail.sub_area ? ` / ${wageRateDetail.sub_area}` : ''}
                            {' · '}{wageRateDetail.wage_year || form.install_year}
                            {wageRateDetail.determination ? ` · Det. ${wageRateDetail.determination}` : ''}
                          </Typography>
                        )}
                        {isCustomRate && (
                          <Typography variant="caption" color="text.secondary">
                            Manually overridden for this estimate only
                          </Typography>
                        )}
                        <Stack direction="row" spacing={0.5} sx={{ ml: 'auto !important' }}>
                          {isCustomRate && (
                            <Button size="small" variant="outlined" color="inherit" sx={{ fontSize: '0.68rem', py: 0.25, px: 1 }}
                              onClick={() => { setIsCustomRate(false); setCustomLaborRate(''); setEditingRate(false); }}>
                              Reset to DB
                            </Button>
                          )}
                          <Button size="small" variant={editingRate ? 'contained' : 'outlined'} color="warning" sx={{ fontSize: '0.68rem', py: 0.25, px: 1 }}
                            onClick={() => setEditingRate((v) => !v)}>
                            {editingRate ? 'Done' : 'Edit Rate'}
                          </Button>
                        </Stack>
                      </Stack>

                      {/* Inline custom rate editor */}
                      {editingRate && (
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5, p: 1, bgcolor: 'background.paper', borderRadius: 1, border: '1px dashed', borderColor: 'warning.400' }}>
                          <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>Custom billable rate ($/hr):</Typography>
                          <TextField
                            size="small" type="number" autoFocus
                            value={customLaborRate}
                            onChange={(e) => setCustomLaborRate(e.target.value)}
                            placeholder={String(projectLaborRate || '')}
                            sx={{ width: 140 }}
                            InputProps={{ startAdornment: <Typography variant="caption" sx={{ mr: 0.5 }}>$</Typography> }}
                          />
                          <Button size="small" variant="contained" color="warning" disabled={!customLaborRate || parseNumber(customLaborRate) <= 0}
                            onClick={() => { setIsCustomRate(true); setEditingRate(false); }}>
                            Apply
                          </Button>
                          <Button size="small" onClick={() => setEditingRate(false)}>Cancel</Button>
                        </Stack>
                      )}

                      {!isCustomRate && wageRateDetail && (
                        <>
                          <Stack direction="row" spacing={2} flexWrap="wrap">
                            {[
                              { label: 'Basic', value: wageRateDetail.basic_hourly_rate },
                              { label: 'Fringes', value: wageRateDetail.fringes_subtotal },
                              { label: 'Straight OT', value: wageRateDetail.subtotal_straight_ot },
                              { label: 'Burden', value: wageRateDetail.total_burden },
                              { label: 'Billable Rate', value: wageRateDetail.total_billable_rate, bold: true },
                            ].map(({ label, value, bold }) => (
                              <Box key={label} sx={{ textAlign: 'center', minWidth: 70 }}>
                                <Typography variant="caption" color="text.secondary" display="block">{label}</Typography>
                                <Typography variant="body2" sx={{ fontWeight: bold ? 700 : 400, color: bold ? 'success.dark' : 'inherit' }}>
                                  ${parseNumber(value).toFixed(2)}
                                </Typography>
                              </Box>
                            ))}
                          </Stack>
                          <Stack direction="row" spacing={2} flexWrap="wrap" sx={{ mt: 0.5 }}>
                            {[
                              { label: 'FICA', value: wageRateDetail.fica },
                              { label: 'SDI', value: wageRateDetail.sdi },
                              { label: 'W.Comp', value: wageRateDetail.workman_comp },
                              { label: 'UI', value: wageRateDetail.ui },
                              { label: 'FUTA', value: wageRateDetail.futa },
                              { label: 'Health & Welfare', value: wageRateDetail.health_welfare },
                              { label: 'Pension', value: wageRateDetail.pension },
                              { label: 'Vacation/Holiday', value: wageRateDetail.vacation_holiday },
                              { label: 'Other', value: wageRateDetail.other_payments },
                              { label: 'Training', value: wageRateDetail.training },
                            ].map(({ label, value }) => (
                              <Box key={label} sx={{ textAlign: 'center', minWidth: 60 }}>
                                <Typography variant="caption" color="text.secondary" display="block" sx={{ fontSize: '0.65rem' }}>{label}</Typography>
                                <Typography variant="caption" sx={{ fontSize: '0.72rem' }}>${parseNumber(value).toFixed(2)}</Typography>
                              </Box>
                            ))}
                          </Stack>
                          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, fontStyle: 'italic' }}>
                            via {wageRateDetail.resolution_path || 'direct'}
                          </Typography>
                        </>
                      )}

                      {isCustomRate && (
                        <Box sx={{ textAlign: 'center', py: 0.5 }}>
                          <Typography variant="h6" sx={{ color: 'warning.dark', fontWeight: 700 }}>
                            ${parseNumber(customLaborRate).toFixed(2)}/hr
                          </Typography>
                          <Typography variant="caption" color="text.secondary">Custom override · applies to all labor items in this estimate</Typography>
                        </Box>
                      )}
                    </Paper>
                  </Grid>
                ) : form.install_location && projectLaborRate === 0 && (
                  <Grid size={{ xs: 12 }}>
                    <Paper variant="outlined" sx={{ p: 1.5, borderColor: 'divider' }}>
                      <Stack direction="row" alignItems="center" spacing={1}>
                        <Typography variant="caption" color="text.secondary" sx={{ flex: 1 }}>No matching wage rate found in DB for this location.</Typography>
                        <Button size="small" variant="outlined" color="warning" sx={{ fontSize: '0.68rem' }}
                          onClick={() => setEditingRate(true)}>
                          Set Custom Rate
                        </Button>
                      </Stack>
                      {editingRate && (
                        <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
                          <TextField
                            size="small" type="number" autoFocus label="Custom rate ($/hr)"
                            value={customLaborRate}
                            onChange={(e) => setCustomLaborRate(e.target.value)}
                            sx={{ width: 180 }}
                          />
                          <Button size="small" variant="contained" color="warning" disabled={!customLaborRate || parseNumber(customLaborRate) <= 0}
                            onClick={() => { setIsCustomRate(true); setEditingRate(false); }}>
                            Apply
                          </Button>
                          <Button size="small" onClick={() => setEditingRate(false)}>Cancel</Button>
                        </Stack>
                      )}
                    </Paper>
                  </Grid>
                )}
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Material Markup %" value={form.material_markup_percent} onChange={(e) => setField('material_markup_percent', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Labor Markup %" value={form.labor_markup_percent} onChange={(e) => setField('labor_markup_percent', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Subcontractor Markup %" value={form.subcontractor_markup_percent} onChange={(e) => setField('subcontractor_markup_percent', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Equipment Markup %" value={form.equipment_markup_percent} onChange={(e) => setField('equipment_markup_percent', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Other Markup %" value={form.other_markup_percent} onChange={(e) => setField('other_markup_percent', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="number" label="Tax Rate % (Area)" value={form.tax_rate_percent} onChange={(e) => setField('tax_rate_percent', parseNumber(e.target.value))} helperText="Applies sales tax to selected item types." />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" label="Tax Area Name" value={form.tax_area_name || ''} onChange={(e) => setField('tax_area_name', e.target.value)} helperText="Example: CA - San Bernardino County" />
                </Grid>
                <Grid size={{ xs: 12 }}>
                  <Paper variant="outlined" sx={{ p: 1.5 }}>
                    <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', display: 'block', mb: 0.5 }}>
                      Tax applies to:
                    </Typography>
                    <FormGroup row>
                      <FormControlLabel control={<Checkbox size="small" checked={parseNumber(form.tax_apply_material) > 0} onChange={(e) => setField('tax_apply_material', e.target.checked ? 1 : 0)} />} label="Material" />
                      <FormControlLabel control={<Checkbox size="small" checked={parseNumber(form.tax_apply_labor) > 0} onChange={(e) => setField('tax_apply_labor', e.target.checked ? 1 : 0)} />} label="Labor" />
                      <FormControlLabel control={<Checkbox size="small" checked={parseNumber(form.tax_apply_subcontractor) > 0} onChange={(e) => setField('tax_apply_subcontractor', e.target.checked ? 1 : 0)} />} label="Subcontractor" />
                      <FormControlLabel control={<Checkbox size="small" checked={parseNumber(form.tax_apply_equipment) > 0} onChange={(e) => setField('tax_apply_equipment', e.target.checked ? 1 : 0)} />} label="Equipment" />
                      <FormControlLabel control={<Checkbox size="small" checked={parseNumber(form.tax_apply_other) > 0} onChange={(e) => setField('tax_apply_other', e.target.checked ? 1 : 0)} />} label="Other" />
                    </FormGroup>
                  </Paper>
                </Grid>
              </Grid>
            </Box>

            <Box hidden={detailSubTab !== 2}>
              <Grid container spacing={1.5}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField fullWidth size="small" label="Estimate #" value={form.estimate_number || ''} onChange={(e) => setField('estimate_number', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 3 }}>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    label="Revision"
                    value={form.revision_number}
                    InputProps={{ readOnly: true }}
                    helperText="Auto-managed by system"
                  />
                </Grid>
                <Grid size={{ xs: 12, sm: 5 }}>
                  <TextField fullWidth size="small" required label="Estimate Title" value={form.title} onChange={(e) => setField('title', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="date" label="Due Date" InputLabelProps={{ shrink: true }} value={form.due_date || ''} onChange={(e) => setField('due_date', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <TextField fullWidth size="small" type="date" label="Submission Date" InputLabelProps={{ shrink: true }} value={form.submission_date || ''} onChange={(e) => setField('submission_date', e.target.value)} />
                </Grid>
              </Grid>

              <Divider sx={{ my: 2 }} />

              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>Estimate Line Items</Typography>
                <Stack direction="row" spacing={1}>
                  <Button size="small" variant="outlined" onClick={importDrawingTakeoffs} disabled={saving}>Import Drawing Takeoffs</Button>
                  <Button size="small" variant="outlined" onClick={openPlanSwiftImporter} disabled={saving}>Import PlanSwift</Button>
                  <Button size="small" startIcon={<Add />} onClick={addItem}>Add Item</Button>
                </Stack>
              </Stack>

              {!selectedId && (
                <Alert severity="info" sx={{ mb: 1 }}>
                  You can import immediately. If this estimate is new, a draft will be created automatically.
                </Alert>
              )}

              <Grid container spacing={1.5} sx={{ mb: 1 }}>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField fullWidth size="small" label="Install Location" value={form.install_location || ''} onChange={(e) => setField('install_location', e.target.value)} />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField fullWidth size="small" type="number" label="Install Year" value={form.install_year || new Date().getFullYear()} onChange={(e) => setField('install_year', parseNumber(e.target.value))} />
                </Grid>
                <Grid size={{ xs: 12, sm: 4 }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Wage Rate"
                    value={effectiveLaborRate > 0
                      ? `$${effectiveLaborRate.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/hr${isCustomRate ? ' (custom)' : ''}`
                      : form.install_location ? 'No rate found' : '—'}
                    InputProps={{ readOnly: true }}
                    helperText={isCustomRate ? 'Custom override' : form.install_location ? (projectLaborRate > 0 ? 'Auto from wage rate DB' : 'No matching wage rate') : 'Set install location to load'}
                  />
                </Grid>
              </Grid>

              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ xs: 'stretch', md: 'center' }} sx={{ mb: 1 }}>
                <FormControlLabel
                  control={
                    <Checkbox
                      size="small"
                      checked={form.items.length > 0 && selectedEstimateItemIndexes.length === form.items.length}
                      indeterminate={selectedEstimateItemIndexes.length > 0 && selectedEstimateItemIndexes.length < form.items.length}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedEstimateItemIndexes(form.items.map((_, idx) => idx));
                        } else {
                          setSelectedEstimateItemIndexes([]);
                        }
                      }}
                    />
                  }
                  label={`Select all (${selectedEstimateItemIndexes.length})`}
                />
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  disabled={selectedEstimateItemIndexes.length === 0}
                  onClick={bulkDeleteSelectedEstimateItems}
                >
                  Delete Selected
                </Button>
              </Stack>

              <Box sx={{ overflowX: 'auto' }}>
              <Table
                size="small"
                sx={{
                  '& .MuiTableCell-root': {
                    py: 0.35,
                    px: 0.6,
                    fontSize: '0.72rem',
                    whiteSpace: 'nowrap',
                    lineHeight: 1.2,
                  },
                  '& .MuiTableHead-root .MuiTableCell-root': {
                    fontWeight: 700,
                    fontSize: '0.68rem',
                    textTransform: 'uppercase',
                    letterSpacing: 0.2,
                  },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        size="small"
                        checked={form.items.length > 0 && selectedEstimateItemIndexes.length === form.items.length}
                        indeterminate={selectedEstimateItemIndexes.length > 0 && selectedEstimateItemIndexes.length < form.items.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedEstimateItemIndexes(form.items.map((_, idx) => idx));
                          } else {
                            setSelectedEstimateItemIndexes([]);
                          }
                        }}
                      />
                    </TableCell>
                    <TableCell>#</TableCell>
                    <TableCell>Drawing Label</TableCell>
                    <TableCell>Name</TableCell>
                    <TableCell>Qty</TableCell>
                    <TableCell>Labor Per</TableCell>
                    <TableCell>Total Hours</TableCell>
                    <TableCell>Markup %</TableCell>
                    <TableCell>Unit Sell</TableCell>
                    <TableCell>Total Sell</TableCell>
                    <TableCell>Unit</TableCell>
                    <TableCell>Location</TableCell>
                    <TableCell>Cost Code</TableCell>
                    <TableCell>Created</TableCell>
                    <TableCell>Updated</TableCell>
                    <TableCell></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {form.items.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={16}>No line items added.</TableCell>
                    </TableRow>
                  )}
                  {form.items.map((item, idx) => (
                    <TableRow key={idx} selected={selectedEstimateItemIndexes.includes(idx)}>
                      <TableCell padding="checkbox">
                        <Checkbox
                          size="small"
                          checked={selectedEstimateItemIndexes.includes(idx)}
                          onChange={() => {
                            setSelectedEstimateItemIndexes((prev) => (
                              prev.includes(idx)
                                ? prev.filter((i) => i !== idx)
                                : [...prev, idx]
                            ));
                          }}
                        />
                      </TableCell>
                      <TableCell>{item.item_number || '-'}</TableCell>
                      <TableCell>{item.drawing_label || '-'}</TableCell>
                      <TableCell>{renderItemLink(idx, item.description)}</TableCell>
                      <TableCell>{parseNumber(item.quantity)}</TableCell>
                      <TableCell>{item.labor_per != null ? parseNumber(item.labor_per) : '-'}</TableCell>
                      <TableCell>{parseNumber(item.hours || 0)}</TableCell>
                      <TableCell>{parseNumber(item.markup_percent || 0)}</TableCell>
                      <TableCell>${parseNumber(item.unit_sell).toLocaleString()}</TableCell>
                      <TableCell>${parseNumber(item.extended_sell).toLocaleString()}</TableCell>
                      <TableCell>{item.uom || '-'}</TableCell>
                      <TableCell>{item.planswift_location || '-'}</TableCell>
                      <TableCell>{item.division || item.job_cost_code || '-'}</TableCell>
                      <TableCell>
                        <Typography variant="caption" sx={{ display: 'block' }}>{item.created_by_email || '-'}</Typography>
                        <Typography variant="caption" color="text.secondary">{formatDateTime(item.created_at)}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" sx={{ display: 'block' }}>{item.updated_by_email || '-'}</Typography>
                        <Typography variant="caption" color="text.secondary">{formatDateTime(item.updated_at)}</Typography>
                      </TableCell>
                      <TableCell>
                        <IconButton size="small" color="error" onClick={() => removeItem(idx)}>
                          <Delete fontSize="small" />
                        </IconButton>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </Box>
            </Box>

            <Box hidden={standaloneJobItems ? false : detailSubTab !== 7}>
              <Stack spacing={1.5}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ xs: 'stretch', md: 'center' }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>
                    Project Item Hub
                  </Typography>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" onClick={() => void loadProjectItems()} disabled={jobItemsLoading || aiScanLoading}>
                      Refresh Job Items
                    </Button>
                    <Button size="small" variant="outlined" onClick={() => void runAIDrawingItemScan()} disabled={jobItemsLoading || aiScanLoading}>
                      {aiScanLoading ? 'Scanning Drawings…' : 'Run AI Drawing Scan'}
                    </Button>
                  </Stack>
                </Stack>

                <TextField
                  fullWidth
                  size="small"
                  label="Search across project items"
                  value={jobItemsQuery}
                  onChange={(e) => setJobItemsQuery(e.target.value)}
                  placeholder="Search description, estimate, drawing sheet, spec code, AI notes..."
                />

                {jobItemsError && <Alert severity="error">{jobItemsError}</Alert>}
                {jobItemsLoading && <Alert severity="info">Loading project items…</Alert>}

                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  <Chip label={`Estimate Items: ${jobEstimateItems.length}`} color="primary" variant="outlined" />
                  <Chip label={`Finish Schedule: ${filteredFinishScheduleItems.length}`} color="warning" variant="outlined" />
                  <Chip label={`Takeoff Items: ${jobTakeoffItems.length}`} color="secondary" variant="outlined" />
                  <Chip label={`AI Detected: ${aiDetectedItems.length}`} color="success" variant="outlined" />
                </Stack>

                <Paper variant="outlined" sx={{ maxHeight: 240, overflow: 'auto' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ px: 1.25, py: 0.85, bgcolor: 'action.hover', borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>Finish Schedule Imports</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {filteredFinishScheduleItems.length} row{filteredFinishScheduleItems.length === 1 ? '' : 's'}
                    </Typography>
                  </Stack>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Estimate</TableCell>
                        <TableCell>Room</TableCell>
                        <TableCell>Finish</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell>Unit</TableCell>
                        <TableCell>Source</TableCell>
                        <TableCell>Cost Code</TableCell>
                        <TableCell>Notes</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredFinishScheduleItems.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={9}>No finish schedule imports found for this project.</TableCell>
                        </TableRow>
                      )}
                      {filteredFinishScheduleItems.map((item, idx) => (
                        <TableRow key={`finish-item-${idx}`}>
                          <TableCell>{item.estimate_label}</TableCell>
                          <TableCell>{item.planswift_location || '-'}</TableCell>
                          <TableCell>{item.drawing_label || item.item_number || '-'}</TableCell>
                          <TableCell>{item.description || '-'}</TableCell>
                          <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                          <TableCell>{item.uom || '-'}</TableCell>
                          <TableCell>{item.source_item || '-'}</TableCell>
                          <TableCell>{item.division || '-'}</TableCell>
                          <TableCell>{item.notes || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>

                <Paper variant="outlined" sx={{ maxHeight: 240, overflow: 'auto' }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Estimate</TableCell>
                        <TableCell>Label</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell>Unit</TableCell>
                        <TableCell>Type</TableCell>
                        <TableCell>Source</TableCell>
                        <TableCell>Cost Code</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredEstimateItems.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={8}>No estimate line items found for this project.</TableCell>
                        </TableRow>
                      )}
                      {filteredEstimateItems.map((item, idx) => (
                        <TableRow key={`estimate-item-${idx}`}>
                          <TableCell>{item.estimate_label}</TableCell>
                          <TableCell>{item.drawing_label || item.item_number || '-'}</TableCell>
                          <TableCell>{item.description || '-'}</TableCell>
                          <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                          <TableCell>{item.uom || '-'}</TableCell>
                          <TableCell>{item.resource_type || '-'}</TableCell>
                          <TableCell>{item.source_item || item.drawing_label || '-'}</TableCell>
                          <TableCell>{item.division || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>

                <Paper variant="outlined" sx={{ maxHeight: 240, overflow: 'auto' }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Label</TableCell>
                        <TableCell>Item</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell>Unit</TableCell>
                        <TableCell>Type</TableCell>
                        <TableCell>Spec</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredTakeoffItems.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6}>No drawing takeoff items found for this project.</TableCell>
                        </TableRow>
                      )}
                      {filteredTakeoffItems.map((item, idx) => (
                        <TableRow key={`takeoff-item-${item.id}`}>
                          <TableCell>{item.drawing_sheet_number || item.drawing_title || '-'}</TableCell>
                          <TableCell>{item.description || '-'}</TableCell>
                          <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                          <TableCell>{item.unit || '-'}</TableCell>
                          <TableCell>{item.type || '-'}</TableCell>
                          <TableCell>{item.specifications_label || item.specifications || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>

                <Paper variant="outlined" sx={{ maxHeight: 240, overflow: 'auto' }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Item</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell>Manufacturer</TableCell>
                        <TableCell>Model</TableCell>
                        <TableCell align="right">Qty</TableCell>
                        <TableCell>Unit</TableCell>
                        <TableCell>Spec Section</TableCell>
                        <TableCell>Notes</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredAIDetectedItems.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={8}>No AI-detected drawing items yet. Click “Run AI Drawing Scan”.</TableCell>
                        </TableRow>
                      )}
                      {filteredAIDetectedItems.map((item, idx) => (
                        <TableRow key={`ai-item-${idx}`}>
                          <TableCell>{item.item || '-'}</TableCell>
                          <TableCell>{item.description || '-'}</TableCell>
                          <TableCell>{item.manufacturer || '-'}</TableCell>
                          <TableCell>{item.model || '-'}</TableCell>
                          <TableCell align="right">{parseNumber(item.quantity).toLocaleString()}</TableCell>
                          <TableCell>{item.unit || '-'}</TableCell>
                          <TableCell>{item.spec_section || '-'}</TableCell>
                          <TableCell>{item.notes || item.revision || '-'}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Paper>
                {takeoffAdjustDialog}
              </Stack>
            </Box>

            <Box hidden={detailSubTab !== 3}>
              <Stack spacing={1.5}>
                <TextField fullWidth size="small" multiline minRows={3} label="Scope of Work" value={form.scope_of_work || ''} onChange={(e) => setField('scope_of_work', e.target.value)} />
                <TextField fullWidth size="small" multiline minRows={3} label="Exclusions" value={form.exclusions || ''} onChange={(e) => setField('exclusions', e.target.value)} />
                <TextField fullWidth size="small" multiline minRows={3} label="Assumptions" value={form.assumptions || ''} onChange={(e) => setField('assumptions', e.target.value)} />
                <TextField fullWidth size="small" multiline minRows={3} label="Notes" value={form.notes || ''} onChange={(e) => setField('notes', e.target.value)} />
                <TextField
                  fullWidth
                  size="small"
                  multiline
                  minRows={3}
                  label="Attachments (one URL/path per line)"
                  value={(form.attachments || []).join('\n')}
                  onChange={(e) => setField('attachments', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))}
                />
              </Stack>
            </Box>

            <Box hidden={detailSubTab !== 4}>
              <Stack spacing={1.5}>
                <TextField fullWidth size="small" type="number" label="Base Estimate" value={form.estimated_value} onChange={(e) => setField('estimated_value', parseNumber(e.target.value))} helperText="Defaults to items subtotal" />
                <TextField fullWidth size="small" value={`$${itemsSubtotal.toLocaleString()}`} label="Items Subtotal" InputProps={{ readOnly: true }} />
                <TextField fullWidth size="small" value={`$${taxAmount.toLocaleString()}`} label="Tax Amount" InputProps={{ readOnly: true }} />
                <TextField fullWidth size="small" value={`$${totalWithMarkup.toLocaleString()}`} label="Total with Markup" InputProps={{ readOnly: true }} />
              </Stack>

              <Table size="small" sx={{ mt: 2 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>Resource Type</TableCell>
                    <TableCell align="right">Total Cost</TableCell>
                    <TableCell align="right">Total Sell</TableCell>
                    <TableCell align="right">Total Hours</TableCell>
                    <TableCell align="right">Margin %</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {RESOURCE_TYPE_OPTIONS.map((rt) => {
                    const row = resourceSummary.byType[rt.value] || { cost: 0, sell: 0, hours: 0 };
                    const margin = row.sell > 0 ? ((row.sell - row.cost) / row.sell) * 100 : 0;
                    return (
                      <TableRow key={rt.value}>
                        <TableCell>{rt.label}</TableCell>
                        <TableCell align="right">${row.cost.toLocaleString()}</TableCell>
                        <TableCell align="right">${row.sell.toLocaleString()}</TableCell>
                        <TableCell align="right">{(rt.value === 'labor' || rt.value === 'equipment') ? row.hours.toLocaleString() : '-'}</TableCell>
                        <TableCell align="right">{margin.toFixed(2)}%</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              <Stack direction="row" spacing={2} sx={{ mt: 2 }} useFlexGap flexWrap="wrap">
                <Chip label={`Grand Total Cost: $${resourceSummary.grandCost.toLocaleString()}`} />
                <Chip label={`Grand Total Sell: $${resourceSummary.grandSell.toLocaleString()}`} color="primary" />
                <Chip label={`Overall Margin: ${resourceSummary.margin.toFixed(2)}%`} color="success" />
                <Chip label={`Labor + Equipment Hours: ${resourceSummary.totalHours.toLocaleString()}`} />
              </Stack>
            </Box>

            <Box hidden={detailSubTab !== 5} sx={{ mt: 1 }}>
              <Paper variant="outlined" sx={{ maxHeight: 380, overflow: 'auto' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>Revision</TableCell>
                      <TableCell>Source</TableCell>
                      <TableCell>Rows</TableCell>
                      <TableCell>Imported By</TableCell>
                      <TableCell>Notes</TableCell>
                      <TableCell>Created</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {(form.revisions || []).length === 0 && (
                      <TableRow>
                        <TableCell colSpan={6}>No revision entries yet.</TableCell>
                      </TableRow>
                    )}
                    {(form.revisions || []).map((rev) => (
                      <TableRow key={rev.id}>
                        <TableCell>R{rev.revision_number}</TableCell>
                        <TableCell>{rev.import_source}</TableCell>
                        <TableCell>{rev.imported_rows}</TableCell>
                        <TableCell>{rev.imported_by || '-'}</TableCell>
                        <TableCell>{rev.notes || '-'}</TableCell>
                        <TableCell>{rev.created_at ? new Date(rev.created_at).toLocaleString() : '-'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Paper>
            </Box>

            <Box hidden={detailSubTab !== 6} sx={{ mt: 1 }}>
              {projectInfoLoading && (
                <Alert severity="info">Loading project information…</Alert>
              )}
              {!projectInfoLoading && !projectInfo && (
                <Stack spacing={1}>
                  <Alert severity="warning">Project information is unavailable.</Alert>
                  <Box>
                    <Button size="small" variant="outlined" onClick={() => void loadProjectInfo()}>Reload Project Info</Button>
                  </Box>
                </Stack>
              )}
              {!projectInfoLoading && projectInfo && (
                <Stack spacing={1}>
                  <Box>
                    <Button size="small" variant="outlined" onClick={() => void loadProjectInfo()}>Refresh from BC/Project</Button>
                  </Box>
                  <Grid container spacing={1.5}>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="Project Name" value={projectInfo.project_name || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      {Array.isArray(projectInfo.gc_contacts) && projectInfo.gc_contacts.length > 0 ? (
                        <Box>
                          <Box sx={{ fontSize: '0.75rem', color: 'text.secondary', mb: 0.5 }}>GC(s) Bidding Job</Box>
                          <Stack direction="row" flexWrap="wrap" gap={0.5}>
                            {(projectInfo.gc_contacts as Array<{company?: string; contact?: string}>).map((gc, i) => (
                              <Chip key={i} size="small" label={[gc.company, gc.contact].filter(Boolean).join(' / ')} variant="outlined" color="primary" />
                            ))}
                          </Stack>
                        </Box>
                      ) : (
                        <TextField fullWidth size="small" label="Client" value={projectInfo.client_name || '-'} InputProps={{ readOnly: true }} />
                      )}
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="Source" value={projectInfo.source || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="BC Sync Status" value={projectInfo.bc_sync_status || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12, sm: 6 }}>
                      {Array.isArray(projectInfo.trades) && projectInfo.trades.length > 0 ? (
                        <Box>
                          <Box sx={{ fontSize: '0.75rem', color: 'text.secondary', mb: 0.5 }}>Trade(s) Requested</Box>
                          <Stack direction="row" flexWrap="wrap" gap={0.5}>
                            {(projectInfo.trades as string[]).map((t, i) => (
                              <Chip key={i} size="small" label={t} variant="outlined" color="secondary" />
                            ))}
                          </Stack>
                        </Box>
                      ) : (
                        <TextField fullWidth size="small" label="Trade" value={projectInfo.trade || '-'} InputProps={{ readOnly: true }} />
                      )}
                    </Grid>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="Market Sector" value={projectInfo.market_sector || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="Due Date" value={projectInfo.due_date || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12, sm: 6 }}><TextField fullWidth size="small" label="Status" value={projectInfo.status || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12 }}><TextField fullWidth size="small" label="Location" value={projectInfo.location || '-'} InputProps={{ readOnly: true }} /></Grid>
                    <Grid size={{ xs: 12 }}><TextField fullWidth size="small" multiline minRows={3} label="Project Information" value={projectInfo.project_information || '-'} InputProps={{ readOnly: true }} /></Grid>
                  </Grid>
                </Stack>
              )}
            </Box>

            {
              <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                <Button variant="contained" startIcon={<Save />} onClick={saveEstimate} disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: '#9F7410' } }}>
                  {saving ? 'Saving...' : 'Save as Draft'}
                </Button>
                <Button variant="outlined" onClick={() => setEditorOpen(false)}>
                  Close
                </Button>
                <Button variant="outlined" color="primary" onClick={convertToPrimeContract} disabled={!selectedId || saving}>
                  Convert to Prime Contract
                </Button>
                <Button variant="outlined" color="success" onClick={convertToChangeOrder} disabled={!selectedId || saving}>
                  Convert to Change Order
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<PictureAsPdf />}
                  onClick={exportEstimateQuotePdf}
                  disabled={!selectedId || saving || exportingQuotePdf}
                >
                  {exportingQuotePdf ? 'Generating PDF…' : 'Export Quote PDF'}
                </Button>
                <Button variant="outlined" startIcon={<Clear />} onClick={resetForm} disabled={saving}>Clear</Button>
                <Button variant="outlined" color="error" startIcon={<Delete />} onClick={deleteEstimate} disabled={!selectedId || saving}>Delete</Button>
              </Stack>
            }
      </Paper>
      )}

      <PlanSwiftImportModal
        open={importOpen}
        estimateId={selectedId}
        onClose={() => setImportOpen(false)}
        onImported={handlePlanSwiftImported}
      />

      <Dialog open={itemEditorOpen} onClose={closeItemEditor} fullWidth maxWidth="md">
        <DialogTitle>Adjust Takeoff Item</DialogTitle>
        <DialogContent dividers>
          {itemDraft && (
            <Grid container spacing={1.5} sx={{ mt: 0.5 }}>

              {/* ══ SECTION 1: Product / Takeoff Information ══════════════════ */}
              <Grid size={{ xs: 12 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Divider sx={{ flex: 1 }} />
                  <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 0.6, whiteSpace: 'nowrap' }}>
                    📋 Product / Takeoff Information
                  </Typography>
                  <Divider sx={{ flex: 1 }} />
                </Box>
              </Grid>

              <Grid size={{ xs: 12, sm: 2 }}>
                <TextField fullWidth size="small" label="#" value={itemDraft.item_number || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, item_number: e.target.value } : p))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 10 }}>
                <TextField fullWidth size="small" label="Description" value={itemDraft.description || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, description: e.target.value } : p))} />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="Product #" value={itemDraft.product_number || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, product_number: e.target.value, source_item: e.target.value } : p))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="Drawing Label" value={itemDraft.drawing_label || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, drawing_label: e.target.value } : p))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="Location" value={itemDraft.planswift_location || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, planswift_location: e.target.value } : p))} />
              </Grid>

              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField
                  fullWidth
                  size="small"
                  select
                  label="Takeoff Type"
                  value={TAKEOFF_TYPE_OPTIONS.includes(String(itemDraft.planswift_type || '').toLowerCase()) ? String(itemDraft.planswift_type || '').toLowerCase() : ''}
                  onChange={(e) => setItemDraft((p) => (p ? { ...p, planswift_type: e.target.value } : p))}
                >
                  <MenuItem value="">Select type</MenuItem>
                  {TAKEOFF_TYPE_OPTIONS.map((option) => (
                    <MenuItem key={option} value={option}>{option}</MenuItem>
                  ))}
                </TextField>
              </Grid>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="Job Cost Code" value={itemDraft.division || itemDraft.job_cost_code || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, division: e.target.value, job_cost_code: e.target.value, job_cost_code_id: null } : p))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 2 }}>
                <TextField fullWidth size="small" type="number" label="Qty" value={parseNumber(itemDraft.quantity)} onChange={(e) => setItemDraft((p) => (p ? { ...p, quantity: parseNumber(e.target.value) } : p))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 2 }}>
                <TextField fullWidth size="small" label="Unit" value={itemDraft.uom || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, uom: e.target.value } : p))} />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" label="Notes" value={itemDraft.notes || ''} onChange={(e) => setItemDraft((p) => (p ? { ...p, notes: e.target.value } : p))} />
              </Grid>

              {/* ══ SECTION 2: Cost & Pricing ════════════════════════════════ */}
              {(() => {
                const qty = parseNumber(itemDraft.quantity);
                const normalizedDraft = normalizeEstimateItem(form, itemDraft, itemEditorIndex ?? 0);
                const markupPct = parseNumber(normalizedDraft.markup_percent);
                const itemType = inferResourceType(itemDraft.planswift_type || itemDraft.resource_type);
                const fmt = (n: number) =>
                  n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
                const typeRows: { key: ResourceCalcKey; label: string; icon: string }[] = [
                  { key: 'material', label: 'Material', icon: '🔩' },
                  { key: 'labor', label: 'Labor', icon: '👷' },
                  { key: 'equipment', label: 'Equipment', icon: '🏗️' },
                  { key: 'subcontractor', label: 'Sub', icon: '🤝' },
                  { key: 'other', label: 'Other', icon: '📦' },
                ];
                const currentUnitCost = parseNumber(normalizedDraft.unit_cost);
                const currentUnitSell = currentUnitCost * (1 + markupPct / 100);
                return (
                  <>
                    <Grid size={{ xs: 12 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, pt: 0.5 }}>
                        <Divider sx={{ flex: 1 }} />
                        <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main', textTransform: 'uppercase', letterSpacing: 0.6, whiteSpace: 'nowrap' }}>
                          💲 Cost &amp; Pricing
                        </Typography>
                        <Divider sx={{ flex: 1 }} />
                      </Box>
                    </Grid>

                    {/* Estimate totals by type breakdown */}
                    <Grid size={{ xs: 12 }}>
                      <Box sx={{ border: '1px solid', borderColor: 'divider', borderRadius: 1, overflow: 'hidden' }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow sx={{ bgcolor: 'grey.100' }}>
                              <TableCell sx={{ fontWeight: 700, py: 0.5, fontSize: '0.75rem' }}>Type</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700, py: 0.5, fontSize: '0.75rem' }}>Conversion</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700, py: 0.5, fontSize: '0.75rem' }}>Unit Cost</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700, py: 0.5, fontSize: '0.75rem' }}>Markup</TableCell>
                              <TableCell align="right" sx={{ fontWeight: 700, py: 0.5, fontSize: '0.75rem' }}>Item Sell</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {typeRows.map(({ key, label, icon }) => {
                              const isCurrent = key === itemType;
                              const conversion = key === 'labor'
                                ? parseNumber(normalizedDraft.labor_per ?? resourceCalcDraft[key]?.conversion)
                                : parseNumber(resourceCalcDraft[key]?.conversion);
                              const effectiveUnitCost = isCurrent
                                ? parseNumber(normalizedDraft.unit_cost)
                                : parseNumber(resourceCalcDraft[key]?.unitCost);
                              const rowMarkup = isCurrent ? markupPct : parseNumber(getEstimateMarkupForType(form, key));
                              const itemSellRate = effectiveUnitCost * (1 + rowMarkup / 100);
                              return (
                                <TableRow
                                  key={key}
                                  sx={{
                                    bgcolor: isCurrent ? '#e3f2fd' : 'transparent',
                                    '& td': { py: 0.4, fontWeight: isCurrent ? 700 : 400, fontSize: '0.8rem', borderColor: isCurrent ? '#90caf9' : 'divider' },
                                  }}
                                >
                                  <TableCell>
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                      <span>{icon}</span>
                                      <span>{label}</span>
                                      {isCurrent && (
                                        <Chip label="this item" size="small" color="primary" sx={{ height: 16, fontSize: '0.65rem', ml: 0.5 }} />
                                      )}
                                    </Box>
                                  </TableCell>
                                  <TableCell align="right" sx={{ fontFamily: 'monospace', minWidth: 110 }}>
                                    <TextField
                                      size="small"
                                      type="number"
                                      value={conversion}
                                      onChange={(e) => {
                                        const nextVal = parseNumber(e.target.value);
                                        setResourceCalcDraft((prev) => ({
                                          ...prev,
                                          [key]: { ...prev[key], conversion: nextVal },
                                        }));

                                        if (isCurrent) {
                                          setItemDraft((prev) => {
                                            if (!prev) return prev;
                                            const next = { ...prev };
                                            const qtyLocal = parseNumber(next.quantity);
                                            if (key === 'material') {
                                              next.labor_per = nextVal;
                                              if (qtyLocal > 0 && nextVal > 0) {
                                                const h = Math.round(qtyLocal * nextVal * 100) / 100;
                                                next.hours = h;
                                                next.labor_calc = `${Math.round(qtyLocal * 10000) / 10000} x ${Math.round(nextVal * 10000) / 10000} = ${h}`;
                                              }
                                            } else if (key === 'labor') {
                                              next.labor_per = nextVal;
                                              if (qtyLocal > 0 && nextVal > 0) {
                                                const h = Math.round(qtyLocal * nextVal * 100) / 100;
                                                next.hours = h;
                                                next.labor_calc = `${Math.round(qtyLocal * 10000) / 10000} x ${Math.round(nextVal * 10000) / 10000} = ${h}`;
                                              }
                                            } else if (key === 'equipment') {
                                              next.hours = qtyLocal > 0 ? Math.round(qtyLocal * nextVal * 100) / 100 : 0;
                                            }
                                            return next;
                                          });
                                        } else if (key === 'labor') {
                                          setItemDraft((prev) => {
                                            if (!prev) return prev;
                                            const qtyLocal = parseNumber(prev.quantity);
                                            const h = qtyLocal > 0 && nextVal > 0 ? Math.round(qtyLocal * nextVal * 100) / 100 : parseNumber(prev.hours);
                                            return {
                                              ...prev,
                                              labor_per: nextVal,
                                              hours: h,
                                              labor_calc: qtyLocal > 0 && nextVal > 0
                                                ? `${Math.round(qtyLocal * 10000) / 10000} x ${Math.round(nextVal * 10000) / 10000} = ${h}`
                                                : prev.labor_calc,
                                            };
                                          });
                                        }
                                      }}
                                      slotProps={{ input: { style: { textAlign: 'right', fontFamily: 'monospace', paddingRight: 8 } } }}
                                    />
                                  </TableCell>
                                  <TableCell align="right" sx={{ fontFamily: 'monospace', minWidth: 120 }}>
                                    <TextField
                                      size="small"
                                      type="number"
                                      value={effectiveUnitCost}
                                      onChange={(e) => {
                                        const nextVal = parseNumber(e.target.value);
                                        setResourceCalcDraft((prev) => ({
                                          ...prev,
                                          [key]: { ...prev[key], unitCost: nextVal },
                                        }));
                                        if (isCurrent) {
                                          setItemDraft((prev) => (prev ? { ...prev, unit_cost: nextVal } : prev));
                                        }
                                      }}
                                      slotProps={{ input: { style: { textAlign: 'right', fontFamily: 'monospace', paddingRight: 8 } } }}
                                    />
                                  </TableCell>
                                  <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{`${rowMarkup.toFixed(2)}%`}</TableCell>
                                  <TableCell align="right" sx={{ fontFamily: 'monospace', color: itemSellRate > 0 ? '#2e7d32' : 'inherit' }}>${fmt(itemSellRate)}</TableCell>
                                </TableRow>
                              );
                            })}
                            <TableRow sx={{ bgcolor: 'grey.200', '& td': { fontWeight: 700, py: 0.5, fontSize: '0.8rem' } }}>
                              <TableCell>TOTAL</TableCell>
                              <TableCell align="right" sx={{ fontFamily: 'monospace' }}>—</TableCell>
                              <TableCell align="right" sx={{ fontFamily: 'monospace' }}>${fmt(currentUnitCost)}</TableCell>
                              <TableCell align="right" sx={{ fontFamily: 'monospace' }}>{`${markupPct.toFixed(2)}%`}</TableCell>
                              <TableCell align="right" sx={{ fontFamily: 'monospace', color: '#2e7d32' }}>${fmt(currentUnitSell)}</TableCell>
                            </TableRow>
                          </TableBody>
                        </Table>
                      </Box>
                    </Grid>
                  </>
                );
              })()}

            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeItemEditor}>Cancel</Button>
          <Button variant="contained" onClick={saveItemEditor}>Save Item</Button>
        </DialogActions>
      </Dialog>

        <HighPerformancePdfViewer
          open={drawingViewerOpen && viewerDrawingId !== null}
          pdfUrl={viewerDrawingId !== null ? `/api/drawings/${viewerDrawingId}/viewer` : ''}
          drawingId={viewerDrawingId || undefined}
          projectId={projectId}
          initialPage={viewerTakeoffPage || undefined}
          focusTakeoffId={viewerTakeoffId || undefined}
          focusTakeoffPage={viewerTakeoffPage || undefined}
          onClose={closeDrawingViewer}
        />
    </Box>
  );
};

export default EstimateTab;

