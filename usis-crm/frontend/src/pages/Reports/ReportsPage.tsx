import React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import AssessmentIcon from '@mui/icons-material/Assessment';
import SafetyCheckIcon from '@mui/icons-material/SafetyCheck';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import MoneyIcon from '@mui/icons-material/AttachMoney';
import EngineeringIcon from '@mui/icons-material/Engineering';
import WorkIcon from '@mui/icons-material/Work';
import { useAuth } from '../../hooks/useAuth';
import { hasTabAccess } from '../../utils/permissions';
import ReportCard from '../../components/reports/ReportCard';
import ReportDataGrid from '../../components/reports/ReportDataGrid';
import { reportsApi } from '../../services/api';
import type {
  ReportsAiMetricsPayload,
  ReportsBidPerformancePayload,
  ReportsFinancialVariancePayload,
  ReportsFilters,
  ReportsOverviewPayload,
  ReportsPredictivePayload,
  ReportsPunchStatsPayload,
  ReportsVendorActivityPayload,
  ReportsTabId,
} from '../../types/reports';
import type { GridColDef } from '@mui/x-data-grid';

const TAB_ORDER: Array<{ id: ReportsTabId; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'ai_insights', label: 'AI Insights' },
  { id: 'financial_variance', label: 'Financial Variance' },
  { id: 'bid_performance', label: 'Bid Performance' },
  { id: 'quality_safety', label: 'Quality & Safety' },
  { id: 'predictive', label: 'Predictive' },
];

const TRADE_OPTIONS = ['all', 'drywall', 'paint', 'painting', 'flooring', 'ceiling', 'ceilings', 'trim'];

const makePercent = (value: number) => `${Number(value || 0).toFixed(1)}%`;

