import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import QueryStatsIcon from '@mui/icons-material/QueryStats';
import SpeedIcon from '@mui/icons-material/Speed';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import MarkEmailReadIcon from '@mui/icons-material/MarkEmailRead';
import apiService from '../services/api';

interface VendorPerformanceOverall {
  total_rfps_sent: number;
  total_responses: number;
  avg_response_rate: number;
  avg_response_time_days: number;
}

interface VendorPerformanceRow {
  contact_id?: number | null;
  vendor_company_id?: number | null;
  company_name: string;
  trade_name?: string;
  total_rfps: number;
  responses: number;
  response_rate: number;
  avg_response_time_days: number;
  win_rate: number;
  total_wins: number;
  last_response_at?: string | null;
}

interface TradePerformanceRow {
  trade_name: string;
  vendor_count: number;
  total_rfps: number;
  responses: number;
  response_rate: number;
  avg_response_time_days: number;
  total_wins: number;
  win_rate: number;
}

interface VendorPerformancePayload {
  overall: VendorPerformanceOverall;
  vendors: VendorPerformanceRow[];
  by_trade: TradePerformanceRow[];
  filters?: {
    days?: number;
    project_id?: number | null;
    cutoff_at?: string;
  };
}

const dayOptions = [30, 60, 90, 180, 365];

const formatPercent = (value?: number | null) => `${Number(value || 0).toFixed(1)}%`;
const formatDays = (value?: number | null) => `${Number(value || 0).toFixed(1)}d`;
const formatDateTime = (value?: string | null) => (value ? new Date(value).toLocaleString() : '—');

const reliabilityScore = (vendor: VendorPerformanceRow) => {
  const responseComponent = Number(vendor.response_rate || 0) * 0.7;
  const speedComponent = Math.max(0, 100 - Number(vendor.avg_response_time_days || 0) * 12) * 0.3;
  return Math.max(0, Math.min(100, responseComponent + speedComponent));
};

const reliabilityColor = (score: number): 'success' | 'warning' | 'error' => {
  if (score >= 80) return 'success';
  if (score >= 60) return 'warning';
  return 'error';
};

