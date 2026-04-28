import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardActions,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  Grid,
  InputLabel,
  Menu,
  MenuItem,
  Select,
  Stack,
  TextField,
  FormControlLabel,
  Skeleton,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import AccountBalanceIcon from '@mui/icons-material/AccountBalance';
import ConstructionIcon from '@mui/icons-material/Construction';
import HandshakeIcon from '@mui/icons-material/Handshake';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import ShareIcon from '@mui/icons-material/Share';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import apiService, { reportsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';
import ReportContextPicker from '../components/reports/ReportContextPicker';
import ReportBlockRenderer from '../components/reports/ReportBlockRenderer';
import ReportShareDialog, { type ReportShareDialogPayload } from '../components/reports/ReportShareDialog';
import BidPackageDialog, { type BidPackageDialogPayload, type BidPackageRfpOption } from '../components/reports/BidPackageDialog';
import ReportBuilder from '../components/ReportBuilder';
import type { ReportContextSelection, ReportPreviewPayload, ReportShareItem, ReportTypeId } from '../types/reports';

interface ReportDef {
  id: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  enabled: boolean;
}

interface ProjectOption {
  id: number;
  name: string;
  project_name?: string;
  title?: string;
  project_number?: string;
}

interface POOption {
  id: number;
  po_number: string;
  vendor_company?: string;
  vendor_name?: string;
  status: string;
}

interface EstimateOption {
  id: number;
  estimate_number?: string;
  title?: string;
  revision_number?: number;
  estimated_value?: number;
}

interface ReportTemplateDef {
  id: string;
  name: string;
  description: string;
  filename: string;
  variables: string[];
  template_format?: 'html' | 'layout_json';
  layout_config?: ReportLayoutConfig;
  last_modified_at?: string;
  is_customized: boolean;
}

interface ReportTemplateDetail extends ReportTemplateDef {
  content: string;
  default_content: string;
  template_format: 'html' | 'layout_json';
  layout_config: ReportLayoutConfig;
}

type ReportBlockType = 'kpi_cards' | 'table' | 'chart' | 'text' | 'image' | 'section_header' | 'divider';

interface ReportLayoutGlobalSettings {
  title: string;
  subtitle: string;
  primary_color: string;
  font_family: string;
  footer_note: string;
  orientation: 'portrait' | 'landscape';
  show_page_numbers: boolean;
  watermark_text: string;
}

interface ReportBlockConfig {
  id: string;
  type: ReportBlockType;
  title: string;
  description?: string;
  data_source?: string;
  visible?: boolean;
  style?: Record<string, any>;
  options?: {
    chart_type?: 'bar' | 'pie' | 'line';
    sort_by?: string;
    sort_direction?: 'asc' | 'desc';
    filter_text?: string;
    columns?: string[];
  };
}

interface ReportLayoutConfig {
  version: number;
  global_settings: ReportLayoutGlobalSettings;
  blocks: ReportBlockConfig[];
}

interface VisualTemplateDraft {
  reportTitle: string;
  subtitle: string;
  primaryColor: string;
  fontFamily: string;
  footerNote: string;
  orientation: 'portrait' | 'landscape';
  showPageNumbers: boolean;
  watermarkText: string;
  logoDataUrl?: string;
  showLogo: boolean;
  showScope: boolean;
  showAssumptions: boolean;
  showExclusions: boolean;
  showNotes: boolean;
  sectionOrder: string[];
  blocks: ReportBlockConfig[];
}

const REPORT_TYPE_OPTIONS = [
  { id: 'estimate_quote_pdf', name: 'Estimate Quote PDF', category: 'Financials' },
  { id: 'purchase_order_pdf', name: 'Purchase Order PDF', category: 'Procurement' },
  { id: 'bid_comparison', name: 'Bid Comparison', category: 'RFP' },
  { id: 'takeoff_summary', name: 'Takeoff Summary', category: 'Takeoff' },
  { id: 'project_status', name: 'Project Status', category: 'Projects' },
  { id: 'onboarding_summary', name: 'Onboarding Summary', category: 'HR' },
  { id: 'job_cost_variance', name: 'Job Cost Variance', category: 'Financials' },
  { id: 'custom_blank', name: 'Custom Blank', category: 'Custom' },
];

const BLOCK_LIBRARY: Array<{ type: ReportBlockType; label: string; defaultTitle: string; defaultDataSource?: string }> = [
  { type: 'kpi_cards', label: 'KPI Cards', defaultTitle: 'Key Metrics', defaultDataSource: 'comparison.summary' },
  { type: 'table', label: 'Data Table', defaultTitle: 'Data Table', defaultDataSource: 'comparison.summary' },
  { type: 'chart', label: 'Chart', defaultTitle: 'Chart', defaultDataSource: 'comparison.summary' },
  { type: 'text', label: 'Text Block', defaultTitle: 'Narrative' },
  { type: 'image', label: 'Image / Logo', defaultTitle: 'Image' },
  { type: 'section_header', label: 'Section Header', defaultTitle: 'Section Header' },
  { type: 'divider', label: 'Divider', defaultTitle: 'Divider' },
];

const DATA_SOURCE_OPTIONS = [
  'estimate.items',
  'po.line_items',
  'rfp_quotes',
  'rfp_line_items',
  'comparison_matrix',
  'winning_bids',
  'comparison.summary',
  'comparison.line_items',
  'takeoff_items',
  'project_job_cost_codes',
  'takeoff.rows',
  'takeoff.summary',
  'projects.list',
  'rfps.list',
  'onboarding_documents',
  'onboarding.summary',
  'job_cost_variance',
  'job_cost.variance',
  'custom',
];

const VISUAL_FONTS = [
  'Arial, Helvetica, sans-serif',
  'Calibri, Arial, sans-serif',
  'Tahoma, Arial, sans-serif',
  'Verdana, Arial, sans-serif',
  'Georgia, Times New Roman, serif',
  'Trebuchet MS, Arial, sans-serif',
];

const ESTIMATE_SECTION_LABELS: Record<string, string> = {
  meta: 'Estimate Info',
  line_items: 'Line Items + Totals',
  scope: 'Scope of Work',
  assumptions: 'Assumptions',
  exclusions: 'Exclusions',
  notes: 'Additional Notes',
};

const PO_SECTION_LABELS: Record<string, string> = {
  meta: 'PO Info',
  line_items: 'Line Items',
};

const BUILTIN_REPORT_TEMPLATES: ReportTemplateDef[] = [
  {
    id: 'estimate_quote_pdf',
    name: 'Estimate Quote PDF',
    description: 'Customer-facing estimate quote PDF layout and styling.',
    filename: 'estimate_quote_template.html',
    variables: ['estimate', 'company'],
    is_customized: false,
  },
  {
    id: 'purchase_order_pdf',
    name: 'Purchase Order PDF',
    description: 'Printable purchase order PDF layout and styling.',
    filename: 'po_template.html',
    variables: ['po', 'company'],
    is_customized: false,
  },
  {
    id: 'bid_comparison',
    name: 'Bid Comparison',
    description: 'RFP quote comparison with winner highlighting.',
    filename: 'bid_comparison_template.html',
    variables: ['comparison', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
  {
    id: 'takeoff_summary',
    name: 'Takeoff Summary',
    description: 'Grouped takeoff summary by job cost code with totals.',
    filename: 'takeoff_summary_template.html',
    variables: ['takeoff', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
  {
    id: 'project_status',
    name: 'Project Status',
    description: 'Overview with KPIs, progress, and upcoming RFPs.',
    filename: 'project_status_template.html',
    variables: ['project', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
  {
    id: 'onboarding_summary',
    name: 'Onboarding Summary',
    description: 'HR completion rates and pending forms.',
    filename: 'onboarding_summary_template.html',
    variables: ['onboarding', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
  {
    id: 'job_cost_variance',
    name: 'Job Cost Variance',
    description: 'Budget vs actual/committed by job cost code.',
    filename: 'job_cost_variance_template.html',
    variables: ['variance', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
  {
    id: 'custom_blank',
    name: 'Custom Blank',
    description: 'Fully free-form layout.',
    filename: 'custom_blank_template.html',
    variables: ['payload', 'company'],
    template_format: 'layout_json',
    is_customized: false,
  },
];

const REPORT_ICONS: Record<string, React.ReactNode> = {
  receipt_long: <ReceiptLongIcon fontSize="large" sx={{ color: 'primary.main' }} />,
  account_balance: <AccountBalanceIcon fontSize="large" sx={{ color: '#7a7a7a' }} />,
  construction: <ConstructionIcon fontSize="large" sx={{ color: '#7a7a7a' }} />,
  handshake: <HandshakeIcon fontSize="large" sx={{ color: '#7a7a7a' }} />,
};

const getProjectDisplayName = (project: ProjectOption): string => {
  const number = project.project_number?.trim();
  const name = (project.name || project.project_name || project.title || '').trim();
  if (number && name) return `${number} — ${name}`;
  if (number) return number;
  if (name) return name;
  return `Project #${project.id}`;
};

const sortProjectsByNumber = (items: ProjectOption[]): ProjectOption[] => {
  return [...items].sort((a, b) => {
    const aNum = (a.project_number || '').trim();
    const bNum = (b.project_number || '').trim();

    // Push blank project numbers to the bottom
    if (!aNum && bNum) return 1;
    if (aNum && !bNum) return -1;

    const numberCompare = aNum.localeCompare(bNum, undefined, { numeric: true, sensitivity: 'base' });
    if (numberCompare !== 0) return numberCompare;

    // Tie-breaker by display name for stable ordering
    return getProjectDisplayName(a).localeCompare(getProjectDisplayName(b), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
};

const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const canEditTemplates = ['admin', 'project_manager', 'accounting', 'ai_template_editor'].includes(
    String(user?.role || '').toLowerCase()
  );
  const unwrapResponse = (payload: any) => {
    if (payload && typeof payload === 'object' && Object.prototype.hasOwnProperty.call(payload, 'success')) {
      return payload;
    }
    return payload?.data ?? payload;
  };
  const [reports, setReports] = useState<ReportDef[]>([]);
  const [loadingReports, setLoadingReports] = useState(true);
  const [reportsError, setReportsError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<ReportTemplateDef[]>([]);
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [loadingTemplateEditor, setLoadingTemplateEditor] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [resettingTemplate, setResettingTemplate] = useState(false);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [templateSuccess, setTemplateSuccess] = useState<string | null>(null);
  const [activeTemplate, setActiveTemplate] = useState<ReportTemplateDetail | null>(null);
  const [templateContentDraft, setTemplateContentDraft] = useState('');
  const [designerMode, setDesignerMode] = useState<'visual' | 'code'>('visual');
  const [visualDraft, setVisualDraft] = useState<VisualTemplateDraft>({
    reportTitle: 'ESTIMATE QUOTE',
    subtitle: 'Prepared: {{ estimate.printed_at }}',
    primaryColor: 'primary.main',
    fontFamily: 'Arial, Helvetica, sans-serif',
    footerNote: 'This quote is provided for review and is subject to final contract terms and approved scope.',
    orientation: 'portrait',
    showPageNumbers: false,
    watermarkText: '',
    logoDataUrl: '',
    showLogo: true,
    showScope: true,
    showAssumptions: true,
    showExclusions: true,
    showNotes: true,
    sectionOrder: ['meta', 'line_items', 'scope', 'assumptions', 'exclusions', 'notes'],
    blocks: [
      { id: 'estimate_meta', type: 'section_header', title: 'Estimate Summary', data_source: 'estimate' },
      { id: 'estimate_table', type: 'table', title: 'Line Items', data_source: 'estimate.items' },
    ],
  });
  const [createReportMenuAnchor, setCreateReportMenuAnchor] = useState<null | HTMLElement>(null);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [selectedBuilderTemplateId, setSelectedBuilderTemplateId] = useState<string>('estimate_quote_pdf');
  const [contextPickerOpen, setContextPickerOpen] = useState(false);
  const [pendingGenerateTemplateId, setPendingGenerateTemplateId] = useState<ReportTypeId | string>('estimate_quote_pdf');
  const [generatingTemplatePdf, setGeneratingTemplatePdf] = useState(false);
  const [generatingTemplateExcel, setGeneratingTemplateExcel] = useState(false);
  const [contextPickerMode, setContextPickerMode] = useState<'generate' | 'preview' | 'excel' | 'share'>('generate');
  const [previewSelectionByTemplate, setPreviewSelectionByTemplate] = useState<Record<string, ReportContextSelection>>({});
  const [livePreviewLoading, setLivePreviewLoading] = useState(false);
  const [livePreviewError, setLivePreviewError] = useState<string | null>(null);
  const [livePreviewPayload, setLivePreviewPayload] = useState<ReportPreviewPayload | null>(null);
  const [generationSuccessDialogOpen, setGenerationSuccessDialogOpen] = useState(false);
  const [generatedPdfUrl, setGeneratedPdfUrl] = useState<string | null>(null);
  const [generatedPdfFilename, setGeneratedPdfFilename] = useState<string>('report.pdf');
  const [generatedExcelUrl, setGeneratedExcelUrl] = useState<string | null>(null);
  const [generatedExcelFilename, setGeneratedExcelFilename] = useState<string>('report.xlsx');
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [generatingShareLink, setGeneratingShareLink] = useState(false);
  const [shareDialogError, setShareDialogError] = useState<string | null>(null);
  const [generatedShareUrl, setGeneratedShareUrl] = useState<string | null>(null);
  const [pendingShareSelection, setPendingShareSelection] = useState<ReportContextSelection | null>(null);
  const [sharedReports, setSharedReports] = useState<ReportShareItem[]>([]);
  const [lastGeneratedTemplateId, setLastGeneratedTemplateId] = useState<string>('');
  const [lastGeneratedSelection, setLastGeneratedSelection] = useState<ReportContextSelection | null>(null);
  const [quickBidPackageProjectId, setQuickBidPackageProjectId] = useState<number | ''>('');
  const [bidPackageDialogOpen, setBidPackageDialogOpen] = useState(false);
  const [bidPackageLoading, setBidPackageLoading] = useState(false);
  const [bidPackageError, setBidPackageError] = useState<string | null>(null);
  const [bidPackageRfps, setBidPackageRfps] = useState<BidPackageRfpOption[]>([]);

  // PO PDF state
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<number | ''>('');
  const [pos, setPos] = useState<POOption[]>([]);
  const [selectedPoId, setSelectedPoId] = useState<number | ''>('');
  const [loadingPos, setLoadingPos] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadSuccess, setDownloadSuccess] = useState(false);

  // Estimate Quote PDF state
  const [estimates, setEstimates] = useState<EstimateOption[]>([]);
  const [selectedEstimateId, setSelectedEstimateId] = useState<number | ''>('');
  const [loadingEstimates, setLoadingEstimates] = useState(false);
  const [downloadingQuotePdf, setDownloadingQuotePdf] = useState(false);
  const [quoteDownloadError, setQuoteDownloadError] = useState<string | null>(null);
  const [quoteDownloadSuccess, setQuoteDownloadSuccess] = useState(false);
  const availableTemplates = templates.length > 0 ? templates : BUILTIN_REPORT_TEMPLATES;

  if (!hasTabAccess(user, 'reports')) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  // Load reports catalogue and projects list on mount
  useEffect(() => {
    const load = async () => {
      setLoadingReports(true);
      try {
        const [rRes, pRes] = await Promise.all([
          reportsApi.listReports(),
          apiService.get('/projects'),
        ]);
        const rData = unwrapResponse(rRes);
        setReports(Array.isArray(rData?.data) ? rData.data : []);

        const pData = unwrapResponse(pRes);
        const list: ProjectOption[] = Array.isArray(pData)
          ? pData
          : Array.isArray(pData?.data)
          ? pData.data
          : Array.isArray(pData?.projects)
          ? pData.projects
          : [];
        setProjects(sortProjectsByNumber(list));

        try {
          const tRes = await reportsApi.listTemplates();
          const tData = unwrapResponse(tRes);
          setTemplates(Array.isArray(tData?.data) ? tData.data : []);
        } catch {
          setTemplates(BUILTIN_REPORT_TEMPLATES);
        }

        try {
          const shareRes = await reportsApi.listMyShareLinks();
          const shareData = unwrapResponse(shareRes);
          setSharedReports(Array.isArray(shareData?.data) ? shareData.data : []);
        } catch {
          setSharedReports([]);
        }
      } catch (err: any) {
        setReportsError(err?.response?.data?.message || err?.message || 'Failed to load reports');
      } finally {
        setLoadingReports(false);
      }
    };
    load();
  }, []);

  const refreshTemplates = async () => {
    const res = await reportsApi.listTemplates();
    const data = unwrapResponse(res);
    setTemplates(Array.isArray(data?.data) ? data.data : []);
  };

  const refreshSharedReports = async () => {
    const res = await reportsApi.listMyShareLinks();
    const data = unwrapResponse(res);
    setSharedReports(Array.isArray(data?.data) ? data.data : []);
  };

  const openTemplateEditor = async (templateId: string) => {
    setTemplateDialogOpen(true);
    setLoadingTemplateEditor(true);
    setTemplateError(null);
    setTemplateSuccess(null);
    try {
      const res = await reportsApi.getTemplate(templateId);
      const payload = unwrapResponse(res);
      const detail = (payload?.data || null) as ReportTemplateDetail | null;
      setActiveTemplate(detail);
      setTemplateContentDraft(detail?.content || '');
      setDesignerMode('visual');
      applyLayoutConfigToDraft(detail?.layout_config);
      if (templateId === 'purchase_order_pdf') {
        setVisualDraft((prev) => ({
          ...prev,
          reportTitle: 'PURCHASE ORDER',
          subtitle: 'Prepared: {{ po.printed_at }}',
          sectionOrder: ['meta', 'line_items'],
          blocks: [
            { id: 'po_meta', type: 'section_header', title: 'Purchase Order Summary', data_source: 'po' },
            { id: 'po_table', type: 'table', title: 'Line Items', data_source: 'po.line_items' },
          ],
        }));
      } else if (templateId === 'bid_comparison') {
        setVisualDraft((prev) => ({
          ...prev,
          reportTitle: 'BID COMPARISON',
          subtitle: 'RFP Comparison Overview',
          orientation: 'landscape',
          sectionOrder: ['meta', 'line_items'],
          blocks: [
            { id: 'bid_kpi', type: 'kpi_cards', title: 'Key Metrics', data_source: 'comparison.summary' },
            { id: 'bid_table', type: 'table', title: 'Vendor Summary', data_source: 'comparison.summary' },
          ],
        }));
      } else if (templateId === 'takeoff_summary') {
        setVisualDraft((prev) => ({
          ...prev,
          reportTitle: 'TAKEOFF SUMMARY',
          subtitle: 'Grouped by Job Cost Code',
          orientation: 'portrait',
          sectionOrder: ['meta', 'line_items'],
          blocks: [
            { id: 'takeoff_kpi', type: 'kpi_cards', title: 'Totals', data_source: 'takeoff.summary' },
            { id: 'takeoff_table', type: 'table', title: 'Cost Code Breakdown', data_source: 'takeoff.rows' },
          ],
        }));
      } else {
        setVisualDraft((prev) => ({
          ...prev,
          reportTitle: 'ESTIMATE QUOTE',
          subtitle: 'Prepared: {{ estimate.printed_at }}',
          sectionOrder: ['meta', 'line_items', 'scope', 'assumptions', 'exclusions', 'notes'],
        }));
      }
    } catch (err: any) {
      setTemplateError(err?.response?.data?.message || err?.message || 'Failed to load report template.');
      setActiveTemplate(null);
      setTemplateContentDraft('');
    } finally {
      setLoadingTemplateEditor(false);
    }
  };

  const closeTemplateEditor = () => {
    if (savingTemplate || resettingTemplate) return;
    setTemplateDialogOpen(false);
    setActiveTemplate(null);
    setTemplateContentDraft('');
    setTemplateError(null);
    setTemplateSuccess(null);
  };

  const openCreateReportMenu = (event: React.MouseEvent<HTMLElement>) => {
    setCreateReportMenuAnchor(event.currentTarget);
  };

  const closeCreateReportMenu = () => {
    setCreateReportMenuAnchor(null);
  };

  const handleCreateReportFromTemplate = async (templateId: string) => {
    closeCreateReportMenu();
    await openTemplateEditor(templateId);
  };

  const moveVisualSection = (sectionKey: string, direction: -1 | 1) => {
    setVisualDraft((prev) => {
      const current = [...prev.sectionOrder];
      const idx = current.indexOf(sectionKey);
      if (idx < 0) return prev;
      const nextIdx = idx + direction;
      if (nextIdx < 0 || nextIdx >= current.length) return prev;
      const tmp = current[idx];
      current[idx] = current[nextIdx];
      current[nextIdx] = tmp;
      return { ...prev, sectionOrder: current };
    });
  };

  const moveBlock = (blockId: string, direction: -1 | 1) => {
    setVisualDraft((prev) => {
      const next = [...prev.blocks];
      const idx = next.findIndex((b) => b.id === blockId);
      if (idx < 0) return prev;
      const swapIdx = idx + direction;
      if (swapIdx < 0 || swapIdx >= next.length) return prev;
      const temp = next[idx];
      next[idx] = next[swapIdx];
      next[swapIdx] = temp;
      return { ...prev, blocks: next };
    });
  };

  const addBlock = (blockType: ReportBlockType) => {
    const base = BLOCK_LIBRARY.find((item) => item.type === blockType);
    const idSeed = `${blockType}_${Date.now()}`;
    setVisualDraft((prev) => ({
      ...prev,
      blocks: [
        ...prev.blocks,
        {
          id: idSeed,
          type: blockType,
          title: base?.defaultTitle || 'New Block',
          data_source: base?.defaultDataSource || 'custom',
          visible: true,
          options: { chart_type: 'bar', sort_direction: 'asc' },
        },
      ],
    }));
  };

  const removeBlock = (blockId: string) => {
    setVisualDraft((prev) => ({ ...prev, blocks: prev.blocks.filter((block) => block.id !== blockId) }));
  };

  const updateBlock = (blockId: string, updates: Partial<ReportBlockConfig>) => {
    setVisualDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((block) => (block.id === blockId ? { ...block, ...updates } : block)),
    }));
  };

  const toLayoutConfig = (draft: VisualTemplateDraft): ReportLayoutConfig => ({
    version: 1,
    global_settings: {
      title: draft.reportTitle,
      subtitle: draft.subtitle,
      primary_color: draft.primaryColor,
      font_family: draft.fontFamily,
      footer_note: draft.footerNote,
      orientation: draft.orientation,
      show_page_numbers: draft.showPageNumbers,
      watermark_text: draft.watermarkText,
    },
    blocks: draft.blocks,
  });

  const applyLayoutConfigToDraft = (layout?: ReportLayoutConfig | null) => {
    if (!layout) return;
    setVisualDraft((prev) => ({
      ...prev,
      reportTitle: layout.global_settings?.title || prev.reportTitle,
      subtitle: layout.global_settings?.subtitle || prev.subtitle,
      primaryColor: layout.global_settings?.primary_color || prev.primaryColor,
      fontFamily: layout.global_settings?.font_family || prev.fontFamily,
      footerNote: layout.global_settings?.footer_note || prev.footerNote,
      orientation: layout.global_settings?.orientation || prev.orientation,
      showPageNumbers: Boolean(layout.global_settings?.show_page_numbers),
      watermarkText: layout.global_settings?.watermark_text || '',
      blocks: Array.isArray(layout.blocks) && layout.blocks.length > 0 ? layout.blocks : prev.blocks,
    }));
  };

  const handleLogoUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      setVisualDraft((prev) => ({ ...prev, logoDataUrl: result, showLogo: true }));
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const buildEstimateTemplate = (draft: VisualTemplateDraft) => {
    const logoMarkup = draft.showLogo
      ? draft.logoDataUrl
        ? `<img src="${draft.logoDataUrl}" alt="Logo" class="logo" />`
        : '{% if company.logo_url %}<img src="{{ company.logo_url }}" alt="{{ company.name }} logo" class="logo" />{% endif %}'
      : '';

    const sectionBlocks: Record<string, string> = {
      meta: `
  <div class="section card">
    <table class="meta-table">
      <tr><td><strong>Estimate #</strong></td><td class="right">{{ estimate.estimate_number }}</td></tr>
      <tr><td><strong>Revision</strong></td><td class="right">R{{ estimate.revision_number }}</td></tr>
      <tr><td><strong>Title</strong></td><td class="right">{{ estimate.title }}</td></tr>
      <tr><td><strong>Estimate Date</strong></td><td class="right">{{ estimate.estimate_date_formatted }}</td></tr>
    </table>
  </div>`,
      line_items: `
  <div class="section">
    <table class="line-table">
      <thead>
        <tr>
          <th>#</th><th>Description</th><th class="right">Qty</th><th>UOM</th><th class="right">Unit Price</th><th class="right">Amount</th>
        </tr>
      </thead>
      <tbody>
        {% if estimate.items and estimate.items|length > 0 %}
          {% for item in estimate.items %}
          <tr>
            <td>{{ item.item_number or item.line_number }}</td>
            <td>{{ item.description }}</td>
            <td class="right">{{ '%.2f'|format(item.quantity or 0) }}</td>
            <td>{{ item.uom or 'EA' }}</td>
            <td class="right">\${{ '%.2f'|format(item.unit_sell or 0) }}</td>
            <td class="right">\${{ '%.2f'|format(item.extended_sell or 0) }}</td>
          </tr>
          {% endfor %}
        {% else %}
          <tr><td colspan="6" class="muted" style="text-align:center;">No estimate line items available.</td></tr>
        {% endif %}
      </tbody>
    </table>
    <div class="totals-wrap">
      <table class="totals-table">
        <tr><td>Subtotal</td><td class="right">\${{ '%.2f'|format(estimate.subtotal or 0) }}</td></tr>
        <tr><td>Tax</td><td class="right">\${{ '%.2f'|format(estimate.tax_amount or 0) }}</td></tr>
        <tr><td>Total Quote</td><td class="right">\${{ '%.2f'|format(estimate.total or 0) }}</td></tr>
      </table>
    </div>
  </div>`,
      scope: draft.showScope ? '\n  {% if estimate.scope_of_work %}<div class="section"><strong>Scope of Work</strong><div class="card">{{ estimate.scope_of_work }}</div></div>{% endif %}' : '',
      assumptions: draft.showAssumptions ? '\n  {% if estimate.assumptions %}<div class="section"><strong>Assumptions</strong><div class="card">{{ estimate.assumptions }}</div></div>{% endif %}' : '',
      exclusions: draft.showExclusions ? '\n  {% if estimate.exclusions %}<div class="section"><strong>Exclusions</strong><div class="card">{{ estimate.exclusions }}</div></div>{% endif %}' : '',
      notes: draft.showNotes ? '\n  {% if estimate.notes %}<div class="section"><strong>Additional Notes</strong><div class="card">{{ estimate.notes }}</div></div>{% endif %}' : '',
    };

    const sectionsHtml = draft.sectionOrder.map((key) => sectionBlocks[key] || '').join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Quote {{ estimate.estimate_number }}</title>
  <style>
    @page { size: Letter; margin: 0.5in; }
    body { font-family: ${draft.fontFamily}; color: #1f2937; font-size: 12px; line-height: 1.35; }
    .header { display: table; width: 100%; margin-bottom: 16px; border-bottom: 2px solid ${draft.primaryColor}; padding-bottom: 10px; }
    .header-left, .header-right { display: table-cell; vertical-align: top; width: 50%; }
    .logo { max-width: 180px; max-height: 70px; margin-bottom: 8px; }
    h1 { margin: 0; font-size: 24px; }
    .muted { color: #6b7280; }
    .card { border: 1px solid #d1d5db; border-radius: 4px; padding: 10px; }
    .section { margin-bottom: 14px; }
    .line-table, .totals-table, .meta-table { width: 100%; border-collapse: collapse; }
    .meta-table td { padding: 3px 0; vertical-align: top; }
    .line-table th, .line-table td { border: 1px solid #d1d5db; padding: 7px 8px; font-size: 11px; }
    .line-table th { background: #f3f4f6; text-transform: uppercase; font-size: 10px; color: #4b5563; }
    .right { text-align: right; }
    .totals-wrap { width: 260px; margin-left: auto; margin-top: 10px; }
    .totals-table td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; }
    .totals-table tr:last-child td { border-bottom: none; font-weight: bold; background: #fef3c7; }
    .footer-note { margin-top: 14px; font-size: 10px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logoMarkup}
      <h1>${draft.reportTitle}</h1>
      <div class="muted">${draft.subtitle}</div>
    </div>
    <div class="header-right" style="text-align:right;">
      <div><strong>{{ company.name }}</strong></div>
      <div>{{ company.address_line1 }}</div>
      <div>{{ company.address_line2 }}</div>
      <div>{{ company.phone }}</div>
      <div>{{ company.email }}</div>
      {% if company.website %}<div>{{ company.website }}</div>{% endif %}
    </div>
  </div>

  ${sectionsHtml}

  <div class="footer-note">${draft.footerNote}</div>
</body>
</html>`;
  };

  const buildPurchaseOrderTemplate = (draft: VisualTemplateDraft) => {
    const logoMarkup = draft.showLogo
      ? draft.logoDataUrl
        ? `<img src="${draft.logoDataUrl}" alt="Logo" class="logo" />`
        : '{% if company.logo_url %}<img src="{{ company.logo_url }}" alt="{{ company.name }} logo" class="logo" />{% endif %}'
      : '';

    const sectionBlocks: Record<string, string> = {
      meta: `
  <div class="card">
    <table>
      <tr><td><strong>PO Number</strong></td><td class="right">{{ po.po_number }}</td></tr>
      <tr><td><strong>Vendor</strong></td><td class="right">{{ po.vendor_company or po.vendor_name or '—' }}</td></tr>
      <tr><td><strong>Issue Date</strong></td><td class="right">{{ po.issue_date_formatted }}</td></tr>
      <tr><td><strong>Status</strong></td><td class="right">{{ po.status or '—' }}</td></tr>
    </table>
  </div>`,
      line_items: `
  <table>
    <thead>
      <tr><th>#</th><th>Description</th><th class="right">Qty</th><th class="right">Unit Price</th><th class="right">Amount</th></tr>
    </thead>
    <tbody>
      {% if po.line_items and po.line_items|length > 0 %}
        {% for item in po.line_items %}
        <tr>
          <td>{{ item.line_number }}</td>
          <td>{{ item.description }}</td>
          <td class="right">{{ '%.2f'|format(item.quantity or 0) }}</td>
          <td class="right">\${{ '%.2f'|format(item.unit_price or 0) }}</td>
          <td class="right">\${{ '%.2f'|format(item.extended_amount or 0) }}</td>
        </tr>
        {% endfor %}
      {% else %}
        <tr><td colspan="5" class="right">No line items.</td></tr>
      {% endif %}
    </tbody>
  </table>`,
    };

    const sectionsHtml = draft.sectionOrder.map((key) => sectionBlocks[key] || '').join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>PO {{ po.po_number }}</title>
  <style>
    @page { size: Letter; margin: 0.5in; }
    body { font-family: ${draft.fontFamily}; color: #1f2937; font-size: 12px; line-height: 1.35; }
    .header { display: table; width: 100%; margin-bottom: 16px; border-bottom: 2px solid ${draft.primaryColor}; padding-bottom: 10px; }
    .header-left, .header-right { display: table-cell; vertical-align: top; width: 50%; }
    .logo { max-width: 180px; max-height: 70px; margin-bottom: 8px; }
    h1 { margin: 0; font-size: 24px; }
    .muted { color: #6b7280; }
    .card { border: 1px solid #d1d5db; border-radius: 4px; padding: 10px; margin-bottom: 12px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #d1d5db; padding: 7px 8px; font-size: 11px; }
    th { background: #f3f4f6; text-transform: uppercase; font-size: 10px; color: #4b5563; }
    .right { text-align: right; }
    .footer-note { margin-top: 14px; font-size: 10px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="header">
    <div class="header-left">
      ${logoMarkup}
      <h1>${draft.reportTitle}</h1>
      <div class="muted">${draft.subtitle}</div>
    </div>
    <div class="header-right" style="text-align:right;">
      <div><strong>{{ company.name }}</strong></div>
      <div>{{ company.address_line1 }}</div>
      <div>{{ company.address_line2 }}</div>
      <div>{{ company.phone }}</div>
      <div>{{ company.email }}</div>
    </div>
  </div>

  ${sectionsHtml}

  <div class="footer-note">${draft.footerNote}</div>
</body>
</html>`;
  };

  const getVisualTemplateHtml = () => {
    if (!activeTemplate) return '';
    if (activeTemplate.id === 'purchase_order_pdf') return buildPurchaseOrderTemplate(visualDraft);
    if (activeTemplate.id === 'estimate_quote_pdf') return buildEstimateTemplate(visualDraft);

    const blocks = visualDraft.blocks
      .filter((block) => block.visible !== false)
      .map((block) => {
        if (block.type === 'section_header' || block.type === 'divider') {
          return `<div class="section-header">${block.title}</div>`;
        }
        if (block.type === 'text') {
          return `<div class="card"><h3>${block.title}</h3><p>${block.description || ''}</p></div>`;
        }
        if (block.type === 'kpi_cards') {
          return `<div class="card"><h3>${block.title}</h3><div class="muted">KPI source: ${block.data_source || 'custom'}</div></div>`;
        }
        if (block.type === 'chart') {
          return `<div class="card"><h3>${block.title}</h3><div class="muted">Chart source: ${block.data_source || 'custom'}</div></div>`;
        }
        return `<div class="card"><h3>${block.title}</h3><div class="muted">Table source: ${block.data_source || 'custom'}</div></div>`;
      })
      .join('\n');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    @page { size: ${visualDraft.orientation === 'landscape' ? 'Letter landscape' : 'Letter'}; margin: 0.5in; }
    body { font-family: ${visualDraft.fontFamily}; color: #1f2937; font-size: 12px; line-height: 1.35; }
    .header { border-bottom: 2px solid ${visualDraft.primaryColor}; padding-bottom: 10px; margin-bottom: 12px; }
    .card { border: 1px solid #d1d5db; border-radius: 4px; padding: 10px; margin-bottom: 10px; }
    .section-header { font-size: 12px; font-weight: 700; margin: 8px 0; border-left: 4px solid ${visualDraft.primaryColor}; padding-left: 8px; }
    .muted { color: #6b7280; }
    .watermark { position: fixed; top: 45%; left: 20%; font-size: 72px; color: rgba(107,114,128,0.09); transform: rotate(-24deg); }
    .footer-note { margin-top: 14px; font-size: 10px; color: #6b7280; }
  </style>
</head>
<body>
  ${visualDraft.watermarkText ? `<div class="watermark">${visualDraft.watermarkText}</div>` : ''}
  <div class="header">
    <h1 style="margin:0;">${visualDraft.reportTitle}</h1>
    <div class="muted">${visualDraft.subtitle}</div>
  </div>
  ${blocks || '<div class="muted">No blocks added yet.</div>'}
  <div class="footer-note">${visualDraft.footerNote}</div>
</body>
</html>`;
  };

  const getPreviewHtml = () => {
    const source = getVisualTemplateHtml();
    if (!source) return '';
    let out = source;
    out = out
      .replace(/\{\{\s*company\.name\s*\}\}/g, 'USIS CRM')
      .replace(/\{\{\s*company\.address_line1\s*\}\}/g, '123 Construction Way')
      .replace(/\{\{\s*company\.address_line2\s*\}\}/g, 'Modesto, CA 95350')
      .replace(/\{\{\s*company\.phone\s*\}\}/g, '(209) 555-0100')
      .replace(/\{\{\s*company\.email\s*\}\}/g, 'info@usiscrm.com')
      .replace(/\{\{\s*company\.website\s*\}\}/g, 'www.usiscrm.com')
      .replace(/\{\{\s*estimate\.estimate_number\s*\}\}/g, 'EST-1001')
      .replace(/\{\{\s*estimate\.revision_number\s*\}\}/g, '1')
      .replace(/\{\{\s*estimate\.title\s*\}\}/g, 'Sample Estimate')
      .replace(/\{\{\s*estimate\.estimate_date_formatted\s*\}\}/g, '04/17/2026')
      .replace(/\{\{\s*estimate\.scope_of_work\s*\}\}/g, 'Install restroom accessories and related finishes.')
      .replace(/\{\{\s*estimate\.assumptions\s*\}\}/g, 'Normal working hours and clear access to work areas.')
      .replace(/\{\{\s*estimate\.exclusions\s*\}\}/g, 'Permit fees and unforeseen substrate repairs are excluded.')
      .replace(/\{\{\s*estimate\.notes\s*\}\}/g, 'Lead times subject to manufacturer confirmation.')
      .replace(/\{\{\s*estimate\.printed_at\s*\}\}/g, '04/17/2026 09:00 AM')
      .replace(/\{\{\s*po\.po_number\s*\}\}/g, 'PO-90210')
      .replace(/\{\{\s*po\.vendor_company\s*or\s*po\.vendor_name\s*or\s*'—'\s*\}\}/g, 'ABC Supply Co.')
      .replace(/\{\{\s*po\.issue_date_formatted\s*\}\}/g, '04/17/2026')
      .replace(/\{\{\s*po\.status\s*or\s*'—'\s*\}\}/g, 'APPROVED')
      .replace(/\{\{\s*po\.printed_at\s*\}\}/g, '04/17/2026 09:00 AM')
      .replace(/\{\{\s*item\.item_number\s*or\s*item\.line_number\s*\}\}/g, '1')
      .replace(/\{\{\s*item\.description\s*\}\}/g, 'Sample Line Item Description')
      .replace(/\{\{\s*item\.uom\s*or\s*'EA'\s*\}\}/g, 'EA')
      .replace(/\{\{\s*item\.line_number\s*\}\}/g, '1');
    out = out.replace(/\{\{\s*'%.2f'\|format\([^)]*\)\s*\}\}/g, '1.00');
    out = out.replace(/\{%[\s\S]*?%\}/g, '');
    return out;
  };

  const handleSaveTemplate = async () => {
    if (!activeTemplate) return;
    setSavingTemplate(true);
    setTemplateError(null);
    setTemplateSuccess(null);
    try {
      const contentToSave = designerMode === 'code' ? templateContentDraft : getVisualTemplateHtml();
      const layoutConfig = toLayoutConfig(visualDraft);
      await reportsApi.saveTemplate(activeTemplate.id, {
        content: contentToSave,
        layout_config: layoutConfig,
        template_format: designerMode === 'code' ? 'html' : 'layout_json',
      });
      const res = await reportsApi.getTemplate(activeTemplate.id);
      const payload = unwrapResponse(res);
      const detail = (payload?.data || null) as ReportTemplateDetail | null;
      setActiveTemplate(detail);
      setTemplateContentDraft(detail?.content || '');
      applyLayoutConfigToDraft(detail?.layout_config);
      await refreshTemplates();
      setTemplateSuccess('Template saved. Regenerate the report to see the updated layout.');
    } catch (err: any) {
      setTemplateError(err?.response?.data?.message || err?.message || 'Failed to save report template.');
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleResetTemplate = async () => {
    if (!activeTemplate) return;
    setResettingTemplate(true);
    setTemplateError(null);
    setTemplateSuccess(null);
    try {
      await reportsApi.resetTemplate(activeTemplate.id);
      const res = await reportsApi.getTemplate(activeTemplate.id);
      const payload = unwrapResponse(res);
      const detail = (payload?.data || null) as ReportTemplateDetail | null;
      setActiveTemplate(detail);
      setTemplateContentDraft(detail?.content || '');
      applyLayoutConfigToDraft(detail?.layout_config);
      await refreshTemplates();
      setTemplateSuccess('Template reset to the default layout.');
    } catch (err: any) {
      setTemplateError(err?.response?.data?.message || err?.message || 'Failed to reset report template.');
    } finally {
      setResettingTemplate(false);
    }
  };

  useEffect(() => {
    if (!templateDialogOpen || designerMode !== 'visual' || !activeTemplate?.id) return;
    void refreshLivePreview(activeTemplate.id);
  }, [templateDialogOpen, designerMode, activeTemplate?.id]);

  useEffect(() => {
    return () => {
      if (generatedPdfUrl) {
        window.URL.revokeObjectURL(generatedPdfUrl);
      }
      if (generatedExcelUrl) {
        window.URL.revokeObjectURL(generatedExcelUrl);
      }
    };
  }, [generatedPdfUrl, generatedExcelUrl]);

  // Load POs when a project is selected
  useEffect(() => {
    if (!selectedProjectId) {
      setPos([]);
      setSelectedPoId('');
      setEstimates([]);
      setSelectedEstimateId('');
      return;
    }
    const fetchPos = async () => {
      setLoadingPos(true);
      setSelectedPoId('');
      try {
        const res = await apiService.get(`/purchase-orders/projects/${selectedProjectId}`);
        const d = unwrapResponse(res);
        const poList: POOption[] = Array.isArray(d)
          ? d
          : Array.isArray(d?.data)
          ? d.data
          : Array.isArray(d?.purchase_orders)
          ? d.purchase_orders
          : [];
        setPos(poList);
      } catch {
        setPos([]);
      } finally {
        setLoadingPos(false);
      }
    };
    fetchPos();
  }, [selectedProjectId]);

  // Load estimates when a project is selected
  useEffect(() => {
    if (!selectedProjectId) {
      setEstimates([]);
      setSelectedEstimateId('');
      return;
    }
    const fetchEstimates = async () => {
      setLoadingEstimates(true);
      setSelectedEstimateId('');
      try {
        const res = await apiService.get(`/estimates/project/${selectedProjectId}`);
        const estimateList: EstimateOption[] = Array.isArray(res)
          ? res
          : Array.isArray(res?.data)
          ? res.data
          : [];
        setEstimates(estimateList);
      } catch {
        setEstimates([]);
      } finally {
        setLoadingEstimates(false);
      }
    };
    fetchEstimates();
  }, [selectedProjectId]);

  const handleDownloadPdf = async () => {
    if (!selectedPoId) return;
    setDownloadingPdf(true);
    setDownloadError(null);
    setDownloadSuccess(false);
    try {
      const selectedPo = pos.find((p) => p.id === selectedPoId);
      const response = await reportsApi.downloadPurchaseOrderPDF(selectedPoId as number);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      // Try content-disposition filename, fall back to PO number
      const disposition =
        response.headers?.['content-disposition'] ||
        response.headers?.['Content-Disposition'] ||
        '';
      const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
      link.download = match?.[1]
        ? decodeURIComponent(match[1].replace(/"/g, '').trim())
        : `${selectedPo?.po_number || `PO-${selectedPoId}`}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setDownloadSuccess(true);
    } catch (err: any) {
      setDownloadError(
        err?.response?.data?.message || err?.message || 'Failed to generate PDF. Ensure WeasyPrint is installed on the server.'
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleDownloadEstimateQuotePdf = async () => {
    if (!selectedEstimateId) return;
    setDownloadingQuotePdf(true);
    setQuoteDownloadError(null);
    setQuoteDownloadSuccess(false);
    try {
      const selectedEstimate = estimates.find((e) => e.id === selectedEstimateId);
      const response = await reportsApi.downloadEstimateQuotePDF(selectedEstimateId as number);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const disposition =
        response.headers?.['content-disposition'] ||
        response.headers?.['Content-Disposition'] ||
        '';
      const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
      const fallbackName = selectedEstimate?.estimate_number
        ? `Quote-${selectedEstimate.estimate_number}.pdf`
        : `Quote-EST-${selectedEstimateId}.pdf`;
      link.download = match?.[1]
        ? decodeURIComponent(match[1].replace(/"/g, '').trim())
        : fallbackName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      setQuoteDownloadSuccess(true);
    } catch (err: any) {
      setQuoteDownloadError(err?.response?.data?.message || err?.message || 'Failed to generate estimate quote PDF.');
    } finally {
      setDownloadingQuotePdf(false);
    }
  };

  const handleGenerateTemplatePdf = (templateId: string) => {
    if (templateId === 'estimate_quote_pdf') {
      void handleDownloadEstimateQuotePdf();
      return;
    }
    if (templateId === 'purchase_order_pdf') {
      void handleDownloadPdf();
      return;
    }

    setContextPickerMode('generate');
    setPendingGenerateTemplateId(templateId);
    setContextPickerOpen(true);
  };

  const openQuickBidPackageDialog = async () => {
    if (!quickBidPackageProjectId) {
      setTemplateError('Select a project first for Full Bid Package generation.');
      return;
    }

    setBidPackageDialogOpen(true);
    setBidPackageError(null);
    try {
      const response = await apiService.get('/rfps', { params: { project_id: Number(quickBidPackageProjectId) } });
      const payload = unwrapResponse(response);
      const records = Array.isArray(payload?.data) ? payload.data : [];
      setBidPackageRfps(
        records.map((rfp: any) => ({
          id: Number(rfp.id),
          title: String(rfp.title || `RFP #${rfp.id}`),
          status: String(rfp.status || ''),
          due_date: rfp.due_date || '',
        }))
      );
    } catch {
      setBidPackageRfps([]);
    }
  };

  const handleGenerateQuickBidPackage = async (payload: BidPackageDialogPayload) => {
    if (!quickBidPackageProjectId) return;
    setBidPackageLoading(true);
    setBidPackageError(null);
    try {
      const response = await reportsApi.generateBidPackage(Number(quickBidPackageProjectId), {
        rfp_ids: payload.rfp_ids,
        include_takeoffs: payload.include_takeoffs,
        include_drawings: payload.include_drawings,
        notes: payload.notes,
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const selectedProject = projects.find((p) => p.id === Number(quickBidPackageProjectId));
      const datePart = new Date().toISOString().slice(0, 10);
      const safeName = (selectedProject?.name || selectedProject?.project_name || `Project_${quickBidPackageProjectId}`).replace(/\s+/g, '_');
      const fileName = `Bid_Package_${safeName}_${datePart}.pdf`;
      const url = downloadBlobWithName(blob, fileName);
      setGeneratedPdfUrl(url);
      setGeneratedPdfFilename(fileName);
      setBidPackageDialogOpen(false);
      setTemplateSuccess('Full Bid Package generated successfully.');
    } catch (err: any) {
      setBidPackageError(err?.response?.data?.message || err?.message || 'Failed to generate Full Bid Package.');
    } finally {
      setBidPackageLoading(false);
    }
  };

  const copyTextToClipboard = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setTemplateSuccess('Link copied to clipboard.');
    } catch {
      setTemplateError('Could not copy link to clipboard.');
    }
  };

  const openShareDialogForTemplate = (templateId: string) => {
    setPendingGenerateTemplateId(templateId);
    setShareDialogError(null);
    setGeneratedShareUrl(null);

    if (templateId === 'estimate_quote_pdf') {
      if (!selectedEstimateId) {
        setTemplateError('Select an estimate first to create a share link.');
        return;
      }
      setPendingShareSelection({
        referenceId: Number(selectedEstimateId),
        parameters: { estimate_id: Number(selectedEstimateId) },
      });
      setShareDialogOpen(true);
      return;
    }

    if (templateId === 'purchase_order_pdf') {
      if (!selectedPoId) {
        setTemplateError('Select a purchase order first to create a share link.');
        return;
      }
      setPendingShareSelection({
        referenceId: Number(selectedPoId),
        parameters: { po_id: Number(selectedPoId) },
      });
      setShareDialogOpen(true);
      return;
    }

    setContextPickerMode('share');
    setContextPickerOpen(true);
  };

  const handleGenerateShareLink = async (payload: ReportShareDialogPayload) => {
    if (!pendingShareSelection) {
      setShareDialogError('No report context selected for sharing.');
      return;
    }

    setGeneratingShareLink(true);
    setShareDialogError(null);
    try {
      const response = await reportsApi.createShareLink(
        String(pendingGenerateTemplateId),
        Number(pendingShareSelection.referenceId),
        {
          template_id: String(pendingGenerateTemplateId),
          parameters: pendingShareSelection.parameters,
          expires_in_days: payload.expires_in_days,
          password: payload.password || '',
        }
      );
      const data = unwrapResponse(response)?.data;
      setGeneratedShareUrl(data?.share_url || null);
      await refreshSharedReports();
      setTemplateSuccess('Secure share link created.');
    } catch (err: any) {
      setShareDialogError(err?.response?.data?.message || err?.message || 'Failed to create share link.');
    } finally {
      setGeneratingShareLink(false);
    }
  };

  const downloadBlobWithName = (blob: Blob, fileName: string) => {
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return url;
  };

  const handleExportTemplateExcel = (templateId: string) => {
    if (templateId === 'estimate_quote_pdf') {
      if (!selectedEstimateId) {
        setTemplateError('Select an estimate first to export Estimate Quote Excel.');
        return;
      }
      void (async () => {
        setGeneratingTemplateExcel(true);
        setTemplateError(null);
        try {
          const response = await reportsApi.generateDynamicReportExcel('estimate_quote_pdf', Number(selectedEstimateId), {
            template_id: 'estimate_quote_pdf',
            parameters: { estimate_id: Number(selectedEstimateId) },
          });
          const blob = new Blob([response.data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const fileName = `estimate_quote_pdf-${selectedEstimateId}.xlsx`;
          const excelUrl = downloadBlobWithName(blob, fileName);
          setGeneratedExcelUrl(excelUrl);
          setGeneratedExcelFilename(fileName);
          setTemplateSuccess('Estimate Excel exported successfully.');
        } catch (err: any) {
          setTemplateError(err?.response?.data?.message || err?.message || 'Failed to export Estimate Excel.');
        } finally {
          setGeneratingTemplateExcel(false);
        }
      })();
      return;
    }

    if (templateId === 'purchase_order_pdf') {
      if (!selectedPoId) {
        setTemplateError('Select a purchase order first to export PO Excel.');
        return;
      }
      void (async () => {
        setGeneratingTemplateExcel(true);
        setTemplateError(null);
        try {
          const response = await reportsApi.generateDynamicReportExcel('purchase_order_pdf', Number(selectedPoId), {
            template_id: 'purchase_order_pdf',
            parameters: { po_id: Number(selectedPoId) },
          });
          const blob = new Blob([response.data], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const fileName = `purchase_order_pdf-${selectedPoId}.xlsx`;
          const excelUrl = downloadBlobWithName(blob, fileName);
          setGeneratedExcelUrl(excelUrl);
          setGeneratedExcelFilename(fileName);
          setTemplateSuccess('Purchase order Excel exported successfully.');
        } catch (err: any) {
          setTemplateError(err?.response?.data?.message || err?.message || 'Failed to export PO Excel.');
        } finally {
          setGeneratingTemplateExcel(false);
        }
      })();
      return;
    }

    setContextPickerMode('excel');
    setPendingGenerateTemplateId(templateId);
    setContextPickerOpen(true);
  };

  const getPreviewSelection = (templateId: string): ReportContextSelection | null => {
    return previewSelectionByTemplate[templateId] || null;
  };

  const refreshLivePreview = async (templateIdOverride?: string, selectionOverride?: ReportContextSelection | null) => {
    const templateId = templateIdOverride || activeTemplate?.id || selectedBuilderTemplateId;
    if (!templateId) return;

    const savedSelection = selectionOverride ?? getPreviewSelection(templateId);
    const fallbackReferenceId = Number(selectedProjectId || 0);
    const referenceId = Number(savedSelection?.referenceId || fallbackReferenceId || 0);
    const parameters = {
      ...(savedSelection?.parameters || {}),
      ...(selectedProjectId ? { project_id: Number(selectedProjectId) } : {}),
    };

    setLivePreviewLoading(true);
    setLivePreviewError(null);
    try {
      const response = await reportsApi.previewDynamicReport(templateId, referenceId, {
        template_id: templateId,
        parameters,
        layout_config: designerMode === 'visual' ? toLayoutConfig(visualDraft) : undefined,
      });
      const previewData = unwrapResponse(response)?.data as ReportPreviewPayload;
      setLivePreviewPayload(previewData || null);
    } catch (err: any) {
      setLivePreviewPayload(null);
      setLivePreviewError(err?.response?.data?.message || err?.message || 'Unable to load live preview.');
    } finally {
      setLivePreviewLoading(false);
    }
  };

  const handleConfirmGenerationContext = async (selection: ReportContextSelection) => {
    setContextPickerOpen(false);

    if (contextPickerMode === 'preview') {
      const targetTemplateId = String(pendingGenerateTemplateId || activeTemplate?.id || selectedBuilderTemplateId);
      setPreviewSelectionByTemplate((prev) => ({ ...prev, [targetTemplateId]: selection }));
      await refreshLivePreview(targetTemplateId, selection);
      return;
    }

    if (contextPickerMode === 'excel') {
      setGeneratingTemplateExcel(true);
      setTemplateError(null);
      setTemplateSuccess(null);
      try {
        const response = await reportsApi.generateDynamicReportExcel(pendingGenerateTemplateId, selection.referenceId, {
          template_id: pendingGenerateTemplateId,
          parameters: selection.parameters,
          layout_config: toLayoutConfig(visualDraft),
        });
        const blob = new Blob([response.data], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const fileName = `${pendingGenerateTemplateId}-${selection.referenceId}.xlsx`;
        const excelUrl = downloadBlobWithName(blob, fileName);
        setGeneratedExcelUrl(excelUrl);
        setGeneratedExcelFilename(fileName);
        setTemplateSuccess('Excel exported successfully.');
      } catch (err: any) {
        setTemplateError(err?.response?.data?.message || err?.message || 'Failed to export report Excel.');
      } finally {
        setGeneratingTemplateExcel(false);
      }
      return;
    }

    if (contextPickerMode === 'share') {
      setPendingShareSelection(selection);
      setGeneratedShareUrl(null);
      setShareDialogError(null);
      setShareDialogOpen(true);
      return;
    }

    setGeneratingTemplatePdf(true);
    setTemplateError(null);
    setTemplateSuccess(null);

    try {
      const response = await reportsApi.generateDynamicReport(pendingGenerateTemplateId, selection.referenceId, {
        template_id: pendingGenerateTemplateId,
        parameters: selection.parameters,
        layout_config: toLayoutConfig(visualDraft),
      });
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const fileName = `${pendingGenerateTemplateId}-${selection.referenceId}.pdf`;
      const url = downloadBlobWithName(blob, fileName);
      setGeneratedPdfUrl(url);
      setGeneratedPdfFilename(fileName);
      setLastGeneratedTemplateId(String(pendingGenerateTemplateId));
      setLastGeneratedSelection(selection);

      try {
        setGeneratingTemplateExcel(true);
        const excelResponse = await reportsApi.generateDynamicReportExcel(pendingGenerateTemplateId, selection.referenceId, {
          template_id: pendingGenerateTemplateId,
          parameters: selection.parameters,
          layout_config: toLayoutConfig(visualDraft),
        });
        const excelBlob = new Blob([excelResponse.data], {
          type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        });
        const excelName = `${pendingGenerateTemplateId}-${selection.referenceId}.xlsx`;
        const excelUrl = window.URL.createObjectURL(excelBlob);
        setGeneratedExcelUrl(excelUrl);
        setGeneratedExcelFilename(excelName);
      } catch {
        setGeneratedExcelUrl(null);
      }

      setGenerationSuccessDialogOpen(true);
      setTemplateSuccess('PDF generated successfully.');
    } catch (err: any) {
      setTemplateError(err?.response?.data?.message || err?.message || 'Failed to generate report PDF.');
    } finally {
      setGeneratingTemplatePdf(false);
      setGeneratingTemplateExcel(false);
    }
  };

  const renderPoReport = () => (
    <Card
      variant="outlined"
      sx={{
        bordercolor: 'primary.main',
        borderWidth: 2,
        borderRadius: 2,
        mb: 3,
      }}
    >
      <CardContent>
        <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ mb: 2 }}>
          <Box sx={{ pt: 0.5 }}>{REPORT_ICONS['receipt_long']}</Box>
          <Box sx={{ flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="h6" fontWeight={600}>
                Purchase Order PDF
              </Typography>
              <Chip label="Available" size="small" sx={{ backgroundColor: 'primary.main', color: '#fff' }} />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Generate a professional printable PDF for any purchase order. Select a project, then choose a PO below.
            </Typography>
          </Box>
        </Stack>

        <Divider sx={{ mb: 2 }} />

        <Grid container spacing={2} alignItems="flex-end">
          <Grid item xs={12} sm={5}>
            <FormControl fullWidth size="small">
              <InputLabel>Select Project</InputLabel>
              <Select
                value={selectedProjectId}
                label="Select Project"
                onChange={(e) => setSelectedProjectId(e.target.value as number | '')}
              >
                <MenuItem value="">— Choose a project —</MenuItem>
                {projects.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {getProjectDisplayName(p)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12} sm={5}>
            <FormControl fullWidth size="small" disabled={!selectedProjectId || loadingPos}>
              <InputLabel>
                {loadingPos ? 'Loading POs…' : 'Select Purchase Order'}
              </InputLabel>
              <Select
                value={selectedPoId}
                label={loadingPos ? 'Loading POs…' : 'Select Purchase Order'}
                onChange={(e) => setSelectedPoId(e.target.value as number | '')}
              >
                <MenuItem value="">— Choose a PO —</MenuItem>
                {pos.map((po) => (
                  <MenuItem key={po.id} value={po.id}>
                    {po.po_number}
                    {(po.vendor_company || po.vendor_name) && ` — ${po.vendor_company || po.vendor_name}`}
                    {` (${po.status})`}
                  </MenuItem>
                ))}
                {pos.length === 0 && !loadingPos && selectedProjectId && (
                  <MenuItem value="" disabled>
                    No purchase orders for this project
                  </MenuItem>
                )}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12} sm={2}>
            <Button
              variant="contained"
              fullWidth
              startIcon={
                downloadingPdf ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />
              }
              disabled={!selectedPoId || downloadingPdf}
              onClick={handleDownloadPdf}
              sx={{
                backgroundColor: 'primary.main',
                '&:hover': { backgroundColor: 'primary.dark' },
                height: 40,
              }}
            >
              {downloadingPdf ? 'Generating…' : 'PDF'}
            </Button>
          </Grid>
        </Grid>

        {downloadError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {downloadError}
          </Alert>
        )}
        {downloadSuccess && (
          <Alert severity="success" sx={{ mt: 2 }} onClose={() => setDownloadSuccess(false)}>
            PDF downloaded successfully.
          </Alert>
        )}
      </CardContent>
    </Card>
  );

  const renderEstimateQuoteReport = () => (
    <Card
      variant="outlined"
      sx={{
        bordercolor: 'primary.main',
        borderWidth: 2,
        borderRadius: 2,
        mb: 3,
      }}
    >
      <CardContent>
        <Stack direction="row" spacing={2} alignItems="flex-start" sx={{ mb: 2 }}>
          <Box sx={{ pt: 0.5 }}>{REPORT_ICONS['receipt_long']}</Box>
          <Box sx={{ flex: 1 }}>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="h6" fontWeight={600}>
                Estimate Quote PDF
              </Typography>
              <Chip label="Available" size="small" sx={{ backgroundColor: 'primary.main', color: '#fff' }} />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              Generate a customer-facing quote PDF from an estimate. Select a project, then choose an estimate below.
            </Typography>
          </Box>
        </Stack>

        <Divider sx={{ mb: 2 }} />

        <Grid container spacing={2} alignItems="flex-end">
          <Grid item xs={12} sm={5}>
            <FormControl fullWidth size="small">
              <InputLabel>Select Project</InputLabel>
              <Select
                value={selectedProjectId}
                label="Select Project"
                onChange={(e) => setSelectedProjectId(e.target.value as number | '')}
              >
                <MenuItem value="">— Choose a project —</MenuItem>
                {projects.map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {getProjectDisplayName(p)}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12} sm={5}>
            <FormControl fullWidth size="small" disabled={!selectedProjectId || loadingEstimates}>
              <InputLabel>{loadingEstimates ? 'Loading Estimates…' : 'Select Estimate'}</InputLabel>
              <Select
                value={selectedEstimateId}
                label={loadingEstimates ? 'Loading Estimates…' : 'Select Estimate'}
                onChange={(e) => setSelectedEstimateId(e.target.value as number | '')}
              >
                <MenuItem value="">— Choose an estimate —</MenuItem>
                {estimates.map((estimate) => (
                  <MenuItem key={estimate.id} value={estimate.id}>
                    {(estimate.estimate_number || `EST-${estimate.id}`)}
                    {estimate.title ? ` — ${estimate.title}` : ''}
                    {estimate.revision_number ? ` (R${estimate.revision_number})` : ''}
                  </MenuItem>
                ))}
                {estimates.length === 0 && !loadingEstimates && selectedProjectId && (
                  <MenuItem value="" disabled>
                    No estimates for this project
                  </MenuItem>
                )}
              </Select>
            </FormControl>
          </Grid>

          <Grid item xs={12} sm={2}>
            <Button
              variant="contained"
              fullWidth
              startIcon={
                downloadingQuotePdf ? <CircularProgress size={16} color="inherit" /> : <DownloadIcon />
              }
              disabled={!selectedEstimateId || downloadingQuotePdf}
              onClick={handleDownloadEstimateQuotePdf}
              sx={{
                backgroundColor: 'primary.main',
                '&:hover': { backgroundColor: 'primary.dark' },
                height: 40,
              }}
            >
              {downloadingQuotePdf ? 'Generating…' : 'PDF'}
            </Button>
          </Grid>
        </Grid>

        {quoteDownloadError && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {quoteDownloadError}
          </Alert>
        )}
        {quoteDownloadSuccess && (
          <Alert severity="success" sx={{ mt: 2 }} onClose={() => setQuoteDownloadSuccess(false)}>
            Estimate quote PDF downloaded successfully.
          </Alert>
        )}
      </CardContent>
    </Card>
  );

  const renderPlaceholderCard = (report: ReportDef) => (
    <Card
      key={report.id}
      variant="outlined"
      sx={{ borderRadius: 2, opacity: 0.7 }}
    >
      <CardContent>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <Box sx={{ pt: 0.5 }}>{REPORT_ICONS[report.icon] ?? <ReceiptLongIcon fontSize="large" sx={{ color: '#7a7a7a' }} />}</Box>
          <Box>
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Typography variant="subtitle1" fontWeight={600}>
                {report.name}
              </Typography>
              <Chip label="Coming Soon" size="small" variant="outlined" sx={{ color: '#999', borderColor: '#ccc' }} />
              <Chip label={report.category} size="small" variant="outlined" sx={{ color: '#888', borderColor: '#ddd' }} />
            </Stack>
            <Typography variant="body2" color="text.secondary">
              {report.description}
            </Typography>
          </Box>
        </Stack>
      </CardContent>
      <CardActions sx={{ pt: 0, px: 2, pb: 2 }}>
        <Button size="small" variant="outlined" disabled sx={{ color: '#aaa', borderColor: '#ddd' }}>
          Generate Report
        </Button>
      </CardActions>
    </Card>
  );

  const renderTemplateManager = () => (
    <>
      <Card
        variant="outlined"
        sx={{
          mb: 2,
          borderRadius: 2,
          bordercolor: 'primary.main',
          borderWidth: 2,
          background: 'linear-gradient(180deg, rgba(184,134,11,0.06) 0%, rgba(184,134,11,0.02) 100%)',
        }}
      >
        <CardContent>
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <AutoFixHighIcon sx={{ color: 'primary.main' }} />
              <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
                Quick Start Report Builder
              </Typography>
            </Stack>

            <Typography variant="body2" color="text.secondary">
              Easiest flow: pick a report type, customize layout/content, click Save, then generate PDF from the cards below.
            </Typography>

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} alignItems={{ xs: 'stretch', sm: 'center' }}>
              <FormControl size="small" sx={{ minWidth: 280 }}>
                <InputLabel>Report Type</InputLabel>
                <Select
                  value={selectedBuilderTemplateId}
                  label="Report Type"
                  onChange={(e) => setSelectedBuilderTemplateId(e.target.value)}
                >
                  {REPORT_TYPE_OPTIONS.map((option) => (
                    <MenuItem key={option.id} value={option.id}>
                      {option.name} ({option.category})
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Button
                variant="contained"
                startIcon={<EditIcon />}
                onClick={() => void openTemplateEditor(selectedBuilderTemplateId)}
                sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
              >
                Customize Selected Report
              </Button>
            </Stack>

            <Typography variant="caption" color="text.secondary">
              Tip: You can edit headings, logo placement, sections, tables, terms, signature lines, and footer text.
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5, textTransform: 'uppercase', letterSpacing: 1, fontSize: 11 }}>
        Report Templates
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {availableTemplates.map((template) => (
          <Grid item xs={12} md={6} key={template.id}>
            <Card variant="outlined" sx={{ borderRadius: 2, height: '100%' }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" spacing={2}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={600}>{template.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                      {template.description}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                      File: {template.filename}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                      Variables: {template.variables.join(', ')}
                    </Typography>
                    <Stack direction="row" spacing={0.75} sx={{ mt: 0.75 }}>
                      <Chip
                        label={template.id}
                        size="small"
                        variant="outlined"
                        sx={{ borderColor: '#d4a12d', color: '#8a6405', fontSize: 11 }}
                      />
                    </Stack>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                      Last Modified: {template.last_modified_at || '—'}
                    </Typography>
                  </Box>
                  <Chip
                    label={template.is_customized ? 'Customized' : 'Default'}
                    size="small"
                    color={template.is_customized ? 'warning' : 'default'}
                    variant={template.is_customized ? 'filled' : 'outlined'}
                  />
                </Stack>
              </CardContent>
              <CardActions sx={{ px: 2, pb: 2, pt: 0 }}>
                <Stack direction="row" spacing={1} flexWrap="wrap">
                  <Button size="small" variant="outlined" startIcon={<EditIcon />} onClick={() => void openTemplateEditor(template.id)} disabled={!canEditTemplates}>
                    Customize
                  </Button>
                  <Button size="small" variant="text" onClick={() => void openTemplateEditor(template.id)}>
                    Preview
                  </Button>
                  <Button
                    size="small"
                    variant="contained"
                    sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
                    onClick={() => handleGenerateTemplatePdf(template.id)}
                    disabled={generatingTemplatePdf}
                  >
                    {generatingTemplatePdf && pendingGenerateTemplateId === template.id ? 'Generating…' : 'Generate PDF'}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    sx={{ borderColor: '#2e7d32', color: '#2e7d32' }}
                    onClick={() => handleExportTemplateExcel(template.id)}
                    disabled={generatingTemplateExcel}
                  >
                    {generatingTemplateExcel && pendingGenerateTemplateId === template.id ? 'Exporting…' : 'Export to Excel'}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<ShareIcon />}
                    sx={{ borderColor: '#1565c0', color: '#1565c0' }}
                    onClick={() => openShareDialogForTemplate(template.id)}
                  >
                    Share
                  </Button>
                  <Button
                    size="small"
                    color="warning"
                    disabled={!canEditTemplates}
                    onClick={async () => {
                      try {
                        await reportsApi.resetTemplate(template.id);
                        await refreshTemplates();
                        setTemplateSuccess(`${template.name} reset to default.`);
                      } catch (err: any) {
                        setTemplateError(err?.response?.data?.message || err?.message || 'Failed to delete custom template override.');
                      }
                    }}
                  >
                    Delete
                  </Button>
                </Stack>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Dialog open={templateDialogOpen} onClose={closeTemplateEditor} fullWidth maxWidth="lg">
        <DialogTitle>
          {activeTemplate ? `Edit ${activeTemplate.name}` : 'Edit Report Template'}
        </DialogTitle>
        <DialogContent dividers>
          {loadingTemplateEditor ? (
            <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
          ) : (
            <Stack spacing={2}>
              {templateError && <Alert severity="error">{templateError}</Alert>}
              {templateSuccess && <Alert severity="success" onClose={() => setTemplateSuccess(null)}>{templateSuccess}</Alert>}
              {activeTemplate && (
                <Alert severity="info">
                  Visual mode lets you design without code. Code mode is optional for advanced users. Available variables: {activeTemplate.variables.join(', ')}.
                </Alert>
              )}
              <Stack direction="row" spacing={1}>
                <Button variant={designerMode === 'visual' ? 'contained' : 'outlined'} onClick={() => setDesignerMode('visual')}>
                  Visual Designer
                </Button>
                <Button variant={designerMode === 'code' ? 'contained' : 'outlined'} onClick={() => setDesignerMode('code')}>
                  Code (Advanced)
                </Button>
                <Button
                  variant="outlined"
                  color="success"
                  onClick={() => {
                    setContextPickerMode('excel');
                    setPendingGenerateTemplateId(activeTemplate?.id || selectedBuilderTemplateId);
                    setContextPickerOpen(true);
                  }}
                  disabled={generatingTemplateExcel}
                >
                  {generatingTemplateExcel ? 'Exporting…' : 'Export to Excel'}
                </Button>
              </Stack>

              {designerMode === 'visual' ? (
                <Grid container spacing={2}>
                  <Grid item xs={12} md={4}>
                    <TextField fullWidth size="small" label="Report Title" value={visualDraft.reportTitle} onChange={(e) => setVisualDraft((p) => ({ ...p, reportTitle: e.target.value }))} />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField fullWidth size="small" label="Header Subtitle" value={visualDraft.subtitle} onChange={(e) => setVisualDraft((p) => ({ ...p, subtitle: e.target.value }))} />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField fullWidth size="small" label="Primary Color (Hex)" value={visualDraft.primaryColor} onChange={(e) => setVisualDraft((p) => ({ ...p, primaryColor: e.target.value }))} />
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Font Family</InputLabel>
                      <Select
                        value={visualDraft.fontFamily}
                        label="Font Family"
                        onChange={(e) => setVisualDraft((p) => ({ ...p, fontFamily: e.target.value }))}
                      >
                        {VISUAL_FONTS.map((font) => (
                          <MenuItem key={font} value={font}>
                            <span style={{ fontFamily: font }}>{font.split(',')[0]}</span>
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <FormControl fullWidth size="small">
                      <InputLabel>Page Orientation</InputLabel>
                      <Select
                        value={visualDraft.orientation}
                        label="Page Orientation"
                        onChange={(e) => setVisualDraft((p) => ({ ...p, orientation: e.target.value as 'portrait' | 'landscape' }))}
                      >
                        <MenuItem value="portrait">Portrait</MenuItem>
                        <MenuItem value="landscape">Landscape</MenuItem>
                      </Select>
                    </FormControl>
                  </Grid>
                  <Grid item xs={12} md={4}>
                    <TextField
                      fullWidth
                      size="small"
                      label="Watermark (Optional)"
                      value={visualDraft.watermarkText}
                      onChange={(e) => setVisualDraft((p) => ({ ...p, watermarkText: e.target.value }))}
                    />
                  </Grid>
                  <Grid item xs={12}>
                    <TextField fullWidth size="small" label="Footer Note" value={visualDraft.footerNote} onChange={(e) => setVisualDraft((p) => ({ ...p, footerNote: e.target.value }))} />
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Button component="label" variant="outlined" startIcon={<UploadFileIcon />}>
                        Upload Logo
                        <input hidden type="file" accept="image/*" onChange={handleLogoUpload} />
                      </Button>
                      {visualDraft.logoDataUrl && (
                        <Button variant="text" color="warning" onClick={() => setVisualDraft((p) => ({ ...p, logoDataUrl: '' }))}>
                          Clear Uploaded Logo
                        </Button>
                      )}
                    </Stack>
                  </Grid>
                  <Grid item xs={12}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                      <FormControlLabel control={<Checkbox checked={visualDraft.showLogo} onChange={(e) => setVisualDraft((p) => ({ ...p, showLogo: e.target.checked }))} />} label="Show Logo" />
                      <FormControlLabel control={<Checkbox checked={visualDraft.showPageNumbers} onChange={(e) => setVisualDraft((p) => ({ ...p, showPageNumbers: e.target.checked }))} />} label="Show Page Numbers" />
                      {activeTemplate?.id === 'estimate_quote_pdf' && (
                        <>
                          <FormControlLabel control={<Checkbox checked={visualDraft.showScope} onChange={(e) => setVisualDraft((p) => ({ ...p, showScope: e.target.checked }))} />} label="Show Scope of Work" />
                          <FormControlLabel control={<Checkbox checked={visualDraft.showAssumptions} onChange={(e) => setVisualDraft((p) => ({ ...p, showAssumptions: e.target.checked }))} />} label="Show Assumptions" />
                          <FormControlLabel control={<Checkbox checked={visualDraft.showExclusions} onChange={(e) => setVisualDraft((p) => ({ ...p, showExclusions: e.target.checked }))} />} label="Show Exclusions" />
                          <FormControlLabel control={<Checkbox checked={visualDraft.showNotes} onChange={(e) => setVisualDraft((p) => ({ ...p, showNotes: e.target.checked }))} />} label="Show Additional Notes" />
                        </>
                      )}
                    </Stack>
                  </Grid>

                  <Grid item xs={12} md={4}>
                    <Card variant="outlined" sx={{ borderRadius: 2 }}>
                      <CardContent>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                          Block Library
                        </Typography>
                        <Stack spacing={1}>
                          {BLOCK_LIBRARY.map((item) => (
                            <Button key={item.type} size="small" variant="outlined" onClick={() => addBlock(item.type)}>
                              Add {item.label}
                            </Button>
                          ))}
                        </Stack>
                      </CardContent>
                    </Card>
                  </Grid>

                  <Grid item xs={12} md={8}>
                    <Card variant="outlined" sx={{ borderRadius: 2 }}>
                      <CardContent>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                          Blocks (drag-and-drop ready order controls)
                        </Typography>
                        <Stack spacing={1}>
                          {visualDraft.blocks.map((block, idx) => {
                            return (
                              <Stack key={block.id} spacing={1} sx={{ border: '1px solid #e5e7eb', borderRadius: 1, p: 1 }}>
                                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                                  <Typography variant="body2" sx={{ fontWeight: 600 }}>{block.title || block.type}</Typography>
                                  <Stack direction="row" spacing={0.5}>
                                    <Button size="small" variant="text" disabled={idx === 0} onClick={() => moveBlock(block.id, -1)} startIcon={<ArrowUpwardIcon fontSize="small" />}>
                                      Up
                                    </Button>
                                    <Button size="small" variant="text" disabled={idx === visualDraft.blocks.length - 1} onClick={() => moveBlock(block.id, 1)} startIcon={<ArrowDownwardIcon fontSize="small" />}>
                                      Down
                                    </Button>
                                    <Button size="small" color="error" onClick={() => removeBlock(block.id)}>Delete</Button>
                                  </Stack>
                                </Stack>
                                <Grid container spacing={1}>
                                  <Grid item xs={12} md={4}>
                                    <TextField size="small" fullWidth label="Block Title" value={block.title} onChange={(e) => updateBlock(block.id, { title: e.target.value })} />
                                  </Grid>
                                  <Grid item xs={12} md={4}>
                                    <FormControl fullWidth size="small">
                                      <InputLabel>Data Source</InputLabel>
                                      <Select
                                        value={block.data_source || 'custom'}
                                        label="Data Source"
                                        onChange={(e) => updateBlock(block.id, { data_source: e.target.value })}
                                      >
                                        {DATA_SOURCE_OPTIONS.map((source) => (
                                          <MenuItem key={source} value={source}>{source}</MenuItem>
                                        ))}
                                      </Select>
                                    </FormControl>
                                  </Grid>
                                  <Grid item xs={12} md={4}>
                                    <FormControlLabel
                                      control={<Checkbox checked={block.visible !== false} onChange={(e) => updateBlock(block.id, { visible: e.target.checked })} />}
                                      label="Visible"
                                    />
                                  </Grid>
                                </Grid>
                                <Stack direction="row" spacing={0.5}>
                                  <TextField
                                    size="small"
                                    fullWidth
                                    label="Description / Notes"
                                    value={block.description || ''}
                                    onChange={(e) => updateBlock(block.id, { description: e.target.value })}
                                  />
                                </Stack>
                              </Stack>
                            );
                          })}
                        </Stack>
                      </CardContent>
                    </Card>
                  </Grid>

                  <Grid item xs={12} md={5}>
                    <Card variant="outlined" sx={{ borderRadius: 2 }}>
                      <CardContent>
                        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                          Legacy Section Order
                        </Typography>
                        <Stack spacing={1}>
                          {visualDraft.sectionOrder.map((sectionKey, idx) => {
                            const labels = activeTemplate?.id === 'purchase_order_pdf' ? PO_SECTION_LABELS : ESTIMATE_SECTION_LABELS;
                            const label = labels[sectionKey] || sectionKey;
                            return (
                              <Stack key={sectionKey} direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ border: '1px solid #e5e7eb', borderRadius: 1, px: 1, py: 0.5 }}>
                                <Typography variant="body2">{label}</Typography>
                                <Stack direction="row" spacing={0.5}>
                                  <Button size="small" variant="text" disabled={idx === 0} onClick={() => moveVisualSection(sectionKey, -1)} startIcon={<ArrowUpwardIcon fontSize="small" />}>
                                    Up
                                  </Button>
                                  <Button size="small" variant="text" disabled={idx === visualDraft.sectionOrder.length - 1} onClick={() => moveVisualSection(sectionKey, 1)} startIcon={<ArrowDownwardIcon fontSize="small" />}>
                                    Down
                                  </Button>
                                </Stack>
                              </Stack>
                            );
                          })}
                        </Stack>
                      </CardContent>
                    </Card>
                  </Grid>

                  <Grid item xs={12} md={7}>
                    <Card variant="outlined" sx={{ borderRadius: 2 }}>
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                          <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                            Live Preview (Real Data)
                          </Typography>
                          <Stack direction="row" spacing={1}>
                            <Button
                              size="small"
                              variant="outlined"
                              onClick={() => {
                                setContextPickerMode('preview');
                                setPendingGenerateTemplateId(activeTemplate?.id || selectedBuilderTemplateId);
                                setContextPickerOpen(true);
                              }}
                            >
                              Select Context
                            </Button>
                            <Button size="small" variant="contained" sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }} onClick={() => void refreshLivePreview()}>
                              Refresh Preview
                            </Button>
                          </Stack>
                        </Stack>

                        {!previewSelectionByTemplate[activeTemplate?.id || ''] && (
                          <Alert severity="info" sx={{ mb: 1 }}>
                            Select a project or RFP to see live preview. If not selected, the system attempts to use most recent data.
                          </Alert>
                        )}

                        {livePreviewError && <Alert severity="warning" sx={{ mb: 1 }}>{livePreviewError}</Alert>}

                        <Box sx={{ border: '1px solid #e5e7eb', borderRadius: 1, p: 1.25, minHeight: 420, maxHeight: 520, overflowY: 'auto', backgroundColor: '#fcfcfd' }}>
                          {livePreviewLoading ? (
                            <Stack spacing={1.25}>
                              <Skeleton variant="rounded" height={52} />
                              <Skeleton variant="rounded" height={120} />
                              <Skeleton variant="rounded" height={180} />
                            </Stack>
                          ) : livePreviewPayload?.layout_config?.blocks?.length ? (
                            <Stack spacing={1.25}>
                              {livePreviewPayload.layout_config.blocks.map((block: any, index: number) => (
                                <ReportBlockRenderer key={block.id || `${block.type}-${index}`} block={block} contextData={livePreviewPayload.context || {}} />
                              ))}
                            </Stack>
                          ) : (
                            <Typography variant="body2" color="text.secondary">
                              No preview data yet. Click Refresh Preview.
                            </Typography>
                          )}
                        </Box>
                      </CardContent>
                    </Card>
                  </Grid>
                </Grid>
              ) : (
                <TextField
                  fullWidth
                  multiline
                  minRows={24}
                  maxRows={36}
                  value={templateContentDraft}
                  onChange={(e) => setTemplateContentDraft(e.target.value)}
                  placeholder="Enter report HTML template..."
                  spellCheck={false}
                  sx={{ '& .MuiInputBase-input': { fontFamily: 'Consolas, monospace', fontSize: 13 } }}
                />
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={closeTemplateEditor} disabled={savingTemplate || resettingTemplate}>Close</Button>
          <Button color="warning" onClick={handleResetTemplate} disabled={!canEditTemplates || !activeTemplate || loadingTemplateEditor || savingTemplate || resettingTemplate}>
            {resettingTemplate ? 'Resetting…' : 'Reset to Default'}
          </Button>
          <Button variant="contained" onClick={handleSaveTemplate} disabled={!canEditTemplates || !activeTemplate || loadingTemplateEditor || savingTemplate || resettingTemplate || (designerMode === 'code' && !templateContentDraft.trim())}>
            {savingTemplate ? 'Saving…' : 'Save Template'}
          </Button>
        </DialogActions>
      </Dialog>

      <ReportContextPicker
        open={contextPickerOpen}
        reportType={pendingGenerateTemplateId}
        onClose={() => setContextPickerOpen(false)}
        onConfirm={handleConfirmGenerationContext}
      />

      <ReportShareDialog
        open={shareDialogOpen}
        reportName={availableTemplates.find((tpl) => tpl.id === pendingGenerateTemplateId)?.name || String(pendingGenerateTemplateId)}
        loading={generatingShareLink}
        error={shareDialogError}
        generatedLink={generatedShareUrl}
        onClose={() => {
          setShareDialogOpen(false);
          setShareDialogError(null);
        }}
        onGenerate={handleGenerateShareLink}
      />

      <Dialog
        open={generationSuccessDialogOpen}
        onClose={() => setGenerationSuccessDialogOpen(false)}
        fullWidth
        maxWidth="xs"
      >
        <DialogTitle>Report Generated</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary">
            Your report files are ready. You can download PDF and Excel, or view the PDF in a browser tab.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setGenerationSuccessDialogOpen(false)}>Generate Another</Button>
          <Button
            variant="outlined"
            startIcon={<ShareIcon />}
            onClick={() => {
              if (!lastGeneratedSelection || !lastGeneratedTemplateId) {
                setTemplateError('Generate a report first, then create a share link.');
                return;
              }
              setPendingGenerateTemplateId(lastGeneratedTemplateId);
              setPendingShareSelection(lastGeneratedSelection);
              setGeneratedShareUrl(null);
              setShareDialogError(null);
              setShareDialogOpen(true);
            }}
          >
            Share
          </Button>
          <Button
            variant="outlined"
            disabled={!generatedPdfUrl}
            onClick={() => {
              if (generatedPdfUrl) {
                window.open(generatedPdfUrl, '_blank', 'noopener,noreferrer');
              }
            }}
          >
            View in Browser
          </Button>
          <Button
            variant="outlined"
            color="success"
            disabled={!generatedExcelUrl}
            onClick={() => {
              if (!generatedExcelUrl) return;
              const link = document.createElement('a');
              link.href = generatedExcelUrl;
              link.download = generatedExcelFilename || 'report.xlsx';
              document.body.appendChild(link);
              link.click();
              link.remove();
            }}
          >
            Download Excel
          </Button>
          <Button
            variant="contained"
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
            disabled={!generatedPdfUrl}
            onClick={() => {
              if (!generatedPdfUrl) return;
              const link = document.createElement('a');
              link.href = generatedPdfUrl;
              link.download = generatedPdfFilename || 'report.pdf';
              document.body.appendChild(link);
              link.click();
              link.remove();
            }}
          >
            Download PDF
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );

  return (
    <Box sx={{ p: 4, maxWidth: 1100, mx: 'auto' }}>
      {/* Page header */}
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5" fontWeight={700} sx={{ color: 'text.primary' }}>
            Reports
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Generate and download reports. Use Quick Start Report Builder to create or customize report layouts.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="contained"
            startIcon={<AutoFixHighIcon />}
            onClick={() => setBuilderOpen(true)}
            sx={{ bgcolor: '#7C3AED', '&:hover': { bgcolor: '#6D28D9' } }}
          >
            Drag &amp; Drop Builder
          </Button>
          <Button
            variant="outlined"
            startIcon={<AddIcon />}
            onClick={openCreateReportMenu}
            title="Pick a report type to edit"
            sx={{
              bordercolor: 'primary.main',
              color: 'primary.main',
              '&:hover': {
                bordercolor: 'primary.main',
                backgroundColor: 'rgba(217, 119, 87, 0.06)',
              },
            }}
          >
            Open Report Builder
          </Button>
        </Stack>
      </Stack>

      <Menu
        anchorEl={createReportMenuAnchor}
        open={Boolean(createReportMenuAnchor)}
        onClose={closeCreateReportMenu}
      >
        {availableTemplates.map((template) => (
          <MenuItem key={template.id} onClick={() => void handleCreateReportFromTemplate(template.id)}>
            {template.name}
          </MenuItem>
        ))}
      </Menu>

      {reportsError && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {reportsError}
        </Alert>
      )}

      {loadingReports ? (
        <Box display="flex" justifyContent="center" py={6}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          {renderTemplateManager()}

          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5, textTransform: 'uppercase', letterSpacing: 1, fontSize: 11 }}>
            Quick Actions
          </Typography>
          <Card variant="outlined" sx={{ borderRadius: 2, mb: 3, bordercolor: 'primary.main' }}>
            <CardContent>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
                <FormControl size="small" sx={{ minWidth: 280 }}>
                  <InputLabel>Project</InputLabel>
                  <Select
                    value={quickBidPackageProjectId}
                    label="Project"
                    onChange={(event) => setQuickBidPackageProjectId(event.target.value as number | '')}
                  >
                    <MenuItem value="">— Select project —</MenuItem>
                    {projects.map((project) => (
                      <MenuItem key={project.id} value={project.id}>
                        {getProjectDisplayName(project)}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <Button
                  variant="contained"
                  startIcon={<ReceiptLongIcon />}
                  sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
                  onClick={() => void openQuickBidPackageDialog()}
                >
                  Generate Full Bid Package
                </Button>
              </Stack>
            </CardContent>
          </Card>

          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5, textTransform: 'uppercase', letterSpacing: 1, fontSize: 11 }}>
            Shared Reports
          </Typography>
          <Card variant="outlined" sx={{ borderRadius: 2, mb: 3 }}>
            <CardContent>
              {sharedReports.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No shared links yet. Generate a report and click Share to create your first secure link.
                </Typography>
              ) : (
                <Stack spacing={1.25}>
                  {sharedReports.map((share) => (
                    <Box key={share.id} sx={{ border: '1px solid #e5e7eb', borderRadius: 1, p: 1.25 }}>
                      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} justifyContent="space-between" alignItems={{ md: 'center' }}>
                        <Box sx={{ minWidth: 0 }}>
                          <Stack direction="row" spacing={0.75} sx={{ mb: 0.5 }}>
                            <Chip label={share.report_type} size="small" variant="outlined" />
                            <Chip
                              label={share.expires_at ? `Expires ${new Date(share.expires_at).toLocaleDateString()}` : 'Never expires'}
                              size="small"
                              color={share.expires_at ? 'default' : 'success'}
                              variant="outlined"
                            />
                            {share.is_password_protected ? <Chip label="Password" size="small" color="warning" /> : null}
                          </Stack>
                          <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                            {share.share_url}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            Views: {share.view_count} • Created: {share.created_at ? new Date(share.created_at).toLocaleString() : '—'}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1}>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<ContentCopyIcon />}
                            onClick={() => void copyTextToClipboard(share.share_url)}
                          >
                            Copy
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            startIcon={<OpenInNewIcon />}
                            onClick={() => window.open(share.share_url, '_blank', 'noopener,noreferrer')}
                          >
                            Open
                          </Button>
                        </Stack>
                      </Stack>
                    </Box>
                  ))}
                </Stack>
              )}
            </CardContent>
          </Card>

          {/* Active estimate quote report */}
          {renderEstimateQuoteReport()}

          {/* Active PO report */}
          {renderPoReport()}

          {/* Placeholder cards */}
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1.5, textTransform: 'uppercase', letterSpacing: 1, fontSize: 11 }}>
            Additional Reports (Coming Soon)
          </Typography>
          <Stack spacing={2}>
            {reports
              .filter((r) => !r.enabled)
              .map((r) => renderPlaceholderCard(r))}
          </Stack>
        </>
      )}

      <BidPackageDialog
        open={bidPackageDialogOpen}
        projectName={projects.find((p) => p.id === Number(quickBidPackageProjectId))?.name || 'Selected Project'}
        loading={bidPackageLoading}
        error={bidPackageError}
        rfps={bidPackageRfps}
        onClose={() => {
          if (bidPackageLoading) return;
          setBidPackageDialogOpen(false);
          setBidPackageError(null);
        }}
        onConfirm={handleGenerateQuickBidPackage}
      />
      {builderOpen && (
        <ReportBuilder open={builderOpen} onClose={() => setBuilderOpen(false)} />
      )}
    </Box>
  );
};

export default ReportsPage;