const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const [tab, setTab] = React.useState<ReportsTabId>('overview');
  const [filters, setFilters] = React.useState<ReportsFilters>({});
  const [overview, setOverview] = React.useState<ReportsOverviewPayload | null>(null);
  const [aiMetrics, setAiMetrics] = React.useState<ReportsAiMetricsPayload | null>(null);
  const [financial, setFinancial] = React.useState<ReportsFinancialVariancePayload | null>(null);
  const [bidPerformance, setBidPerformance] = React.useState<ReportsBidPerformancePayload | null>(null);
  const [punchStats, setPunchStats] = React.useState<ReportsPunchStatsPayload | null>(null);
  const [vendorActivity, setVendorActivity] = React.useState<ReportsVendorActivityPayload | null>(null);
  const [predictive, setPredictive] = React.useState<ReportsPredictivePayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [narrativeLoading, setNarrativeLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadReports = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, aiRes, financialRes, bidRes, punchRes, vendorRes, predictiveRes] = await Promise.all([
        reportsApi.getOverview(filters),
        reportsApi.getAiMetrics(filters),
        reportsApi.getFinancialVariance(filters),
        reportsApi.getBidPerformance(filters),
        reportsApi.getPunchListStats(filters),
        reportsApi.getVendorActivity(filters),
        reportsApi.getPredictive(filters),
      ]);
      setOverview((overviewRes as any)?.data?.data || (overviewRes as any)?.data || null);
      setAiMetrics((aiRes as any)?.data?.data || (aiRes as any)?.data || null);
      setFinancial((financialRes as any)?.data?.data || (financialRes as any)?.data || null);
      setBidPerformance((bidRes as any)?.data?.data || (bidRes as any)?.data || null);
      setPunchStats((punchRes as any)?.data?.data || (punchRes as any)?.data || null);
      setVendorActivity((vendorRes as any)?.data?.data || (vendorRes as any)?.data || null);
      setPredictive((predictiveRes as any)?.data?.data || (predictiveRes as any)?.data || null);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load reports.');
    } finally {
      setLoading(false);
    }
  }, [filters]);

  React.useEffect(() => {
    if (!hasTabAccess(user, 'reports')) return;
    void loadReports();
  }, [loadReports, user]);

  const downloadCsv = async (kind: 'overview' | 'ai' | 'punch' | 'financial' | 'bid' | 'vendor') => {
    const map = {
      overview: reportsApi.downloadOverviewCsv,
      ai: reportsApi.downloadAiMetricsCsv,
      punch: reportsApi.downloadPunchListStatsCsv,
      financial: reportsApi.downloadFinancialVarianceCsv,
      bid: reportsApi.downloadBidPerformanceCsv,
      vendor: reportsApi.downloadVendorActivityCsv,
    } as const;
    const response = await map[kind](filters);
    const blob = (response as any)?.data || response;
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reports-${kind}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  const regenerateNarrative = async () => {
    // Reuses RFP CSV export + aiReviewBus patterns for AI narrative.
    setNarrativeLoading(true);
    try {
      const response = await reportsApi.getPredictive(filters);
      setPredictive((response as any)?.data?.data || (response as any)?.data || null);
    } finally {
      setNarrativeLoading(false);
    }
  };

  if (!hasTabAccess(user, 'reports')) {
    return <Alert severity="error" sx={{ m: 2 }}>You do not have access to Reports.</Alert>;
  }

  const overviewCards = [
    { title: 'Win Rate', value: makePercent(bidPerformance?.summary?.win_rate || 0), subtitle: `${bidPerformance?.summary?.wins || 0} wins / ${bidPerformance?.summary?.lead_count || 0} bids`, icon: <TrendingUpIcon />, accent: '#15803D' },
    { title: 'Avg CO Value', value: `$${((financial?.summary?.total_revised || 0) / Math.max(financial?.summary?.count || 1, 1)).toFixed(0)}`, subtitle: `${financial?.summary?.count || 0} change orders`, icon: <MoneyIcon />, accent: '#7C3AED' },
    { title: '% Critical AI Issues', value: makePercent(aiMetrics?.summary?.critical_major_pct || 0), subtitle: `${aiMetrics?.summary?.critical_major_count || 0} critical/major reviews`, icon: <AssessmentIcon />, accent: '#DC2626' },
    { title: 'Open Punch Items', value: `${punchStats?.summary?.open || 0}`, subtitle: `${punchStats?.summary?.resolved || 0} resolved`, icon: <SafetyCheckIcon />, accent: '#D97706' },
    { title: 'Vendor Response Rate', value: makePercent(vendorActivity?.summary?.response_rate || 0), subtitle: `Avg turnaround ${vendorActivity?.summary?.avg_quote_turnaround_hours || 0} hrs`, icon: <WorkIcon />, accent: '#0EA5E9' },
    { title: 'Avg Win Probability', value: makePercent(overview?.kpis?.avg_win_probability || 0), subtitle: `${overview?.kpis?.lead_wins || 0} awarded leads`, icon: <EngineeringIcon />, accent: '#2563EB' },
  ];

  const chartColumns: GridColDef<any>[] = [
    { field: 'label', headerName: 'Label', flex: 1, minWidth: 220 },
    { field: 'count', headerName: 'Count', width: 120 },
  ];

  const renderBars = (rows: Array<{ label: string; count: number }>, color = '#7C3AED') => {
    const max = Math.max(...rows.map((row) => Number(row.count || 0)), 1);
    return (
      <Stack spacing={1.25}>
        {rows.slice(0, 10).map((row) => (
          <Box key={row.label}>
            <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
              <Typography variant="body2" fontWeight={700}>{row.label}</Typography>
              <Typography variant="body2" color="text.secondary">{row.count}</Typography>
            </Stack>
            <Box sx={{ height: 10, bgcolor: 'grey.200', borderRadius: 999 }}>
              <Box sx={{ height: '100%', width: `${(row.count / max) * 100}%`, bgcolor: color, borderRadius: 999 }} />
            </Box>
          </Box>
        ))}
      </Stack>
    );
  };

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 }, pb: 4 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h4" fontWeight={900}>Reports</Typography>
          <Typography variant="body2" color="text.secondary">
            Actionable intelligence hub aggregating LeadBid, ChangeOrder, PunchList, and AI review data.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void downloadCsv('overview')}>CSV</Button>
          <Button variant="contained" startIcon={<AutoAwesomeIcon />} onClick={() => void regenerateNarrative()} disabled={narrativeLoading} sx={{ bgcolor: '#7C3AED', '&:hover': { bgcolor: '#6D28D9' } }}>
            Generate AI Narrative
          </Button>
        </Stack>
      </Stack>

      <Card variant="outlined" sx={{ mb: 2, borderRadius: 3 }}>
        <CardContent>
          <Grid container spacing={2}>
            <Grid item xs={12} md={2.5}>
              <TextField fullWidth size="small" label="Project ID" value={filters.project_id || ''} onChange={(e) => setFilters((prev) => ({ ...prev, project_id: e.target.value ? Number(e.target.value) : undefined }))} />
            </Grid>
            <Grid item xs={12} md={2.5}>
              <TextField fullWidth size="small" label="Start Date" type="date" InputLabelProps={{ shrink: true }} value={filters.start_date || ''} onChange={(e) => setFilters((prev) => ({ ...prev, start_date: e.target.value || undefined }))} />
            </Grid>
            <Grid item xs={12} md={2.5}>
              <TextField fullWidth size="small" label="End Date" type="date" InputLabelProps={{ shrink: true }} value={filters.end_date || ''} onChange={(e) => setFilters((prev) => ({ ...prev, end_date: e.target.value || undefined }))} />
            </Grid>
            <Grid item xs={12} md={2}>
              <FormControl fullWidth size="small">
                <InputLabel>Trade</InputLabel>
                <Select value={filters.trade || 'all'} label="Trade" onChange={(e) => setFilters((prev) => ({ ...prev, trade: String(e.target.value) === 'all' ? undefined : String(e.target.value) }))}>
                  {TRADE_OPTIONS.map((trade) => <MenuItem key={trade} value={trade}>{trade === 'all' ? 'All trades' : trade}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={2.5}>
              <TextField fullWidth size="small" label="Severity" value={filters.severity || ''} onChange={(e) => setFilters((prev) => ({ ...prev, severity: e.target.value || undefined }))} placeholder="critical / major" />
            </Grid>
          </Grid>
          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            <Button variant="outlined" onClick={() => void loadReports()}>Apply Filters</Button>
            <Button variant="text" onClick={() => setFilters({})}>Reset</Button>
          </Stack>
        </CardContent>
      </Card>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {/* All server-side logic moved to Flask – no Jinja2 in TSX (fixes docx note). */}

      {loading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>
      ) : (
        <Stack spacing={3}>
          <Grid container spacing={2}>
            {overviewCards.map((card) => (
              <Grid item xs={12} sm={6} md={4} key={card.title}>
                <ReportCard {...card} />
              </Grid>
            ))}
          </Grid>

          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent>
              <Tabs value={tab} onChange={(_, next) => setTab(next)} variant="scrollable" scrollButtons="auto" sx={{ mb: 2 }}>
                {TAB_ORDER.map((t) => <Tab key={t.id} value={t.id} label={t.label} />)}
              </Tabs>

              {tab === 'overview' && (
                <Stack spacing={2}>
                  <Typography variant="h6" fontWeight={800}>Overview summary</Typography>
                  <ReportDataGrid
                    rows={[
                      { id: 1, label: 'Projects', count: overview?.kpis?.project_count || 0 },
                      { id: 2, label: 'Project Value', count: overview?.kpis?.project_value || 0 },
                      { id: 3, label: 'Open Punch Items', count: overview?.kpis?.open_punch_items || 0 },
                      { id: 4, label: 'Critical Punch Items', count: overview?.kpis?.critical_punch_items || 0 },
                      { id: 5, label: 'AI Reviews', count: overview?.kpis?.ai_reviews || 0 },
                    ]}
                    columns={chartColumns}
                  />
                </Stack>
              )}

              {tab === 'ai_insights' && aiMetrics ? (
                <Grid container spacing={2}>
                  <Grid item xs={12} md={6}>
                    <Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Severity over time</Typography>{renderBars(Object.entries(aiMetrics.severity_counts).map(([label, count]) => ({ label, count })))} </CardContent></Card>
                  </Grid>
                  <Grid item xs={12} md={6}>
                    <Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Common code violations</Typography>{renderBars(aiMetrics.common_violations, '#0F766E')}</CardContent></Card>
                  </Grid>
                  <Grid item xs={12}>
                    <Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>AI severity heatmap</Typography><Divider sx={{ mb: 2 }} />{aiMetrics.heatmap.length ? aiMetrics.heatmap.map((row) => (<Stack key={row.month} direction="row" justifyContent="space-between" sx={{ py: 1, borderBottom: '1px solid', borderColor: 'divider' }}><Typography variant="body2" fontWeight={700}>{row.month}</Typography><Typography variant="body2" color="text.secondary">Critical {row.critical || 0} • Major {row.major || 0} • Minor {row.minor || 0} • Observation {row.observation || 0}</Typography></Stack>)) : <Alert severity="info">No AI review data yet.</Alert>}</CardContent></Card>
                  </Grid>
                </Grid>
              ) : null}

              {tab === 'financial_variance' && financial ? (
                <Stack spacing={2}>
                  <Typography variant="h6" fontWeight={800}>Change Order & variance</Typography>
                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={6} md={3}><ReportCard title="Original" value={`$${financial.summary.total_original.toLocaleString()}`} icon={<MoneyIcon />} accentColor="#64748B" /></Grid>
                    <Grid item xs={12} sm={6} md={3}><ReportCard title="Revised" value={`$${financial.summary.total_revised.toLocaleString()}`} icon={<MoneyIcon />} accentColor="#7C3AED" /></Grid>
                    <Grid item xs={12} sm={6} md={3}><ReportCard title="Variance" value={`$${financial.summary.variance.toLocaleString()}`} icon={<MoneyIcon />} accentColor="#DC2626" /></Grid>
                    <Grid item xs={12} sm={6} md={3}><ReportCard title="Approved COs" value={financial.summary.approved_count} icon={<MoneyIcon />} accentColor="#15803D" /></Grid>
                  </Grid>
                </Stack>
              ) : null}

              {tab === 'bid_performance' && bidPerformance ? (
                <Grid container spacing={2}>
                  <Grid item xs={12} md={6}><Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Government vs private</Typography><Stack spacing={1}><ReportCard title="Government" value={bidPerformance.segments.government} accentColor="#2563EB" /><ReportCard title="Private" value={bidPerformance.segments.private} accentColor="#0EA5E9" /></Stack></CardContent></Card></Grid>
                  <Grid item xs={12} md={6}><Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Win probability accuracy</Typography><Stack spacing={1.5}><Typography variant="body2">Average prediction error: {bidPerformance.summary.avg_prediction_error.toFixed(1)}%</Typography><Typography variant="body2">Win rate: {makePercent(bidPerformance.summary.win_rate)}</Typography><Typography variant="body2">Average forecast: {makePercent(bidPerformance.summary.avg_win_probability)}</Typography></Stack></CardContent></Card></Grid>
                </Grid>
              ) : null}

              {tab === 'quality_safety' && punchStats ? (
                <Grid container spacing={2}>
                  <Grid item xs={12} md={4}><ReportCard title="Open" value={punchStats.summary.open} icon={<SafetyCheckIcon />} accentColor="#D97706" /></Grid>
                  <Grid item xs={12} md={4}><ReportCard title="Resolved" value={punchStats.summary.resolved} icon={<SafetyCheckIcon />} accentColor="#15803D" /></Grid>
                  <Grid item xs={12} md={4}><ReportCard title="Avg Resolution (hrs)" value={punchStats.summary.avg_resolution_hours} icon={<SafetyCheckIcon />} accentColor="#7C3AED" /></Grid>
                  <Grid item xs={12} md={6}><Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Punch by trade</Typography>{renderBars(punchStats.by_trade.map((row) => ({ label: row.trade, count: row.count })), '#7C3AED')}</CardContent></Card></Grid>
                  <Grid item xs={12} md={6}><Card variant="outlined"><CardContent><Typography variant="h6" fontWeight={800} sx={{ mb: 2 }}>Punch by severity</Typography>{renderBars(punchStats.by_severity.map((row) => ({ label: row.severity, count: row.count })), '#DC2626')}</CardContent></Card></Grid>
                </Grid>
              ) : null}

              {tab === 'predictive' && predictive ? (
                <Stack spacing={2}>
                  <Typography variant="h6" fontWeight={800}>Predictive insights</Typography>
                  <Card variant="outlined"><CardContent><Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{predictive.narrative}</Typography></CardContent></Card>
                  <Button variant="outlined" startIcon={<AutoAwesomeIcon />} onClick={() => void regenerateNarrative()} disabled={narrativeLoading}>Regenerate AI Narrative</Button>
                </Stack>
              ) : null}
            </CardContent>
          </Card>
        </Stack>
      )}
    </Box>
  );
};

export default ReportsPage;
