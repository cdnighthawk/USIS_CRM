import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Typography,
  Grid,
  Chip,
  Button,
  Card,
  CardContent,
  Divider,
  CircularProgress,
  Alert,
  Tabs,
  Tab,
  Autocomplete,
  TextField,
  Stack,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from '@mui/material';
import {
  ArrowBack,
  Business,
  LocationOn,
  CalendarToday,
  AttachMoney,
  Info,
  Help,
  PictureAsPdf,
  Description,
  Assignment,
  RateReview as RateReviewIcon,
} from '@mui/icons-material';
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
} from '@mui/material';
import api from '../services/api';
import { reportsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';
import RfiTab from './RfiTab';
import DrawingsTab from './DrawingsTab';
import DocumentsTab from './DocumentsTab';
import SpecsTab from './SpecsTab';
import SubmittalsTab from './SubmittalsTab';
import PrimeContractForm from './PrimeContractForm';
import ChangeOrdersTab from './ChangeOrdersTab';
import EstimateTab from './EstimateTab';
import BudgetTab from './projects/BudgetTab';
import AIInsightsCard from './projects/AIInsightsCard';
import ProjectContactsTab from './projects/ProjectContactsTab';
import PurchaseOrdersTab from './projects/PurchaseOrdersTab';
import SubcontractsTab from './projects/SubcontractsTab';
import ProjectRFPTab from './projects/ProjectRFPTab';
import BidPackageDialog, { type BidPackageDialogPayload, type BidPackageRfpOption } from './reports/BidPackageDialog';
import Toast from './Toast';
import ChatBot from './ChatBot';
import LeadBidCard from './LeadBidCard';
import BCIngestButton, { type StagedFile } from './BCIngestButton';
import BCIngestReviewDialog, { type IngestResult } from './BCIngestReviewDialog';
import PortalInviteModal from './PortalInviteModal';
import PunchListTab from '../pages/QualityCompliance/PunchListTab';
import ProjectScheduleView from '../pages/Scheduling/ProjectScheduleView';
import OfflineStatusIndicator from './OfflineStatusIndicator';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`project-tabpanel-${index}`}
      aria-labelledby={`project-tab-${index}`}
      {...other}
    >
      {value === index && (
        <Box sx={{ p: 0 }}>
          {children}
        </Box>
      )}
    </div>
  );
}

function a11yProps(index: number) {
  return {
    id: `project-tab-${index}`,
    'aria-controls': `project-tabpanel-${index}`,
  };
}

interface ProcurementPlaceholderProps {
  title: string;
  description: string;
  buttonLabel: string;
}

