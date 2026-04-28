import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import {
  Box,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Typography,
  Chip,
  IconButton,
  Tooltip,
  Card,
  CardContent,
  Grid,
  TablePagination,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Select,
  MenuItem,
  FormControl,
  InputLabel
} from '@mui/material';
import {
  Visibility as ViewIcon,
  Business as BusinessIcon,
  AccessTime as TimeIcon,
  FilterList as FilterListIcon,
  ArrowUpward as ArrowUpwardIcon,
  ArrowDownward as ArrowDownwardIcon
} from '@mui/icons-material';
import { useCrmStore } from '../store';
import { Alert, CircularProgress } from '@mui/material';
import ColumnSelector, { ColumnConfig } from './ColumnSelector';

type DbColumn = { column_name: string; data_type: string };

interface AllProjectsProps {
  onProjectClick?: (projectId: string) => void;
}

// Default state objects to prevent React error #310
const defaultFilters: Record<string, any> = {};
const defaultFilterDialog = { open: false, key: '', label: '' };

const AllProjects: React.FC<AllProjectsProps> = ({ onProjectClick }) => {
  const navigate = useNavigate();
  const { loading, error } = useCrmStore();

  // This page now fetches its own paginated data from backend directly

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const [search, setSearch] = useState('');
  const [dbColumns, setDbColumns] = useState<DbColumn[]>([]);
  const [columns, setColumns] = useState<ColumnConfig[]>([]);
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [pageLoading, setPageLoading] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [filters, setFilters] = useState<Record<string, any>>(defaultFilters);
  const [filterDialog, setFilterDialog] = useState<{ open: boolean; key: string; label: string }>(defaultFilterDialog);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(100);
  const [isAdmin, setIsAdmin] = useState(false);

  // Utility: prettify column labels from snake_case
  const labelize = (key: string) => key
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());

  // Load column metadata and initialize selectable columns
  useEffect(() => {
    // Fetch current user role once to gate admin-only actions
    (async () => {
      try {
        const { data } = await axios.get('/api/current-user');
        const role = (data?.role || data?.rolname || '').toString().toLowerCase();
        setIsAdmin(role === 'admin');
      } catch {
        setIsAdmin(false);
      }
    })();

    const initColumns = async () => {
      try {
  const { data } = await axios.get('/api/projects/columns');
        const cols: DbColumn[] = Array.isArray(data) ? data : [];
        setDbColumns(cols);

        const saved: ColumnConfig[] | null = (() => {
          const raw = localStorage.getItem('allProjects.columns');
          try { return raw ? JSON.parse(raw) : null; } catch { return null; }
        })();

        // Default visible set for first-time users
  const defaultVisible = new Set(['project_id','number','name','client','location','due_date','status']);

        // Build configs for all DB columns
        const dbConfigs: ColumnConfig[] = cols.map(c => ({
          key: c.column_name,
          label: labelize(c.column_name),
          visible: defaultVisible.has(c.column_name)
        }));

        // Computed and action columns
        const extras: ColumnConfig[] = [
          { key: 'stage', label: 'Stage', visible: true },
          { key: 'actions', label: 'Actions', visible: true, required: true }
        ];

        let merged: ColumnConfig[] = [];
        if (saved && Array.isArray(saved)) {
          // Keep prior visibility where keys match; add any new db columns hidden by default
          const savedMap = new Map(saved.map(s => [s.key, s] as const));
          merged = [...dbConfigs.map(cfg => savedMap.get(cfg.key) ? { ...cfg, visible: !!savedMap.get(cfg.key)!.visible } : cfg)];
          // Ensure saved-only custom keys like stage/actions remain
          extras.forEach(ex => {
            const fromSaved = savedMap.get(ex.key);
            merged.push(fromSaved ? { ...ex, visible: !!fromSaved.visible, required: ex.required } : ex);
          });
        } else {
          merged = [...dbConfigs, ...extras];
        }

        // Ensure at least one visible data column
        const visibleData = merged.filter(c => c.visible && c.key !== 'actions' && c.key !== 'stage');
        if (visibleData.length === 0) {
          const defaultSet = new Set(['project_id','number','name','client','location','due_date','status']);
          merged = merged.map(c => (
            c.key === 'actions' || c.key === 'stage'
              ? c
              : { ...c, visible: defaultSet.has(c.key) }
          ));
        }
        setColumns(merged);
        localStorage.setItem('allProjects.columns', JSON.stringify(merged));
      } catch (e) {
        // If metadata fails, fall back to a minimal static set
        const fallback: ColumnConfig[] = [
          { key: 'number', label: 'Project #', visible: true },
          { key: 'name', label: 'Name', visible: true },
          { key: 'client', label: 'Client', visible: true },
          { key: 'location', label: 'Location', visible: true },
          { key: 'due_date', label: 'Due Date', visible: true },
          { key: 'stage', label: 'Stage', visible: true },
          { key: 'status', label: 'Status', visible: true },
          { key: 'actions', label: 'Actions', visible: true, required: true }
        ];
        setColumns(fallback);
        localStorage.setItem('allProjects.columns', JSON.stringify(fallback));
      }
    };
    initColumns();
  }, []);
  // Enforce max 10 visible data columns (excluding Actions and Stage)
  const setColumnsWithLimit = (next: ColumnConfig[]) => {
    const dataCols = next.filter(c => c.key !== 'actions' && c.key !== 'stage');
    const visibleCount = dataCols.filter(c => c.visible).length;
    if (visibleCount > 10) {
      // Turn off extras beyond 10
      let count = 0;
      next = next.map(c => {
        if (c.key === 'actions' || c.key === 'stage') return c;
        if (c.visible) {
          count += 1;
          if (count > 10) return { ...c, visible: false };
        }
        return c;
      });
    }
    setColumns(next);
  };

  // Fetch paginated rows whenever page or visible columns change
  useEffect(() => {
  const fetchPage = async () => {
      if (!columns.length) return;
      // Build up to 10 column keys (exclude Actions/Stage and hidden)
      const selected = columns
        .filter(c => c.visible && c.key !== 'actions' && c.key !== 'stage')
        .map(c => c.key)
        .slice(0, 10);
      try {
    setPageLoading(true);
    setPageError(null);
  const { data } = await axios.get('/api/projects', {
          params: {
            page: page + 1,
            columns: selected.join(',')
          }
        });
  const gotRows = Array.isArray(data) ? data : (data?.rows ?? []);
  const gotTotal = Array.isArray(data) ? gotRows.length : (data?.total ?? 0);
  setRows(gotRows);
  setTotal(gotTotal);
    setPageLoading(false);
      } catch (err) {
    setPageLoading(false);
    setPageError('Failed to load projects.');
      }
    };
    fetchPage();
  }, [columns, page]);

  useEffect(() => {
    if (columns.length) {
      localStorage.setItem('allProjects.columns', JSON.stringify(columns));
    }
  }, [columns]);

  const getStage = (status?: string) => {
    if (!status) return 'Lead';
    const leadStatuses = ['LEAD', 'UNDECIDED_ACTIVE_ORPHAN', 'undecided'];
    const estimateStatuses = ['ESTIMATE', 'SUBMITTED_ACTIVE_ORPHAN'];
    const activeStatuses = ['ACTIVE', 'ACCEPTED', 'accepted'];
    if (leadStatuses.includes(status)) return 'Lead';
    if (estimateStatuses.includes(status)) return 'Estimate';
    if (activeStatuses.includes(status)) return 'Active Project';
    return 'Lead';
  };

  const globalSearch = (p: any) => {
    if (!search) return true;
    const s = search.toLowerCase();
    // Search across currently visible columns (excluding actions), plus computed stage
    const visibleKeys = columns.filter(c => c.visible && c.key !== 'actions').map(c => c.key);
    const vals = [
      ...visibleKeys.map(k => (p[k] ?? '').toString()),
      getStage(p.status)
    ].map(v => (v ?? '').toString().toLowerCase());
    return vals.some(v => v.includes(s));
  };

  const applyFilters = (p: any) => {
    for (const key of Object.keys(filters)) {
      const val = filters[key];
      if (val == null || val === '') continue;
      if (key === 'stage') {
        if (!getStage(p.status).toLowerCase().includes(String(val).toLowerCase())) return false;
      } else {
        const cell = (p[key] ?? '').toString().toLowerCase();
        if (!cell.includes(String(val).toLowerCase())) return false;
      }
    }
    return true;
  };

  const isDateKey = (key: string) => {
    const meta = dbColumns.find(c => c.column_name === key);
    if (!meta) return key === 'due_date' || key.endsWith('_at') || key.endsWith('_date');
    return ['date', 'timestamp', 'timestamp with time zone', 'timestamp without time zone'].includes(meta.data_type.toLowerCase());
  };

  const filteredProjects = useMemo(() => {
    const base = rows.filter((p: any) => globalSearch(p)).filter((p: any) => applyFilters(p));
    if (!sortConfig) return base;
    const { key, direction } = sortConfig;
    const sorted = [...base].sort((a: any, b: any) => {
      let av: any;
      let bv: any;
      if (key === 'stage') {
        av = getStage(a.status);
        bv = getStage(b.status);
      } else {
        av = a[key];
        bv = b[key];
      }
      // date handling based on metadata
      if (isDateKey(key)) {
        av = av ? new Date(av).getTime() : 0;
        bv = bv ? new Date(bv).getTime() : 0;
      }
      if (typeof av === 'string') av = av.toLowerCase();
      if (typeof bv === 'string') bv = bv.toLowerCase();
      if (av < bv) return direction === 'asc' ? -1 : 1;
      if (av > bv) return direction === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [rows, search, filters, sortConfig, dbColumns, columns]);

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, color: colors.richBlack, fontWeight: 'bold' }}>
        All Projects
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>
        {error.includes('401') || error.toLowerCase().includes('unauthorized')
          ? 'Your session expired. Please log in again.'
          : error}
      </Alert>}
      {loading && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <CircularProgress size={18} />
          <Typography variant="body2">Loading projects…</Typography>
        </Box>
      )}
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 2 }}>
        <TextField
          label="Search Projects"
          value={search}
          onChange={e => setSearch(e.target.value)}
          fullWidth
        />
        <ColumnSelector columns={columns} onColumnChange={setColumnsWithLimit} />
      </Box>
      {isAdmin && (
        <Box sx={{ mb: 2 }}>
          <Button variant="contained" color="primary" component={Link} to="/users">
            Manage Users
          </Button>
        </Box>
      )}
      {pageError && <Alert severity="error" sx={{ mb: 2 }}>{pageError}</Alert>}
      {pageLoading && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
          <CircularProgress size={18} />
          <Typography variant="body2">Loading page…</Typography>
        </Box>
      )}
      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                {columns.filter(c => c.visible).map(col => (
                  <TableCell key={col.key} sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    {col.label}
                    {col.key !== 'actions' && (
                      <>
                        <IconButton size="small" onClick={() => {
                          setSortConfig(prev => {
                            if (!prev || prev.key !== col.key) return { key: col.key, direction: 'asc' };
                            return { key: col.key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
                          });
                        }}>
                          {sortConfig?.key === col.key ? (
                            sortConfig.direction === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          ) : (
                            <ArrowUpwardIcon fontSize="small" sx={{ opacity: 0.3 }} />
                          )}
                        </IconButton>
                        <IconButton size="small" onClick={() => setFilterDialog({ open: true, key: col.key, label: col.label })}>
                          <FilterListIcon fontSize="small" />
                        </IconButton>
                      </>
                    )}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredProjects.length === 0 && !pageLoading && (
                <TableRow>
                  <TableCell colSpan={Math.max(1, columns.filter(c=>c.visible).length)}>
                    <Typography variant="body2" color="text.secondary">No projects found.</Typography>
                  </TableCell>
                </TableRow>
              )}
              {filteredProjects.map((project: any) => (
                <TableRow key={(project.id ?? project.project_id ?? `${project.number}-${project.name}`)} hover>
                  {columns.filter(c => c.visible).map(col => {
                    const k = col.key;
                    if (k === 'actions') {
                      return (
                        <TableCell key={`${project.project_id}-actions`}>
                          <Tooltip title="View Details">
                            <IconButton onClick={() => {
                              const projectId = (project.project_id ?? project.id)?.toString();
                              if (onProjectClick && projectId) {
                                onProjectClick(projectId);
                              } else {
                                navigate(`/active-projects/${projectId}`);
                              }
                            }}>
                              <ViewIcon />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      );
                    }
                    let value: any = '';
                    if (k === 'stage') {
                      value = getStage(project.status);
                    } else if (isDateKey(k)) {
                      const raw = project[k];
                      value = raw ? new Date(raw).toLocaleDateString() : '';
                    } else {
                      value = project[k];
                    }
                    return (
                      <TableCell key={`${project.project_id ?? project.id}-${k}`}>{value ?? ''}</TableCell>
                    );
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={total}
          page={page}
          onPageChange={(_, newPage) => setPage(newPage)}
          rowsPerPage={rowsPerPage}
          rowsPerPageOptions={[100]}
          onRowsPerPageChange={() => {}}
        />
      </Paper>

      {/* Filter Dialog */}
      <Dialog open={filterDialog.open} onClose={() => setFilterDialog({ open: false, key: '', label: '' })}>
  <DialogTitle>Filter {filterDialog.label}</DialogTitle>
        <DialogContent>
          {filterDialog.key === 'status' ? (
            <FormControl fullWidth sx={{ mt: 1 }}>
              <InputLabel>Status</InputLabel>
              <Select
                value={filters.status || ''}
                label="Status"
                onChange={(e) => setFilters(f => ({ ...f, status: e.target.value }))}
              >
                <MenuItem value=""><em>All</em></MenuItem>
                <MenuItem value="undecided">undecided</MenuItem>
                <MenuItem value="pending_disapproval">pending_disapproval</MenuItem>
                <MenuItem value="accepted">accepted</MenuItem>
                <MenuItem value="declined">declined</MenuItem>
              </Select>
            </FormControl>
          ) : (
            <TextField
              autoFocus
              margin="dense"
              label={filterDialog.label}
              type="text"
              fullWidth
              value={filters[filterDialog.key] || ''}
              onChange={e => setFilters(f => ({ ...f, [filterDialog.key]: e.target.value }))}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => {
            setFilters(f => ({ ...f, [filterDialog.key]: '' }));
            setFilterDialog({ open: false, key: '', label: '' });
          }}>Clear</Button>
          <Button onClick={() => setFilterDialog({ open: false, key: '', label: '' })} variant="contained">Apply</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AllProjects;