const StatCard: React.FC<{
  title: string;
  value: string;
  subtitle: string;
  icon: React.ReactNode;
  color: string;
}> = ({ title, value, subtitle, icon, color }) => (
  <Card sx={{ height: '100%' }}>
    <CardContent>
      <Stack direction="row" spacing={2} alignItems="center">
        <Box
          sx={{
            width: 48,
            height: 48,
            borderRadius: 2,
            backgroundColor: color,
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {icon}
        </Box>
        <Box>
          <Typography variant="body2" color="text.secondary">{title}</Typography>
          <Typography variant="h5" fontWeight={700}>{value}</Typography>
          <Typography variant="caption" color="text.secondary">{subtitle}</Typography>
        </Box>
      </Stack>
    </CardContent>
  </Card>
);

const VendorPerformancePage: React.FC = () => {
  const [days, setDays] = useState(90);
  const [projectId, setProjectId] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [projects, setProjects] = useState<Array<{ id: number; project_name: string }>>([]);
  const [data, setData] = useState<VendorPerformancePayload>({
    overall: {
      total_rfps_sent: 0,
      total_responses: 0,
      avg_response_rate: 0,
      avg_response_time_days: 0,
    },
    vendors: [],
    by_trade: [],
  });

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [performanceRes, projectsRes] = await Promise.all([
        apiService.get('/vendors/performance', { params: { days, project_id: projectId === 'all' ? undefined : Number(projectId) } }),
        apiService.getProjects(undefined, { limit: 250 }),
      ]);

      const perfPayload = performanceRes?.data ?? performanceRes;
      const projectsPayload = projectsRes?.data ?? projectsRes;

      setData((perfPayload?.data || perfPayload) as VendorPerformancePayload);
      setProjects(
        (Array.isArray(projectsPayload) ? projectsPayload : Array.isArray(projectsPayload?.data) ? projectsPayload.data : []).map((project: any) => ({
          id: Number(project.id),
          project_name: project.project_name || `Project #${project.id}`,
        }))
      );
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load vendor performance dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [days, projectId]);

  const topVendors = useMemo(() => [...(data.vendors || [])].sort((a, b) => reliabilityScore(b) - reliabilityScore(a)).slice(0, 3), [data.vendors]);

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>Vendor Performance Dashboard</Typography>
          <Typography variant="body2" color="text.secondary">
            Track vendor response rates, quote win rates, and reliability across recent RFP activity.
          </Typography>
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
          <TextField
            select
            size="small"
            label="Window"
            value={String(days)}
            onChange={(e) => setDays(Number(e.target.value))}
            sx={{ minWidth: 140 }}
          >
            {dayOptions.map((option) => (
              <MenuItem key={option} value={String(option)}>{option} days</MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Project"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            sx={{ minWidth: 240 }}
          >
            <MenuItem value="all">All Projects</MenuItem>
            {projects.map((project) => (
              <MenuItem key={project.id} value={String(project.id)}>{project.project_name}</MenuItem>
            ))}
          </TextField>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
            Refresh
          </Button>
        </Stack>
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 10 }}>
          <CircularProgress />
        </Box>
      ) : (
        <Stack spacing={3}>
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="RFPs Sent"
                value={String(data.overall.total_rfps_sent || 0)}
                subtitle={`Last ${days} days`}
                icon={<QueryStatsIcon />}
                color="#1D4ED8"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Responses"
                value={String(data.overall.total_responses || 0)}
                subtitle="Tracked submissions"
                icon={<MarkEmailReadIcon />}
                color="#047857"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Avg Response Rate"
                value={formatPercent(data.overall.avg_response_rate)}
                subtitle="Across invited vendors"
                icon={<EmojiEventsIcon />}
                color="#B45309"
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <StatCard
                title="Avg Response Time"
                value={formatDays(data.overall.avg_response_time_days)}
                subtitle="Time to respond"
                icon={<SpeedIcon />}
                color="#7C3AED"
              />
            </Grid>
          </Grid>

          <Grid container spacing={3}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Paper sx={{ p: 2.5, height: '100%' }}>
                <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                  <Box>
                    <Typography variant="h6" fontWeight={700}>Vendor Scorecard</Typography>
                    <Typography variant="body2" color="text.secondary">
                      Win rate is based on lowest submitted quote total within each RFP.
                    </Typography>
                  </Box>
                  <Chip label={`${data.vendors.length} vendors`} size="small" />
                </Stack>
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell><strong>Vendor</strong></TableCell>
                        <TableCell><strong>Trade</strong></TableCell>
                        <TableCell align="right"><strong>RFPs</strong></TableCell>
                        <TableCell align="right"><strong>Response Rate</strong></TableCell>
                        <TableCell align="right"><strong>Avg Time</strong></TableCell>
                        <TableCell align="right"><strong>Win Rate</strong></TableCell>
                        <TableCell align="right"><strong>Reliability</strong></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {data.vendors.map((vendor) => {
                        const score = reliabilityScore(vendor);
                        return (
                          <TableRow key={`${vendor.vendor_company_id || vendor.contact_id || vendor.company_name}`} hover>
                            <TableCell>
                              <Typography variant="body2" fontWeight={700}>{vendor.company_name}</Typography>
                              <Typography variant="caption" color="text.secondary">
                                Last response: {formatDateTime(vendor.last_response_at)}
                              </Typography>
                            </TableCell>
                            <TableCell>{vendor.trade_name || 'General'}</TableCell>
                            <TableCell align="right">{vendor.total_rfps}</TableCell>
                            <TableCell align="right">{formatPercent(vendor.response_rate)}</TableCell>
                            <TableCell align="right">{formatDays(vendor.avg_response_time_days)}</TableCell>
                            <TableCell align="right">{formatPercent(vendor.win_rate)}</TableCell>
                            <TableCell align="right">
                              <Chip size="small" color={reliabilityColor(score)} label={`${score.toFixed(0)}`} />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                      {data.vendors.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#6B7280' }}>
                            No vendor performance data for the selected filters.
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Stack spacing={2.5}>
                <Paper sx={{ p: 2.5 }}>
                  <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>Top Reliable Vendors</Typography>
                  <Stack spacing={2}>
                    {topVendors.map((vendor) => {
                      const score = reliabilityScore(vendor);
                      return (
                        <Box key={`top-${vendor.vendor_company_id || vendor.contact_id || vendor.company_name}`}>
                          <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.75 }}>
                            <Box>
                              <Typography variant="body2" fontWeight={700}>{vendor.company_name}</Typography>
                              <Typography variant="caption" color="text.secondary">
                                {vendor.trade_name || 'General'} • {formatPercent(vendor.response_rate)} response rate
                              </Typography>
                            </Box>
                            <Chip size="small" color={reliabilityColor(score)} label={`${score.toFixed(0)}`} />
                          </Stack>
                          <LinearProgress
                            variant="determinate"
                            value={score}
                            color={reliabilityColor(score)}
                            sx={{ height: 10, borderRadius: 999 }}
                          />
                        </Box>
                      );
                    })}
                    {topVendors.length === 0 ? <Alert severity="info">No vendors ranked yet.</Alert> : null}
                  </Stack>
                </Paper>

                <Paper sx={{ p: 2.5 }}>
                  <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>Performance by Trade</Typography>
                  <Stack spacing={1.5}>
                    {data.by_trade.map((trade) => (
                      <Box key={trade.trade_name} sx={{ border: '1px solid #E5E7EB', borderRadius: 2, p: 1.5 }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Box>
                            <Typography variant="body2" fontWeight={700}>{trade.trade_name}</Typography>
                            <Typography variant="caption" color="text.secondary">
                              {trade.vendor_count} vendors • {trade.responses}/{trade.total_rfps} responses
                            </Typography>
                          </Box>
                          <Chip size="small" label={formatPercent(trade.response_rate)} />
                        </Stack>
                        <Stack direction="row" spacing={1.5} sx={{ mt: 1 }}>
                          <Typography variant="caption" color="text.secondary">Avg time: {formatDays(trade.avg_response_time_days)}</Typography>
                          <Typography variant="caption" color="text.secondary">Win rate: {formatPercent(trade.win_rate)}</Typography>
                        </Stack>
                      </Box>
                    ))}
                    {data.by_trade.length === 0 ? <Alert severity="info">No trade breakdown available.</Alert> : null}
                  </Stack>
                </Paper>
              </Stack>
            </Grid>
          </Grid>
        </Stack>
      )}
    </Box>
  );
};

export default VendorPerformancePage;
