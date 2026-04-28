import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  IconButton,
  Grid,
  CircularProgress,
  Alert,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  TableSortLabel,
  TextField,
  Menu,
  ListItemIcon,
  ListItemText,
  Divider,
  TablePagination,
  Checkbox,
  Snackbar,
  Collapse,
} from '@mui/material';
import {
  Business,
  LocationOn,
  CalendarToday,
  FilterList,
  Clear,
  Save,
  Bookmark,
  Delete,
  ExpandMore,
  CloudDownload,
  CheckBox as CheckBoxIcon,
  IndeterminateCheckBox,
  CheckBoxOutlineBlank,
  DriveFileRenameOutline,
} from '@mui/icons-material';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

interface Lead {
  id: number;
  projectNumber: string;
  projectName: string;
  clientName: string;
  submissionState: string;
  priority: string;
  status?: string;
  dueDate: string;
  estimatedValue: number;
  winProbability: number;
  location: string;
  locationCity: string;
  locationState: string;
  owningOffice?: string;
  trade: string;
  marketSector: string;
  architect: string;
  engineer: string;
  createdAt: string;
  bcSyncStatus?: string;
  bcSyncError?: string;
}

type SortField = keyof Lead;
type SortOrder = 'asc' | 'desc';

interface FilterState {
  client: string;
  trade: string;
  submissionState: string;
  priority: string;
  marketSector: string;
  locationState: string;
  owningOffice: string;
}

interface SavedFilter {
  id: string;
  name: string;
  filters: FilterState;
  createdAt: string;
}

