import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Chip,
  TextField,
  InputAdornment,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Snackbar,
  Alert,
  CircularProgress,
  Tab,
  Tabs,
  Checkbox,
  ListItemText,
  Popover,
  TablePagination,
} from '@mui/material';
import {
  Add,
  Search,
  RequestQuote,
  CloudDownload,
  FileDownload,
  MergeType,
  FilterList,
  KeyboardArrowDown,
  KeyboardArrowUp,
  Clear,
  ViewColumn,
} from '@mui/icons-material';
import Collapse from '@mui/material/Collapse';
import type { Estimate } from '../types';
import apiService from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

interface EstimatesProps {
  mode?: 'bidding' | 'submitted';
}

interface CombineGroupProject {
  id: number;
  project_number?: string;
  project_name?: string;
  trade?: string;
}

interface CombineGroup {
  gc_name: string;
  project_count: number;
  project_ids: number[];
  trades: string[];
  projects: CombineGroupProject[];
}

interface NameGroup {
  project_name: string;
  project_count: number;
  project_ids: number[];
  trades: string[];
  gc_names: string[];
  projects: CombineGroupProject[];
}

const Estimates: React.FC<EstimatesProps> = ({ mode = 'bidding' }) => {
  const { user } = useAuth();
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [columnFilters, setColumnFilters] = useState({
    projectNumber: '',
    projectName: '',
    gcBiddingJob: '',
    tradeRequested: '',
    value: '',
    proposalType: '',
    proposalSubmitted: '',
    proposalTotal: '',
    dueDate: '',
    submissionStatus: '',
    bcSync: '',
    city: '',
    state: '',
  });
  const [openDialog, setOpenDialog] = useState(false);
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' as 'success' | 'error' });
  const [bcTriggerLoading, setBcTriggerLoading] = useState(false);
  const [bcTriggerSuccess, setBcTriggerSuccess] = useState(false);
  const [bcTriggerError, setBcTriggerError] = useState<string | null>(null);
  const [bcTriggerSuccessMessage, setBcTriggerSuccessMessage] = useState('BuildingConnected sync completed for estimates.');
  const [combineDialogOpen, setCombineDialogOpen] = useState(false);
  const [combineGroups, setCombineGroups] = useState<CombineGroup[]>([]);
  const [nameGroups, setNameGroups] = useState<NameGroup[]>([]);
  const [combineLoading, setCombineLoading] = useState(false);
  const [combiningGc, setCombiningGc] = useState<string | null>(null);
  const [combiningName, setCombiningName] = useState<string | null>(null);
  const [combineTab, setCombineTab] = useState<0 | 1>(0);

  // Column visibility
  const ALL_COLUMNS = useMemo(() => [
    { key: 'projectNumber', label: 'Project #' },
    { key: 'projectName', label: 'Project Name' },
    { key: 'gcName', label: 'GC Bidding Job' },
    { key: 'city', label: 'City' },
    { key: 'state', label: 'State' },
    { key: 'trade', label: 'Trade Requested' },
    { key: 'value', label: 'Value' },
    { key: 'dueDate', label: 'Due Date' },
    { key: 'submissionStatus', label: 'Submission Status' },
    { key: 'bcSync', label: 'BC Sync' },
  ], []);
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(
    new Set(['projectNumber','projectName','gcName','city','state','trade','value','dueDate','submissionStatus','bcSync'])
  );
  const [colChooserAnchor, setColChooserAnchor] = useState<HTMLElement | null>(null);
  const col = (key: string) => visibleColumns.has(key);
  const toggleCol = (key: string) => setVisibleColumns(prev => {
    const next = new Set(prev);
    if (next.has(key)) { if (next.size > 1) next.delete(key); } else next.add(key);
    return next;
  });
  const visibleColCount = useMemo(() => {
    let n = Array.from(visibleColumns).filter(k => ALL_COLUMNS.some(c => c.key === k)).length;
    if (mode === 'submitted') n += 3; // proposal cols always shown in submitted mode
    return n;
  }, [visibleColumns, mode, ALL_COLUMNS]);

  // BC-style top filter bar
  const [showFilters, setShowFilters] = useState(false);
  const [filterDateRange, setFilterDateRange] = useState<'upcoming' | 'next7' | 'next30' | 'next60' | 'next90' | 'thismonth' | 'past' | 'nodate' | 'custom' | 'all'>(mode === 'submitted' ? 'all' : 'upcoming');
  const [filterDateFrom, setFilterDateFrom] = useState<string>('');
  const [filterDateTo, setFilterDateTo] = useState<string>('');
  const [filterOffice, setFilterOffice] = useState<string>('all');
  const [filterTrade, setFilterTrade] = useState<string>('');
  const [filterSector, setFilterSector] = useState<string>('');
  const [filterValueMin, setFilterValueMin] = useState<string>('');
  const [filterValueMax, setFilterValueMax] = useState<string>('');

  // Pagination
  const [page, setPage] = useState(0);
  const rowsPerPage = 50;

  // Derive unique offices, trades, sectors from loaded data
  const uniqueOffices = useMemo(() => {
    const offices = estimates
      .map((e: any) => ({ id: (e as any).owningOfficeId || '', name: (e as any).owningOfficeName || (e as any).owningOfficeId || '' }))
      .filter(o => o.id);
    const seen = new Set<string>();
    return offices.filter(o => { if (seen.has(o.id)) return false; seen.add(o.id); return true; });
  }, [estimates]);

  const uniqueTrades = useMemo(() => {
    const trades = estimates.flatMap((e) => {
      if (Array.isArray(e.trades) && e.trades.length) return e.trades;
      return e.trade ? [e.trade] : [];
    });
    return [...new Set(trades)].sort();
  }, [estimates]);

  const uniqueSectors = useMemo(() => {
    const sectors = estimates.map((e) => e.marketSector).filter(Boolean) as string[];
    return [...new Set(sectors)].sort();
  }, [estimates]);

  const activeFilterCount = [
    mode === 'submitted' ? filterDateRange !== 'all' : filterDateRange !== 'upcoming',
    filterOffice !== 'all',
    filterTrade !== '',
    filterSector !== '',
    filterValueMin !== '',
    filterValueMax !== '',
  ].filter(Boolean).length;

  const clearAllFilters = () => {
    setFilterDateRange(mode === 'submitted' ? 'all' : 'upcoming');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterOffice('all');
    setFilterTrade('');
    setFilterSector('');
    setFilterValueMin('');
    setFilterValueMax('');
  };

  type SortField = 'projectNumber' | 'projectName' | 'gcName' | 'trade' | 'estimatedValue'
    | 'proposalType' | 'proposalSubmittedAt' | 'proposalTotal' | 'dueDate' | 'submissionState' | 'bcSyncStatus';
  const [sortField, setSortField] = useState<SortField | null>(mode === 'submitted' ? 'proposalSubmittedAt' : null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>(mode === 'submitted' ? 'desc' : 'asc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const handleExport = () => {
    const stage = mode === 'submitted' ? 'submitted' : 'estimates';
    const token = localStorage.getItem('token');
    // Build the same base URL that apiService uses
    const isDev = !!(import.meta as any)?.env?.DEV;
    const baseURL: string =
      (import.meta as any)?.env?.VITE_API_BASE_URL ||
      (isDev
        ? '/api'
        : `${window.location.protocol}//${window.location.hostname}:5000/api`);
    const url = `${baseURL}/projects/export?stage=${stage}${token ? `&token=${token}` : ''}`;
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${stage}_export.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const fetchCombineGroups = async () => {
    try {
      setCombineLoading(true);
      const [gcRes, nameRes] = await Promise.all([
        apiService.get('/projects/estimates/duplicates-by-gc'),
        apiService.get('/projects/estimates/duplicates-by-name'),
      ]);
      setCombineGroups(gcRes?.data?.groups || []);
      setNameGroups(nameRes?.data?.groups || []);
    } catch (error) {
      console.error('Error loading duplicate groups:', error);
      setSnackbar({
        open: true,
        message: 'Failed to load duplicate groups',
        severity: 'error',
      });
    } finally {
      setCombineLoading(false);
    }
  };

  const openCombineDialog = async () => {
    setCombineDialogOpen(true);
    await fetchCombineGroups();
  };

  const combineGroupByGc = async (group: CombineGroup) => {
    try {
      setCombiningGc(group.gc_name);
      const primaryId = group.project_ids?.length ? Math.min(...group.project_ids) : null;
      const response = await apiService.post('/projects/estimates/combine-by-gc', {
        gc_name: group.gc_name,
        primary_id: primaryId,
      });

      if (!response?.success) {
        throw new Error(response?.error || response?.message || 'Combine failed');
      }

      setSnackbar({
        open: true,
        message: `Combined ${group.project_count} projects for GC "${group.gc_name}"`,
        severity: 'success',
      });

      await fetchCombineGroups();
      await fetchEstimates();
    } catch (error: any) {
      setSnackbar({
        open: true,
        message: error?.message || 'Failed to combine projects',
        severity: 'error',
      });
    } finally {
      setCombiningGc(null);
    }
  };

  const combineGroupByName = async (group: NameGroup) => {
    try {
      setCombiningName(group.project_name);
      const primaryId = group.project_ids?.length ? Math.min(...group.project_ids) : null;
      const response = await apiService.post('/projects/estimates/combine-by-name', {
        project_name: group.project_name,
        primary_id: primaryId,
      });

      if (!response?.success) {
        throw new Error(response?.error || response?.message || 'Combine failed');
      }

      setSnackbar({
        open: true,
        message: `Combined ${group.project_count} projects for "${group.project_name}" (trades: ${(response?.data?.trades || []).join(', ')})`,
        severity: 'success',
      });

      await fetchCombineGroups();
      await fetchEstimates();
    } catch (error: any) {
      setSnackbar({
        open: true,
        message: error?.message || 'Failed to combine projects',
        severity: 'error',
      });
    } finally {
      setCombiningName(null);
    }
  };

  const [newEstimate, setNewEstimate] = useState({
    projectNumber: '',
    projectName: '',
    clientName: '',
    estimatedValue: '',
    dueDate: '',
    submissionState: 'WILL_SUBMIT',
  });

  if (!hasTabAccess(user, 'estimates')) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  useEffect(() => {
    // Add CSS for hover effects
    const style = document.createElement('style');
    style.textContent = `
      .project-name-link:hover {
        text-decoration: underline !important;
      }
    `;
    document.head.appendChild(style);

    return () => {
      // Cleanup
      if (document.head.contains(style)) {
        document.head.removeChild(style);
      }
    };
  }, []);

  const fetchEstimates = async () => {
    try {
      setIsLoading(true);
      // Get estimates stage projects from backend
      const submissionStateParam = mode === 'submitted' ? 'SUBMITTED' : 'WILL_SUBMIT';
      const response = await apiService.getProjects('estimates', { limit: 5000, timeoutMs: 30000, submissionState: submissionStateParam });

      const shouldDisplayInBiddingTable = (project: any) => {
        const submissionState = String(project?.submission_state || '').trim().toUpperCase();
        const outcomeState = String(project?.outcome_state || '').trim().toUpperCase();
        const isArchived = Boolean(project?.is_archived);
        if (mode === 'submitted') {
          return !isArchived && submissionState === 'SUBMITTED';
        }
        return !isArchived && submissionState === 'WILL_SUBMIT';
      };
      
      // Map backend data to component format
      const estimatesData = (response.data || [])
        .filter((p: any) => shouldDisplayInBiddingTable(p))
        .map((p: any) => {
          const estimatedValue = typeof p.estimated_value === 'string' 
            ? parseFloat(p.estimated_value) 
            : p.estimated_value;
          
          return {
            id: p.id,
            bcId: p.bc_id,
            projectId: p.id,
            projectNumber: p.project_number,
            projectName: p.project_name,
            clientName: p.client_name,
            gcName: p.gc_contact_name || p.gc_name || p.client_name,
            submissionState: p.submission_state || 'pricing',
            outcomeState: p.outcome_state || '',
            dueDate: p.due_date,
            estimatedValue: estimatedValue,
            trade: p.trade,
            trades: Array.isArray(p.trades)
              ? p.trades
              : (typeof p.trades === 'string' && p.trades.trim()
                  ? p.trades.split(',').map((t: string) => t.trim()).filter(Boolean)
                  : []),
            marketSector: p.market_sector,
            createdAt: p.created_at,
            bcSyncStatus: p.bc_sync_status || 'unknown',
            bcSyncError: p.bc_sync_error || '',
            proposalType: p.proposal_type || '',
            proposalSubmittedAt: p.proposal_submitted_at || '',
            proposalTotal: p.proposal_total != null ? Number(p.proposal_total) : undefined,
            owningOfficeId: p.owning_office_id || '',
            owningOfficeName: p.owning_office_name || p.owning_office_id || '',
            city: p.location_city || p.city || '',
            state: p.location_state || p.state || '',
          };
        });

      const seenEstimateKeys = new Set<string>();
      const dedupedEstimatesData = estimatesData.filter((estimate: Estimate) => {
        const key = estimate.bcId ? `bc:${estimate.bcId}` : `id:${estimate.id}`;
        if (seenEstimateKeys.has(key)) {
          return false;
        }
        seenEstimateKeys.add(key);
        return true;
      });
      
      console.log(`Loaded ${dedupedEstimatesData.length} ${mode} estimates`);
      setEstimates(dedupedEstimatesData);
    } catch (error) {
      console.error('Error fetching estimates:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchEstimates();
  }, []);

  const triggerEstimateBcSync = async () => {
    if (bcTriggerLoading) {
      return;
    }

    try {
      setBcTriggerLoading(true);
      setBcTriggerError(null);
      setBcTriggerSuccess(false);

      const response = await apiService.post('/bc-integration/trigger-pull', {
        wait_for_completion: true,
        target_stage: 'estimates',
      });

      if (!response?.success) {
        setBcTriggerError(response?.message || 'BuildingConnected sync is currently unavailable.');
        return;
      }

      const stats = response?.data?.stats;
      if (stats) {
        const newProjects = Number(stats.new_projects || 0);
        const updatedProjects = Number(stats.updated_projects || 0);
        const archivedProjects = Number(stats.archived_projects || 0);
        setBcTriggerSuccessMessage(
          `BuildingConnected sync completed for estimates: ${newProjects} new projects, ${updatedProjects} updated projects, ${archivedProjects} archived projects.`
        );
      } else {
        setBcTriggerSuccessMessage(response?.message || 'BuildingConnected sync completed for estimates.');
      }

      setBcTriggerSuccess(true);
      await fetchEstimates();
      setTimeout(() => setBcTriggerSuccess(false), 4000);
    } catch (err: any) {
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        String(err?.message || '').toLowerCase().includes('timeout');

      if (isTimeout) {
        setBcTriggerSuccess(true);
        setBcTriggerSuccessMessage('BuildingConnected sync is running in the background. Estimates will refresh shortly.');
        setTimeout(() => {
          fetchEstimates();
          setBcTriggerSuccess(false);
        }, 10000);
      } else {
        setBcTriggerError(err?.response?.data?.message || err?.message || 'Failed to sync BuildingConnected data for estimates.');
      }
    } finally {
      setBcTriggerLoading(false);
    }
  };

  const formatCurrency = (value?: number) => {
    if (value === null || value === undefined || Number.isNaN(Number(value))) {
      return 'N/A';
    }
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

  const formatDateTime = (dateString?: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleString();
  };

  const getStatusColor = (submissionState: string, outcomeState: string) => {
    // Show submission state status for bidding estimates
    switch (submissionState) {
      case 'WILL_SUBMIT':
        return 'success';
      case 'CONSIDERING':
        return 'warning';
      case 'UNDECIDED':
        return 'info';
      default:
        switch (outcomeState) {
          case 'WON':
          case 'AWARDED':
            return 'success';
          case 'LOST':
          case 'NOT_AWARDED':
            return 'error';
          case 'UNKNOWN':
          default:
            return 'default';
        }
    }
  };

  const handleOpenDialog = async () => {
    setOpenDialog(true);
    try {
      const res = await apiService.get('/projects/next-number');
      if (res?.success) {
        setNewEstimate(prev => ({ ...prev, projectNumber: res.project_number }));
      }
    } catch (e) {
      // non-fatal — user can still type it
    }
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setNewEstimate({
      projectNumber: '',
      projectName: '',
      clientName: '',
      estimatedValue: '',
      dueDate: '',
      submissionState: 'WILL_SUBMIT',
    });
  };

  const handleSaveEstimate = async () => {
    if (!newEstimate.projectName || !newEstimate.clientName || !newEstimate.estimatedValue) {
      setSnackbar({ open: true, message: 'Please fill in all required fields', severity: 'error' });
      return;
    }

    try {
      const response = await apiService.post('/projects', {
        project_number: newEstimate.projectNumber,
        project_name: newEstimate.projectName,
        client_name: newEstimate.clientName,
        estimated_value: parseFloat(newEstimate.estimatedValue),
        due_date: newEstimate.dueDate || null,
        submission_state: newEstimate.submissionState,
        outcome_state: 'UNKNOWN',
        status: 'active',
        project_stage: 'estimates',
        source: 'manual',
      });

      if (!response?.success) {
        throw new Error(response?.error || 'Failed to create estimate');
      }

      await fetchEstimates();
      handleCloseDialog();
      setSnackbar({ open: true, message: `Estimate ${newEstimate.projectNumber} created successfully`, severity: 'success' });
    } catch (error: any) {
      console.error('Error saving estimate:', error);
      setSnackbar({ open: true, message: error?.message || 'Failed to create estimate', severity: 'error' });
    }
  };

  const getStatusLabel = (submissionState: string, outcomeState: string) => {
    if (submissionState === 'WILL_SUBMIT') {
      return 'Will Submit';
    }
    return submissionState || outcomeState || 'Unknown';
  };

  const getBcSyncChip = (status?: string) => {
    const normalized = (status || 'unknown').toLowerCase();
    if (normalized === 'success') return { label: 'Success', color: 'success' as const };
    if (normalized === 'failed') return { label: 'Failed', color: 'error' as const };
    if (normalized === 'queued') return { label: 'Queued', color: 'warning' as const };
    return { label: 'Unknown', color: 'default' as const };
  };

  const matchesText = (value: unknown, filterText: string) =>
    String(value ?? '').toLowerCase().includes(filterText.trim().toLowerCase());

  const filteredEstimates = useMemo(() => {
    const today = new Date(); today.setHours(0,0,0,0);
    const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
    const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    const base = estimates.filter((estimate) => {
      // Date range filter
      const bd = estimate.dueDate ? new Date(estimate.dueDate) : null;
      if (filterDateRange === 'upcoming') {
        if (!bd || bd < today) return false;
      } else if (filterDateRange === 'next7') {
        if (!bd || bd < today || bd > addDays(today, 7)) return false;
      } else if (filterDateRange === 'next30') {
        if (!bd || bd < today || bd > addDays(today, 30)) return false;
      } else if (filterDateRange === 'next60') {
        if (!bd || bd < today || bd > addDays(today, 60)) return false;
      } else if (filterDateRange === 'next90') {
        if (!bd || bd < today || bd > addDays(today, 90)) return false;
      } else if (filterDateRange === 'thismonth') {
        if (!bd || bd < today || bd > endOfMonth) return false;
      } else if (filterDateRange === 'past') {
        if (!bd || bd >= today) return false;
      } else if (filterDateRange === 'nodate') {
        if (bd) return false;
      } else if (filterDateRange === 'custom') {
        if (filterDateFrom && (!bd || bd < new Date(filterDateFrom))) return false;
        if (filterDateTo) { const to = new Date(filterDateTo); to.setHours(23,59,59,999); if (!bd || bd > to) return false; }
      }
      // Office filter
      if (filterOffice !== 'all') {
        if ((estimate as any).owningOfficeId !== filterOffice) return false;
      }
      // Trade filter
      if (filterTrade) {
        const trades = Array.isArray(estimate.trades) && estimate.trades.length ? estimate.trades : [estimate.trade || ''];
        const match = trades.some(t => t.toLowerCase().includes(filterTrade.toLowerCase()));
        if (!match) return false;
      }
      // Sector filter
      if (filterSector && estimate.marketSector !== filterSector) return false;
      // Value range filter
      const val = estimate.estimatedValue ?? 0;
      if (filterValueMin !== '' && val < parseFloat(filterValueMin)) return false;
      if (filterValueMax !== '' && val > parseFloat(filterValueMax)) return false;
      const statusLabel = getStatusLabel(estimate.submissionState || '', estimate.outcomeState || '');
      const bcSyncLabel = getBcSyncChip(estimate.bcSyncStatus).label;
      const globalSearchBlob = [
        estimate.projectNumber,
        estimate.projectName,
        estimate.gcName || estimate.clientName,
        estimate.trade,
        formatCurrency(estimate.estimatedValue),
        mode === 'submitted' ? estimate.proposalType : '',
        mode === 'submitted' ? formatDateTime(estimate.proposalSubmittedAt) : '',
        mode === 'submitted' ? formatCurrency(estimate.proposalTotal) : '',
        formatDate(estimate.dueDate || ''),
        statusLabel,
        bcSyncLabel,
      ].join(' ').toLowerCase();

      const matchesGlobal = !searchTerm.trim() || globalSearchBlob.includes(searchTerm.trim().toLowerCase());
      if (!matchesGlobal) return false;
      if (!matchesText(estimate.projectNumber, columnFilters.projectNumber)) return false;
      if (!matchesText(estimate.projectName, columnFilters.projectName)) return false;
      if (!matchesText(estimate.gcName || estimate.clientName, columnFilters.gcBiddingJob)) return false;
      if (!matchesText(estimate.trade, columnFilters.tradeRequested)) return false;
      if (!matchesText(formatCurrency(estimate.estimatedValue), columnFilters.value)) return false;
      if (mode === 'submitted' && !matchesText(estimate.proposalType, columnFilters.proposalType)) return false;
      if (mode === 'submitted' && !matchesText(formatDateTime(estimate.proposalSubmittedAt), columnFilters.proposalSubmitted)) return false;
      if (mode === 'submitted' && !matchesText(formatCurrency(estimate.proposalTotal), columnFilters.proposalTotal)) return false;
      if (!matchesText(formatDate(estimate.dueDate || ''), columnFilters.dueDate)) return false;
      if (!matchesText(statusLabel, columnFilters.submissionStatus)) return false;
      if (!matchesText(bcSyncLabel, columnFilters.bcSync)) return false;
      if (!matchesText((estimate as any).city || '', columnFilters.city)) return false;
      if (!matchesText((estimate as any).state || '', columnFilters.state)) return false;
      return true;
    });

    if (!sortField) return base;

    return [...base].sort((a, b) => {
      let av: any;
      let bv: any;
      switch (sortField) {
        case 'projectNumber':      av = a.projectNumber ?? ''; bv = b.projectNumber ?? ''; break;
        case 'projectName':        av = a.projectName ?? ''; bv = b.projectName ?? ''; break;
        case 'gcName':             av = a.gcName || a.clientName || ''; bv = b.gcName || b.clientName || ''; break;
        case 'trade':              av = a.trade ?? ''; bv = b.trade ?? ''; break;
        case 'estimatedValue':     av = a.estimatedValue ?? -Infinity; bv = b.estimatedValue ?? -Infinity; break;
        case 'proposalType':       av = a.proposalType ?? ''; bv = b.proposalType ?? ''; break;
        case 'proposalSubmittedAt':av = a.proposalSubmittedAt ? new Date(a.proposalSubmittedAt).getTime() : -Infinity; bv = b.proposalSubmittedAt ? new Date(b.proposalSubmittedAt).getTime() : -Infinity; break;
        case 'proposalTotal':      av = a.proposalTotal ?? -Infinity; bv = b.proposalTotal ?? -Infinity; break;
        case 'dueDate':            av = a.dueDate ? new Date(a.dueDate).getTime() : -Infinity; bv = b.dueDate ? new Date(b.dueDate).getTime() : -Infinity; break;
        case 'submissionState':    av = getStatusLabel(a.submissionState||'',a.outcomeState||''); bv = getStatusLabel(b.submissionState||'',b.outcomeState||''); break;
        case 'bcSyncStatus':       av = getBcSyncChip(a.bcSyncStatus).label; bv = getBcSyncChip(b.bcSyncStatus).label; break;
        default:                   av = ''; bv = '';
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [estimates, searchTerm, columnFilters, sortField, sortDir, mode, filterDateRange, filterDateFrom, filterDateTo, filterOffice, filterTrade, filterSector, filterValueMin, filterValueMax]);

  // Reset to page 0 whenever filters/search change
  React.useEffect(() => {
    setPage(0);
  }, [searchTerm, columnFilters, filterDateRange, filterDateFrom, filterDateTo, filterOffice, filterTrade, filterSector, filterValueMin, filterValueMax, sortField, sortDir]);

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Box>
          <Typography variant="h4" component="h1" fontWeight="bold">
            {mode === 'submitted' ? 'Submitted Jobs' : 'Estimates'}
          </Typography>
          <Typography variant="subtitle1" color="text.secondary" sx={{ mt: 1 }}>
            {mode === 'submitted'
              ? 'Projects with SUBMITTED status that are not archived'
              : ''}
          </Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          {mode === 'bidding' && (
            <Button
              variant="contained"
              startIcon={bcTriggerLoading ? <CircularProgress size={20} color="inherit" /> : <CloudDownload />}
              onClick={triggerEstimateBcSync}
              disabled={bcTriggerLoading}
              color="primary"
            >
              {bcTriggerLoading ? 'Syncing BC...' : 'Sync BC'}
            </Button>
          )}
          <Button
            variant="outlined"
            startIcon={<ViewColumn />}
            onClick={(e) => setColChooserAnchor(e.currentTarget)}
          >
            Columns
          </Button>
          <Button
            variant="outlined"
            startIcon={<FileDownload />}
            onClick={handleExport}
          >
            Export to Excel
          </Button>
          {mode === 'bidding' && (
            <Button
              variant="outlined"
              startIcon={<MergeType />}
              onClick={openCombineDialog}
            >
              Combine by GC
            </Button>
          )}
          <Button
            variant="outlined"
            component={Link}
            to="/rfps"
            startIcon={<RequestQuote />}
          >
            RFPs
          </Button>
          {mode === 'bidding' && (
            <Button
              variant="contained"
              startIcon={<Add />}
              onClick={handleOpenDialog}
              color="primary"
            >
              New Estimate
            </Button>
          )}
        </Box>
      </Box>

      {/* Stat summary */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px', borderColor: 'primary.main', borderWidth: 2 }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>
            {mode === 'submitted' ? 'Submitted Jobs' : 'Active Estimates'}
          </Typography>
          <Typography variant="h4" fontWeight={700} color="primary.main">{filteredEstimates.length}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px' }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>Total Estimated Value</Typography>
          <Typography variant="h4" fontWeight={700} color="text.primary">
            {formatCurrency(filteredEstimates.reduce((sum, e) => sum + (e.estimatedValue ?? 0), 0))}
          </Typography>
        </Paper>
        {mode === 'submitted' && (
          <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px' }}>
            <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>Total Proposal Value</Typography>
            <Typography variant="h4" fontWeight={700} color="text.primary">
              {formatCurrency(filteredEstimates.reduce((sum, e) => sum + (e.proposalTotal ?? 0), 0))}
            </Typography>
          </Paper>
        )}
      </Box>

      {/* Column chooser popover */}
      <Popover
        open={Boolean(colChooserAnchor)}
        anchorEl={colChooserAnchor}
        onClose={() => setColChooserAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ py: 1, minWidth: 200 }}>
          <Typography variant="caption" sx={{ px: 2, py: 0.5, display: 'block', fontWeight: 600, color: 'text.secondary' }}>Show / hide columns</Typography>
          {ALL_COLUMNS.map(c => (
            <Box key={c.key} sx={{ display: 'flex', alignItems: 'center', px: 1, cursor: 'pointer', '&:hover': { bgcolor: 'action.hover' } }}
              onClick={() => toggleCol(c.key)}>
              <Checkbox checked={col(c.key)} size="small" />
              <ListItemText primary={c.label} primaryTypographyProps={{ variant: 'body2' }} />
            </Box>
          ))}
        </Box>
      </Popover>

      {/* BC-style filter bar */}
      <Card variant="outlined" sx={{ mb: 2 }}>
        <Box
          sx={{ display: 'flex', alignItems: 'center', px: 2, py: 1.5, cursor: 'pointer', userSelect: 'none' }}
          onClick={() => setShowFilters(v => !v)}
        >
          <FilterList sx={{ mr: 1, color: activeFilterCount > 0 ? 'primary.main' : 'text.secondary' }} />
          <Typography fontWeight={500} sx={{ flex: 1 }}>
            Filters
            {activeFilterCount > 0 && (
              <Chip label={activeFilterCount} size="small" color="warning" sx={{ ml: 1, height: 20, fontSize: 11 }} />
            )}
          </Typography>
          {activeFilterCount > 0 && (
            <Button size="small" startIcon={<Clear />} onClick={e => { e.stopPropagation(); clearAllFilters(); }} sx={{ mr: 1 }}>
              Clear
            </Button>
          )}
          <Typography variant="body2" color="text.secondary" sx={{ mr: 0.5 }}>
            {filteredEstimates.length} of {estimates.length} shown
          </Typography>
          {showFilters ? <KeyboardArrowUp /> : <KeyboardArrowDown />}
        </Box>
        <Collapse in={showFilters}>
          <Box sx={{ px: 2, pb: 2, display: 'flex', flexWrap: 'wrap', gap: 2, borderTop: '1px solid', borderColor: 'divider' }}>

            {/* Date Range */}
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel>Due Date</InputLabel>
              <Select value={filterDateRange} label="Due Date" onChange={e => { setFilterDateRange(e.target.value as any); setFilterDateFrom(''); setFilterDateTo(''); }}>
                <MenuItem value="upcoming">Upcoming (all future)</MenuItem>
                <MenuItem value="next7">Next 7 days</MenuItem>
                <MenuItem value="next30">Next 30 days</MenuItem>
                <MenuItem value="next60">Next 60 days</MenuItem>
                <MenuItem value="next90">Next 90 days</MenuItem>
                <MenuItem value="thismonth">This month</MenuItem>
                <MenuItem value="past">Past due</MenuItem>
                <MenuItem value="nodate">No date set</MenuItem>
                <MenuItem value="custom">Custom range…</MenuItem>
                <MenuItem value="all">All dates</MenuItem>
              </Select>
            </FormControl>
            {filterDateRange === 'custom' && (
              <>
                <TextField size="small" label="From" type="date" value={filterDateFrom}
                  onChange={e => setFilterDateFrom(e.target.value)}
                  sx={{ width: 150 }} InputLabelProps={{ shrink: true }} />
                <TextField size="small" label="To" type="date" value={filterDateTo}
                  onChange={e => setFilterDateTo(e.target.value)}
                  sx={{ width: 150 }} InputLabelProps={{ shrink: true }} />
              </>
            )}

            {/* Trade */}
            <FormControl size="small" sx={{ minWidth: 180 }}>
              <InputLabel>Trade</InputLabel>
              <Select value={filterTrade} label="Trade" onChange={e => setFilterTrade(e.target.value)}>
                <MenuItem value=""><em>All trades</em></MenuItem>
                {uniqueTrades.map(t => <MenuItem key={t} value={t}>{t}</MenuItem>)}
              </Select>
            </FormControl>

            {/* Market Sector */}
            {uniqueSectors.length > 0 && (
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel>Market Sector</InputLabel>
                <Select value={filterSector} label="Market Sector" onChange={e => setFilterSector(e.target.value)}>
                  <MenuItem value=""><em>All sectors</em></MenuItem>
                  {uniqueSectors.map(s => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </Select>
              </FormControl>
            )}

            {/* Office */}
            {uniqueOffices.length > 1 && (
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel>Office</InputLabel>
                <Select value={filterOffice} label="Office" onChange={e => setFilterOffice(e.target.value)}>
                  <MenuItem value="all">All offices</MenuItem>
                  {uniqueOffices.map(o => <MenuItem key={o.id} value={o.id}>{o.name || o.id}</MenuItem>)}
                </Select>
              </FormControl>
            )}

            {/* Value range */}
            <TextField
              size="small"
              label="Min Value ($)"
              type="number"
              value={filterValueMin}
              onChange={e => setFilterValueMin(e.target.value)}
              sx={{ width: 130 }}
              inputProps={{ min: 0 }}
            />
            <TextField
              size="small"
              label="Max Value ($)"
              type="number"
              value={filterValueMax}
              onChange={e => setFilterValueMax(e.target.value)}
              sx={{ width: 130 }}
              inputProps={{ min: 0 }}
            />
          </Box>
        </Collapse>
      </Card>

      {bcTriggerSuccess && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {bcTriggerSuccessMessage}
        </Alert>
      )}

      {bcTriggerError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {bcTriggerError}
        </Alert>
      )}

      {/* New Estimate Dialog */}
      <Dialog open={openDialog && mode === 'bidding'} onClose={handleCloseDialog} maxWidth="sm" fullWidth>
        <DialogTitle>Create New Estimate</DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          <TextField
            fullWidth
            label="Project Number"
            value={newEstimate.projectNumber}
            onChange={(e) => setNewEstimate({ ...newEstimate, projectNumber: e.target.value })}
            margin="normal"
            helperText="Auto-assigned — edit only if needed"
            InputProps={{ sx: { fontWeight: 700, letterSpacing: 1 } }}
          />
          <TextField
            fullWidth
            label="Project Name"
            placeholder="Enter project name"
            value={newEstimate.projectName}
            onChange={(e) => setNewEstimate({ ...newEstimate, projectName: e.target.value })}
            margin="normal"
            required
          />
          <TextField
            fullWidth
            label="Client Name"
            placeholder="Enter client name"
            value={newEstimate.clientName}
            onChange={(e) => setNewEstimate({ ...newEstimate, clientName: e.target.value })}
            margin="normal"
            required
          />
          <TextField
            fullWidth
            label="Estimated Value"
            placeholder="Enter estimated value"
            type="number"
            value={newEstimate.estimatedValue}
            onChange={(e) => setNewEstimate({ ...newEstimate, estimatedValue: e.target.value })}
            margin="normal"
            required
          />
          <TextField
            fullWidth
            label="Due Date"
            type="date"
            value={newEstimate.dueDate}
            onChange={(e) => setNewEstimate({ ...newEstimate, dueDate: e.target.value })}
            margin="normal"
            InputLabelProps={{
              shrink: true,
            }}
          />
          <FormControl fullWidth margin="normal">
            <InputLabel>Submission State</InputLabel>
            <Select
              value={newEstimate.submissionState}
              label="Submission State"
              onChange={(e) => setNewEstimate({ ...newEstimate, submissionState: e.target.value })}
            >
              <MenuItem value="WILL_SUBMIT">Will Submit</MenuItem>
              <MenuItem value="CONSIDERING">Considering</MenuItem>
              <MenuItem value="UNDECIDED">Undecided</MenuItem>
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog}>Cancel</Button>
          <Button
            onClick={handleSaveEstimate}
            variant="contained"
            color="primary"
          >
            Create Estimate
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={combineDialogOpen && mode === 'bidding'} onClose={() => setCombineDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Combine Duplicate Estimate Projects</DialogTitle>
        <Tabs value={combineTab} onChange={(_, v) => setCombineTab(v)} sx={{ px: 3, borderBottom: 1, borderColor: 'divider' }}>
          <Tab label={`By Project Name${nameGroups.length ? ` (${nameGroups.length})` : ''}`} />
          <Tab label={`By GC / Client${combineGroups.length ? ` (${combineGroups.length})` : ''}`} />
        </Tabs>
        <DialogContent sx={{ pt: 2 }}>
          {combineLoading ? (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}><CircularProgress size={20} /><Typography>Loading duplicates...</Typography></Box>
          ) : combineTab === 0 ? (
            nameGroups.length === 0 ? (
              <Alert severity="success">No projects share the same project name. Nothing to combine.</Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <Alert severity="info" sx={{ mb: 1 }}>These projects share the same project name but exist as separate records (e.g. different trades for the same job). Combining merges all trades into one record.</Alert>
                {nameGroups.map((group) => (
                  <Card key={group.project_name} variant="outlined">
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
                        <Box>
                          <Typography variant="subtitle1" fontWeight="bold">{group.project_name}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {group.project_count} records • Trades: {(group.trades || []).join(', ') || 'N/A'}
                          </Typography>
                          {group.gc_names?.length > 0 && (
                            <Typography variant="body2" color="text.secondary">GCs: {group.gc_names.join(', ')}</Typography>
                          )}
                          <Typography variant="body2" sx={{ mt: 0.5 }}>
                            {(group.projects || []).map((p) => `#${p.id}${p.project_number ? ` (${p.project_number})` : ''} — ${p.trade || 'No Trade'}`).join(' • ')}
                          </Typography>
                        </Box>
                        <Button
                          variant="contained"
                          color="warning"
                          disabled={combiningName === group.project_name}
                          onClick={() => combineGroupByName(group)}
                        >
                          {combiningName === group.project_name ? 'Combining...' : 'Combine'}
                        </Button>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Box>
            )
          ) : (
            combineGroups.length === 0 ? (
              <Alert severity="success">No duplicate estimate projects found by GC name.</Alert>
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {combineGroups.map((group) => (
                  <Card key={group.gc_name} variant="outlined">
                    <CardContent>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 2 }}>
                        <Box>
                          <Typography variant="subtitle1" fontWeight="bold">{group.gc_name}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {group.project_count} projects • Trades: {(group.trades || []).join(', ') || 'N/A'}
                          </Typography>
                          <Typography variant="body2" sx={{ mt: 1 }}>
                            {(group.projects || []).map((p) => `${p.project_number || p.id} (${p.trade || 'N/A'})`).join(' • ')}
                          </Typography>
                        </Box>
                        <Button
                          variant="contained"
                          color="warning"
                          disabled={combiningGc === group.gc_name}
                          onClick={() => combineGroupByGc(group)}
                        >
                          {combiningGc === group.gc_name ? 'Combining...' : 'Combine'}
                        </Button>
                      </Box>
                    </CardContent>
                  </Card>
                ))}
              </Box>
            )
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCombineDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Snackbar for notifications */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={4000}
        onClose={() => setSnackbar({ ...snackbar, open: false })}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert severity={snackbar.severity}>{snackbar.message}</Alert>
      </Snackbar>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Grid container spacing={2} alignItems="center">
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                placeholder={mode === 'submitted' ? 'Search submitted jobs...' : 'Search estimates...'}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search />
                    </InputAdornment>
                  ),
                }}
              />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Card sx={{ borderRadius: 2, boxShadow: '0 2px 12px rgba(0,0,0,0.08)' }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ bgcolor: 'grey.50' }}>
              <TableRow>
                {col('projectNumber') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'projectNumber' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'projectNumber'} direction={sortField === 'projectNumber' ? sortDir : 'asc'} onClick={() => handleSort('projectNumber')}>Project #</TableSortLabel>
                </TableCell>}
                {col('projectName') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'projectName' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'projectName'} direction={sortField === 'projectName' ? sortDir : 'asc'} onClick={() => handleSort('projectName')}>Project Name</TableSortLabel>
                </TableCell>}
                {col('gcName') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'gcName' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'gcName'} direction={sortField === 'gcName' ? sortDir : 'asc'} onClick={() => handleSort('gcName')}>GC Bidding Job</TableSortLabel>
                </TableCell>}
                {col('city') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>City</TableCell>}
                {col('state') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>State</TableCell>}
                {col('trade') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'trade' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'trade'} direction={sortField === 'trade' ? sortDir : 'asc'} onClick={() => handleSort('trade')}>Trade Requested</TableSortLabel>
                </TableCell>}
                {col('value') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'estimatedValue' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'estimatedValue'} direction={sortField === 'estimatedValue' ? sortDir : 'asc'} onClick={() => handleSort('estimatedValue')}>Value</TableSortLabel>
                </TableCell>}
                {mode === 'submitted' && (
                  <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'proposalType' ? sortDir : false}>
                    <TableSortLabel active={sortField === 'proposalType'} direction={sortField === 'proposalType' ? sortDir : 'asc'} onClick={() => handleSort('proposalType')}>Proposal Type</TableSortLabel>
                  </TableCell>
                )}
                {mode === 'submitted' && (
                  <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'proposalSubmittedAt' ? sortDir : false}>
                    <TableSortLabel active={sortField === 'proposalSubmittedAt'} direction={sortField === 'proposalSubmittedAt' ? sortDir : 'asc'} onClick={() => handleSort('proposalSubmittedAt')}>Proposal Submitted</TableSortLabel>
                  </TableCell>
                )}
                {mode === 'submitted' && (
                  <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'proposalTotal' ? sortDir : false}>
                    <TableSortLabel active={sortField === 'proposalTotal'} direction={sortField === 'proposalTotal' ? sortDir : 'asc'} onClick={() => handleSort('proposalTotal')}>Proposal Total</TableSortLabel>
                  </TableCell>
                )}
                {col('dueDate') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'dueDate' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'dueDate'} direction={sortField === 'dueDate' ? sortDir : 'asc'} onClick={() => handleSort('dueDate')}>Due Date</TableSortLabel>
                </TableCell>}
                {col('submissionStatus') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'submissionState' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'submissionState'} direction={sortField === 'submissionState' ? sortDir : 'asc'} onClick={() => handleSort('submissionState')}>Submission Status</TableSortLabel>
                </TableCell>}
                {col('bcSync') && <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }} sortDirection={sortField === 'bcSyncStatus' ? sortDir : false}>
                  <TableSortLabel active={sortField === 'bcSyncStatus'} direction={sortField === 'bcSyncStatus' ? sortDir : 'asc'} onClick={() => handleSort('bcSyncStatus')}>BC Sync</TableSortLabel>
                </TableCell>}
              </TableRow>
              <TableRow>
                {col('projectNumber') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.projectNumber} onChange={(e) => setColumnFilters((prev) => ({ ...prev, projectNumber: e.target.value }))} /></TableCell>}
                {col('projectName') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.projectName} onChange={(e) => setColumnFilters((prev) => ({ ...prev, projectName: e.target.value }))} /></TableCell>}
                {col('gcName') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.gcBiddingJob} onChange={(e) => setColumnFilters((prev) => ({ ...prev, gcBiddingJob: e.target.value }))} /></TableCell>}
                {col('city') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.city} onChange={(e) => setColumnFilters((prev) => ({ ...prev, city: e.target.value }))} /></TableCell>}
                {col('state') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.state} onChange={(e) => setColumnFilters((prev) => ({ ...prev, state: e.target.value }))} /></TableCell>}
                {col('trade') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.tradeRequested} onChange={(e) => setColumnFilters((prev) => ({ ...prev, tradeRequested: e.target.value }))} /></TableCell>}
                {col('value') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.value} onChange={(e) => setColumnFilters((prev) => ({ ...prev, value: e.target.value }))} /></TableCell>}
                {mode === 'submitted' && (
                  <TableCell>
                    <TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.proposalType} onChange={(e) => setColumnFilters((prev) => ({ ...prev, proposalType: e.target.value }))} />
                  </TableCell>
                )}
                {mode === 'submitted' && (
                  <TableCell>
                    <TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.proposalSubmitted} onChange={(e) => setColumnFilters((prev) => ({ ...prev, proposalSubmitted: e.target.value }))} />
                  </TableCell>
                )}
                {mode === 'submitted' && (
                  <TableCell>
                    <TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.proposalTotal} onChange={(e) => setColumnFilters((prev) => ({ ...prev, proposalTotal: e.target.value }))} />
                  </TableCell>
                )}
                {col('dueDate') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.dueDate} onChange={(e) => setColumnFilters((prev) => ({ ...prev, dueDate: e.target.value }))} /></TableCell>}
                {col('submissionStatus') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.submissionStatus} onChange={(e) => setColumnFilters((prev) => ({ ...prev, submissionStatus: e.target.value }))} /></TableCell>}
                {col('bcSync') && <TableCell><TextField size="small" variant="standard" placeholder="Filter" fullWidth value={columnFilters.bcSync} onChange={(e) => setColumnFilters((prev) => ({ ...prev, bcSync: e.target.value }))} /></TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={visibleColCount} align="center">
                    Loading estimates...
                  </TableCell>
                </TableRow>
              ) : filteredEstimates.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={visibleColCount} align="center">
                    {mode === 'submitted' ? 'No submitted jobs found' : 'No estimates found'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredEstimates.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage).map((estimate) => (
                  <TableRow key={estimate.id} hover>
                    {col('projectNumber') && <TableCell>
                      <Link
                        to={`/project/${estimate.projectId || estimate.id}?context=estimates`}
                        style={{ textDecoration: 'none', color: 'inherit', fontWeight: 600 }}
                      >
                        {estimate.projectNumber}
                      </Link>
                    </TableCell>}
                    {col('projectName') && <TableCell>
                      <Link
                        to={`/project/${estimate.projectId || estimate.id}?context=estimates`}
                        style={{ textDecoration: 'none', color: '#1976d2', fontWeight: 500 }}
                        className="project-name-link"
                      >
                        {estimate.projectName}
                      </Link>
                    </TableCell>}
                    {col('gcName') && <TableCell>
                      <Typography variant="body2">{estimate.gcName || estimate.clientName || 'N/A'}</Typography>
                      <Typography variant="caption" color="text.secondary">
                        Trades: {estimate.trades?.length ? estimate.trades.join(', ') : (estimate.trade || 'N/A')}
                      </Typography>
                    </TableCell>}
                    {col('city') && <TableCell>{(estimate as any).city || '—'}</TableCell>}
                    {col('state') && <TableCell>{(estimate as any).state || '—'}</TableCell>}
                    {col('trade') && <TableCell>{estimate.trade || 'N/A'}</TableCell>}
                    {col('value') && <TableCell>{formatCurrency(estimate.estimatedValue)}</TableCell>}
                    {mode === 'submitted' && <TableCell>{estimate.proposalType || 'N/A'}</TableCell>}
                    {mode === 'submitted' && <TableCell>{formatDateTime(estimate.proposalSubmittedAt)}</TableCell>}
                    {mode === 'submitted' && <TableCell>{formatCurrency(estimate.proposalTotal)}</TableCell>}
                    {col('dueDate') && <TableCell>{formatDate(estimate.dueDate)}</TableCell>}
                    {col('submissionStatus') && <TableCell>
                      <Chip
                        label={getStatusLabel(estimate.submissionState, estimate.outcomeState)}
                        color={getStatusColor(estimate.submissionState, estimate.outcomeState) as any}
                        size="small"
                      />
                    </TableCell>}
                    {col('bcSync') && <TableCell>
                      <Chip
                        label={getBcSyncChip(estimate.bcSyncStatus).label}
                        color={getBcSyncChip(estimate.bcSyncStatus).color}
                        size="small"
                      />
                    </TableCell>}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>
      {filteredEstimates.length > rowsPerPage && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1 }}>
          <TablePagination
            component="div"
            count={filteredEstimates.length}
            page={page}
            rowsPerPage={rowsPerPage}
            rowsPerPageOptions={[50]}
            onPageChange={(_, newPage) => setPage(newPage)}
            sx={{ borderTop: '1px solid', borderColor: 'divider' }}
          />
        </Box>
      )}
    </Box>
  );
};

export default Estimates;

