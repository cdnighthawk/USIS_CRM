import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Fab,
  IconButton,
  LinearProgress,
  Paper,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  Snackbar,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import RefreshIcon from '@mui/icons-material/Refresh';
import VisibilityIcon from '@mui/icons-material/Visibility';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import GavelIcon from '@mui/icons-material/Gavel';
import { aiReviewBus } from '../../events/aiReviewBus';
import { leadsApi } from '../../services/api';
import type { LeadBid, LeadStatus } from '../../types/lead';
import PortalInviteModal from '../../components/PortalInviteModal';
import NewLeadModal from './NewLeadModal';
import BuildingConnectedImportModal from './BuildingConnectedImportModal';
import {
  attachmentToPossibleImage,
  formatCurrency,
  formatDate,
  leadReviewContext,
  severityChipColor,
  severityLabel,
  statusChipColor,
  statusLabel,
  winProbabilityColor,
} from './leadUtils';

const DEFAULT_STATUS_FILTER = '';

const LeadsPage: React.FC = () => {
  const navigate = useNavigate();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [rows, setRows] = useState<LeadBid[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState(DEFAULT_STATUS_FILTER);
  const [dueDateFrom, setDueDateFrom] = useState('');
  const [dueDateTo, setDueDateTo] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [sortField, setSortField] = useState<keyof LeadBid>('dueDate');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [portalInviteOpen, setPortalInviteOpen] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });

  const loadLeads = async (overridePage = page, overrideRowsPerPage = rowsPerPage) => {
    setLoading(true);
    setError(null);
    try {
      const response = await leadsApi.list({
        search: search || undefined,
        status: status || undefined,
        due_date_from: dueDateFrom || undefined,
        due_date_to: dueDateTo || undefined,
        limit: overrideRowsPerPage,
        offset: overridePage * overrideRowsPerPage,
      });
      const payload = (response as any)?.data ?? response;
      const data = Array.isArray(payload?.data) ? payload.data : [];
      setRows(data);
      setTotal(Number(payload?.total ?? payload?.count ?? data.length ?? 0));
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Failed to load leads');
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLeads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, rowsPerPage]);

  const sortedRows = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const aValue = a[sortField];
      const bValue = b[sortField];
      let left: any = aValue;
      let right: any = bValue;

      if (sortField === 'estimatedValue' || sortField === 'winProbability' || sortField === 'daysUntilDue') {
        left = Number(left || 0);
        right = Number(right || 0);
      } else if (sortField.toString().toLowerCase().includes('date')) {
        left = new Date(String(left || 0)).getTime();
        right = new Date(String(right || 0)).getTime();
      } else {
        left = String(left || '').toLowerCase();
        right = String(right || '').toLowerCase();
      }

      if (left < right) return sortDirection === 'asc' ? -1 : 1;
      if (left > right) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return copy;
  }, [rows, sortDirection, sortField]);

  const handleSort = (field: keyof LeadBid) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  const reviewLead = async (lead: LeadBid) => {
    const images = await Promise.all((lead.attachedDrawings || []).map((attachment) => attachmentToPossibleImage(attachment)));
    const filtered = images.filter(Boolean) as Array<{ data_url: string; name?: string; mime_type?: string }>;
    if (!filtered.length) {
      setError('No reviewable drawings found for this lead.');
      return;
    }

    aiReviewBus.emit({
      mode: 'construction_review',
      provider: 'local',
      images: filtered,
      drawingLabel: lead.title,
      userMessage: leadReviewContext(lead),
      context: leadReviewContext(lead),
      onSave: async (reviewResult) => {
        try {
          await leadsApi.runAiReview(lead.id);
          await loadLeads();
          setError(null);
          // light optimistic toast replacement via alert state reset
        } catch (err: any) {
          setError(err?.response?.data?.error || err?.message || 'Failed to save bid review');
        }
        return reviewResult;
      },
    });
  };

  const markAwarded = async (lead: LeadBid) => {
    try {
      setLoading(true);
      const response = await leadsApi.updateStatus(lead.id, { status: 'AWARDED' });
      const payload = (response as any)?.data ?? response;
      const handoff = payload?.data?.handoff;
      if (handoff?.projectId) {
        navigate(`/project/${handoff.projectId}`);
        return;
      }
      await loadLeads();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to mark lead awarded');
    } finally {
      setLoading(false);
    }
  };

  const applyFilters = () => {
    setPage(0);
    void loadLeads(0, rowsPerPage);
  };

  const exportCsv = () => {
    const headers = ['Lead #', 'Title', 'GC Company', 'Status', 'Due Date', 'Estimated Value', 'Win Probability', 'AI Severity'];
    const rowsCsv = sortedRows.map((lead) => [
      lead.leadNumber,
      lead.title,
      lead.gcCompanyName || '',
      lead.status,
      lead.dueDate || '',
      String(lead.estimatedValue ?? 0),
      String(lead.winProbability ?? 0),
      lead.aiSeverity || '',
    ]);
    const csv = [headers, ...rowsCsv]
      .map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `leads-export-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    setToast({ open: true, severity: 'success', text: 'CSV exported' });
  };

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 }, pb: { xs: 10, md: 3 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 800 }}>Leads & Bids</Typography>
          <Typography variant="body2" color="text.secondary">
            Track invited, submitted, awarded, and lost opportunities.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Tooltip title="Refresh">
            <IconButton onClick={() => void loadLeads()}>
              <RefreshIcon />
            </IconButton>
          </Tooltip>
          <Button variant="outlined" startIcon={<CloudDownloadIcon />} onClick={exportCsv} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
            Export CSV
          </Button>
          <Button variant="outlined" onClick={() => setImportOpen(true)} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
            Import from BuildingConnected
          </Button>
          <Button variant="outlined" onClick={() => setPortalInviteOpen(true)} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
            Invite to Portal
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setNewLeadOpen(true)} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>
            New Lead
          </Button>
        </Stack>
      </Stack>

      <Paper sx={{ p: 2, mb: 2 }} variant="outlined">
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
            <TextField label="Search" size="small" fullWidth value={search} onChange={(e) => setSearch(e.target.value)} />
            <TextField select label="Status" size="small" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 160 }}>
              <MenuItem value="">All</MenuItem>
              <MenuItem value="INVITED">Invited</MenuItem>
              <MenuItem value="SUBMITTED">Submitted</MenuItem>
              <MenuItem value="AWARDED">Awarded</MenuItem>
              <MenuItem value="LOST">Lost</MenuItem>
            </TextField>
            <TextField label="Due From" type="date" size="small" value={dueDateFrom} onChange={(e) => setDueDateFrom(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField label="Due To" type="date" size="small" value={dueDateTo} onChange={(e) => setDueDateTo(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button variant="outlined" onClick={applyFilters} sx={{ whiteSpace: 'nowrap' }}>Apply</Button>
          </Stack>

          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip label={`Total: ${total}`} />
            <Chip color="info" label={`Visible: ${rows.length}`} />
            <Chip label="Local AI ready" sx={{ bgcolor: 'rgba(124, 58, 237, 0.1)', color: '#7C3AED' }} />
          </Stack>
        </Stack>
      </Paper>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      {loading && !rows.length ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : isMobile ? (
        <Stack spacing={1.5}>
          {sortedRows.map((lead) => (
            <Card key={lead.id} variant="outlined" sx={{ cursor: 'pointer' }} onClick={() => navigate(`/leads/${lead.id}`)}>
              <CardContent>
                <Stack spacing={1}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Box>
                      <Typography variant="subtitle1" fontWeight={700}>{lead.leadNumber}</Typography>
                      <Typography variant="body2" color="text.secondary">{lead.title}</Typography>
                    </Box>
                    <Chip size="small" label={statusLabel(lead.status)} color={statusChipColor(lead.status)} />
                  </Stack>
                  <Typography variant="body2"><strong>GC:</strong> {lead.gcCompanyName || '—'}</Typography>
                  <Typography variant="body2"><strong>Due:</strong> {formatDate(lead.dueDate)}{typeof lead.daysUntilDue === 'number' ? ` • ${lead.daysUntilDue}d` : ''}</Typography>
                  <Typography variant="body2"><strong>Value:</strong> {formatCurrency(lead.estimatedValue)}</Typography>
                  <Box>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="caption" color="text.secondary">Win Probability</Typography>
                      <Typography variant="caption" fontWeight={700}>{Math.round(lead.winProbability || 0)}%</Typography>
                    </Stack>
                    <LinearProgress variant="determinate" value={Number(lead.winProbability || 0)} sx={{ height: 8, borderRadius: 999, bgcolor: '#E5E7EB', '& .MuiLinearProgress-bar': { bgcolor: winProbabilityColor(lead.winProbability) } }} />
                  </Box>
                  <Stack direction="row" spacing={1} flexWrap="wrap">
                    <Chip size="small" label={severityLabel(lead.aiSeverity)} color={severityChipColor(lead.aiSeverity)} />
                    {lead.projectId ? <Chip size="small" label={`Project #${lead.projectId}`} color="success" variant="outlined" /> : null}
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" startIcon={<AutoAwesomeIcon />} sx={{ color: '#7C3AED', borderColor: '#7C3AED' }} variant="outlined" onClick={(e) => { e.stopPropagation(); void reviewLead(lead); }}>
                      Review
                    </Button>
                    <Button size="small" startIcon={<GavelIcon />} variant="outlined" onClick={(e) => { e.stopPropagation(); void markAwarded(lead); }}>
                      Awarded
                    </Button>
                  </Stack>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      ) : (
        <Paper variant="outlined">
          <TableContainer>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell onClick={() => handleSort('leadNumber')} sx={{ cursor: 'pointer' }}>Lead #</TableCell>
                  <TableCell onClick={() => handleSort('title')} sx={{ cursor: 'pointer' }}>Title</TableCell>
                  <TableCell>GC Company</TableCell>
                  <TableCell onClick={() => handleSort('status')} sx={{ cursor: 'pointer' }}>Status</TableCell>
                  <TableCell onClick={() => handleSort('dueDate')} sx={{ cursor: 'pointer' }}>Due Date</TableCell>
                  <TableCell onClick={() => handleSort('estimatedValue')} sx={{ cursor: 'pointer' }}>Value</TableCell>
                  <TableCell onClick={() => handleSort('winProbability')} sx={{ cursor: 'pointer' }}>Win %</TableCell>
                  <TableCell>AI Severity</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedRows.map((lead) => {
                  const dueText = lead.daysUntilDue != null ? `${formatDate(lead.dueDate)} • ${lead.daysUntilDue}d` : formatDate(lead.dueDate);
                  const dueHot = typeof lead.daysUntilDue === 'number' && lead.daysUntilDue < 3;
                  return (
                    <TableRow key={lead.id} hover sx={{ cursor: 'pointer' }} onClick={() => navigate(`/leads/${lead.id}`)}>
                      <TableCell sx={{ fontWeight: 700 }}>{lead.leadNumber}</TableCell>
                      <TableCell>
                        <Typography variant="body2" fontWeight={700}>{lead.title}</Typography>
                        {lead.clientName ? <Typography variant="caption" color="text.secondary">{lead.clientName}</Typography> : null}
                      </TableCell>
                      <TableCell>{lead.gcCompanyName || '—'}</TableCell>
                      <TableCell><Chip size="small" label={statusLabel(lead.status)} color={statusChipColor(lead.status)} /></TableCell>
                      <TableCell sx={{ color: dueHot ? '#DC2626' : 'inherit', fontWeight: dueHot ? 700 : 400 }}>{dueText}</TableCell>
                      <TableCell>{formatCurrency(lead.estimatedValue)}</TableCell>
                      <TableCell sx={{ minWidth: 180 }}>
                        <Stack spacing={0.5}>
                          <LinearProgress variant="determinate" value={Number(lead.winProbability || 0)} sx={{ height: 8, borderRadius: 999, bgcolor: '#E5E7EB', '& .MuiLinearProgress-bar': { bgcolor: winProbabilityColor(lead.winProbability) } }} />
                          <Typography variant="caption" color="text.secondary">{Math.round(lead.winProbability || 0)}%</Typography>
                        </Stack>
                      </TableCell>
                      <TableCell><Chip size="small" label={severityLabel(lead.aiSeverity)} color={severityChipColor(lead.aiSeverity)} /></TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Tooltip title="Open lead">
                            <IconButton size="small" onClick={(e) => { e.stopPropagation(); navigate(`/leads/${lead.id}`); }}>
                              <VisibilityIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Review with Local AI">
                            <span>
                              <IconButton size="small" sx={{ color: '#7C3AED' }} onClick={(e) => { e.stopPropagation(); void reviewLead(lead); }}>
                                <AutoAwesomeIcon fontSize="small" />
                              </IconButton>
                            </span>
                          </Tooltip>
                          <Button size="small" variant="outlined" onClick={(e) => { e.stopPropagation(); void markAwarded(lead); }}>
                            Mark Awarded
                          </Button>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {!sortedRows.length ? (
                  <TableRow>
                    <TableCell colSpan={9}>
                      <Alert severity="info">No leads found.</Alert>
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            component="div"
            count={total}
            page={page}
            onPageChange={(_, nextPage) => setPage(nextPage)}
            rowsPerPage={rowsPerPage}
            onRowsPerPageChange={(e) => {
              setRowsPerPage(Number(e.target.value));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 25, 50]}
          />
        </Paper>
      )}

      <Fab color="primary" sx={{ position: 'fixed', right: 24, bottom: 24, display: { xs: 'flex', md: 'none' } }} onClick={() => setNewLeadOpen(true)}>
        <AddIcon />
      </Fab>
      <Fab color="secondary" sx={{ position: 'fixed', right: 24, bottom: 88, display: { xs: 'flex', md: 'none' } }} onClick={() => setImportOpen(true)}>
        <CloudDownloadIcon />
      </Fab>

      <NewLeadModal
        open={newLeadOpen}
        onClose={() => setNewLeadOpen(false)}
        onCreated={() => void loadLeads()}
      />
      <BuildingConnectedImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={({ createdLeads, queuedReviews, message }) => {
          void loadLeads();
          setToast({
            open: true,
            severity: 'success',
            text: message || `Imported ${createdLeads} lead${createdLeads === 1 ? '' : 's'} and queued ${queuedReviews} AI review${queuedReviews === 1 ? '' : 's'}.`,
          });
        }}
      />
      <PortalInviteModal
        open={portalInviteOpen}
        onClose={() => setPortalInviteOpen(false)}
        title="Invite vendors to portal"
        subtitle="Generate secure portal access for vendors and subcontractors."
        onInvited={(payload) => {
          setToast({ open: true, severity: 'success', text: `Portal invite prepared for ${payload.companyName}` });
        }}
      />
      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((prev) => ({ ...prev, open: false }))}>
          {toast.text}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default LeadsPage;