const Leads: React.FC = () => {
  const { user } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [filteredLeads, setFilteredLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ rowId: number; field: SortField } | null>(null);
  
  // Pagination state
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);

  if (!hasTabAccess(user, 'projects')) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }
  
  // Sorting state
  const [sortField, setSortField] = useState<SortField>('projectName');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  
  // Filter dialog state
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    client: '',
    trade: '',
    submissionState: '',
    priority: '',
    marketSector: '',
    locationState: '',
    owningOffice: '',
  });

  // Saved filters state
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [saveFilterDialogOpen, setSaveFilterDialogOpen] = useState(false);
  const [newFilterName, setNewFilterName] = useState('');
  const [savedFiltersMenuOpen, setSavedFiltersMenuOpen] = useState(false);
  const [savedFiltersAnchorEl, setSavedFiltersAnchorEl] = useState<null | HTMLElement>(null);
  const [stateFilterAnchorEl, setStateFilterAnchorEl] = useState<null | HTMLElement>(null);
  const [stateFilterMenuOpen, setStateFilterMenuOpen] = useState(false);

  // BuildingConnected trigger state
  const [bcTriggerLoading, setBcTriggerLoading] = useState(false);
  const [bcTriggerSuccess, setBcTriggerSuccess] = useState(false);
  const [bcTriggerSuccessMessage, setBcTriggerSuccessMessage] = useState('BuildingConnected data pull completed successfully! Leads have been updated.');
  const [bcTriggerError, setBcTriggerError] = useState<string | null>(null);
  const bcTriggerInFlightRef = useRef(false);

  // Mass-selection state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const [bulkField, setBulkField] = useState<'submission_state' | 'priority' | 'status'>('submission_state');
  const [bulkValue, setBulkValue] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkSnackbar, setBulkSnackbar] = useState<string | null>(null);
  const [rowActionLoading, setRowActionLoading] = useState<number | null>(null);

  // Sorting function
  const sortLeads = (data: Lead[], field: SortField, order: SortOrder): Lead[] => {
    return [...data].sort((a, b) => {
      let aValue = a[field];
      let bValue = b[field];
      
      // Handle special cases for different field types
      if (field === 'estimatedValue' || field === 'winProbability') {
        aValue = Number(aValue) || 0;
        bValue = Number(bValue) || 0;
      } else if (field === 'dueDate' || field === 'createdAt') {
        aValue = new Date(aValue as string).getTime();
        bValue = new Date(bValue as string).getTime();
      } else {
        aValue = String(aValue).toLowerCase();
        bValue = String(bValue).toLowerCase();
      }
      
      if (order === 'asc') {
        return aValue < bValue ? -1 : aValue > bValue ? 1 : 0;
      } else {
        return aValue > bValue ? -1 : aValue < bValue ? 1 : 0;
      }
    });
  };

  // Apply filters
  const applyFilters = (data: Lead[]): Lead[] => {
    return data.filter(lead => {
      const clientMatch = !filters.client || lead.clientName?.toLowerCase().includes(filters.client.toLowerCase());
      const tradeMatch = !filters.trade || lead.trade?.toLowerCase().includes(filters.trade.toLowerCase());
      const submissionStateMatch = !filters.submissionState || lead.submissionState?.toLowerCase() === filters.submissionState.toLowerCase();
      const priorityMatch = !filters.priority || lead.priority?.toLowerCase() === filters.priority.toLowerCase();
      const marketSectorMatch = !filters.marketSector || lead.marketSector?.toLowerCase().includes(filters.marketSector.toLowerCase());
      const locationStateMatch = !filters.locationState || lead.locationState?.toLowerCase().includes(filters.locationState.toLowerCase());
      const owningOfficeMatch = !filters.owningOffice || lead.owningOffice?.toLowerCase().includes(filters.owningOffice.toLowerCase());
      
      return clientMatch && tradeMatch && submissionStateMatch && priorityMatch && marketSectorMatch && locationStateMatch && owningOfficeMatch;
    });
  };

  // Handle column header sorting
  const handleSort = (field: SortField) => {
    const newOrder: SortOrder = sortField === field && sortOrder === 'asc' ? 'desc' : 'asc';
    setSortField(field);
    setSortOrder(newOrder);
  };

  // Handle cell selection
  const handleCellClick = (rowId: number, field: SortField) => {
    setSelectedCell({ rowId, field });
  };

  // Handle filter changes
  const handleFilterChange = (filterType: keyof FilterState, value: string) => {
    setFilters(prev => ({
      ...prev,
      [filterType]: value
    }));
  };

  // Clear all filters
  const clearAllFilters = () => {
    setFilters({
      client: '',
      trade: '',
      submissionState: '',
      priority: '',
      marketSector: '',
      locationState: '',
      owningOffice: '',
    });
  };

  // --- Mass-selection helpers ---
  const currentPageIds = filteredLeads
    .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
    .map(l => l.id);
  const allCurrentPageSelected =
    currentPageIds.length > 0 && currentPageIds.every(id => selectedIds.has(id));
  const someCurrentPageSelected =
    currentPageIds.some(id => selectedIds.has(id)) && !allCurrentPageSelected;

  const handleSelectAll = () => {
    if (allCurrentPageSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        currentPageIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        currentPageIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const handleSelectRow = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleBulkUpdate = async () => {
    if (!bulkValue || selectedIds.size === 0) return;
    setBulkLoading(true);
    try {
      await api.put('/projects/leads/bulk', {
        ids: Array.from(selectedIds),
        updates: { [bulkField]: bulkValue },
      });
      setBulkSnackbar(`Updated ${selectedIds.size} lead(s) successfully.`);
      setSelectedIds(new Set());
      setBulkDialogOpen(false);
      setBulkValue('');
      fetchLeads();
    } catch (err: any) {
      setBulkSnackbar(`Error: ${err.response?.data?.error || err.message}`);
    } finally {
      setBulkLoading(false);
    }
  };

  // Load saved filters from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('leadsSavedFilters');
    if (saved) {
      try {
        const parsedFilters = JSON.parse(saved);
        setSavedFilters(parsedFilters);
      } catch (error) {
        console.error('Error loading saved filters:', error);
      }
    }
  }, []);

  // Save filters to localStorage
  const saveSavedFilters = (filters: SavedFilter[]) => {
    localStorage.setItem('leadsSavedFilters', JSON.stringify(filters));
    setSavedFilters(filters);
  };

  // Save current filter configuration
  const saveCurrentFilter = () => {
    if (!newFilterName.trim()) return;

    // Check if any filters are actually set
    const hasActiveFilters = Object.values(filters).some(value => value !== '');
    if (!hasActiveFilters) {
      alert('Please set some filters before saving.');
      return;
    }

    const newSavedFilter: SavedFilter = {
      id: Date.now().toString(),
      name: newFilterName.trim(),
      filters: { ...filters },
      createdAt: new Date().toISOString(),
    };

    const updatedFilters = [...savedFilters, newSavedFilter];
    saveSavedFilters(updatedFilters);
    setNewFilterName('');
    setSaveFilterDialogOpen(false);
  };

  // Apply a saved filter
  const applySavedFilter = (savedFilter: SavedFilter) => {
    setFilters(savedFilter.filters);
    setSavedFiltersMenuOpen(false);
  };

  // Delete a saved filter
  const deleteSavedFilter = (filterId: string) => {
    const updatedFilters = savedFilters.filter(filter => filter.id !== filterId);
    saveSavedFilters(updatedFilters);
  };

  // Handle saved filters menu
  const handleSavedFiltersClick = (event: React.MouseEvent<HTMLElement>) => {
    setSavedFiltersAnchorEl(event.currentTarget);
    setSavedFiltersMenuOpen(true);
  };

  const handleSavedFiltersClose = () => {
    setSavedFiltersAnchorEl(null);
    setSavedFiltersMenuOpen(false);
  };

  const handleStateFilterClick = (event: React.MouseEvent<HTMLElement>) => {
    setStateFilterAnchorEl(event.currentTarget);
    setStateFilterMenuOpen(true);
  };

  const handleStateFilterClose = () => {
    setStateFilterAnchorEl(null);
    setStateFilterMenuOpen(false);
  };

  const applyStateFilter = (state: string) => {
    setFilters(prev => ({ ...prev, locationState: state }));
    handleStateFilterClose();
  };

  // Pagination handlers
  const handleChangePage = (_event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const fetchLeads = async () => {
    try {
      setLoading(true);
      setError(null);
      
      console.log('Fetching leads (undecided, not archived)');

      // Get all leads from backend using pagination
      const pageSize = 500;
      let offset = 0;
      let hasMore = true;
      const allLeadsRaw: any[] = [];

      while (hasMore) {
        const response = await api.getLeads(undefined, {
          limit: pageSize,
          offset,
          timeoutMs: 60000,
        });

        const chunk = response.data || [];
        allLeadsRaw.push(...chunk);

        hasMore = chunk.length === pageSize;
        offset += pageSize;
      }

      console.log(`Leads response: fetched ${allLeadsRaw.length} total rows`);
      
      // Map data
      let leads = allLeadsRaw
        .map((p: any) => {
          const estimatedValue = typeof p.estimated_value === 'string' 
            ? parseFloat(p.estimated_value) 
            : p.estimated_value;
          
          return {
            id: p.id,
            projectNumber: p.project_number,
            projectName: p.project_name,
            clientName: p.client_name,
            submissionState: p.submission_state || 'lead',
            priority: p.priority || 'medium',
            dueDate: p.due_date,
            estimatedValue: estimatedValue,
            winProbability: p.win_probability || 0,
            location: p.location,
            locationCity: p.location_city,
            locationState: p.location_state,
            trade: p.trade,
            marketSector: p.market_sector,
            architect: p.architect,
            engineer: p.engineer,
            status: p.status || 'open',
            createdAt: p.created_at,
            bcSyncStatus: p.bc_sync_status || 'unknown',
            bcSyncError: p.bc_sync_error || null,
          };
        });
      
      console.log(`Loaded ${leads.length} leads`);
      setLeads(leads);
      setError(null);
    } catch (err: any) {
      console.error('Error fetching leads:', err);
      console.error('Error response:', err.response?.data);
      
      if (err.response?.status === 401) {
        setError('Please log in to view leads');
      } else {
        setError(`Failed to load leads: ${err.response?.data?.message || err.message}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLeadDecision = async (leadId: number, decision: 'bidding' | 'decline') => {
    try {
      setRowActionLoading(leadId);
      const response = await api.post(`/projects/leads/${leadId}/decision`, { decision });

      if (!response?.success) {
        throw new Error(response?.error || response?.message || 'Failed to update lead decision');
      }

      setBulkSnackbar(
        decision === 'bidding'
          ? 'Lead marked as bidding, moved to Estimates in CRM. BuildingConnected sync queued.'
          : 'Lead declined in CRM. BuildingConnected sync queued.'
      );

      setLeads(prev => prev.filter(lead => lead.id !== leadId));
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(leadId);
        return next;
      });
      await fetchLeads();
    } catch (err: any) {
      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        String(err?.message || '').toLowerCase().includes('timeout');

      if (isTimeout) {
        setBulkSnackbar('Error: Lead decision timed out. Check backend logs at backend/logs/backend.log for details.');
      } else {
        setBulkSnackbar(`Error: ${err.response?.data?.error || err.message}`);
      }
    } finally {
      setRowActionLoading(null);
    }
  };

  // BuildingConnected data trigger function
  const triggerBcDataPull = async () => {
    if (bcTriggerInFlightRef.current) {
      return;
    }

    try {
      bcTriggerInFlightRef.current = true;
      setBcTriggerLoading(true);
      setBcTriggerError(null);
      setBcTriggerSuccess(false);
      
      const response = await api.post('/bc-integration/trigger-pull', {});

      if (!response?.success) {
        const msg = response?.message || 'BuildingConnected trigger service is currently unavailable. Leads are still loaded from the CRM database.';
        setBcTriggerError(msg);
        setTimeout(() => {
          setBcTriggerError(null);
        }, 5000);
        return;
      }

      const stats = response?.data?.stats;
      if (stats) {
        const newLeads = Number(stats.new_leads || 0);
        const updatedLeads = Number(stats.updated_leads || 0);
        const newProjects = Number(stats.new_projects || 0);
        const updatedProjects = Number(stats.updated_projects || 0);
        const archivedProjects = Number(stats.archived_projects || 0);
        const archivedLeads = Number(stats.archived_leads || 0);
        const totalChanged = newLeads + updatedLeads + newProjects + updatedProjects + archivedProjects + archivedLeads;

        if (totalChanged === 0) {
          setBcTriggerSuccessMessage('BuildingConnected sync completed. No new or updated opportunities were found.');
        } else {
          setBcTriggerSuccessMessage(
            `BuildingConnected sync completed: ${newLeads} new leads, ${updatedLeads} updated leads, ${newProjects} new projects, ${updatedProjects} updated projects, ${archivedLeads} archived leads, ${archivedProjects} archived projects.`
          );
        }
      } else {
        setBcTriggerSuccessMessage(response?.message || 'BuildingConnected data pull completed successfully! Leads have been updated.');
      }
      
      setBcTriggerSuccess(true);
      
      // Auto-hide success message after 3 seconds
      setTimeout(() => {
        setBcTriggerSuccess(false);
      }, 3000);
      
      // Refresh leads data after successful pull
      fetchLeads();
      
    } catch (err: any) {
      console.warn('Error triggering BC data pull:', err);

      const isTimeout =
        err?.code === 'ECONNABORTED' ||
        String(err?.message || '').toLowerCase().includes('timeout');

      if (isTimeout) {
        setBcTriggerSuccess(true);
        setBcTriggerSuccessMessage('BuildingConnected sync is running in the background. This can take a few minutes.');
        setTimeout(() => {
          fetchLeads();
          setBcTriggerSuccess(false);
        }, 10000);
      } else {
        let errorMessage = 'Failed to trigger data pull';
        if (err.response?.data?.message) {
          errorMessage = err.response.data.message;
        } else if (err.message === 'Network Error') {
          errorMessage = 'BuildingConnected trigger service is currently unavailable. Leads are still loaded from the CRM database.';
        } else if (err.message) {
          errorMessage = err.message;
        }

        setBcTriggerError(errorMessage);

        // Auto-hide error message after 5 seconds
        setTimeout(() => {
          setBcTriggerError(null);
        }, 5000);
      }

    } finally {
      setBcTriggerLoading(false);
      bcTriggerInFlightRef.current = false;
    }
  };

  useEffect(() => {
    fetchLeads();
  }, []);

  // Update filtered and sorted leads when data or filters change
  useEffect(() => {
    const filtered = applyFilters(leads);
    const sorted = sortLeads(filtered, sortField, sortOrder);
    setFilteredLeads(sorted);
  }, [leads, filters, sortField, sortOrder]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const getBcSyncChip = (status?: string) => {
    const normalized = (status || 'unknown').toLowerCase();
    if (normalized === 'success') {
      return { label: 'Success', color: 'success' as const };
    }
    if (normalized === 'failed') {
      return { label: 'Failed', color: 'error' as const };
    }
    if (normalized === 'queued') {
      return { label: 'Queued', color: 'warning' as const };
    }
    return { label: 'Unknown', color: 'default' as const };
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString();
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Typography variant="h4" component="h1" sx={{ mb: 2, fontWeight: 700 }}>
        Leads
      </Typography>

      {/* Stat summary */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap' }}>
        <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px', borderColor: 'primary.main', borderWidth: 2 }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>Active Leads</Typography>
          <Typography variant="h4" fontWeight={700} color="primary.main">{filteredLeads.length}</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px' }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>Total Value</Typography>
          <Typography variant="h4" fontWeight={700} color="text.primary">
            {formatCurrency(filteredLeads.reduce((sum, l) => sum + (l.estimatedValue || 0), 0))}
          </Typography>
        </Paper>
        <Paper variant="outlined" sx={{ px: 3, py: 2, borderRadius: 2, minWidth: 160, flex: '1 1 160px' }}>
          <Typography variant="overline" color="text.secondary" fontWeight={700} letterSpacing={1}>Avg Win Probability</Typography>
          <Typography variant="h4" fontWeight={700} color="text.primary">
            {filteredLeads.length > 0
              ? `${Math.round(filteredLeads.reduce((sum, l) => sum + (l.winProbability || 0), 0) / filteredLeads.length)}%`
              : '—'}
          </Typography>
        </Paper>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* BuildingConnected Status Messages */}
      {bcTriggerSuccess && (
        <Alert severity="success" sx={{ mb: 3 }}>
          {bcTriggerSuccessMessage}
        </Alert>
      )}

      {bcTriggerError && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {bcTriggerError}
        </Alert>
      )}

      {/* Filter Controls */}
      <Box sx={{ mb: 3, display: 'flex', gap: 2, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Button
          variant="contained"
          startIcon={bcTriggerLoading ? <CircularProgress size={20} color="inherit" /> : <CloudDownload />}
          onClick={triggerBcDataPull}
          disabled={bcTriggerLoading}
          color="primary"
        >
          {bcTriggerLoading ? 'Pulling Data...' : 'Pull BC Data'}
        </Button>
        
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <Button
            variant="outlined"
            startIcon={<LocationOn />}
            endIcon={<ExpandMore />}
            onClick={handleStateFilterClick}
            color="primary"
          >
            {filters.locationState ? `State: ${filters.locationState}` : 'Filter by State'}
          </Button>
          <Button
            variant="outlined"
            startIcon={<Bookmark />}
            endIcon={<ExpandMore />}
            onClick={handleSavedFiltersClick}
            disabled={savedFilters.length === 0}
            color="primary"
          >
            Saved Filters ({savedFilters.length})
          </Button>
          <Button
            variant="outlined"
            startIcon={<FilterList />}
            onClick={() => setFilterDialogOpen(true)}
            color="primary"
          >
            Advanced Filters
          </Button>
          <Button
            variant="outlined"
            startIcon={<Clear />}
            onClick={clearAllFilters}
          >
            Clear All Filters
          </Button>
        </Box>
      </Box>

      {/* Quick State Filter Menu */}
      <Menu
        anchorEl={stateFilterAnchorEl}
        open={stateFilterMenuOpen}
        onClose={handleStateFilterClose}
        PaperProps={{
          style: {
            maxHeight: 320,
            width: '220px',
          },
        }}
      >
        <MenuItem onClick={() => applyStateFilter('')}>
          <ListItemText primary="All States" />
        </MenuItem>
        <Divider />
        {Array.from(new Set(leads.map(lead => lead.locationState).filter(Boolean))).sort().map((state) => (
          <MenuItem key={state} onClick={() => applyStateFilter(state)}>
            <ListItemText primary={state} />
          </MenuItem>
        ))}
      </Menu>

      {/* Bulk Action Bar */}
      <Collapse in={selectedIds.size > 0}>
        <Box
          sx={{
            mb: 2,
            p: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            bgcolor: 'primary.main',
            borderRadius: 2,
            flexWrap: 'wrap',
          }}
        >
          <Typography sx={{ color: 'white', fontWeight: 700, minWidth: 120 }}>
            {selectedIds.size} selected
          </Typography>
          <Button
            variant="contained"
            startIcon={<DriveFileRenameOutline />}
            onClick={() => setBulkDialogOpen(true)}
            sx={{ bgcolor: 'white', color: 'primary.main', fontWeight: 600, '&:hover': { bgcolor: 'rgba(255,255,255,0.9)' } }}
          >
            Change Status / Field
          </Button>
          <Button
            variant="outlined"
            onClick={() => setSelectedIds(new Set())}
            sx={{ borderColor: 'rgba(255,255,255,0.5)', color: 'rgba(255,255,255,0.8)', '&:hover': { borderColor: '#fff', color: '#fff' } }}
          >
            Clear Selection
          </Button>
        </Box>
      </Collapse>

      {/* Leads Table */}
      <TableContainer component={Paper} sx={{ boxShadow: '0 2px 12px rgba(0,0,0,0.08)', borderRadius: 2, overflow: 'hidden' }}>
        <Table>
          <TableHead sx={{ bgcolor: 'grey.50' }}>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  size="small"
                  indeterminate={someCurrentPageSelected}
                  checked={allCurrentPageSelected}
                  onChange={handleSelectAll}
                  color="primary"
                />
              </TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>
                <TableSortLabel
                  active={sortField === 'projectName'}
                  direction={sortField === 'projectName' ? sortOrder : 'asc'}
                  onClick={() => handleSort('projectName')}
                >
                  Project
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>
                <TableSortLabel
                  active={sortField === 'location'}
                  direction={sortField === 'location' ? sortOrder : 'asc'}
                  onClick={() => handleSort('location')}
                >
                  Location
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>
                <TableSortLabel
                  active={sortField === 'clientName'}
                  direction={sortField === 'clientName' ? sortOrder : 'asc'}
                  onClick={() => handleSort('clientName')}
                >
                  Client
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>
                <TableSortLabel
                  active={sortField === 'dueDate'}
                  direction={sortField === 'dueDate' ? sortOrder : 'asc'}
                  onClick={() => handleSort('dueDate')}
                >
                  Due Date
                </TableSortLabel>
              </TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider', whiteSpace: 'nowrap' }}>BC Sync</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider', whiteSpace: 'nowrap' }}>Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredLeads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  <Typography variant="body1" color="text.secondary">
                    No leads found matching your criteria.
                  </Typography>
                </TableCell>
              </TableRow>
            ) : (
              filteredLeads
                .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                .map((lead) => (
                <TableRow
                  key={lead.id}
                  hover
                  selected={selectedIds.has(lead.id)}
                  sx={{
                    '&.Mui-selected': { backgroundColor: 'rgba(25,25,112,0.06)' },
                    '&.Mui-selected:hover': { backgroundColor: 'rgba(25,25,112,0.1)' },
                  }}
                >
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      checked={selectedIds.has(lead.id)}
                      onChange={() => handleSelectRow(lead.id)}
                      color="primary"
                    />
                  </TableCell>
                  <TableCell
                    onClick={() => handleCellClick(lead.id, 'projectName')}
                    sx={{
                      cursor: 'pointer',
                      backgroundColor: selectedCell?.rowId === lead.id && selectedCell?.field === 'projectName' ? 'rgba(25,25,112,0.06)' : 'inherit',
                      '&:hover': {
                        backgroundColor: 'rgba(25,25,112,0.04)'
                      }
                    }}
                  >
                    <Box>
                      <Typography
                        variant="subtitle2"
                        fontWeight={600}
                        component={Link}
                        to={`/project/${lead.id}?context=leads`}
                        sx={{
                          color: 'primary.main',
                          textDecoration: 'none',
                          '&:hover': {
                            textDecoration: 'underline',
                          },
                        }}
                      >
                        {lead.projectName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        #{lead.projectNumber || lead.id}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell
                    onClick={() => handleCellClick(lead.id, 'location')}
                    sx={{
                      cursor: 'pointer',
                      backgroundColor: selectedCell?.rowId === lead.id && selectedCell?.field === 'location' ? 'rgba(25,25,112,0.06)' : 'inherit',
                      '&:hover': {
                        backgroundColor: 'rgba(25,25,112,0.04)'
                      }
                    }}
                  >
                    <Box display="flex" alignItems="center" gap={1}>
                      <LocationOn fontSize="small" color="action" />
                      <Typography variant="body2">
                        {lead.locationCity && lead.locationState
                          ? `${lead.locationCity}, ${lead.locationState}`
                          : lead.location || 'N/A'
                        }
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell
                    onClick={() => handleCellClick(lead.id, 'clientName')}
                    sx={{
                      cursor: 'pointer',
                      backgroundColor: selectedCell?.rowId === lead.id && selectedCell?.field === 'clientName' ? 'rgba(25,25,112,0.06)' : 'inherit',
                      '&:hover': {
                        backgroundColor: 'rgba(25,25,112,0.04)'
                      }
                    }}
                  >
                    <Box display="flex" alignItems="center" gap={1}>
                      <Business fontSize="small" color="action" />
                      <Typography variant="body2">
                        {lead.clientName || 'N/A'}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell
                    onClick={() => handleCellClick(lead.id, 'dueDate')}
                    sx={{
                      cursor: 'pointer',
                      backgroundColor: selectedCell?.rowId === lead.id && selectedCell?.field === 'dueDate' ? 'rgba(25,25,112,0.06)' : 'inherit',
                      '&:hover': {
                        backgroundColor: 'rgba(25,25,112,0.04)'
                      }
                    }}
                  >
                    <Box display="flex" alignItems="center" gap={1}>
                      <CalendarToday fontSize="small" color="action" />
                      <Typography variant="body2">
                        {formatDate(lead.dueDate)}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Box display="flex" flexDirection="column" alignItems="flex-start" gap={0.5}>
                      <Chip
                        label={getBcSyncChip(lead.bcSyncStatus).label}
                        color={getBcSyncChip(lead.bcSyncStatus).color}
                        size="small"
                      />
                      {lead.bcSyncError && (
                        <Typography variant="caption" color="error">
                          {lead.bcSyncError}
                        </Typography>
                      )}
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Box display="flex" flexDirection="column" gap={1} alignItems="flex-start">
                      <Box display="flex" gap={1} flexWrap="wrap">
                        <Button
                          variant="contained"
                          size="small"
                          disabled={rowActionLoading === lead.id}
                          onClick={() => handleLeadDecision(lead.id, 'bidding')}
                          color="primary"
                          sx={{ minWidth: 88 }}
                        >
                          {rowActionLoading === lead.id ? 'Saving...' : 'Bidding'}
                        </Button>
                        <Button
                          variant="outlined"
                          size="small"
                          color="error"
                          disabled={rowActionLoading === lead.id}
                          onClick={() => handleLeadDecision(lead.id, 'decline')}
                          sx={{ minWidth: 88 }}
                        >
                          Decline
                        </Button>
                      </Box>
                    </Box>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </TableContainer>

      {/* Table Pagination */}
      <TablePagination
        rowsPerPageOptions={[10, 25, 50, 100]}
        component="div"
        count={filteredLeads.length}
        rowsPerPage={rowsPerPage}
        page={page}
        onPageChange={handleChangePage}
        onRowsPerPageChange={handleChangeRowsPerPage}
        sx={{ borderTop: '1px solid', borderColor: 'divider' }}
      />

      {/* Summary Stats */}
      <Box sx={{ mt: 3 }}>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 4 }}>
            <Paper sx={{ p: 2.5, borderRadius: 2, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>Total Leads</Typography>
              <Typography variant="h4" color="primary.main" fontWeight="bold">
                {filteredLeads.length}
              </Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Paper sx={{ p: 2.5, borderRadius: 2, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>Total Est. Value</Typography>
              <Typography variant="h4" color="primary.main" fontWeight="bold">
                {formatCurrency(filteredLeads.reduce((sum, lead) => sum + lead.estimatedValue, 0))}
              </Typography>
            </Paper>
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <Paper sx={{ p: 2.5, borderRadius: 2, boxShadow: '0 2px 12px rgba(0,0,0,0.06)', border: '1px solid', borderColor: 'divider' }}>
              <Typography variant="caption" color="text.secondary" fontWeight={700} sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>Avg. Win Probability</Typography>
              <Typography variant="h4" color="primary.main" fontWeight="bold">
                {filteredLeads.length > 0 
                  ? `${Math.round(filteredLeads.reduce((sum, lead) => sum + (lead.winProbability || 0), 0) / filteredLeads.length)}%`
                  : '0%'
                }
              </Typography>
            </Paper>
          </Grid>
        </Grid>
      </Box>

      {/* Advanced Filter Dialog */}
      <Dialog 
        open={filterDialogOpen} 
        onClose={() => setFilterDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ borderBottom: '1px solid', borderColor: 'divider', fontWeight: 700 }}>
          Advanced Filters
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Client Name</InputLabel>
                <Select
                  value={filters.client}
                  label="Client Name"
                  onChange={(e) => handleFilterChange('client', e.target.value)}
                >
                  <MenuItem value="">All Clients</MenuItem>
                  {Array.from(new Set(leads.map(lead => lead.clientName).filter(Boolean))).map((client) => (
                    <MenuItem key={client} value={client}>{client}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Trade</InputLabel>
                <Select
                  value={filters.trade}
                  label="Trade"
                  onChange={(e) => handleFilterChange('trade', e.target.value)}
                >
                  <MenuItem value="">All Trades</MenuItem>
                  {Array.from(new Set(leads.map(lead => lead.trade).filter(Boolean))).map((trade) => (
                    <MenuItem key={trade} value={trade}>{trade}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Submission State</InputLabel>
                <Select
                  value={filters.submissionState}
                  label="Submission State"
                  onChange={(e) => handleFilterChange('submissionState', e.target.value)}
                >
                  <MenuItem value="">All States</MenuItem>
                  <MenuItem value="yes">Yes</MenuItem>
                  <MenuItem value="no">No</MenuItem>
                  <MenuItem value="maybe">Maybe</MenuItem>
                  <MenuItem value="will_submit">Will Submit</MenuItem>
                  <MenuItem value="submitted">Submitted</MenuItem>
                  <MenuItem value="declined">Declined</MenuItem>
                  <MenuItem value="undecided">Undecided</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Priority</InputLabel>
                <Select
                  value={filters.priority}
                  label="Priority"
                  onChange={(e) => handleFilterChange('priority', e.target.value)}
                >
                  <MenuItem value="">All Priorities</MenuItem>
                  <MenuItem value="high">High</MenuItem>
                  <MenuItem value="medium">Medium</MenuItem>
                  <MenuItem value="low">Low</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid size={12}>
              <FormControl fullWidth>
                <InputLabel>Market Sector</InputLabel>
                <Select
                  value={filters.marketSector}
                  label="Market Sector"
                  onChange={(e) => handleFilterChange('marketSector', e.target.value)}
                >
                  <MenuItem value="">All Sectors</MenuItem>
                  {Array.from(new Set(leads.map(lead => lead.marketSector).filter(Boolean))).map((sector) => (
                    <MenuItem key={sector} value={sector}>{sector}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Location State</InputLabel>
                <Select
                  value={filters.locationState}
                  label="Location State"
                  onChange={(e) => handleFilterChange('locationState', e.target.value)}
                >
                  <MenuItem value="">All States</MenuItem>
                  {Array.from(new Set(leads.map(lead => lead.locationState).filter(Boolean))).map((state) => (
                    <MenuItem key={state} value={state}>{state}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <FormControl fullWidth>
                <InputLabel>Owning Office</InputLabel>
                <Select
                  value={filters.owningOffice}
                  label="Owning Office"
                  onChange={(e) => handleFilterChange('owningOffice', e.target.value)}
                >
                  <MenuItem value="">All Offices</MenuItem>
                  {Array.from(new Set(leads.map(lead => lead.owningOffice).filter(Boolean))).map((office) => (
                    <MenuItem key={office} value={office}>{office}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={clearAllFilters}>Clear All</Button>
          <Button
            variant="outlined"
            color="primary"
            startIcon={<Save />}
            onClick={() => setSaveFilterDialogOpen(true)}
          >
            Save Filter
          </Button>
          <Button 
            onClick={() => setFilterDialogOpen(false)}
            variant="contained"
            color="primary"
          >
            Apply Filters
          </Button>
        </DialogActions>
      </Dialog>

      {/* Saved Filters Menu */}
      <Menu
        anchorEl={savedFiltersAnchorEl}
        open={savedFiltersMenuOpen}
        onClose={handleSavedFiltersClose}
        PaperProps={{
          style: {
            maxHeight: 300,
            width: '280px',
          },
        }}
      >
        {savedFilters.length === 0 ? (
          <MenuItem disabled>
            <ListItemText primary="No saved filters" />
          </MenuItem>
        ) : (
          savedFilters.map((savedFilter) => (
            <MenuItem key={savedFilter.id}>
              <ListItemIcon>
                <Bookmark color="primary" />
              </ListItemIcon>
              <ListItemText
                primary={savedFilter.name}
                secondary={`Created: ${new Date(savedFilter.createdAt).toLocaleDateString()}`}
                onClick={() => applySavedFilter(savedFilter)}
                sx={{ cursor: 'pointer', flex: 1 }}
              />
              <IconButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteSavedFilter(savedFilter.id);
                }}
                sx={{ color: '#757575' }}
              >
                <Delete fontSize="small" />
              </IconButton>
            </MenuItem>
          ))
        )}
        {savedFilters.length > 0 && (
          <>
            <Divider />
            <MenuItem onClick={handleSavedFiltersClose} disabled>
              <Typography variant="caption" color="text.secondary">
                Click filter name to apply, trash to delete
              </Typography>
            </MenuItem>
          </>
        )}
      </Menu>

      {/* Bulk Update Dialog */}
      <Dialog
        open={bulkDialogOpen}
        onClose={() => !bulkLoading && setBulkDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ borderBottom: '1px solid', borderColor: 'divider', fontWeight: 700 }}>
          Update {selectedIds.size} Lead{selectedIds.size !== 1 ? 's' : ''}
        </DialogTitle>
        <DialogContent sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <FormControl fullWidth>
            <InputLabel>Field to update</InputLabel>
            <Select
              value={bulkField}
              label="Field to update"
              onChange={(e) => { setBulkField(e.target.value as any); setBulkValue(''); }}
            >
              <MenuItem value="submission_state">Submission State</MenuItem>
              <MenuItem value="priority">Priority</MenuItem>
              <MenuItem value="status">Status</MenuItem>
            </Select>
          </FormControl>

          {bulkField === 'submission_state' && (
            <FormControl fullWidth>
              <InputLabel>New Submission State</InputLabel>
              <Select value={bulkValue} label="New Submission State" onChange={(e) => setBulkValue(e.target.value)}>
                <MenuItem value="UNDECIDED">Undecided</MenuItem>
                <MenuItem value="SUBMITTING">Submitting</MenuItem>
                <MenuItem value="SUBMITTED">Submitted</MenuItem>
                <MenuItem value="NOT_SUBMITTING">Not Submitting</MenuItem>
              </Select>
            </FormControl>
          )}

          {bulkField === 'priority' && (
            <FormControl fullWidth>
              <InputLabel>New Priority</InputLabel>
              <Select value={bulkValue} label="New Priority" onChange={(e) => setBulkValue(e.target.value)}>
                <MenuItem value="high">High</MenuItem>
                <MenuItem value="medium">Medium</MenuItem>
                <MenuItem value="low">Low</MenuItem>
              </Select>
            </FormControl>
          )}

          {bulkField === 'status' && (
            <FormControl fullWidth>
              <InputLabel>New Status</InputLabel>
              <Select value={bulkValue} label="New Status" onChange={(e) => setBulkValue(e.target.value)}>
                <MenuItem value="new">New</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="open">Open</MenuItem>
                <MenuItem value="won">Won</MenuItem>
                <MenuItem value="lost">Lost</MenuItem>
                <MenuItem value="closed">Closed</MenuItem>
              </Select>
            </FormControl>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setBulkDialogOpen(false)} disabled={bulkLoading}>Cancel</Button>
          <Button
            variant="contained"
            color="primary"
            disabled={!bulkValue || bulkLoading}
            onClick={handleBulkUpdate}
          >
            {bulkLoading ? <CircularProgress size={20} color="inherit" /> : 'Apply to All Selected'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Bulk action snackbar */}
      <Snackbar
        open={!!bulkSnackbar}
        autoHideDuration={4000}
        onClose={() => setBulkSnackbar(null)}
        message={bulkSnackbar}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />

      {/* Save Filter Dialog */}
      <Dialog
        open={saveFilterDialogOpen}
        onClose={() => setSaveFilterDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ borderBottom: '1px solid', borderColor: 'divider', fontWeight: 700 }}>
          Save Current Filter
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <TextField
            autoFocus
            fullWidth
            label="Filter Name"
            value={newFilterName}
            onChange={(e) => setNewFilterName(e.target.value)}
            placeholder="Enter a name for this filter configuration"
            variant="outlined"
          />
          <Box sx={{ mt: 2, p: 2, backgroundColor: '#F8F9FA', borderRadius: 1 }}>
            <Typography variant="subtitle2" gutterBottom>
              Current Filter Settings:
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {Object.entries(filters).map(([key, value]) => 
                value ? `${key}: ${value}` : null
              ).filter(Boolean).join(', ') || 'No filters set'}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setSaveFilterDialogOpen(false)}>Cancel</Button>
          <Button
            onClick={saveCurrentFilter}
            variant="contained"
            color="primary"
            disabled={!newFilterName.trim()}
          >
            Save Filter
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Leads;