function ProcurementPlaceholder({ title, description, buttonLabel }: ProcurementPlaceholderProps) {
  return (
    <Card sx={{ p: 0 }}>
      <CardContent sx={{ p: 3 }}>
        <Stack spacing={2}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
            <Box>
              <Typography variant="h6" fontWeight={600}>
                {title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {description}
              </Typography>
            </Box>
            <Chip label="Coming Soon" color="warning" variant="outlined" />
          </Box>

          <Box>
            <Button
              variant="contained"
              disabled
            >
              {buttonLabel}
            </Button>
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

interface JobCostCode {
  id: number;
  code: string;
  title: string;
  level: number;
  created_at: string;
}

interface Lead {
  id: number;
  projectNumber: string;
  projectName: string;
  clientName: string;
  status: string;
  submissionState: string;
  outcomeState?: string;
  priority: string;
  dueDate: string;
  dueDateFormatted?: string;
  estimatedValue: number;
  winProbability: number;
  location: string;
  locationCity: string;
  locationState: string;
  locationCountry?: string;
  locationStreetNumber?: string;
  locationStreetName?: string;
  locationSuite?: string;
  locationZip?: string;
  trade: string;
  marketSector: string;
  architect: string;
  engineer: string;
  propertyOwner: string;
  propertyTenant?: string;
  projectInformation: string;
  tradeSpecificInstructions?: string;
  additionalInfo?: string;
  createdAt: string;
  updatedAt: string;
  invitedAt?: string;
  expectedStartAt?: string;
  expectedFinishAt?: string;
  contractStartAt?: string;
  contractDuration?: number;
  averageCrewSize?: number;
  estimatingHours?: number;
  feePercentage?: number;
  profitMargin?: number;
  finalValue?: number;
  followUpAt?: string;
  jobWalkAt?: string;
  rfisDueAt?: string;
  projectSize?: number;
  isNdaRequired?: boolean;
  projectIsPublic?: boolean;
  isSealedBidding?: boolean;
  requestType?: string;
  source?: string;
  defaultCurrency?: string;
  autodeskOpportunityId?: string;
  autodeskProjectId?: string;
}

const ProjectDetails: React.FC = () => {
  const { user } = useAuth();
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const projectId = id ? Number(id) : undefined;
  const navigate = useNavigate();
  const [project, setProject] = useState<Lead | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const getInitialTab = () => {
    const params = new URLSearchParams(location.search);
    const tab = Number(params.get('tab') || 0);
    return Number.isFinite(tab) ? tab : 0;
  };

  const [activeTab, setActiveTab] = useState(getInitialTab);
  const [contractSubTab, setContractSubTab] = useState(0);
  const [procurementSubTab, setProcurementSubTab] = useState(0);
  const [documentationSubTab, setDocumentationSubTab] = useState(0);
  const [jobCostCodes, setJobCostCodes] = useState<JobCostCode[]>([]);
  const [allJobCostCodes, setAllJobCostCodes] = useState<JobCostCode[]>([]);
  const [suggestedJobCostCodes, setSuggestedJobCostCodes] = useState<JobCostCode[]>([]);
  const [jobCostCodesLoading, setJobCostCodesLoading] = useState(false);
  const [jobCostCodesSaving, setJobCostCodesSaving] = useState(false);
  const [jobCostCodesMessage, setJobCostCodesMessage] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<{ type: string; message: string }[]>([]);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [pendingStatus, setPendingStatus] = useState('');
  const [bidPackageDialogOpen, setBidPackageDialogOpen] = useState(false);
  const [portalInviteOpen, setPortalInviteOpen] = useState(false);
  const [bidPackageLoading, setBidPackageLoading] = useState(false);
  const [bidPackageError, setBidPackageError] = useState<string | null>(null);
  const [projectRfps, setProjectRfps] = useState<BidPackageRfpOption[]>([]);
  const [bidCardStatus, setBidCardStatus] = useState<string | null>(null);
  const [autodeskSaving, setAutodeskSaving] = useState(false);
  const [autodeskConnecting, setAutodeskConnecting] = useState(false);

  // BuildingConnected zip ingest state
  const [bcIngestSession, setBcIngestSession] = useState<{ sessionId: string; files: StagedFile[] } | null>(null);
  const [bcReviewOpen, setBcReviewOpen] = useState(false);

  const canProjectsTab = hasTabAccess(user, 'projects');
  const canEstimatesTab = hasTabAccess(user, 'estimates');
  const canDocumentsTab = hasTabAccess(user, 'documents');
  const canRfisTab = hasTabAccess(user, 'rfis');
  const canSubmittalsTab = hasTabAccess(user, 'submittals');
  const canProcurementTab = hasTabAccess(user, 'procurement');
  const canFinancialsTab = hasTabAccess(user, 'financials');
  const canContactsTab = hasTabAccess(user, 'contacts');
  const canRfpsTab = hasTabAccess(user, 'rfps');

  // Determine source page from URL search params
  const searchParams = new URLSearchParams(window.location.search);
  const source = searchParams.get('context') || searchParams.get('from') || 'leads';
  const isLeadContext = source === 'leads';
  const isEstimateContext = source === 'estimates';
  const showContractManagementTabs = !isLeadContext && !isEstimateContext;
  
  const getBackButton = () => {
    if (source === 'active-projects') {
      return {
        text: 'Back to Active Projects',
        path: '/active-projects'
      };
    }
    if (source === 'estimates') {
      return {
        text: 'Back to Estimates',
        path: '/estimates'
      };
    }
    return {
      text: 'Back to Leads',
      path: '/leads'
    };
  };

  const backButtonConfig = getBackButton();

  useEffect(() => {
    if (isLeadContext && [4, 8, 10, 11].includes(activeTab)) {
      setActiveTab(0);
    }
    if (isEstimateContext && [4, 9, 10, 11].includes(activeTab)) {
      setActiveTab(0);
    }
    if (isLeadContext && contractSubTab !== 0) {
      setContractSubTab(0);
    }
    if (isEstimateContext && contractSubTab !== 0) {
      setContractSubTab(0);
    }
  }, [activeTab, contractSubTab, isLeadContext, isEstimateContext]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tab = Number(params.get('tab') || 0);
    if (Number.isFinite(tab) && tab !== activeTab) {
      setActiveTab(tab);
    }
  }, [location.search]);

  // Fetch job cost codes when component loads or when contract tab opens
  useEffect(() => {
    if (activeTab === 0 && jobCostCodes.length === 0 && project?.id) {
      const fetchJobCostCodes = async () => {
        try {
          setJobCostCodesLoading(true);
          const [selectedResponse, suggestedResponse, allResponse] = await Promise.allSettled([
            api.get(`/job-cost-codes/project/${project.id}/selected`),
            api.get(`/job-cost-codes/applicable/${project.id}`),
            api.get('/job-cost-codes?limit=500'),
          ]);

          const selectedCodes = selectedResponse.status === 'fulfilled'
            ? (selectedResponse.value.data?.data || [])
            : [];
          const suggestedCodes = suggestedResponse.status === 'fulfilled'
            ? (suggestedResponse.value.data?.data || [])
            : [];
          const masterCodes = allResponse.status === 'fulfilled'
            ? (allResponse.value.data?.data || allResponse.value.data || [])
            : [];

          setAllJobCostCodes(masterCodes);
          setSuggestedJobCostCodes(suggestedCodes);
          setJobCostCodes(selectedCodes.length > 0 ? selectedCodes : suggestedCodes);
        } catch (err) {
          console.error('Error fetching job cost codes:', err);
          // Fallback to all codes if applicable endpoint fails
          try {
            const fallbackResponse = await api.get('/job-cost-codes');
            const fallbackCodes = fallbackResponse.data?.data || fallbackResponse.data || [];
            setAllJobCostCodes(fallbackCodes);
            setSuggestedJobCostCodes([]);
            setJobCostCodes(fallbackCodes);
          } catch (fallbackErr) {
            console.error('Fallback fetch also failed:', fallbackErr);
          }
        } finally {
          setJobCostCodesLoading(false);
        }
      };
      fetchJobCostCodes();
    }
  }, [activeTab, jobCostCodes.length, project?.id]);

  const saveProjectJobCostCodes = async () => {
    if (!project?.id) return;

    try {
      setJobCostCodesSaving(true);
      setJobCostCodesMessage(null);
      const response = await api.put(`/job-cost-codes/project/${project.id}/selected`, {
        job_cost_code_ids: jobCostCodes.map((code) => code.id),
      });
      setJobCostCodes(response.data || []);
      setJobCostCodesMessage('Project job cost codes saved successfully.');
    } catch (err) {
      console.error('Error saving project job cost codes:', err);
      setJobCostCodesMessage('Failed to save project job cost codes.');
    } finally {
      setJobCostCodesSaving(false);
    }
  };

  const loadProjectDetails = useCallback(async (showLoading = true) => {
    if (!id) return;

    const projectId = parseInt(id, 10);
    if (isNaN(projectId) || projectId <= 0) {
      setError('Invalid project ID');
      setLoading(false);
      return;
    }

    try {
      if (showLoading) {
        setLoading(true);
      }
      setError(null);

      const response = await api.getProjectDetails(projectId);
      const data = response.data;

      const estimatedValue = typeof data.estimated_value === 'string'
        ? parseFloat(data.estimated_value)
        : data.estimated_value;

      const mappedProject: Lead = {
        id: data.id,
        projectNumber: data.project_number,
        projectName: data.project_name,
        clientName: data.client_name,
        status: data.status || 'active',
        submissionState: data.submission_state || 'active',
        outcomeState: data.outcome_state || 'pending',
        priority: data.priority || 'medium',
        dueDate: data.due_date,
        dueDateFormatted: data.due_date ? new Date(data.due_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '',
        estimatedValue: estimatedValue,
        winProbability: data.win_probability || 0,
        location: data.location,
        locationCity: data.location_city,
        locationState: data.location_state,
        locationCountry: data.location_country || 'USA',
        locationStreetNumber: data.location_street_number,
        locationStreetName: data.location_street_name,
        locationSuite: data.location_suite,
        locationZip: data.location_zip,
        trade: data.trade,
        marketSector: data.market_sector,
        architect: data.architect,
        engineer: data.engineer,
        propertyOwner: data.property_owner,
        propertyTenant: data.property_tenant || data.client_name,
        projectInformation: data.project_information || '',
        tradeSpecificInstructions: data.trade_specific_instructions || '',
        additionalInfo: data.additional_info || '',
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        invitedAt: data.invited_at,
        autodeskOpportunityId: data.autodesk_opportunity_id || '',
        autodeskProjectId: data.autodesk_project_id || '',
      };

      setProject(mappedProject);
      setPendingStatus(mappedProject.status || '');
    } catch (err: any) {
      console.error('Error fetching project details:', err);
      setError(`Failed to load project details: ${err.response?.data?.message || err.message}`);
    } finally {
      if (showLoading) {
        setLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    loadProjectDetails(true);
  }, [loadProjectDetails]);

  useEffect(() => {
    const loadBidCardStatus = async () => {
      if (!project?.id) return;
      try {
        const response = await api.get('/activity', { params: { project_id: project.id, limit: 25 } });
        const entries = Array.isArray(response?.data) ? response.data : response?.data?.data || [];
        const preferred = entries.find((entry: any) =>
          [
            'autodesk_auto_estimate_complete',
            'autodesk_documents_ingested',
            'document_uploaded',
            'autodesk_revision_changes_detected',
          ].includes(String(entry?.action_type || ''))
        );

        if (preferred?.description) {
          setBidCardStatus(preferred.description);
        } else if (project.autodeskOpportunityId) {
          setBidCardStatus('Autodesk linked — awaiting BC Will Submit webhook');
        } else {
          setBidCardStatus(null);
        }
      } catch {
        setBidCardStatus(project?.autodeskOpportunityId ? 'Autodesk linked — awaiting BC Will Submit webhook' : null);
      }
    };

    void loadBidCardStatus();
  }, [project?.id, project?.autodeskOpportunityId]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString();
  };

  const updateProjectStatus = async () => {
    if (!project?.id || !pendingStatus || pendingStatus === project.status) return;
    try {
      setStatusUpdating(true);
      const res = await api.put(`/projects/${project.id}`, { status: pendingStatus });
      const payload = res?.data || res;
      const updated = payload?.project || payload?.data;
      if (updated) {
        setProject((prev) => (prev ? { ...prev, status: updated.status || pendingStatus } : prev));
      } else {
        setProject((prev) => (prev ? { ...prev, status: pendingStatus } : prev));
      }
      setNotifications(payload?.notifications || []);
    } catch (err: any) {
      setNotifications([
        {
          type: 'error',
          message: err?.response?.data?.error || err?.message || 'Failed to update project status',
        },
      ]);
    } finally {
      setStatusUpdating(false);
    }
  };

  const saveAutodeskBidLink = async (payload: { autodeskOpportunityId: string; autodeskProjectId: string }) => {
    if (!project?.id) return;
    try {
      setAutodeskSaving(true);
      const response = await api.put(`/webhooks/autodesk/bids/${project.id}`, {
        context: isLeadContext ? 'lead' : 'project',
        autodesk_opportunity_id: payload.autodeskOpportunityId,
        autodesk_project_id: payload.autodeskProjectId,
      });
      const data = response?.data || response?.data?.data || response?.data;
      setProject((prev) =>
        prev
          ? {
              ...prev,
              autodeskOpportunityId: data?.autodesk_opportunity_id || payload.autodeskOpportunityId,
              autodeskProjectId: data?.autodesk_project_id || payload.autodeskProjectId,
            }
          : prev
      );
      setBidCardStatus('Autodesk bid link saved');
      setNotifications([{ type: 'success', message: 'Autodesk bid link saved successfully.' }]);
    } catch (err: any) {
      setNotifications([
        {
          type: 'error',
          message: err?.response?.data?.message || err?.message || 'Failed to save Autodesk bid link',
        },
      ]);
    } finally {
      setAutodeskSaving(false);
    }
  };

  const connectAutodeskAccount = async () => {
    try {
      setAutodeskConnecting(true);
      const response = await api.post('/webhooks/autodesk/oauth/start', {
        redirect_uri: `${window.location.origin}/api/webhooks/autodesk/oauth/callback`,
      });
      const authUrl = response?.data?.auth_url || response?.data?.data?.auth_url || response?.data?.auth_url || response?.auth_url;
      if (authUrl) {
        window.location.href = authUrl;
        return;
      }
      throw new Error('Autodesk authorization URL was not returned');
    } catch (err: any) {
      setNotifications([
        {
          type: 'error',
          message: err?.response?.data?.message || err?.message || 'Failed to start Autodesk OAuth flow',
        },
      ]);
      setAutodeskConnecting(false);
    }
  };

  const openBidPackageDialog = async () => {
    if (!project?.id) return;
    setBidPackageError(null);
    setBidPackageDialogOpen(true);
    try {
      const res = await api.get('/rfps', { params: { project_id: project.id } });
      const payload = (res as any)?.data || res;
      const rfpList = Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.rfps)
        ? payload.rfps
        : [];
      setProjectRfps(
        rfpList.map((rfp: any) => ({
          id: Number(rfp.id),
          title: String(rfp.title || `RFP #${rfp.id}`),
          status: String(rfp.status || ''),
          due_date: rfp.due_date || '',
        }))
      );
    } catch {
      setProjectRfps([]);
    }
  };

  const handleGenerateBidPackage = async (options: BidPackageDialogPayload) => {
    if (!project?.id) return;
    setBidPackageLoading(true);
    setBidPackageError(null);
    try {
      const response = await reportsApi.generateBidPackage(project.id, {
        rfp_ids: options.rfp_ids,
        include_takeoffs: options.include_takeoffs,
        include_drawings: options.include_drawings,
        notes: options.notes || '',
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const fileDate = new Date().toISOString().slice(0, 10);
      const safeProjectName = String(project.projectName || `Project_${project.id}`).replace(/\s+/g, '_');
      const filename = `Bid_Package_${safeProjectName}_${fileDate}.pdf`;
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      setBidPackageDialogOpen(false);
      setNotifications([{ type: 'success', message: `Bid package generated: ${filename}` }]);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to generate full bid package.';
      setBidPackageError(msg);
      setNotifications([{ type: 'error', message: msg }]);
    } finally {
      setBidPackageLoading(false);
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box>
        <Button
          variant="outlined"
          startIcon={<ArrowBack />}
          onClick={() => navigate(backButtonConfig.path)}
          sx={{ mb: 2 }}
        >
          {backButtonConfig.text}
        </Button>
        <Alert severity="error">{error}</Alert>
      </Box>
    );
  }

  if (!project) {
    return (
      <Box>
        <Button
          variant="outlined"
          startIcon={<ArrowBack />}
          onClick={() => navigate(backButtonConfig.path)}
          sx={{ mb: 2 }}
        >
          {backButtonConfig.text}
        </Button>
        <Alert severity="warning">Project not found</Alert>
      </Box>
    );
  }

  if (!canProjectsTab) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, bgcolor: '#fafafa', minHeight: '100vh' }}>
      <Toast notifications={notifications} onClear={() => setNotifications([])} />
      <Button
        variant="outlined"
        startIcon={<ArrowBack />}
        onClick={() => navigate(backButtonConfig.path)}
        color="primary"
      >
        {backButtonConfig.text}
      </Button>
      
      <Typography variant="h4" sx={{ mb: 3, fontWeight: 600 }}>
        {project.projectName}
      </Typography>
      <Box sx={{ mb: 2 }}>
        <OfflineStatusIndicator compact />
      </Box>

      {/* ── BuildingConnected Zip Ingest ── moved to Job Properties tab */}

      {bcIngestSession && project.id && (
        <BCIngestReviewDialog
          open={bcReviewOpen}
          projectId={project.id}
          sessionId={bcIngestSession.sessionId}
          files={bcIngestSession.files}
          onClose={() => {
            setBcReviewOpen(false);
            setBcIngestSession(null);
          }}
          onSuccess={(result: IngestResult) => {
            setBcReviewOpen(false);
            setBcIngestSession(null);
            const drawingCount = result.imported_drawings.length;
            const docCount = result.imported_documents.length;
            const errCount = result.errors.length;
            const msg =
              `BuildingConnected import complete: ` +
              `${drawingCount} drawing${drawingCount !== 1 ? 's' : ''}, ` +
              `${docCount} document${docCount !== 1 ? 's' : ''} imported` +
              (errCount > 0 ? ` (${errCount} error${errCount !== 1 ? 's' : ''})` : '') +
              `. ` +
              `Open the Drawings or Documents tab to review.`;
            setNotifications([{ type: errCount > 0 ? 'warning' : 'success', message: msg }]);
            // Auto-navigate to Drawings tab if drawings were imported
            if (drawingCount > 0) {
              setActiveTab(2); // Drawings tab index
            }
          }}
        />
      )}

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3 }} alignItems={{ xs: 'stretch', md: 'center' }}>
        <FormControl size="small" sx={{ minWidth: 220 }}>
          <InputLabel>Project Status</InputLabel>
          <Select
            value={pendingStatus}
            label="Project Status"
            onChange={(e) => setPendingStatus(String(e.target.value))}
          >
            <MenuItem value="lead">Lead</MenuItem>
            <MenuItem value="estimating">Estimating</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="closed">Closed</MenuItem>
          </Select>
        </FormControl>
        <Button
          variant="contained"
          color="primary"
          onClick={updateProjectStatus}
          disabled={statusUpdating || !pendingStatus || pendingStatus === project.status}
        >
          {statusUpdating ? 'Updating...' : 'Update Status'}
        </Button>
        <Button
          variant="outlined"
          startIcon={<PictureAsPdf />}
          onClick={() => void openBidPackageDialog()}
          color="primary"
        >
          Generate Full Bid Package
        </Button>
        <Button variant="outlined" onClick={() => setPortalInviteOpen(true)}>
          Invite to Portal
        </Button>
      </Stack>

      <BidPackageDialog
        open={bidPackageDialogOpen}
        projectName={project.projectName}
        loading={bidPackageLoading}
        error={bidPackageError}
        rfps={projectRfps}
        onClose={() => {
          if (bidPackageLoading) return;
          setBidPackageDialogOpen(false);
          setBidPackageError(null);
        }}
        onConfirm={handleGenerateBidPackage}
      />

      <PortalInviteModal
        open={portalInviteOpen}
        onClose={() => setPortalInviteOpen(false)}
        title="Invite vendors to portal"
        subtitle="Generate secure portal access from the project detail view."
        onInvited={(payload) => {
          setNotifications([
            {
              type: 'success',
              message: `Portal invite prepared for ${payload.companyName}`,
            },
          ]);
          setPortalInviteOpen(false);
        }}
      />

      {/* Tabs */}
      <Card sx={{ mb: 3 }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs 
            value={activeTab} 
            onChange={(_, newValue) => setActiveTab(newValue)}
            aria-label="project details tabs"
            variant="scrollable"
            scrollButtons="auto"
            sx={{
              '& .MuiTab-root': {
                color: '#666',
                '&.Mui-selected': {
                  color: 'primary.main',
                },
              },
              '& .MuiTabs-indicator': {
                backgroundColor: 'primary.main',
              },
            }}
          >
            <Tab 
              label="Job Properties" 
              {...a11yProps(0)}
              sx={!canProjectsTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label={isLeadContext || isEstimateContext ? 'Job Cost Codes' : 'Contract Management'} 
              {...a11yProps(1)}
              sx={!canProjectsTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Drawings" 
              {...a11yProps(2)}
              sx={!canDocumentsTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Specs" 
              {...a11yProps(3)}
              sx={!canDocumentsTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Submittals" 
              {...a11yProps(4)}
              sx={!canSubmittalsTab || isLeadContext || isEstimateContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="RFI" 
              {...a11yProps(5)}
              sx={!canRfisTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Estimate" 
              {...a11yProps(6)}
              sx={!canEstimatesTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Job Items" 
              {...a11yProps(7)}
              sx={!canEstimatesTab ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Budget" 
              {...a11yProps(8)}
              sx={!canFinancialsTab || isLeadContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Contacts" 
              {...a11yProps(9)}
              sx={!canContactsTab || isEstimateContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Documentation" 
              {...a11yProps(10)}
              sx={!canDocumentsTab || isLeadContext || isEstimateContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Procurement" 
              {...a11yProps(11)}
              sx={!canProcurementTab || isLeadContext || isEstimateContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="RFPs" 
              {...a11yProps(12)}
              sx={!canRfpsTab || isLeadContext ? { display: 'none' } : undefined}
            />
            <Tab 
              label="Documents" 
              {...a11yProps(13)}
            />
            <Tab 
              label="Schedule" 
              {...a11yProps(14)}
            />
            <Tab 
              label="Punch List" 
              {...a11yProps(15)}
            />
          </Tabs>
        </Box>

        <TabPanel value={activeTab} index={0}>
          <Box sx={{ p: 3 }}>
            <Typography variant="h5" fontWeight={600} sx={{ mb: 3 }}>
              Job Properties
            </Typography>
            <Grid container spacing={3}>
              {/* Project Dates */}
              <Grid size={{ xs: 12 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mb: 1, borderBottom: '1px solid #e0e0e0', pb: 0.5 }}>
                  Project Dates
                </Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Date Due" value={project?.dueDateFormatted || project?.dueDate || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Job Walk" value={project?.jobWalkAt || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="RFIs Due" value={project?.rfisDueAt || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Expected Start" value={project?.expectedStartAt || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Expected Finish" value={project?.expectedFinishAt || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Date Invited" value={project?.invitedAt || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>

              {/* General Info */}
              <Grid size={{ xs: 12 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mb: 1, borderBottom: '1px solid #e0e0e0', pb: 0.5, mt: 1 }}>
                  General Info
                </Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Request Type" value={project?.requestType || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Number" value={project?.projectNumber || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Status" value={project?.status || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 8 }}>
                <TextField size="small" label="Project Name" value={project?.projectName || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Client" value={project?.clientName || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Trade Name(s)" value={project?.trade || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Market Sector" value={project?.marketSector || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 4 }}>
                <TextField size="small" label="Project Size" value={project?.projectSize ? `${project.projectSize.toLocaleString()} sq. ft.` : '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField size="small" label="Location" value={project?.location || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField size="small" multiline minRows={3} label="Project Information" value={project?.projectInformation || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField size="small" multiline minRows={3} label="Trade Specific Instructions" value={project?.tradeSpecificInstructions || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>

              {/* Related Organizations */}
              <Grid size={{ xs: 12 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mb: 1, borderBottom: '1px solid #e0e0e0', pb: 0.5, mt: 1 }}>
                  Related Organizations
                </Typography>
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField size="small" label="Architect" value={project?.architect || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField size="small" label="Engineer" value={project?.engineer || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField size="small" label="Property Owner" value={project?.propertyOwner || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
              <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                <TextField size="small" label="Property Tenant" value={project?.propertyTenant || '—'} InputProps={{ readOnly: true }} fullWidth />
              </Grid>
            </Grid>

            {/* Autodesk / BuildingConnected Link */}
            <Box sx={{ mt: 4 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mb: 2, borderBottom: '1px solid #e0e0e0', pb: 0.5 }}>
                Autodesk / Building Connected Link
              </Typography>
              <LeadBidCard
                projectName={project.projectName}
                context={isLeadContext ? 'lead' : 'project'}
                autodeskOpportunityId={project.autodeskOpportunityId}
                autodeskProjectId={project.autodeskProjectId}
                statusMessage={bidCardStatus}
                saving={autodeskSaving}
                connecting={autodeskConnecting}
                onSave={saveAutodeskBidLink}
                onConnect={() => void connectAutodeskAccount()}
              />
            </Box>

          {/* ── BuildingConnected Zip Ingest ───────────────── */}
          {(isLeadContext || isEstimateContext) && project.id && (
            <Box sx={{ mt: 4 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mb: 2, borderBottom: '1px solid #e0e0e0', pb: 0.5 }}>
                BuildingConnected Ingest
              </Typography>
              <BCIngestButton
                projectId={project.id}
                onFileStagingComplete={(sessionId, files) => {
                  setBcIngestSession({ sessionId, files });
                }}
                onError={(msg) => setNotifications([{ type: 'error', message: msg }])}
              />
              {bcIngestSession && !bcReviewOpen && (
                <Alert severity="warning" icon={<RateReviewIcon />} sx={{ mt: 1.5, alignItems: 'center' }}
                  action={
                    <Stack direction="row" spacing={1}>
                      <Button
                        color="inherit"
                        size="small"
                        variant="outlined"
                        onClick={() => setActiveTab(15)}
                        sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        Open Punch List
                      </Button>
                      <Button
                        color="inherit"
                        size="small"
                        variant="outlined"
                        onClick={() => setBcReviewOpen(true)}
                        sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}
                      >
                        Review &amp; Confirm ({bcIngestSession.files.length} files)
                      </Button>
                    </Stack>
                  }>
                  BuildingConnected zip is ready to review — finish what you&apos;re doing first.
                </Alert>
              )}
            </Box>
          )}
          </Box>
        </TabPanel>

        <TabPanel value={activeTab} index={1}>
          {/* Contract Management / Lead Job Cost Codes */}
          {showContractManagementTabs && (
          <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
            <Tabs 
              value={contractSubTab} 
              onChange={(_, newValue) => setContractSubTab(newValue)}
              aria-label="contract management subtabs"
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                '& .MuiTab-root': {
                  color: '#666',
                  fontSize: '0.9rem',
                  '&.Mui-selected': {
                    color: 'primary.main',
                  },
                },
                '& .MuiTabs-indicator': {
                  backgroundColor: 'primary.main',
                },
              }}
            >
              <Tab label="Job Cost Code" {...a11yProps(0)} />
              <Tab label="Prime Contracts" {...a11yProps(1)} />
              <Tab label="CPRs" {...a11yProps(2)} />
              <Tab label="COs" {...a11yProps(3)} />
              <Tab label="Prime Invoices" {...a11yProps(4)} />
            </Tabs>
          </Box>
          )}

          {/* Job Cost Code */}
          <Box hidden={!isLeadContext && contractSubTab !== 0} sx={{ p: 3 }}>
            <Stack
              direction={{ xs: 'column', md: 'row' }}
              justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', md: 'center' }}
                  spacing={2}
                  sx={{ mb: 2 }}
                >
                  <Box>
                    <Typography variant="h6" fontWeight={600}>
                      Job Cost Codes
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Choose the project-specific codes from the master list and save them for this project.
                    </Typography>
                  </Box>
                  <Button
                    variant="contained"
                    color="primary"
                    onClick={saveProjectJobCostCodes}
                    disabled={jobCostCodesSaving || !project?.id}
                  >
                    {jobCostCodesSaving ? 'Saving...' : 'Save Project Codes'}
                  </Button>
                </Stack>

                {jobCostCodesMessage && (
                  <Alert severity={jobCostCodesMessage.includes('Failed') ? 'error' : 'success'} sx={{ mb: 2 }}>
                    {jobCostCodesMessage}
                  </Alert>
                )}

                {jobCostCodesLoading ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
                    <CircularProgress />
                  </Box>
                ) : (
                  <>
                    <Autocomplete
                      multiple
                      options={allJobCostCodes}
                      value={jobCostCodes}
                      onChange={(_, newValue) => setJobCostCodes(newValue)}
                      disableCloseOnSelect
                      getOptionLabel={(option) => `${option.code} — ${option.title}`}
                      isOptionEqualToValue={(option, value) => option.id === value.id}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Select project job cost codes"
                          placeholder="Search the master list"
                          sx={{ mb: 2 }}
                        />
                      )}
                      renderOption={(props, option) => {
                        const { key, ...optionProps } = props;
                        return (
                          <li key={key} {...optionProps}>
                            {option.code} — {option.title}
                          </li>
                        );
                      }}
                    />

                {suggestedJobCostCodes.length > 0 && (
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 600, color: 'primary.main' }}>
                      Suggested for this project
                    </Typography>
                    <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                      {suggestedJobCostCodes.map((code) => {
                        const alreadySelected = jobCostCodes.some((selected) => selected.id === code.id);
                        return (
                          <Chip
                            key={code.id}
                            label={`${code.code} — ${code.title}`}
                            color={alreadySelected ? 'primary' : 'default'}
                            onClick={() => {
                              if (!alreadySelected) {
                                setJobCostCodes((prev) => [...prev, code]);
                              }
                            }}
                            sx={{ cursor: alreadySelected ? 'default' : 'pointer' }}
                          />
                        );
                      })}
                    </Stack>
                  </Box>
                )}

                {jobCostCodes.length > 0 ? (
              <TableContainer component={Paper} sx={{ maxHeight: 600 }}>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'grey.50' }}>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Code</TableCell>
                      <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Title</TableCell>
                      <TableCell align="center" sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Level</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {jobCostCodes.map((row) => (
                      <TableRow key={row.id} sx={{ '&:hover': { backgroundColor: '#F8F9FA' } }}>
                        <TableCell sx={{ fontWeight: 500 }}>{row.code}</TableCell>
                        <TableCell>{row.title}</TableCell>
                        <TableCell align="center">
                          <Chip 
                            label={`Level ${row.level}`} 
                            size="small"
                            sx={{
                              backgroundColor: row.level === 1 ? 'rgba(25,25,112,0.12)' : row.level === 2 ? 'rgba(25,25,112,0.08)' : 'rgba(25,25,112,0.04)',
                              color: 'primary.main'
                            }}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
                ) : (
              <Typography variant="body1" color="text.secondary">
                No project job cost codes selected yet. Choose codes from the master list above.
              </Typography>
                )}
              </>
            )}
          </Box>

          {showContractManagementTabs && (
          <>
          {/* Prime Contracts */}
          <Box hidden={contractSubTab !== 1} sx={{ p: 3 }}>
            <PrimeContractForm
              project={{
                id: project.id,
                projectNumber: project.projectNumber,
                projectName: project.projectName,
                clientName: project.clientName,
                dueDate: project.dueDate,
                location: project.location,
                locationCity: project.locationCity,
                locationState: project.locationState,
                locationZip: project.locationZip,
                trade: project.trade,
                marketSector: project.marketSector,
                propertyOwner: project.propertyOwner,
              }}
              jobCostCodes={jobCostCodes}
            />
          </Box>

          {/* CPRs */}
          <Box hidden={contractSubTab !== 2} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              CPRs (Contractor Progress Reports)
            </Typography>
            <Typography variant="body1" color="text.secondary">
              CPRs information will appear here.
            </Typography>
          </Box>

          {/* COs */}
          <Box hidden={contractSubTab !== 3} sx={{ p: 3 }}>
            <ChangeOrdersTab
              projectId={project.id}
              jobCostCodes={jobCostCodes}
              onDataChanged={() => loadProjectDetails(false)}
            />
          </Box>

          {/* Prime Invoices */}
          <Box hidden={contractSubTab !== 4} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              Prime Invoices
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Prime Invoices information will appear here.
            </Typography>
          </Box>
          </>
          )}
        </TabPanel>

        <TabPanel value={activeTab} index={2}>
          <DrawingsTab 
            projectId={id || ''}
            projectName={project.projectName}
            projectLocation={project.location}
            bidDueDate={project.dueDate}
          />
        </TabPanel>

        <TabPanel value={activeTab} index={3}>
          <SpecsTab projectId={id || ''} />
        </TabPanel>

        {!isEstimateContext && (
          <TabPanel value={activeTab} index={4}>
            <SubmittalsTab projectId={project.id} />
          </TabPanel>
        )}

        <TabPanel value={activeTab} index={5}>
          <RfiTab projectId={id || ''} />
        </TabPanel>

        <TabPanel value={activeTab} index={6}>
          <Box sx={{ p: 3 }}>
            <EstimateTab
              projectId={project.id}
              jobCostCodes={jobCostCodes}
              onDataChanged={() => loadProjectDetails(false)}
              onConvertedToChangeOrder={() => {
                setActiveTab(1);
                setContractSubTab(3);
              }}
            />
          </Box>
        </TabPanel>

        <TabPanel value={activeTab} index={7}>
          <Box sx={{ p: 3 }}>
            <EstimateTab
              projectId={project.id}
              standaloneJobItems
            />
          </Box>
        </TabPanel>

        <TabPanel value={activeTab} index={8}>
          <BudgetTab projectId={project.id} />
        </TabPanel>

        <TabPanel value={activeTab} index={9}>
          <ProjectContactsTab projectId={project.id} />
        </TabPanel>

        {!isEstimateContext && (
        <TabPanel value={activeTab} index={10}>
          {/* Documentation with nested tabs */}
          <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
            <Tabs 
              value={documentationSubTab} 
              onChange={(_, newValue) => setDocumentationSubTab(newValue)}
              aria-label="documentation subtabs"
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                '& .MuiTab-root': {
                  color: '#666',
                  fontSize: '0.9rem',
                  '&.Mui-selected': {
                    color: 'primary.main',
                  },
                },
                '& .MuiTabs-indicator': {
                  backgroundColor: 'primary.main',
                },
              }}
            >
              <Tab label="Daily Logs" {...a11yProps(0)} />
              <Tab label="Meetings" {...a11yProps(1)} />
              <Tab label="Safety" {...a11yProps(2)} />
              <Tab label="QC" {...a11yProps(3)} />
              <Tab label="Inspections" {...a11yProps(4)} />
            </Tabs>
          </Box>

          {/* Daily Logs */}
          <Box hidden={documentationSubTab !== 0} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              Daily Logs
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Daily Logs information will appear here.
            </Typography>
          </Box>

          {/* Meetings */}
          <Box hidden={documentationSubTab !== 1} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              Meetings
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Meeting notes and information will appear here.
            </Typography>
          </Box>

          {/* Safety */}
          <Box hidden={documentationSubTab !== 2} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              Safety
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Safety documents and information will appear here.
            </Typography>
          </Box>

          {/* QC */}
          <Box hidden={documentationSubTab !== 3} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              QC (Quality Control)
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Quality Control documentation will appear here.
            </Typography>
          </Box>

          {/* Inspections */}
          <Box hidden={documentationSubTab !== 4} sx={{ p: 3 }}>
            <Typography variant="h6" fontWeight={600} sx={{ mb: 2 }}>
              Inspections
            </Typography>
            <Typography variant="body1" color="text.secondary">
              Inspections documentation will appear here.
            </Typography>
          </Box>
        </TabPanel>
        )}

        {!isEstimateContext && (
        <TabPanel value={activeTab} index={11}>
          {/* Procurement with nested tabs */}
          <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
            <Tabs 
              value={procurementSubTab} 
              onChange={(_, newValue) => setProcurementSubTab(newValue)}
              aria-label="procurement subtabs"
              variant="scrollable"
              scrollButtons="auto"
              sx={{
                '& .MuiTab-root': {
                  color: '#666',
                  fontSize: '0.9rem',
                  '&.Mui-selected': {
                    color: 'primary.main',
                  },
                },
                '& .MuiTabs-indicator': {
                  backgroundColor: 'primary.main',
                },
              }}
            >
              <Tab label="Submittals" {...a11yProps(0)} />
              <Tab label="POs" {...a11yProps(1)} />
              <Tab label="Bills" {...a11yProps(2)} />
              <Tab label="Subcontracts" {...a11yProps(3)} />
              <Tab label="Sub Invoices" {...a11yProps(4)} />
            </Tabs>
          </Box>

          {/* Submittals */}
          <Box hidden={procurementSubTab !== 0} sx={{ p: 3 }}>
            <SubmittalsTab projectId={project.id} />
          </Box>

          {/* POs */}
          <Box hidden={procurementSubTab !== 1} sx={{ p: 3 }}>
            <PurchaseOrdersTab projectId={id || ''} />
          </Box>

          {/* Bills */}
          <Box hidden={procurementSubTab !== 2} sx={{ p: 3 }}>
            <ProcurementPlaceholder
              title="Bills"
              description="Vendor billing, payment application review, and committed cost invoice processing will be managed here."
              buttonLabel="Create New Bill"
            />
          </Box>

          {/* Subcontracts */}
          <Box hidden={procurementSubTab !== 3}>
            <SubcontractsTab projectId={id || ''} />
          </Box>

          {/* Sub Invoices */}
          <Box hidden={procurementSubTab !== 4} sx={{ p: 3 }}>
            <ProcurementPlaceholder
              title="Sub Invoices"
              description="Subcontractor invoice review, approval workflow, and payment tracking will be available here."
              buttonLabel="Create New Sub Invoice"
            />
          </Box>
        </TabPanel>
        )}

        {/* RFPs Tab */}
        {canRfpsTab && projectId && (
        <TabPanel value={activeTab} index={12}>
          <ProjectRFPTab
            projectId={projectId}
            context={source === 'estimates' ? 'estimates' : 'active-projects'}
          />
        </TabPanel>
        )}

        {/* Documents Tab */}
        {projectId && (
        <TabPanel value={activeTab} index={13}>
          <DocumentsTab projectId={String(projectId)} />
        </TabPanel>
        )}

        {projectId && (
        <TabPanel value={activeTab} index={14}>
          <ProjectScheduleView projectId={projectId} />
        </TabPanel>
        )}

        {projectId && (
        <TabPanel value={activeTab} index={15}>
          <PunchListTab projectId={project.id} leadBidId={null} />
        </TabPanel>
        )}

      </Card>
      <ChatBot projectId={projectId} />
    </Box>
  );
};

export default ProjectDetails;

