import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Paper,
  Tabs,
  Tab,
  Typography,
  Grid,
  Card,
  CardContent,
  Chip,
  Button,
  Divider,
  IconButton,
  CircularProgress,
  Breadcrumbs,
  Link,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Checkbox,
  ListItemText,
  Snackbar,
  Alert,
  LinearProgress
} from '@mui/material';
import Autocomplete from '@mui/material/Autocomplete';
import {
  ArrowBack as BackIcon,
  LocationOn as LocationIcon,
  Business as BusinessIcon,
  Schedule as ScheduleIcon,
  AttachMoney as MoneyIcon,
  Person as PersonIcon,
  Assignment as ProjectIcon,
  PictureAsPdf as PdfIcon,
  Description as SpecIcon,
  Description as DescriptionIcon,
  Help as RfiIcon,
  AccountBalance as BudgetIcon,
  Email as EmailIcon,
  Receipt as SovIcon,
  LocalShipping as VendorIcon,
  ShoppingCart as BuyOutIcon,
  Calculate as TakeoffIcon,
  Add as AddIcon,
  Visibility as VisibilityIcon,
  Download as DownloadIcon,
  QuestionAnswer as QuestionAnswerIcon,
  Warning as WarningIcon,
  PriorityHigh as PriorityIcon,
  Comment as CommentIcon,
  CheckCircle as CheckCircleIcon,
  AccessTime as AccessTimeIcon,
  Send as SendIcon,
  FolderOpen as FileSetIcon,
  Build as BuildIcon
} from '@mui/icons-material';
// Mock/UI store (BuildingConnected-like)
import { useCrmStore as useMockStore } from '../store/crmStore';
// API-backed store (real DB)
import { useCrmStore as useApiStore } from '../store';
import HighPerformancePdfViewer from './HighPerformancePdfViewer';
import MapPreview from './MapPreview';
import TakeoffTab from './TakeoffTab';
import BudgetTabEnhanced from './BudgetTabEnhanced';
import CommunicationsTab from './CommunicationsTab';
import DrawingsTab from './DrawingsTab';
import FileSetsDashboard from './FileSetsDashboard';
import ColumnSelector, { ColumnConfig } from './ColumnSelector';
import { SubmittalsPage } from './SubmittalsPage';
import RfiPage from './RfiPage';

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
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

// Default state objects to prevent re-renders
const defaultInvoiceData = {
  billing_period_start: '',
  billing_period_end: '',
  original_contract_sum: 0,
  retainage_percentage: 10,
  change_order_total: 0,
  net_contract_sum: 0,
  previous_application_total: 0,
  current_payment_due: 0,
  description: '',
  notes: ''
};

// Constants to prevent object recreation on every render
const usmaColors = {
  richBlack: '#1C2526',
  gold: '#D4BF91',
  gray: '#B2B4B3',
  white: '#FFFFFF'
};

const statusMap: Record<string, any> = {
  undecided: 'UNDECIDED_ACTIVE_ORPHAN',
  pending_disapproval: 'PENDING_DISAPPROVAL',
  accepted: 'ACCEPTED',
  declined: 'DECLINED'
};

// Constants to prevent object recreation
const emptyArray: any[] = [];
const emptyObject = {};
const defaultTimestamp = new Date().toISOString();

const defaultSpecForm = {
  section: '',
  title: '',
  status: 'Pending' as 'Pending' | 'In Review' | 'Quoted' | 'Submitted',
  dueDate: '',
  assignedEstimatorId: ''
};

const defaultNewRfiData = {
  question: '',
  description: '',
  priority: 'Medium',
  category: 'General',
  assignee_id: '',
  drawing_id: null,
  estimate_item_id: null,
  cost_code: '',
  location_description: '',
  specification_section: '',
  due_date: ''
};

const defaultNotification = {
  open: false,
  message: '',
  severity: 'success' as 'success' | 'error' | 'warning' | 'info'
};

const defaultRfiStatistics = {
  total_rfis: 0,
  open_rfis: 0,
  closed_rfis: 0,
  overdue_rfis: 0
};

const defaultTempAssignments: Record<string, string[]> = {};

const defaultRfiColumns: ColumnConfig[] = [
  { key: 'rfiNumber', label: 'RFI #', visible: true },
  { key: 'question', label: 'Question', visible: true },
  { key: 'priority', label: 'Priority', visible: true },
  { key: 'status', label: 'Status', visible: true },
  { key: 'assignee', label: 'Assignee', visible: true },
  { key: 'created', label: 'Created', visible: true },
  { key: 'dueDate', label: 'Due Date', visible: true },
  { key: 'actions', label: 'Actions', visible: true, required: true }
];

const defaultInvoiceColumns: ColumnConfig[] = [
  { key: 'appNumber', label: 'App #', visible: true },
  { key: 'billingPeriod', label: 'Billing Period', visible: true },
  { key: 'contractSum', label: 'Contract Sum', visible: true },
  { key: 'workCompleted', label: 'Work Completed', visible: true },
  { key: 'progress', label: 'Progress', visible: true },
  { key: 'retainage', label: 'Retainage', visible: true },
  { key: 'paymentDue', label: 'Payment Due', visible: true },
  { key: 'status', label: 'Status', visible: true },
  { key: 'actions', label: 'Actions', visible: true, required: true }
];

interface ProjectDetailsProps {
  projectId: number;
  onBack: () => void;
  pageType?: 'estimates' | 'active-projects' | 'leads';
}

