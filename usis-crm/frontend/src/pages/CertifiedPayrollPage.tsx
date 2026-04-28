/**
 * CertifiedPayrollPage – Procore-style Certified Payroll dashboard.
 *
 * Routes:
 *   /payroll                          – global view (no project filter)
 *   /projects/:projectId/payroll      – project-scoped view
 *
 * Views:
 *   'dashboard'  – summary cards + payroll periods list
 *   'period'     – selected period's editable entry table
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AssignmentIcon from '@mui/icons-material/Assignment';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import DownloadIcon from '@mui/icons-material/Download';
import EditIcon from '@mui/icons-material/Edit';
import PeopleIcon from '@mui/icons-material/People';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import TableChartIcon from '@mui/icons-material/TableChart';
import VerifiedIcon from '@mui/icons-material/Verified';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import PayrollPeriodTable from '../components/PayrollPeriodTable';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PayrollPeriod {
  id: number;
  project_id: number;
  payroll_number: number | null;
  week_ending: string;
  status: 'Draft' | 'Certified' | 'Submitted';
  certified_by: number | null;
  certified_at: string | null;
  notes: string | null;
  created_at: string;
  // aggregated
  total_hours?: number;
  total_gross?: number;
  entry_count?: number;
}

interface PayrollSummary {
  current_period: PayrollPeriod | null;
  active_employees: number;
  draft_periods: number;
  compliance_violations: number;
  total_hours: number;
  total_gross: number;
  employee_count: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

const fmt = (n?: number | null) =>
  n == null ? '–' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtHrs = (n?: number | null) =>
  n == null ? '–' : Number(n).toFixed(1);

const statusChip = (status: string) => {
  const map: Record<string, { color: string; bg: string; icon: React.ReactNode }> = {
    Draft: { color: '#64748B', bg: '#F1F5F9', icon: <EditIcon sx={{ fontSize: 13 }} /> },
    Certified: { color: '#166534', bg: '#DCFCE7', icon: <VerifiedIcon sx={{ fontSize: 13 }} /> },
    Submitted: { color: '#1E40AF', bg: '#DBEAFE', icon: <CheckCircleIcon sx={{ fontSize: 13 }} /> },
  };
  const s = map[status] ?? map.Draft;
  return (
    <Chip
      size="small"
      icon={s.icon as any}
      label={status}
      sx={{ color: s.color, bgcolor: s.bg, fontWeight: 600, fontSize: 11, '& .MuiChip-icon': { color: s.color } }}
    />
  );
};

// ─── Summary Card ─────────────────────────────────────────────────────────────

interface SummaryCardProps {
  icon: React.ReactNode;
  label: string;
  value: string | number;
  sub?: string;
  accent: string;
}

const SummaryCard: React.FC<SummaryCardProps> = ({ icon, label, value, sub, accent }) => (
  <Paper
    elevation={0}
    sx={{
      flex: 1,
      minWidth: 180,
      p: 2.5,
      borderRadius: 2,
      border: '1px solid #E2E8F0',
      bgcolor: '#FFFFFF',
      display: 'flex',
      alignItems: 'flex-start',
      gap: 2,
    }}
  >
    <Box
      sx={{
        width: 42,
        height: 42,
        borderRadius: 2,
        bgcolor: accent + '18',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: accent,
        flexShrink: 0,
      }}
    >
      {icon}
    </Box>
    <Box>
      <Typography variant="body2" color="text.secondary" fontWeight={500} sx={{ mb: 0.3 }}>
        {label}
      </Typography>
      <Typography variant="h5" fontWeight={700} color="#1E293B" lineHeight={1.2}>
        {value}
      </Typography>
      {sub && (
        <Typography variant="caption" color="text.secondary">
          {sub}
        </Typography>
      )}
    </Box>
  </Paper>
);

// ─── Main Page ────────────────────────────────────────────────────────────────

const CertifiedPayrollPage: React.FC = () => {
  const { projectId: paramProjectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const projectId = paramProjectId
    ? parseInt(paramProjectId)
    : searchParams.get('projectId')
    ? parseInt(searchParams.get('projectId')!)
    : null;

  // View state
  const [view, setView] = useState<'dashboard' | 'period'>('dashboard');
  const [selectedPeriod, setSelectedPeriod] = useState<PayrollPeriod | null>(null);

  // Data
  const [summary, setSummary] = useState<PayrollSummary | null>(null);
  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // New period dialog
  const [newPeriodOpen, setNewPeriodOpen] = useState(false);
  const [newPeriodDate, setNewPeriodDate] = useState('');
  const [newPeriodNotes, setNewPeriodNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Delete confirmation
  const [deletePeriodId, setDeletePeriodId] = useState<number | null>(null);

  // ── Loaders ──────────────────────────────────────────────────────────────

  const loadData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [sumRes, perRes] = await Promise.all([
        fetch(`/api/payroll/projects/${projectId}/summary`, { headers: authHeaders() }),
        fetch(`/api/payroll/projects/${projectId}/periods`, { headers: authHeaders() }),
      ]);
      const sumJson = await sumRes.json();
      const perJson = await perRes.json();
      if (sumJson.success) setSummary(sumJson.summary);
      if (perJson.success) setPeriods(perJson.periods);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ── New Period ────────────────────────────────────────────────────────────

  const handleCreatePeriod = async () => {
    if (!projectId || !newPeriodDate) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/payroll/projects/${projectId}/periods`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ week_ending: newPeriodDate, notes: newPeriodNotes }),
      });
      const json = await res.json();
      if (json.success) {
        setNewPeriodOpen(false);
        setNewPeriodDate('');
        setNewPeriodNotes('');
        loadData();
      } else {
        setError(json.message);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  // ── Status update ─────────────────────────────────────────────────────────

  const handleCertify = async (period: PayrollPeriod) => {
    try {
      const res = await fetch(`/api/payroll/periods/${period.id}`, {
        method: 'PATCH',
        headers: authHeaders(),
        body: JSON.stringify({ status: 'Certified' }),
      });
      const json = await res.json();
      if (json.success) loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  // ── Delete ────────────────────────────────────────────────────────────────

  const handleDeletePeriod = async () => {
    if (!deletePeriodId) return;
    try {
      await fetch(`/api/payroll/periods/${deletePeriodId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      setDeletePeriodId(null);
      loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  // ── PDF download ──────────────────────────────────────────────────────────

  const downloadPdf = (period: PayrollPeriod) => {
    const token = localStorage.getItem('token');
    const a = document.createElement('a');
    a.href = `/api/payroll/periods/${period.id}/wh347.pdf`;
    a.target = '_blank';
    // Note: auth header not injectable via anchor tag – use fetch + blob if token required
    fetch(`/api/payroll/periods/${period.id}/wh347.pdf`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `WH347_Period${period.id}_${period.week_ending}.pdf`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
  };

  const downloadCsv = (period: PayrollPeriod) => {
    const token = localStorage.getItem('token');
    fetch(`/api/payroll/periods/${period.id}/export.csv`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Payroll_Period${period.id}_${period.week_ending}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
  };

  const downloadXml = (period: PayrollPeriod) => {
    const token = localStorage.getItem('token');
    fetch(`/api/payroll/periods/${period.id}/export.xml`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `Payroll_Period${period.id}_${period.week_ending}.xml`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Period detail view
  // ─────────────────────────────────────────────────────────────────────────

  if (view === 'period' && selectedPeriod) {
    return (
      <Box sx={{ p: 3, bgcolor: '#F8FAFC', minHeight: '100vh' }}>
        {/* Period header */}
        <Stack direction="row" alignItems="center" spacing={1.5} mb={2.5}>
          <IconButton
            onClick={() => { setView('dashboard'); setSelectedPeriod(null); }}
            sx={{ border: '1px solid #E2E8F0', borderRadius: 1.5 }}
          >
            <ArrowBackIcon fontSize="small" />
          </IconButton>
          <Box flex={1}>
            <Typography variant="h5" fontWeight={700} color="#1E293B">
              Payroll #{selectedPeriod.payroll_number} — Week Ending {selectedPeriod.week_ending}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {statusChip(selectedPeriod.status)}{' '}
              {selectedPeriod.certified_at && `· Certified ${new Date(selectedPeriod.certified_at).toLocaleDateString()}`}
            </Typography>
          </Box>
          <Stack direction="row" spacing={1}>
            {selectedPeriod.status === 'Draft' && (
              <Button
                variant="outlined"
                startIcon={<VerifiedIcon />}
                onClick={() => handleCertify(selectedPeriod)}
                sx={{ borderColor: '#166534', color: '#166534', '&:hover': { bgcolor: '#F0FDF4' } }}
              >
                Certify
              </Button>
            )}
            <Button
              variant="outlined"
              startIcon={<PictureAsPdfIcon />}
              onClick={() => downloadPdf(selectedPeriod)}
              sx={{ borderColor: '#2563EB', color: '#2563EB', '&:hover': { bgcolor: '#EFF6FF' } }}
            >
              WH-347 PDF
            </Button>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={() => downloadCsv(selectedPeriod)}
            >
              Export CSV
            </Button>
            <Button variant="outlined" onClick={() => downloadXml(selectedPeriod)}>
              Export XML
            </Button>
          </Stack>
        </Stack>

        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

        <PayrollPeriodTable
          period={selectedPeriod}
          projectId={projectId!}
          onEntrySaved={() => {/* could refresh summary */}}
        />
      </Box>
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // Dashboard view
  // ─────────────────────────────────────────────────────────────────────────

  return (
    <Box sx={{ p: 3, bgcolor: '#F8FAFC', minHeight: '100vh' }}>
      {/* Page header */}
      <Stack direction="row" alignItems="center" justifyContent="space-between" mb={3}>
        <Box>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Box
              sx={{
                width: 36,
                height: 36,
                borderRadius: 2,
                bgcolor: '#2563EB',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AssignmentIcon sx={{ color: '#fff', fontSize: 20 }} />
            </Box>
            <Typography variant="h5" fontWeight={700} color="#1E293B">
              Certified Payroll
            </Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" mt={0.5} ml={6.5}>
            Davis-Bacon WH-347 · California DIR eCPR · Prevailing Wage Compliance
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setNewPeriodOpen(true)}
          disabled={!projectId}
          sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' }, borderRadius: 1.5, px: 2.5 }}
        >
          New Payroll Period
        </Button>
      </Stack>

      {!projectId && (
        <Alert severity="info" sx={{ mb: 3 }}>
          Open this page from a project to enable payroll tracking.
          Navigate to <strong>/projects/:id/payroll</strong>.
        </Alert>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

      {loading ? (
        <Box display="flex" justifyContent="center" pt={6}><CircularProgress /></Box>
      ) : (
        <>
          {/* Summary cards */}
          {summary && (
            <Stack direction="row" spacing={2} mb={3} flexWrap="wrap" useFlexGap>
              <SummaryCard
                icon={<AssignmentIcon fontSize="small" />}
                label="Current Period"
                value={summary.current_period ? `Week of ${summary.current_period.week_ending}` : 'None'}
                sub={summary.current_period ? statusChip(summary.current_period.status) as any : undefined}
                accent="#2563EB"
              />
              <SummaryCard
                icon={<PeopleIcon fontSize="small" />}
                label="Active Employees"
                value={summary.active_employees}
                sub={`${summary.draft_periods} open period${summary.draft_periods !== 1 ? 's' : ''}`}
                accent="#0891B2"
              />
              <SummaryCard
                icon={<TableChartIcon fontSize="small" />}
                label="Last Period Hours"
                value={fmtHrs(summary.total_hours)}
                sub={`${summary.employee_count} employees`}
                accent="#7C3AED"
              />
              <SummaryCard
                icon={<AttachMoneyIcon fontSize="small" />}
                label="Last Period Payroll"
                value={`$${fmt(summary.total_gross)}`}
                accent="#191970"
              />
              <SummaryCard
                icon={
                  summary.compliance_violations > 0
                    ? <WarningAmberIcon fontSize="small" />
                    : <CheckCircleIcon fontSize="small" />
                }
                label="Compliance"
                value={summary.compliance_violations > 0 ? `${summary.compliance_violations} Issue${summary.compliance_violations !== 1 ? 's' : ''}` : 'Compliant'}
                accent={summary.compliance_violations > 0 ? '#DC2626' : '#16A34A'}
              />
            </Stack>
          )}

          {/* Periods table */}
          <Paper elevation={0} sx={{ border: '1px solid #E2E8F0', borderRadius: 2, overflow: 'hidden' }}>
            <Box sx={{ p: 2, borderBottom: '1px solid #E2E8F0', bgcolor: '#FAFBFC' }}>
              <Typography variant="subtitle1" fontWeight={600} color="#1E293B">
                Payroll Periods
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Click a period to open the weekly entry table
              </Typography>
            </Box>
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow sx={{ bgcolor: '#F8FAFC' }}>
                    {['#', 'Week Ending', 'Status', 'Employees', 'Total Hours', 'Gross Pay', 'Actions'].map((h) => (
                      <TableCell
                        key={h}
                        sx={{ fontWeight: 700, fontSize: 12, color: '#475569', py: 1.2 }}
                        align={['Total Hours', 'Gross Pay'].includes(h) ? 'right' : 'left'}
                      >
                        {h}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {periods.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#94A3B8' }}>
                        No payroll periods yet. Click <strong>New Payroll Period</strong> to get started.
                      </TableCell>
                    </TableRow>
                  )}
                  {periods.map((p) => (
                    <TableRow
                      key={p.id}
                      hover
                      sx={{ cursor: 'pointer', '&:hover': { bgcolor: '#EFF6FF' } }}
                      onClick={() => { setSelectedPeriod(p); setView('period'); }}
                    >
                      <TableCell sx={{ fontWeight: 600, color: '#2563EB', fontSize: 13 }}>
                        {p.payroll_number ?? '–'}
                      </TableCell>
                      <TableCell sx={{ fontSize: 13 }}>{p.week_ending}</TableCell>
                      <TableCell>{statusChip(p.status)}</TableCell>
                      <TableCell sx={{ fontSize: 13 }}>{p.entry_count ?? 0}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 13 }}>{fmtHrs(p.total_hours)}</TableCell>
                      <TableCell align="right" sx={{ fontSize: 13, fontWeight: 600 }}>${fmt(p.total_gross)}</TableCell>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Stack direction="row" spacing={0.5}>
                          <Tooltip title="Open period">
                            <IconButton
                              size="small"
                              onClick={() => { setSelectedPeriod(p); setView('period'); }}
                              sx={{ color: '#2563EB' }}
                            >
                              <EditIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          {p.status === 'Draft' && (
                            <Tooltip title="Certify">
                              <IconButton
                                size="small"
                                onClick={() => handleCertify(p)}
                                sx={{ color: '#166534' }}
                              >
                                <VerifiedIcon fontSize="small" />
                              </IconButton>
                            </Tooltip>
                          )}
                          <Tooltip title="WH-347 PDF">
                            <IconButton size="small" onClick={() => downloadPdf(p)} sx={{ color: 'primary.main' }}>
                              <PictureAsPdfIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Export CSV">
                            <IconButton size="small" onClick={() => downloadCsv(p)}>
                              <DownloadIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Export XML">
                            <IconButton size="small" onClick={() => downloadXml(p)}>
                              <TableChartIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete period">
                            <IconButton
                              size="small"
                              onClick={() => setDeletePeriodId(p.id)}
                              sx={{ color: '#DC2626' }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Paper>
        </>
      )}

      {/* ── New Period Dialog ── */}
      <Dialog open={newPeriodOpen} onClose={() => setNewPeriodOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>New Payroll Period</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            <TextField
              label="Week Ending Date"
              type="date"
              value={newPeriodDate}
              onChange={(e) => setNewPeriodDate(e.target.value)}
              fullWidth
              required
              InputLabelProps={{ shrink: true }}
              helperText="Select the Saturday or last day of the pay week"
            />
            <TextField
              label="Notes (optional)"
              value={newPeriodNotes}
              onChange={(e) => setNewPeriodNotes(e.target.value)}
              fullWidth
              multiline
              rows={2}
            />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setNewPeriodOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleCreatePeriod}
            disabled={!newPeriodDate || saving}
            sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' } }}
          >
            {saving ? <CircularProgress size={18} color="inherit" /> : 'Create Period'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Delete Confirm Dialog ── */}
      <Dialog open={Boolean(deletePeriodId)} onClose={() => setDeletePeriodId(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Payroll Period?</DialogTitle>
        <DialogContent>
          <Typography>
            This will permanently delete the period and all its entries. This cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeletePeriodId(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={handleDeletePeriod}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default CertifiedPayrollPage;