const ProjectDetails: React.FC<ProjectDetailsProps> = ({ projectId, onBack, pageType }) => {
  // Convert projectId to string for compatibility with existing functions
  const projectIdStr = projectId.toString();
  // Remove useParams since we're getting projectId as prop
  const navigate = useNavigate();
  const location = useLocation();
  const { projects, getProject, getDocuments, users, updateProject, addActivity, activities, addBidSpec, updateBidSpec, removeBidSpec, csiSections, importCsiSectionsFromCSV } = useMockStore();
  const { projects: apiProjects, fetchProjects: fetchApiProjects } = useApiStore();

  const [activeTab, setActiveTab] = useState(0);
  const [project, setProject] = useState<any>(null);
  const [documents, setDocuments] = useState<any[]>([]);
  const [pdfPreviewOpen, setPdfPreviewOpen] = useState(false);
  const [selectedPdf, setSelectedPdf] = useState<{ url: string; name: string } | null>(null);
  const [loading, setLoading] = useState(true);
  
  // Takeoff state
  const [takeoffData, setTakeoffData] = useState<any[]>([]);
  const [takeoffLoading, setTakeoffLoading] = useState(false);
  const [basisDialogOpen, setBasisDialogOpen] = useState(false);
  const [selectedTakeoffItem, setSelectedTakeoffItem] = useState<any>(null);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // Invoicing state
  const [paymentApplications, setPaymentApplications] = useState<any[]>([]);
  const [invoiceDialogOpen, setInvoiceDialogOpen] = useState(false);
  const [newInvoiceData, setNewInvoiceData] = useState(defaultInvoiceData);

  // RFI state
  const [rfis, setRfis] = useState<any[]>([]);
  const [rfiDialogOpen, setRfiDialogOpen] = useState(false);
  const [rfiDetailDialogOpen, setRfiDetailDialogOpen] = useState(false);
  const [selectedRfi, setSelectedRfi] = useState<any>(null);
  const [rfiResponse, setRfiResponse] = useState('');
  const [rfiStatistics, setRfiStatistics] = useState(defaultRfiStatistics);
  // Bid Specs state (Estimates > Specs tab)
  const [specDialogOpen, setSpecDialogOpen] = useState(false);
  const [editingSpecId, setEditingSpecId] = useState<string | null>(null);
  const [specForm, setSpecForm] = useState(defaultSpecForm);
  
  // Column configurations for tables
  const [rfiColumns, setRfiColumns] = useState<ColumnConfig[]>(defaultRfiColumns);

  const [invoiceColumns, setInvoiceColumns] = useState<ColumnConfig[]>(defaultInvoiceColumns);
  
  const [newRfiData, setNewRfiData] = useState(defaultNewRfiData);

  // Notification state
  const [notification, setNotification] = useState(defaultNotification);

  // Use constant colors to prevent re-creation
  const colors = usmaColors;

  // Determine page type for different tab configurations
  const isEstimatesPage = pageType === 'estimates' || location.pathname.includes('/estimates/');
  const isActiveProjectsPage = pageType === 'active-projects' || location.pathname.includes('/active-projects/');
  const isLeadsPage = location.pathname.includes('/leads/');

  // Normalize API project (from /store) to UI shape expected by this component
  const normalizeApiProject = (p: any) => {
    return {
      id: String(p.project_id ?? p.id),
      name: p.name,
      number: p.number,
      dueAt: p.due_date || p.dueAt || null,
      client_company_name: p.client || p.client_company_name || '',
      location_city: p.location || p.location_city || '',
      location_state: p.location_state || '',
      tradeName: p.tradeName || '',
      businessUnit: p.business_unit_id ? String(p.business_unit_id) : (p.businessUnit || ''),
      submissionState: statusMap[p.status] || 'UNDECIDED_ACTIVE_ORPHAN',
      estimatedValue: p.budget || p.estimatedValue || undefined,
      priority: p.priority || 'medium',
      description: p.description || '',
      tags: p.tags || emptyArray,
      contactName: p.contact_name || '',
      contactEmail: p.contact_email || '',
      contactPhone: p.contact_phone || '',
      documents: emptyArray,
      createdAt: p.created_at || defaultTimestamp,
      updatedAt: p.updated_at || defaultTimestamp,
      // Additional fields used elsewhere in this component
      estimatorAssignments: emptyObject,
      assignedEstimator: undefined,
      assignedEstimators: emptyArray
    };
  };

  useEffect(() => {
    const load = async () => {
      if (!projectId) return;

      console.log('ProjectDetails: Loading project with ID:', projectId);
      console.log('ProjectDetails: Available apiProjects count:', apiProjects?.length || 0);

      // Try API-backed project first
      const apiMatch = apiProjects?.find((p: any) => String(p.project_id ?? p.id) === String(projectId));
      if (apiMatch) {
        console.log('ProjectDetails: Found project in apiProjects:', apiMatch);
        const normalized = normalizeApiProject(apiMatch);
        setProject(normalized);
        setDocuments([]);
        if (isEstimatesPage) await fetchTakeoffData(projectIdStr);
        setLoading(false);
        return;
      }

      // Try to fetch individual project from API
      try {
        console.log('ProjectDetails: Fetching individual project from API for ID:', projectId);
        const token = localStorage.getItem('token');
        const response = await fetch(`http://localhost:3001/api/projects/${projectId}`, {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });

        if (response.ok) {
          const projectData = await response.json();
          console.log('ProjectDetails: Fetched individual project:', projectData);
          const normalized = normalizeApiProject(projectData);
          setProject(normalized);
          setDocuments([]);
          if (isEstimatesPage) await fetchTakeoffData(projectIdStr);
          setLoading(false);
          return;
        } else {
          console.error('ProjectDetails: Failed to fetch individual project:', response.status);
        }
      } catch (error) {
        console.error('ProjectDetails: Error fetching individual project:', error);
      }

      // Fallback to mock store
      console.log('ProjectDetails: Falling back to mock store');
      const foundProject = getProject(projectIdStr);
      setProject(foundProject);
      const projectDocs = getDocuments(projectIdStr);
      setDocuments(projectDocs);
      if (isEstimatesPage) await fetchTakeoffData(projectIdStr);
      setLoading(false);
    };
    load();
  }, [projectId, isEstimatesPage, projectIdStr]); // Removed apiProjects to prevent infinite re-renders

  const fetchTakeoffData = async (projectId: string) => {
    setTakeoffLoading(true);
    try {
      // In a real app, this would be an API call
      // const response = await fetch(`/api/takeoffs/${projectId}`);
      // const data = await response.json();
      
      // Initialize with empty data for API integration
      setTakeoffData([]);
    } catch (error) {
      console.error('Error fetching takeoff data:', error);
    } finally {
      setTakeoffLoading(false);
    }
  };

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortedTakeoffData = () => {
    if (!sortConfig) return takeoffData;
    
    return [...takeoffData].sort((a, b) => {
      const aValue = a[sortConfig.key];
      const bValue = b[sortConfig.key];
      
      if (typeof aValue === 'string') {
        return sortConfig.direction === 'asc' 
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue);
      }
      
      if (typeof aValue === 'number') {
        return sortConfig.direction === 'asc' 
          ? aValue - bValue
          : bValue - aValue;
      }
      
      return 0;
    });
  };

  const handleDrawingLabelClick = (item: any) => {
    setSelectedTakeoffItem(item);
    setBasisDialogOpen(true);
  };

  const handleBack = () => {
    onBack();
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
  };

  const formatShortDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatTime = (dateString: string) => {
    return new Date(dateString).toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit'
    });
  };

  const formatCurrency = (value?: number) => {
    if (!value) return 'Not specified';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(value);
  };

  const getAssignedEstimator = () => {
    if (!project?.assignedEstimator) return null;
    return users.find(user => user.id === project.assignedEstimator);
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'high': return '#f44336';
      case 'medium': return colors.gold;
      case 'low': return colors.gray;
      default: return colors.gray;
    }
  };

  const getSubmissionStatusChip = (submissionState?: string) => {
    if (!submissionState) return { label: 'Unknown', color: colors.gray };
    switch (submissionState) {
      case 'UNDECIDED_ACTIVE_ORPHAN':
        return { label: 'Undecided', color: '#9e9e9e' };
      case 'SUBMITTED_ACTIVE_ORPHAN':
        return { label: 'Submitted', color: '#D4BF91' };
      case 'ACCEPTED':
        return { label: 'Accepted', color: '#4caf50' };
      case 'DECLINED':
        return { label: 'Declined', color: '#f44336' };
      default:
        return { label: submissionState, color: colors.gray };
    }
  };

  const getDaysUntilDue = (dueDate: string) => {
    const now = new Date();
    const due = new Date(dueDate);
    const diffTime = due.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  // RFI helper functions
  const getRfiStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'draft': return '#9e9e9e'; // Gray
      case 'open': return '#D4BF91'; // Gold
      case 'pending response': return '#ff9800'; // Orange
      case 'under review': return '#D4BF91'; // Gold (was purple)
      case 'closed': return '#4caf50'; // Green
      default: return colors.gray;
    }
  };

  const getRfiPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'low': return '#4caf50'; // Green
      case 'medium': return '#ff9800'; // Orange
      case 'high': return '#f44336'; // Red
      case 'critical': return '#D4BF91'; // Gold (was purple)
      default: return colors.gray;
    }
  };

  const getRfiPriorityIcon = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'critical': return <PriorityIcon sx={{ color: '#D4BF91' }} />;
      case 'high': return <WarningIcon sx={{ color: '#D4BF91' }} />;
      default: return null;
    }
  };

  // Function to render RFI table cell based on column key
  const renderRfiTableCell = (columnKey: string, rfi: any) => {
    switch (columnKey) {
      case 'rfiNumber':
        return (
          <TableCell key="rfiNumber">
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              {getRfiPriorityIcon(rfi.priority)}
              <Typography variant="body2" sx={{ ml: 1 }}>
                RFI-{String(rfi.rfi_number).padStart(3, '0')}
              </Typography>
            </Box>
          </TableCell>
        );
      case 'question':
        return (
          <TableCell key="question">
            <Typography variant="body2" sx={{ maxWidth: 200 }}>
              {rfi.question.length > 60 ? `${rfi.question.substring(0, 60)}...` : rfi.question}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              {rfi.category}
            </Typography>
          </TableCell>
        );
      case 'priority':
        return (
          <TableCell key="priority">
            <Chip
              label={rfi.priority}
              size="small"
              sx={{
                bgcolor: getRfiPriorityColor(rfi.priority),
                color: 'white',
                fontWeight: 'bold'
              }}
            />
          </TableCell>
        );
      case 'status':
        return (
          <TableCell key="status">
            <Chip
              label={rfi.status}
              size="small"
              sx={{
                bgcolor: rfi.status === 'Open' ? '#ff9800' : '#4caf50',
                color: 'white'
              }}
            />
          </TableCell>
        );
      case 'assignee':
        return (
          <TableCell key="assignee">
            <Typography variant="body2">
              {rfi.assigned_to_name || 'Unassigned'}
            </Typography>
          </TableCell>
        );
      case 'created':
        return (
          <TableCell key="created">
            <Typography variant="body2">
              {new Date(rfi.created_at).toLocaleDateString()}
            </Typography>
            <Typography variant="caption" color="textSecondary">
              by {rfi.created_by_name}
            </Typography>
          </TableCell>
        );
      case 'dueDate':
        return (
          <TableCell key="dueDate">
            <Typography variant="body2" sx={{
              color: rfi.due_date && new Date(rfi.due_date) < new Date() ? '#f44336' : 'inherit'
            }}>
              {rfi.due_date ? new Date(rfi.due_date).toLocaleDateString() : 'No due date'}
            </Typography>
          </TableCell>
        );
      case 'actions':
        return (
          <TableCell key="actions">
            <Box sx={{ display: 'flex', gap: 1 }}>
              <IconButton
                size="small"
                onClick={() => {
                  setSelectedRfi(rfi);
                  setRfiDetailDialogOpen(true);
                }}
                title="View Details"
              >
                <VisibilityIcon fontSize="small" />
              </IconButton>
              <IconButton
                size="small"
                onClick={() => {
                  setSelectedRfi(rfi);
                  setRfiDetailDialogOpen(true);
                }}
                title="Add Response"
              >
                <CommentIcon fontSize="small" />
              </IconButton>
            </Box>
          </TableCell>
        );
      default:
        return null;
    }
  };

  // Load RFIs for selected project
  const loadRfis = async () => {
    if (!project?.id) return;
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/rfis?project_id=${project.id}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });
      if (response.ok) {
        const data = await response.json();
        setRfis(data);
      } else {
        throw new Error('Failed to load RFIs');
      }
    } catch (err) {
      console.error('Error loading RFIs:', err);
      setNotification({
        open: true,
        message: 'Failed to load RFIs',
        severity: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  // Load payment applications
  const loadPaymentApplications = async () => {
    if (!project?.id) return;
    
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:3001/api/projects/${project.id}/payment-applications`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.ok) {
        const data = await response.json();
        setPaymentApplications(data);
      } else {
        throw new Error('Failed to load payment applications');
      }
    } catch (err) {
      console.error('Error loading payment applications:', err);
      setNotification({
        open: true,
        message: 'Failed to load payment applications',
        severity: 'error'
      });
    }
  };

  // Create new payment application
  const createPaymentApplication = async () => {
    if (!project?.id) return;

    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      
      const response = await fetch(`http://localhost:3001/api/projects/${project.id}/payment-applications`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(newInvoiceData)
      });

      if (response.ok) {
        const data = await response.json();
        setNotification({
          open: true,
          message: `Payment Application #${data.application_number} created successfully`,
          severity: 'success'
        });
        setInvoiceDialogOpen(false);
        setNewInvoiceData(defaultInvoiceData);
        loadPaymentApplications();
      } else {
        throw new Error('Failed to create payment application');
      }
    } catch (err) {
      console.error('Error creating payment application:', err);
      setNotification({
        open: true,
        message: 'Failed to create payment application',
        severity: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  // Create new RFI
  const createRfi = async () => {
    if (!project?.id) return;
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      // Map UI fields to backend schema
      const payload = {
        project_id: project.id,
        title: (newRfiData as any).title || newRfiData.question || 'Untitled RFI',
        question: newRfiData.question,
        status: 'open',
        assignee_id: newRfiData.assignee_id || null,
        due_date: newRfiData.due_date || null,
        related_items: {
          description: newRfiData.description,
          priority: newRfiData.priority,
          category: newRfiData.category,
          drawing_id: newRfiData.drawing_id,
          estimate_item_id: newRfiData.estimate_item_id,
          cost_code: newRfiData.cost_code,
          location_description: newRfiData.location_description,
          specification_section: newRfiData.specification_section
        }
      };
      const response = await fetch('/api/rfis', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      });
      if (response.ok) {
        const data = await response.json();
        setNotification({
          open: true,
          message: `RFI created successfully`,
          severity: 'success'
        });
        setRfiDialogOpen(false);
        setNewRfiData({
          question: '',
          description: '',
          priority: 'Medium',
          category: 'General',
          assignee_id: '',
          drawing_id: null,
          estimate_item_id: null,
          cost_code: '',
          location_description: '',
          specification_section: '',
          due_date: ''
        });
        loadRfis();
      } else {
        throw new Error('Failed to create RFI');
      }
    } catch (err) {
      console.error('Error creating RFI:', err);
      setNotification({
        open: true,
        message: 'Failed to create RFI',
        severity: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  // Load data when tab changes
  useEffect(() => {
    if (project?.id) {
      if (activeTab === 6 && isActiveProjectsPage) { // RFI tab for active projects
        loadRfis();
      } else if (activeTab === 7 && isActiveProjectsPage) { // Invoicing tab for active projects
        loadPaymentApplications();
      }
    }
  }, [activeTab, project?.id, isActiveProjectsPage]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '50vh' }}>
        <CircularProgress sx={{ color: colors.gold }} />
      </Box>
    );
  }

  if (!project) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Project not found</Alert>
      </Box>
    );
  }

  const daysUntilDue = getDaysUntilDue(project.dueAt);
  const isOverdue = daysUntilDue < 0;
  const isUrgent = daysUntilDue <= 3 && daysUntilDue >= 0;
  const assignedEstimator = getAssignedEstimator();
  const estimators = users.filter(u => u.role === 'estimator' || u.role === 'admin');
  const standardDivisions = [
    '01','02','03','04','05','06','07','08','09','10','11','12','13','14',
    '21','22','23','26','27','28','31','32','33'
  ];
  const assignedEstimatorIds: string[] = Array.isArray((project as any).assignedEstimators)
    ? (project as any).assignedEstimators
    : ((project as any).assignedEstimator ? [(project as any).assignedEstimator] : []);
  const [divisionDialogOpen, setDivisionDialogOpen] = useState(false);
  const [divisionFilter, setDivisionFilter] = useState('');
  const [tempAssignments, setTempAssignments] = useState<Record<string, string[]>>(defaultTempAssignments);

  const handleEstimatorChange = async (newEstimatorId: string) => {
    if (!project) return;
    try {
      await updateProject(project.id, { assignedEstimator: newEstimatorId });
      addActivity({
        type: 'estimator_assigned',
        description: `Assigned estimator changed to ${users.find(u => u.id === newEstimatorId)?.name || 'Unassigned'}`,
        projectId: project.id
      });
      // refresh local project state
  setProject((prev: any) => ({ ...prev, assignedEstimator: newEstimatorId }));
    } catch (e) {
      console.error('Failed to update estimator', e);
    }
  };

  const handleAssignedEstimatorsChange = async (newIds: string[]) => {
    if (!project) return;
    try {
      const payload: any = {
        assignedEstimators: newIds,
        assignedEstimator: newIds[0] || '' // keep primary as first
      };
      await updateProject(project.id, payload);
      addActivity({
        type: 'estimator_assigned',
        description: `Assigned estimators updated: ${newIds.map(id => users.find(u => u.id === id)?.name || id).join(', ') || 'None'}`,
        projectId: project.id
      });
      setProject((prev: any) => ({ ...prev, ...payload }));
    } catch (e) {
      console.error('Failed to update assigned estimators', e);
    }
  };

  const handleDivisionAssignmentChange = async (division: string, ids: string[]) => {
    if (!project) return;
    try {
      const nextAssignments = { ...(project as any).estimatorAssignments, [division]: ids };
      await updateProject(project.id, { estimatorAssignments: nextAssignments });
      addActivity({
        type: 'estimator_assigned',
        description: `Division ${division} assigned to: ${ids.map(id => users.find(u => u.id === id)?.name || id).join(', ') || 'None'}`,
        projectId: project.id
      });
      setProject((prev: any) => ({ ...prev, estimatorAssignments: nextAssignments }));
    } catch (e) {
      console.error('Failed to update division assignment', e);
    }
  };

  const openDivisionDialog = () => {
    setTempAssignments({ ...((project as any).estimatorAssignments || {}) });
    setDivisionDialogOpen(true);
  };

  const saveDivisionAssignments = async () => {
    if (!project) return;
    try {
      await updateProject(project.id, { estimatorAssignments: tempAssignments });
      addActivity({
        type: 'estimator_assigned',
        description: `Updated division assignments`,
        projectId: project.id
      });
      setProject((prev: any) => ({ ...prev, estimatorAssignments: tempAssignments }));
      setDivisionDialogOpen(false);
    } catch (e) {
      console.error('Failed to save division assignments', e);
    }
  };

  // Define tabs based on page type
  const tabs = isEstimatesPage 
    ? ['Project Details', 'Takeoff', 'File Sets', 'Drawings', 'Specs', 'RFI', 'Vendor Proposals', 'Budget', 'Communications']
    : isActiveProjectsPage 
    ? ['Project Details', 'SOV', 'Buy Out', 'File Sets', 'Drawings', 'Specs', 'RFI', 'Invoicing', 'Communications', 'Estimates']
    : ['Project Details', 'File Sets', 'Drawings', 'Specs', 'RFI'];

  const tabIcons = isEstimatesPage
    ? [ProjectIcon, TakeoffIcon, FileSetIcon, PdfIcon, SpecIcon, RfiIcon, VendorIcon, BudgetIcon, EmailIcon]
    : isActiveProjectsPage
    ? [ProjectIcon, SovIcon, BuyOutIcon, FileSetIcon, PdfIcon, SpecIcon, RfiIcon, MoneyIcon, EmailIcon, BuildIcon]
    : [ProjectIcon, FileSetIcon, PdfIcon, SpecIcon, RfiIcon];

  return (
    <Box sx={{ p: 3, backgroundColor: colors.white, minHeight: '100vh' }}>
      {/* Header with Breadcrumbs */}
      <Box sx={{ mb: 3 }}>
        <Breadcrumbs sx={{ mb: 2 }}>
          <Link 
            component="button"
            variant="body2"
            onClick={handleBack}
            sx={{ 
              color: colors.gray,
              textDecoration: 'none',
              '&:hover': { color: colors.gold }
            }}
          >
            {isEstimatesPage ? 'Estimates' : isActiveProjectsPage ? 'Active Projects' : 'Leads'}
          </Link>
          <Typography variant="body2" sx={{ color: colors.richBlack }}>
            {project.name}
          </Typography>
        </Breadcrumbs>

        <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <IconButton 
              onClick={handleBack}
              sx={{ 
                color: colors.richBlack,
                '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.1)' }
              }}
            >
              <BackIcon />
            </IconButton>
            
            <Box>
              <Typography 
                variant="h4" 
                sx={{ 
                  fontWeight: 'bold', 
                  color: colors.richBlack,
                  mb: 0.5
                }}
              >
                {project.name}
              </Typography>
              <Typography variant="body1" sx={{ color: colors.gray }}>
                Project #{project.number}
              </Typography>
            </Box>
          </Box>

          {/* Removed 4 action buttons at the top of the page as requested */}
        </Box>
      </Box>

      {/* Project Summary Cards removed as requested */}

      {/* Tabs */}
      <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs
            value={activeTab}
            onChange={handleTabChange}
            sx={{
              bgcolor: colors.richBlack,
              '& .MuiTab-root': {
                color: colors.gray,
                textTransform: 'none',
                fontWeight: 'bold',
                '&.Mui-selected': {
                  color: colors.gold
                }
              },
              '& .MuiTabs-indicator': {
                backgroundColor: colors.gold,
                height: 3
              }
            }}
          >
            {tabs.map((tab, index) => {
              const IconComponent = tabIcons[index];
              return (
                <Tab
                  key={tab}
                  label={tab}
                  icon={<IconComponent />}
                  iconPosition="start"
                  sx={{ minHeight: 64 }}
                />
              );
            })}
          </Tabs>
        </Box>

        {/* Tab Content */}
        <Box sx={{ bgcolor: colors.white }}>
          {/* Project Details Tab - BuildingConnected-inspired layout */}
          <TabPanel value={activeTab} index={0}>
            {/* Meta bar: due date, GC, location, status, quick actions */}
            <Paper elevation={0} sx={{ p: 2, mb: 3, border: '1px solid #eee', borderRadius: 2 }}>
              <Grid container spacing={2} alignItems="center">
                <Grid item xs={12} md={8}>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
                    {/* Due date chip */}
                    <Chip
                      icon={<ScheduleIcon />}
                      label={project.dueAt ? `Bid due ${formatShortDate(project.dueAt)} • ${formatTime(project.dueAt)} (${Math.abs(daysUntilDue)} ${isOverdue ? 'days overdue' : 'days left'})` : 'No due date'}
                      sx={{
                        bgcolor: isOverdue ? 'rgba(244,67,54,0.1)' : isUrgent ? 'rgba(255,152,0,0.1)' : 'rgba(76,175,80,0.1)',
                        color: isOverdue ? '#f44336' : isUrgent ? '#ff9800' : '#2e7d32',
                        fontWeight: 'bold'
                      }}
                    />
                    {/* GC chip */}
                    {project.client_company_name && (
                      <Chip icon={<BusinessIcon />} label={project.client_company_name} variant="outlined" />
                    )}
                    {/* Location chip */}
                    {(project.location_city || project.location_state) && (
                      <Chip icon={<LocationIcon />} label={`${project.location_city || ''}${project.location_state ? `, ${project.location_state}` : ''}`} variant="outlined" />
                    )}
                    {/* Status chip */}
                    <Chip
                      label={getSubmissionStatusChip(project.submissionState).label}
                      sx={{
                        bgcolor: `${getSubmissionStatusChip(project.submissionState).color}22`,
                        color: getSubmissionStatusChip(project.submissionState).color,
                        fontWeight: 'bold'
                      }}
                    />
                    {/* Priority chip */}
                    <Chip
                      label={`Priority: ${String(project.priority || '').toUpperCase()}`}
                      sx={{ bgcolor: `${getPriorityColor(project.priority)}22`, color: getPriorityColor(project.priority) }}
                    />
                  </Box>
                </Grid>
                <Grid item xs={12} md={4}>
                  <Box sx={{ display: 'flex', justifyContent: { xs: 'flex-start', md: 'flex-end' }, gap: 1 }}>
                    {/* Quick actions (visual parity) */}
                    {isLeadsPage && (
                      <Button
                        variant="contained"
                        sx={{ bgcolor: '#4caf50', color: '#fff', '&:hover': { bgcolor: '#2e7d32' } }}
                        onClick={() => navigate('/estimates')}
                      >
                        I'm Bidding
                      </Button>
                    )}
                    {isLeadsPage && (
                      <Button variant="outlined" color="error">
                        Not Bidding
                      </Button>
                    )}
                    {/* Ask a Question button removed as requested */}
                  </Box>
                </Grid>
              </Grid>
            </Paper>

            {/* Two-column content */}
            <Grid container spacing={3}>
              {/* Main column */}
              <Grid item xs={12} md={8}>
                {/* Contacts moved to center above Overview */}
                <Paper elevation={1} sx={{ p: 3, mb: 3 }}>
                  <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                    Contacts
                  </Typography>
                  {/* Estimator block with email & phone side-by-side */}
                  {(assignedEstimator || (project as any).estimatorName || (project as any).estimatorEmail || (project as any).estimatorPhone) && (
                    <Box sx={{ mb: 2 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Estimator</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                        {project.bidderCompanyName || project.biddingCompanyName || project.company_name || '—'}
                      </Typography>
                      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center', mt: 0.5 }}>
                        {(assignedEstimator?.email || (project as any).estimatorEmail) && (
                          <Link href={`mailto:${assignedEstimator?.email || (project as any).estimatorEmail}`} underline="hover" sx={{ color: colors.richBlack }}>
                            {assignedEstimator?.email || (project as any).estimatorEmail}
                          </Link>
                        )}
                        {((project as any).estimatorPhone || project.contactPhone) && (
                          <Link href={`tel:${(project as any).estimatorPhone || project.contactPhone}`} underline="hover" sx={{ color: colors.richBlack }}>
                            {(project as any).estimatorPhone || project.contactPhone}
                          </Link>
                        )}
                      </Box>
                    </Box>
                  )}
                  {project.contactName || project.contactEmail || project.contactPhone ? (
                    <>
                      {project.contactName && (
                        <Box sx={{ mb: 1 }}>
                          <Typography variant="subtitle2" sx={{ color: colors.gray }}>Primary Contact</Typography>
                          <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.contactName}</Typography>
                        </Box>
                      )}
                      {(project.contactEmail || project.contactPhone) && (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, alignItems: 'center' }}>
                          {project.contactEmail && (
                            <Link href={`mailto:${project.contactEmail}`} underline="hover" sx={{ color: colors.richBlack }}>
                              {project.contactEmail}
                            </Link>
                          )}
                          {project.contactPhone && (
                            <Link href={`tel:${project.contactPhone}`} underline="hover" sx={{ color: colors.richBlack }}>
                              {project.contactPhone}
                            </Link>
                          )}
                        </Box>
                      )}
                    </>
                  ) : (
                    <Typography variant="body2" sx={{ color: colors.gray }}>No contact information provided.</Typography>
                  )}
                </Paper>
                <Paper elevation={1} sx={{ p: 3, mb: 3 }}>
                  <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                    Overview
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 0.5 }}>Project Number</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack, mb: 2 }}>{project.number || '-'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 0.5 }}>Trade</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack, mb: 2 }}>{project.tradeName || '-'}</Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 0.5 }}>Description</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {project.description || 'No description provided.'}
                      </Typography>
                    </Grid>
                    {project.projectInformation && (
                      <Grid item xs={12}>
                        <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 0.5 }}>Instructions</Typography>
                        <Typography variant="body1" sx={{ color: colors.richBlack }}>
                          {project.projectInformation}
                        </Typography>
                      </Grid>
                    )}
                    {/* Map moved under Overview */}
                    <Grid item xs={12}>
                      <Divider sx={{ my: 2 }} />
                      <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 1 }}>Location Map</Typography>
                      <Box sx={{ height: 320, borderRadius: 1, overflow: 'hidden' }}>
                        <MapPreview
                          name={project.name}
                          addressLine1={project.address}
                          city={project.location_city}
                          state={project.location_state}
                          zip={project.location_zip}
                          height={320}
                        />
                      </Box>
                    </Grid>
                  </Grid>
                </Paper>

                {/* Dates box replacing Files & Documents */}
                <Paper elevation={1} sx={{ p: 3, mb: 3 }}>
                  <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                    Dates
                  </Typography>
                  {/* Project dates */}
                  <Typography variant="subtitle1" sx={{ color: colors.richBlack, mb: 1, fontWeight: 'bold' }}>
                    Project dates
                  </Typography>
                  <Grid container spacing={2} sx={{ mb: 2 }}>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Date Due</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {project.dueAt ? `${formatShortDate(project.dueAt)} • ${formatTime(project.dueAt)}` : '—'}
                      </Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Job Walk</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.jobWalkDate ? formatShortDate(project.jobWalkDate) : '—'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>RFIs Due</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.rfisDueDate ? formatShortDate(project.rfisDueDate) : '—'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Expected Start</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.expectedStart ? formatShortDate(project.expectedStart) : 'Jan 5, 2026'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Expected Finish</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.expectedFinish ? formatShortDate(project.expectedFinish) : 'Apr 25, 2028'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Date Invited</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.dateInvited ? new Date(project.dateInvited).toLocaleString() : 'Aug 1, 2025 at 11:36 AM PDT'}</Typography>
                    </Grid>
                  </Grid>
                  <Divider sx={{ my: 2 }} />
                  {/* General info */}
                  <Typography variant="subtitle1" sx={{ color: colors.richBlack, mb: 1, fontWeight: 'bold' }}>
                    General info
                  </Typography>
                  <Grid container spacing={2} sx={{ mb: 2 }}>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Request Type</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.requestType || 'Bid'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Number</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.number || '—'}</Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Project Name</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.name || 'Cook County 1st & 2nd Floors-ADA Renovations-Outreach'}</Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Trade Name(s)</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.tradeName || 'Toilet Partitions & Bathroom Accessories'}</Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Location</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {project.address || project.location_city || project.location_state || project.location_zip
                          ? `${project.address ? project.address + ', ' : ''}${project.location_city || ''}${project.location_city && (project.location_state || project.location_zip) ? ', ' : ''}${project.location_state || ''}${project.location_zip ? ' ' + project.location_zip : ''}`
                          : '118 North Clark Street, 1st and 2nd Floors, Chicago, IL 60602, United States of America'}
                      </Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Project Size</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.size || '48,000 sq. ft.'}</Typography>
                    </Grid>
                    <Grid item xs={12}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Project Information</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack, whiteSpace: 'pre-line' }}>
                        {project.projectInformation || `This is an invitation to join GMA Construction, FGM Architects, and the Cook County Department of Capital Planning and Policy for contractor outreach. We will be engaging contractors, sharing general project outline, and a preliminary timeline of the construction project.\n\nPlease join us virtually:\nDate:  08.15.25\nTime:  10:00 AM\nMeeting Link: \nMicrosoft Teams Need help? \nJoin the meeting now\nhttps://teams.microsoft.com/l/meetup-join/19%3ameeting_MDBjNzE1MjAtMjJlNi00ZTVkLTlhODItZmRiNDQ3MWZlZTc4%40thread.v2/0?context=%7b%22Tid%22%3a%22a8e08405-6e37-4358-9dff-96f9d3b8d21f%22%2c%22Oid%22%3a%22c3f82fc7-1b2e-4654-bf88-4c5bf6097285%22%7d\n\nMeeting ID: 234 063 652 743 7 \nPasscode: c4Qm7aw3 \nTrade Specific Instructions\n--`}
                      </Typography>
                    </Grid>
                  </Grid>
                  <Divider sx={{ my: 2 }} />
                  {/* Related organizations */}
                  <Typography variant="subtitle1" sx={{ color: colors.richBlack, mb: 1, fontWeight: 'bold' }}>
                    Related organizations
                  </Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Architect</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.architect || 'FGMA Architects Inc.'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Engineer</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.engineer || '—'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Property Owner</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.owner || '—'}</Typography>
                    </Grid>
                    <Grid item xs={12} sm={6}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Property Tenant</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>{project.tenant || '—'}</Typography>
                    </Grid>
                  </Grid>
                </Paper>

                <Paper elevation={1} sx={{ p: 3 }}>
                  <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                    Activity & Updates
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Activity feed and addenda summary will appear here.
                  </Typography>
                </Paper>
              </Grid>

              {/* Sidebar */}
              <Grid item xs={12} md={4}>
                {/* Estimators box above Key Details */}
                <Card elevation={1} sx={{ mb: 3 }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Estimators
                    </Typography>
                    <FormControl fullWidth size="small">
                      <InputLabel id="estimators-multi-label">Assigned Estimators</InputLabel>
                      <Select
                        multiple
                        labelId="estimators-multi-label"
                        label="Assigned Estimators"
                        value={assignedEstimatorIds}
                        onChange={(e) => handleAssignedEstimatorsChange(Array.isArray(e.target.value) ? (e.target.value as string[]) : [])}
                        renderValue={(selected) => (selected as string[]).map(id => estimators.find(u => u.id === id)?.initials || 'U').join(', ')}
                      >
                        {estimators.map(est => (
                          <MenuItem key={est.id} value={est.id}>
                            <Checkbox checked={assignedEstimatorIds.includes(est.id)} />
                            <ListItemText primary={est.name} secondary={est.email} />
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>

                    {assignedEstimatorIds.length > 0 && (
                      <Box sx={{ mt: 2, display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                        {assignedEstimatorIds.map((id, idx) => {
                          const u = estimators.find(e => e.id === id);
                          return (
                            <Chip key={id} label={`${u?.initials || 'U'}${u?.name ? ` • ${u.name}` : ''}${idx === 0 ? ' • Primary' : ''}`} size="small" />
                          );
                        })}
                      </Box>
                    )}

                    {/* Division Assignments Summary + Editor */}
                    <Box sx={{ mt: 3 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray, mb: 1 }}>
                        Division Assignments (CSI)
                      </Typography>
                      {Object.entries((project as any).estimatorAssignments || {}).filter(([, ids]) => Array.isArray(ids) && ids.length > 0).length === 0 ? (
                        <Typography variant="body2" sx={{ color: colors.gray, mb: 1 }}>No divisions assigned yet.</Typography>
                      ) : (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, mb: 1 }}>
                          {Object.entries((project as any).estimatorAssignments || {})
                            .filter(([, ids]) => Array.isArray(ids) && ids.length > 0)
                            .map(([div, ids]) => (
                              <Chip key={div} size="small" label={`Div ${div}: ${(ids as string[]).map(id => estimators.find(u => u.id === id)?.initials || 'U').join(', ')}`} />
                            ))}
                        </Box>
                      )}
                      <Button variant="outlined" size="small" onClick={openDivisionDialog}>Edit Division Assignments</Button>
                    </Box>
                  </CardContent>
                </Card>

                {/* Activity box below Estimator */}
                <Card elevation={1} sx={{ mb: 3 }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Recent Activity
                    </Typography>
                    {(() => {
                      const projectActivities = activities
                        .filter(a => a.projectId === project.id)
                        .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                        .slice(0, 8);
                      if (projectActivities.length === 0) {
                        return <Typography variant="body2" sx={{ color: colors.gray }}>No recent activity.</Typography>;
                      }
                      return (
                        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                          {projectActivities.map(act => (
                            <Box key={act.id} sx={{ borderBottom: '1px solid #eee', pb: 1 }}>
                              <Typography variant="body2" sx={{ color: colors.richBlack }}>{act.description}</Typography>
                              <Typography variant="caption" sx={{ color: colors.gray }}>
                                {new Date(act.timestamp).toLocaleString()}
                              </Typography>
                            </Box>
                          ))}
                        </Box>
                      );
                    })()}
                  </CardContent>
                </Card>

                <Card elevation={1} sx={{ mb: 3, bgcolor: 'rgba(212, 191, 145, 0.08)' }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Key Details
                    </Typography>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Bid Due</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {project.dueAt ? `${formatShortDate(project.dueAt)} • ${formatTime(project.dueAt)}` : 'Not specified'}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>General Contractor</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {project.client_company_name || 'Not specified'}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Location</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {(project.location_city || '') + (project.location_state ? `, ${project.location_state}` : '')}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Estimated Value</Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {formatCurrency(project.estimatedValue)}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>Priority</Typography>
                      <Chip label={String(project.priority || '').toUpperCase()} size="small" sx={{ bgcolor: getPriorityColor(project.priority), color: colors.white, fontWeight: 'bold' }} />
                    </Box>
                    {(assignedEstimatorIds && assignedEstimatorIds.length > 0) && (
                      <Box sx={{ mt: 1 }}>
                        <Typography variant="subtitle2" sx={{ color: colors.gray }}>Assigned Estimators</Typography>
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
                          {assignedEstimatorIds.map((id, idx) => {
                            const u = estimators.find(e => e.id === id);
                            return (
                              <Chip key={id} label={`${u?.name || id}${idx === 0 ? ' (Primary)' : ''}`} size="small" />
                            );
                          })}
                        </Box>
                      </Box>
                    )}

                    {/* Map moved to Overview section */}
                  </CardContent>
                </Card>

                {/* Contacts moved to main column */}
              </Grid>
            </Grid>
          </TabPanel>

          {/* Division Assignments Editor */}
          <Dialog open={divisionDialogOpen} onClose={() => setDivisionDialogOpen(false)} maxWidth="md" fullWidth>
            <DialogTitle>Edit Division Assignments</DialogTitle>
            <DialogContent>
              <Box sx={{ display: 'flex', gap: 2, mb: 2 }}>
                <TextField
                  label="Filter divisions"
                  value={divisionFilter}
                  onChange={(e) => setDivisionFilter(e.target.value)}
                  size="small"
                />
              </Box>
              <Grid container spacing={2}>
                {standardDivisions
                  .filter(div => div.includes(divisionFilter.trim()))
                  .map(div => (
                    <Grid item xs={12} sm={6} key={div}>
                      <FormControl fullWidth size="small">
                        <InputLabel>{`Div ${div}`}</InputLabel>
                        <Select
                          multiple
                          label={`Div ${div}`}
                          value={tempAssignments[div] || []}
                          onChange={(e) => {
                            const ids = Array.isArray(e.target.value) ? (e.target.value as string[]) : [];
                            setTempAssignments(prev => ({ ...prev, [div]: ids }));
                          }}
                          renderValue={(selected) => (selected as string[]).map(id => estimators.find(u => u.id === id)?.initials || 'U').join(', ')}
                        >
                          {estimators.map(est => (
                            <MenuItem key={est.id} value={est.id}>
                              <Checkbox checked={(tempAssignments[div] || []).includes(est.id)} />
                              <ListItemText primary={est.name} />
                            </MenuItem>
                          ))}
                        </Select>
                      </FormControl>
                    </Grid>
                  ))}
              </Grid>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDivisionDialogOpen(false)}>Cancel</Button>
              <Button onClick={saveDivisionAssignments} variant="contained" sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}>Save</Button>
            </DialogActions>
          </Dialog>

          {/* Takeoff Tab (Estimates only) */}
          {isEstimatesPage && (
            <TabPanel value={activeTab} index={1}>
              <TakeoffTab estimateId={projectIdStr} />
            </TabPanel>
          )}

          {/* Vendor Proposals Tab (Estimates only) */}
          {isEstimatesPage && (
            <TabPanel value={activeTab} index={6}>
              <Typography variant="h6" sx={{ color: colors.richBlack, mb: 3, fontWeight: 'bold' }}>
                Vendor Proposals & Budget
              </Typography>
              
              <Grid container spacing={3}>
                {/* Vendor Proposals Section */}
                <Grid item xs={12} md={6}>
                  <Paper elevation={2} sx={{ p: 3, height: '100%' }}>
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                      <VendorIcon sx={{ fontSize: 48, color: colors.gray, mb: 2 }} />
                      <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                        Vendor Proposals
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                        Vendor proposal management and comparison features will be available here.
                      </Typography>
                      <Button
                        variant="outlined"
                        sx={{
                          borderColor: colors.gold,
                          color: colors.gold,
                          '&:hover': {
                            borderColor: colors.richBlack,
                            bgcolor: 'rgba(212, 191, 145, 0.1)'
                          }
                        }}
                      >
                        Coming Soon
                      </Button>
                    </Box>
                  </Paper>
                </Grid>

                {/* Budget Section */}
                <Grid item xs={12} md={6}>
                  <Paper elevation={2} sx={{ p: 3, height: '100%' }}>
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                      <BudgetIcon sx={{ fontSize: 48, color: colors.gray, mb: 2 }} />
                      <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                        Budget Management
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                        Cost estimation and budget tracking features will be available here.
                      </Typography>
                      <Button
                        variant="outlined"
                        sx={{
                          borderColor: colors.gold,
                          color: colors.gold,
                          '&:hover': {
                            borderColor: colors.richBlack,
                            bgcolor: 'rgba(212, 191, 145, 0.1)'
                          }
                        }}
                      >
                        Coming Soon
                      </Button>
                    </Box>
                  </Paper>
                </Grid>
              </Grid>
            </TabPanel>
          )}

          {/* Budget Tab (Estimates only) */}
          {isEstimatesPage && (
            <TabPanel value={activeTab} index={7}>
              <BudgetTabEnhanced estimateId={projectId} />
            </TabPanel>
          )}

          {/* Communications Tab (Estimates and Active Projects) */}
          {(isEstimatesPage || isActiveProjectsPage) && (
            <TabPanel value={activeTab} index={isEstimatesPage ? 8 : 8}>
              <CommunicationsTab estimateId={projectIdStr} />
            </TabPanel>
          )}

          {/* Estimates Tab (Active Projects only) */}
          {isActiveProjectsPage && (
            <TabPanel value={activeTab} index={10}>
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <BuildIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
                <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                  Project Estimates
                </Typography>
                <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                  View and manage estimates for this project here.
                </Typography>
                {/* TODO: Implement actual estimates table/list here */}
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.gold,
                    '&:hover': {
                      borderColor: colors.richBlack,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                >
                  Add Estimate (Coming Soon)
                </Button>
              </Box>
            </TabPanel>
          )}

          {/* SOV Tab (Active Projects only) */}
          {isActiveProjectsPage && (
            <TabPanel value={activeTab} index={1}>
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <SovIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
                <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                  Schedule of Values (SOV)
                </Typography>
                <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                  SOV tracking and progress billing features will be available here.
                </Typography>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.gold,
                    '&:hover': {
                      borderColor: colors.richBlack,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                >
                  Coming Soon
                </Button>
              </Box>
            </TabPanel>
          )}

          {/* Buy Out Tab (Active Projects only) */}
          {isActiveProjectsPage && (
            <TabPanel value={activeTab} index={2}>
              <Box sx={{ textAlign: 'center', py: 6 }}>
                <BuyOutIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
                <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                  Buy Out
                </Typography>
                <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                  Buy out tracking and procurement management features will be available here.
                </Typography>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.gold,
                    '&:hover': {
                      borderColor: colors.richBlack,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                >
                  Coming Soon
                </Button>
              </Box>
            </TabPanel>
          )}

          {/* File Sets Tab */}
          <TabPanel value={activeTab} index={isEstimatesPage ? 2 : isActiveProjectsPage ? 3 : 1}>
            <FileSetsDashboard projectId={project.id.toString()} />
          </TabPanel>

          {/* Drawings Tab */}
          <TabPanel value={activeTab} index={isEstimatesPage ? 3 : isActiveProjectsPage ? 4 : 2}>
            <DrawingsTab projectId={project.id.toString()} />
          </TabPanel>

          {/* Specs Tab */}
          <TabPanel value={activeTab} index={isEstimatesPage ? 4 : isActiveProjectsPage ? 5 : 3}>
            <Typography variant="h6" sx={{ color: colors.richBlack, mb: 3, fontWeight: 'bold' }}>
              Project Specifications
            </Typography>
            {/* Bid Specs Manager (Estimates only) */}
            {isEstimatesPage && (
              <Box sx={{ mb: 4 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.5 }}>
                  <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                    Bid Specs
                  </Typography>
                  <Button
                    variant="contained"
                    onClick={() => { setEditingSpecId(null); setSpecForm({ section: '', title: '', status: 'Pending', dueDate: '', assignedEstimatorId: '' }); setSpecDialogOpen(true); }}
                    sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}
                  >
                    Add Spec
                  </Button>
                </Box>
                <Paper elevation={1}>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>Section</TableCell>
                          <TableCell>Title</TableCell>
                          <TableCell>Estimator</TableCell>
                          <TableCell>Status</TableCell>
                          <TableCell>Due</TableCell>
                          <TableCell align="right">Actions</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {((project as any).bidSpecs || []).length === 0 ? (
                          <TableRow>
                            <TableCell colSpan={6}>
                              <Typography variant="body2" sx={{ color: colors.gray }}>
                                No bid specs yet. Click "Add Spec" to create one.
                              </Typography>
                            </TableCell>
                          </TableRow>
                        ) : (
                          ((project as any).bidSpecs || []).map((spec: any) => {
                            const est = users.find(u => u.id === spec.assignedEstimatorId);
                            const statusColor = spec.status === 'Submitted' ? '#1976d2' : spec.status === 'Quoted' ? '#4caf50' : spec.status === 'In Review' ? '#ff9800' : colors.gray;
                            return (
                              <TableRow key={spec.id} hover>
                                <TableCell sx={{ fontWeight: 600, color: colors.richBlack }}>{spec.section}</TableCell>
                                <TableCell>{spec.title}</TableCell>
                                <TableCell>{est ? est.name : 'Unassigned'}</TableCell>
                                <TableCell>
                                  <Chip size="small" label={spec.status || 'Pending'} sx={{ bgcolor: statusColor, color: 'white' }} />
                                </TableCell>
                                <TableCell>{spec.dueDate ? new Date(spec.dueDate).toLocaleDateString() : '—'}</TableCell>
                                <TableCell align="right">
                                  <Button size="small" onClick={() => { setEditingSpecId(spec.id); setSpecForm({ section: spec.section, title: spec.title, status: spec.status || 'Pending', dueDate: spec.dueDate || '', assignedEstimatorId: spec.assignedEstimatorId || '' }); setSpecDialogOpen(true); }}>Edit</Button>
                                  <Button size="small" color="error" onClick={() => {
                                    removeBidSpec(project.id, spec.id);
                                    const refreshed = getProject(project.id);
                                    if (refreshed) setProject(refreshed);
                                    addActivity({ type: 'project_updated', description: `Removed bid spec ${spec.section} – ${spec.title}`, projectId: project.id });
                                  }}>Delete</Button>
                                </TableCell>
                              </TableRow>
                            );
                          })
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Paper>
              </Box>
            )}

            {/* General specifications section */}
            <Box sx={{ textAlign: 'center', py: 6 }}>
              <SpecIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
              <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                {isEstimatesPage ? 'Additional Project Specifications' : 'Project Specifications'}
              </Typography>
              <Typography variant="body1" sx={{ color: colors.gray, mb: 3 }}>
                {isEstimatesPage 
                  ? 'Additional technical specifications and requirements will be displayed here.'
                  : 'Technical specifications and requirements will be displayed here.'
                }
              </Typography>
              <Button
                variant="outlined"
                sx={{
                  borderColor: colors.gold,
                  color: colors.gold,
                  '&:hover': {
                    borderColor: colors.richBlack,
                    bgcolor: 'rgba(212, 191, 145, 0.1)'
                  }
                }}
              >
                Coming Soon
              </Button>
            </Box>
          </TabPanel>

          {/* RFI Tab */}
          <TabPanel value={activeTab} index={isEstimatesPage ? 5 : isActiveProjectsPage ? 6 : 4}>
            {project && <RfiPage projectId={project.id} />}
          </TabPanel>

          {/* Invoicing Tab (Active Projects only) */}
          {isActiveProjectsPage && (
            <TabPanel value={activeTab} index={7}>
              <Box>
                {/* Invoice Summary Cards */}
                <Grid container spacing={3} sx={{ mb: 3 }}>
                  <Grid item xs={12} sm={6} md={3}>
                    <Card>
                      <CardContent>
                        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                          <MoneyIcon sx={{ mr: 1, color: colors.richBlack }} />
                          <Typography variant="h6">Total Applications</Typography>
                        </Box>
                        <Typography variant="h4" sx={{ color: colors.richBlack }}>
                          {paymentApplications.length || 0}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                  <Grid item xs={12} sm={6} md={3}>
                    <Card>
                      <CardContent>
                        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                          <SendIcon sx={{ mr: 1, color: '#D4BF91' }} />
                          <Typography variant="h6">Submitted</Typography>
                        </Box>
                        <Typography variant="h4" sx={{ color: '#D4BF91' }}>
                          {paymentApplications.filter(app => app.status === 'SUBMITTED').length || 0}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                  <Grid item xs={12} sm={6} md={3}>
                    <Card>
                      <CardContent>
                        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                          <CheckCircleIcon sx={{ mr: 1, color: '#4caf50' }} />
                          <Typography variant="h6">Approved</Typography>
                        </Box>
                        <Typography variant="h4" sx={{ color: '#4caf50' }}>
                          {paymentApplications.filter(app => app.status === 'APPROVED').length || 0}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                  <Grid item xs={12} sm={6} md={3}>
                    <Card>
                      <CardContent>
                        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                          <AccessTimeIcon sx={{ mr: 1, color: '#ff9800' }} />
                          <Typography variant="h6">Pending</Typography>
                        </Box>
                        <Typography variant="h4" sx={{ color: '#ff9800' }}>
                          {paymentApplications.filter(app => app.status === 'DRAFT').length || 0}
                        </Typography>
                      </CardContent>
                    </Card>
                  </Grid>
                </Grid>

                {/* Invoicing Controls */}
                <Card sx={{ mb: 3 }}>
                  <CardContent>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                      <Typography variant="h6">AIA G702 Payment Applications</Typography>
                      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
                        <ColumnSelector
                          columns={invoiceColumns}
                          onColumnChange={setInvoiceColumns}
                        />
                        <Button
                          variant="contained"
                          startIcon={<AddIcon />}
                          onClick={() => setInvoiceDialogOpen(true)}
                          sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}
                        >
                          Create Application
                        </Button>
                      </Box>
                    </Box>

                    {/* Payment Applications Table */}
                    {paymentApplications.length === 0 ? (
                      <Box sx={{ textAlign: 'center', py: 4 }}>
                        <MoneyIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
                        <Typography variant="h6" color="textSecondary" gutterBottom>
                          No Payment Applications
                        </Typography>
                        <Typography variant="body2" color="textSecondary">
                          Create your first AIA G702 payment application to start invoicing.
                        </Typography>
                      </Box>
                    ) : (
                      <TableContainer component={Paper}>
                        <Table>
                          <TableHead>
                            <TableRow>
                              <TableCell>App #</TableCell>
                              <TableCell>Billing Period</TableCell>
                              <TableCell>Contract Sum</TableCell>
                              <TableCell>Work Completed</TableCell>
                              <TableCell>Progress</TableCell>
                              <TableCell>Retainage</TableCell>
                              <TableCell>Payment Due</TableCell>
                              <TableCell>Status</TableCell>
                              <TableCell>Actions</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {paymentApplications.map((app: any) => (
                              <TableRow key={app.id}>
                                <TableCell>
                                  <Typography variant="body2" fontWeight="bold">
                                    #{app.application_number}
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2">
                                    {formatDate(app.billing_period_start)} - {formatDate(app.billing_period_end)}
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2">
                                    {formatCurrency(app.contract_sum_to_date)}
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2">
                                    {formatCurrency(app.total_completed_stored)}
                                  </Typography>
                                  <LinearProgress
                                    variant="determinate"
                                    value={Math.min(100, (app.total_completed_stored / app.contract_sum_to_date) * 100)}
                                    sx={{ mt: 1, height: 6, borderRadius: 3 }}
                                  />
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2">
                                    {Math.min(100, Math.round((app.total_completed_stored / app.contract_sum_to_date) * 100))}%
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2">
                                    {formatCurrency(app.retainage_amount)}
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Typography variant="body2" fontWeight="bold">
                                    {formatCurrency(app.current_payment_due)}
                                  </Typography>
                                </TableCell>
                                <TableCell>
                                  <Chip
                                    label={app.status}
                                    size="small"
                                    sx={{
                                      bgcolor: app.status === 'APPROVED' ? '#4caf50' : 
                                              app.status === 'SUBMITTED' ? '#D4BF91' : '#ff9800',
                                      color: 'white'
                                    }}
                                  />
                                </TableCell>
                                <TableCell>
                                  <Box sx={{ display: 'flex', gap: 1 }}>
                                    <IconButton size="small" title="View">
                                      <VisibilityIcon fontSize="small" />
                                    </IconButton>
                                    <IconButton size="small" title="Download PDF">
                                      <DownloadIcon fontSize="small" />
                                    </IconButton>
                                    {app.status === 'DRAFT' && (
                                      <IconButton 
                                        size="small" 
                                        title="Submit"
                                        sx={{ color: '#D4BF91' }}
                                      >
                                        <SendIcon fontSize="small" />
                                      </IconButton>
                                    )}
                                  </Box>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    )}
                  </CardContent>
                </Card>
              </Box>
            </TabPanel>
          )}
        </Box>
      </Paper>

      {/* Add/Edit Bid Spec Dialog */}
      <Dialog open={specDialogOpen} onClose={() => setSpecDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingSpecId ? 'Edit Bid Spec' : 'Add Bid Spec'}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                <Typography variant="subtitle2" sx={{ color: colors.gray }}>CSI Section</Typography>
                <Button size="small" variant="text" onClick={() => {
                  const input = document.createElement('input');
                  input.type = 'file';
                  input.accept = '.csv,text/csv';
                  input.onchange = async () => {
                    const file = input.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    await importCsiSectionsFromCSV(text);
                    setNotification({ open: true, message: 'CSI sections imported', severity: 'success' as any });
                  };
                  input.click();
                }}>Import CSV</Button>
              </Box>
              <Autocomplete
                options={(csiSections || []).map(s => `${s.section} — ${s.title}`)}
                value={specForm.section && specForm.title ? `${specForm.section} — ${specForm.title}` : specForm.section || ''}
                onInputChange={(e, value) => {
                  // allow free typing
                  setSpecForm(prev => ({ ...prev, section: value, title: prev.title }));
                }}
                onChange={(e, value) => {
                  if (typeof value === 'string') {
                    const match = (csiSections || []).find(s => `${s.section} — ${s.title}` === value);
                    if (match) setSpecForm(prev => ({ ...prev, section: match.section, title: match.title }));
                    else setSpecForm(prev => ({ ...prev, section: value, title: prev.title }));
                  }
                }}
                freeSolo
                renderInput={(params) => (
                  <TextField {...params} label="Section (e.g., 03 30 00)" required fullWidth />
                )}
              />
            </Box>
            <TextField
              label="Title"
              value={specForm.title}
              onChange={(e) => setSpecForm(prev => ({ ...prev, title: e.target.value }))}
              fullWidth
              required
            />
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Status</InputLabel>
                  <Select
                    label="Status"
                    value={specForm.status}
                    onChange={(e) => setSpecForm(prev => ({ ...prev, status: e.target.value as any }))}
                  >
                    <MenuItem value="Pending">Pending</MenuItem>
                    <MenuItem value="In Review">In Review</MenuItem>
                    <MenuItem value="Quoted">Quoted</MenuItem>
                    <MenuItem value="Submitted">Submitted</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Due Date"
                  type="date"
                  value={specForm.dueDate}
                  onChange={(e) => setSpecForm(prev => ({ ...prev, dueDate: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
              </Grid>
            </Grid>
            <FormControl fullWidth>
              <InputLabel>Assigned Estimator</InputLabel>
              <Select
                label="Assigned Estimator"
                value={specForm.assignedEstimatorId}
                onChange={(e) => setSpecForm(prev => ({ ...prev, assignedEstimatorId: e.target.value }))}
              >
                <MenuItem value=""><em>Unassigned</em></MenuItem>
                {users.filter(u => u.role === 'estimator' || u.role === 'admin').map(u => (
                  <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSpecDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => {
              if (!project) return;
              if (!specForm.section || !specForm.title) return;
              if (editingSpecId) {
                updateBidSpec(project.id, editingSpecId, { ...specForm });
                addActivity({ type: 'project_updated', description: `Updated bid spec ${specForm.section} – ${specForm.title}` , projectId: project.id });
              } else {
                addBidSpec(project.id, { ...specForm });
                addActivity({ type: 'project_updated', description: `Added bid spec ${specForm.section} – ${specForm.title}` , projectId: project.id });
              }
              const refreshed = getProject(project.id);
              if (refreshed) setProject(refreshed);
              setSpecDialogOpen(false);
              setEditingSpecId(null);
            }}
            sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Create RFI Dialog */}
      <Dialog 
        open={rfiDialogOpen} 
        onClose={() => setRfiDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle>Create New RFI</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2 }}>
            <TextField
              label="Question/Issue"
              multiline
              rows={3}
              value={newRfiData.question}
              onChange={(e) => setNewRfiData(prev => ({ ...prev, question: e.target.value }))}
              placeholder="What is your question or issue?"
              required
              fullWidth
            />
            <TextField
              label="Description"
              multiline
              rows={4}
              value={newRfiData.description}
              onChange={(e) => setNewRfiData(prev => ({ ...prev, description: e.target.value }))}
              placeholder="Provide additional details, context, or specifications..."
              fullWidth
            />
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Priority</InputLabel>
                  <Select
                    value={newRfiData.priority}
                    onChange={(e) => setNewRfiData(prev => ({ ...prev, priority: e.target.value }))}
                    label="Priority"
                  >
                    <MenuItem value="Low">Low</MenuItem>
                    <MenuItem value="Medium">Medium</MenuItem>
                    <MenuItem value="High">High</MenuItem>
                    <MenuItem value="Critical">Critical</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Category</InputLabel>
                  <Select
                    value={newRfiData.category}
                    onChange={(e) => setNewRfiData(prev => ({ ...prev, category: e.target.value }))}
                    label="Category"
                  >
                    <MenuItem value="General">General</MenuItem>
                    <MenuItem value="Design">Design</MenuItem>
                    <MenuItem value="Materials">Materials</MenuItem>
                    <MenuItem value="Specifications">Specifications</MenuItem>
                    <MenuItem value="Code Compliance">Code Compliance</MenuItem>
                    <MenuItem value="Safety">Safety</MenuItem>
                    <MenuItem value="Schedule">Schedule</MenuItem>
                    <MenuItem value="Quality">Quality</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
            </Grid>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Assign To</InputLabel>
                  <Select
                    value={newRfiData.assignee_id}
                    onChange={(e) => setNewRfiData(prev => ({ ...prev, assignee_id: e.target.value }))}
                    label="Assign To"
                  >
                    <MenuItem value="">Unassigned</MenuItem>
                    {users.map((user) => (
                      <MenuItem key={user.id} value={user.id}>
                        {user.name} - {user.role}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Due Date"
                  type="date"
                  value={newRfiData.due_date}
                  onChange={(e) => setNewRfiData(prev => ({ ...prev, due_date: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                />
              </Grid>
            </Grid>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRfiDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={createRfi} 
            variant="contained"
            disabled={!newRfiData.question.trim() || loading}
            sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}
          >
            {loading ? 'Creating...' : 'Create RFI'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* RFI Detail Dialog */}
      <Dialog 
        open={rfiDetailDialogOpen} 
        onClose={() => setRfiDetailDialogOpen(false)}
        maxWidth="lg"
        fullWidth
      >
        <DialogTitle>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Box>
              RFI-{selectedRfi ? String(selectedRfi.rfi_number).padStart(3, '0') : '000'}
              {selectedRfi && (
                <Chip
                  label={selectedRfi.status}
                  size="small"
                  sx={{
                    ml: 2,
                    bgcolor: getRfiStatusColor(selectedRfi.status),
                    color: 'white'
                  }}
                />
              )}
            </Box>
            <Box>
              {selectedRfi && getRfiPriorityIcon(selectedRfi.priority)}
            </Box>
          </Box>
        </DialogTitle>
        <DialogContent>
          {selectedRfi && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <Box>
                <Typography variant="h6" gutterBottom>Question</Typography>
                <Typography variant="body1" sx={{ mb: 2 }}>
                  {selectedRfi.question}
                </Typography>
                {selectedRfi.description && (
                  <>
                    <Typography variant="h6" gutterBottom>Description</Typography>
                    <Typography variant="body1" sx={{ whiteSpace: 'pre-line' }}>
                      {selectedRfi.description}
                    </Typography>
                  </>
                )}
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRfiDetailDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Create Invoice Dialog */}
      <Dialog 
        open={invoiceDialogOpen} 
        onClose={() => setInvoiceDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Create Payment Application</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 2 }}>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Billing Period Start"
                  type="date"
                  value={newInvoiceData.billing_period_start}
                  onChange={(e) => setNewInvoiceData(prev => ({ ...prev, billing_period_start: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                  required
                />
              </Grid>
              <Grid item xs={12} sm={6}>
                <TextField
                  label="Billing Period End"
                  type="date"
                  value={newInvoiceData.billing_period_end}
                  onChange={(e) => setNewInvoiceData(prev => ({ ...prev, billing_period_end: e.target.value }))}
                  InputLabelProps={{ shrink: true }}
                  fullWidth
                  required
                />
              </Grid>
            </Grid>
            <TextField
              label="Original Contract Sum"
              type="number"
              value={newInvoiceData.original_contract_sum}
              onChange={(e) => setNewInvoiceData(prev => ({ ...prev, original_contract_sum: parseFloat(e.target.value) || 0 }))}
              InputProps={{ startAdornment: '$' }}
              fullWidth
            />
            <TextField
              label="Retainage Percentage"
              type="number"
              value={newInvoiceData.retainage_percentage}
              onChange={(e) => setNewInvoiceData(prev => ({ ...prev, retainage_percentage: parseFloat(e.target.value) || 0 }))}
              InputProps={{ endAdornment: '%' }}
              fullWidth
            />
            <TextField
              label="Notes"
              multiline
              rows={3}
              value={newInvoiceData.notes}
              onChange={(e) => setNewInvoiceData(prev => ({ ...prev, notes: e.target.value }))}
              placeholder="Additional notes or comments..."
              fullWidth
            />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setInvoiceDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={createPaymentApplication} 
            variant="contained"
            disabled={!newInvoiceData.billing_period_start || !newInvoiceData.billing_period_end || loading}
            sx={{ bgcolor: colors.richBlack, '&:hover': { bgcolor: colors.gray } }}
          >
            {loading ? 'Creating...' : 'Create Application'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Basis of Design Dialog */}
      <Dialog 
        open={basisDialogOpen} 
        onClose={() => setBasisDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ bgcolor: colors.richBlack, color: colors.white }}>
          Drawing Basis of Design - {selectedTakeoffItem?.drawingLabel}
        </DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          {selectedTakeoffItem && (
            <Grid container spacing={3}>
              {/* Drawing Basis of Design */}
              <Grid item xs={12} md={4}>
                <Card elevation={2} sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Drawing Basis of Design
                    </Typography>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Manufacturer
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.drawing.manufacturer}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Model #
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.drawing.modelNumber}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Color
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.drawing.color}
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              </Grid>

              {/* Spec Basis of Design */}
              <Grid item xs={12} md={4}>
                <Card elevation={2} sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Spec Basis of Design
                    </Typography>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Manufacturer
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.spec.manufacturer}
                      </Typography>
                    </Box>
                    <Box sx={{ mb: 1 }}>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Model #
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.spec.modelNumber}
                      </Typography>
                    </Box>
                    <Box>
                      <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                        Color
                      </Typography>
                      <Typography variant="body1" sx={{ color: colors.richBlack }}>
                        {selectedTakeoffItem.basisOfDesign.spec.color}
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              </Grid>

              {/* Acceptable Alternatives */}
              <Grid item xs={12} md={4}>
                <Card elevation={2} sx={{ height: '100%' }}>
                  <CardContent>
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2, fontWeight: 'bold' }}>
                      Acceptable Alternatives
                    </Typography>
                    {selectedTakeoffItem.basisOfDesign.alternatives.map((alt: any, index: number) => (
                      <Box key={index} sx={{ mb: 2, pb: 2, borderBottom: index < selectedTakeoffItem.basisOfDesign.alternatives.length - 1 ? '1px solid rgba(178, 180, 179, 0.3)' : 'none' }}>
                        <Box sx={{ mb: 1 }}>
                          <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                            Manufacturer
                          </Typography>
                          <Typography variant="body1" sx={{ color: colors.richBlack }}>
                            {alt.manufacturer}
                          </Typography>
                        </Box>
                        <Box sx={{ mb: 1 }}>
                          <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                            Model #
                          </Typography>
                          <Typography variant="body1" sx={{ color: colors.richBlack }}>
                            {alt.modelNumber}
                          </Typography>
                        </Box>
                        <Box>
                          <Typography variant="subtitle2" sx={{ color: colors.gray }}>
                            Color
                          </Typography>
                          <Typography variant="body1" sx={{ color: colors.richBlack }}>
                            {alt.color}
                          </Typography>
                        </Box>
                      </Box>
                    ))}
                  </CardContent>
                </Card>
              </Grid>
            </Grid>
          )}
        </DialogContent>
        <DialogActions>
          <Button 
            onClick={() => setBasisDialogOpen(false)}
            sx={{ 
              color: colors.richBlack,
              '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.1)' }
            }}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* PDF Preview Dialog */}
      {selectedPdf && selectedPdf.url && selectedPdf.name && (
        <HighPerformancePdfViewer
          open={pdfPreviewOpen}
          onClose={() => setPdfPreviewOpen(false)}
          pdfUrl={selectedPdf.url}
          fileName={selectedPdf.name}
          // projectId removed: now IDs are strings, and prop expects a number
        />
      )}

      {/* Notification Snackbar */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification(prev => ({ ...prev, open: false }))}
      >
        <Alert severity={notification.severity} onClose={() => setNotification(prev => ({ ...prev, open: false }))}>
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default ProjectDetails;
