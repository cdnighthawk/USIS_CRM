import React, { useMemo, useState, useEffect } from 'react';
import {
  Box,
  Grid,
  Card,
  CardContent,
  Typography,
  Button,
  Paper,
  List,
  ListItem,
  Chip,
  LinearProgress,
  CircularProgress,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Checkbox,
  FormControlLabel,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from '@mui/material';
import {
  TrendingUp as TrendingUpIcon,
  Assignment as AssignmentIcon,
  People as PeopleIcon,
  AttachMoney as AttachMoneyIcon,
  Construction as ConstructionIcon,
  FilterList as FilterListIcon,
  RestartAlt as RestartAltIcon,
  Tune as TuneIcon,
  PieChart as PieChartIcon,
  CalendarToday as CalendarTodayIcon,
  CheckCircleOutline as CheckCircleOutlineIcon,
  Assessment as AssessmentIcon,
  OpenInNew as OpenInNewIcon,
  MoreVert as MoreVertIcon,
} from '@mui/icons-material';
import IconButton from '@mui/material/IconButton';
import { useAuth } from '../hooks/useAuth';
import { useProjects } from '../hooks/useProjects';
import apiService from '../services/api';
import ActivityFeedWidget from './ActivityFeedWidget';
import ReportCard from './reports/ReportCard';
import { useNavigate } from 'react-router-dom';
import { leadsApi, changeOrdersApi, qualityApi, reportsApi, scheduleApi } from '../services/api';
import { aiReviewBus } from '../events/aiReviewBus';
import {
  attachmentToPossibleImage,
  leadReviewContext,
  severityChipColor,
  severityLabel,
  statusChipColor,
  statusLabel,
  winProbabilityColor,
  formatDate,
} from '../pages/LeadBidManagement/leadUtils';

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: React.ReactNode;
  color: string;
  trend?: string;
}

const MetricCard: React.FC<MetricCardProps> = ({ title, value, icon, color, trend }) => (
  <Card sx={{ height: '100%' }}>
    <CardContent sx={{ p: 2.5 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 1.5 }}>
        <Typography variant="body2" color="text.secondary" fontWeight={500}>
          {title}
        </Typography>
        <Box sx={{ color, opacity: 0.85 }}>
          {icon}
        </Box>
      </Box>
      <Typography variant="h4" fontWeight={700} sx={{ color: 'text.primary', lineHeight: 1 }}>
        {value}
      </Typography>
      {trend && (
        <Typography variant="caption" color="text.disabled" sx={{ mt: 0.5, display: 'block' }}>
          {trend}
        </Typography>
      )}
    </CardContent>
  </Card>
);

interface DashboardBlock {
  id: string;
  name: string;
  enabled: boolean;
  position: number;
  description?: string;
}

const DEFAULT_BLOCKS: DashboardBlock[] = [
  { id: 'metrics', name: 'Key Metrics', enabled: true, position: 0, description: '4 essential KPI cards' },
  { id: 'due7days', name: 'Estimates Due (Next 7 Days)', enabled: true, position: 1, description: 'Bids with a due date in the next 7 days' },
  { id: 'submitted7days', name: 'Estimates Submitted (Last 7 Days)', enabled: true, position: 2, description: 'Bids submitted in the last 7 days' },
  { id: 'filters', name: 'Project Filters', enabled: true, position: 3, description: 'Search & filter options' },
  { id: 'projects', name: 'Projects List', enabled: true, position: 4, description: 'Detailed project table' },
  { id: 'activity', name: 'Recent Activity', enabled: true, position: 5, description: 'Live feed of system changes' },
  { id: 'recentleads', name: 'Recent Leads', enabled: true, position: 6, description: 'Latest bid opportunities' },
  { id: 'pendingcos', name: 'Pending Change Orders', enabled: true, position: 7, description: 'AI-flagged COs awaiting review' },
  { id: 'punchitems', name: 'Open Punch Items', enabled: true, position: 8, description: 'Field punch items needing attention' },
  { id: 'scheduleoverview', name: 'Schedule Overview', enabled: true, position: 9, description: 'Upcoming tasks and delay risk' },
  { id: 'reportsummary', name: 'Reports Summary', enabled: true, position: 10, description: 'High-level actionable intelligence snapshot' },
  { id: 'summary', name: 'Summary Statistics', enabled: false, position: 11, description: 'Additional stats & totals' },
  { id: 'bysector', name: 'Projects by Sector', enabled: false, position: 12, description: 'Breakdown by sector' },
  { id: 'quickactions', name: 'Quick Actions', enabled: false, position: 13, description: 'Shortcut buttons' },
];

const mergeBlocksWithDefaults = (savedBlocks: DashboardBlock[] | null | undefined): DashboardBlock[] => {
  if (!savedBlocks?.length) {
    return DEFAULT_BLOCKS;
  }

  const savedById = new Map(savedBlocks.map((block) => [block.id, block]));

  return DEFAULT_BLOCKS.map((block) => ({
    ...block,
    ...(savedById.get(block.id) || {}),
  }));
};

const DashboardHome: React.FC = () => {
  const { user } = useAuth();
  const { projects, loading, error } = useProjects(100);
  const navigate = useNavigate();

  const now = new Date();
  const [dashboardWidgets, setDashboardWidgets] = useState<{
    dueIn7Days: any[];
    dueIn7DaysCount: number;
    submittedLast7Days: any[];
    submittedLast7DaysCount: number;
  }>({
    dueIn7Days: [],
    dueIn7DaysCount: 0,
    submittedLast7Days: [],
    submittedLast7DaysCount: 0,
  });
  const [widgetsLoading, setWidgetsLoading] = useState(true);

  const [dashboardSummary, setDashboardSummary] = useState({
    leadsCount: 0,
    estimatesCount: 0,
    submittedJobsCount: 0,
    activeContractsCount: 0,
    activeContractsValue: 0,
  });
  const [recentLeads, setRecentLeads] = useState<any[]>([]);
  const [pendingChangeOrders, setPendingChangeOrders] = useState<any[]>([]);
  const [pendingChangeOrdersLoading, setPendingChangeOrdersLoading] = useState(true);
  const [openPunchItems, setOpenPunchItems] = useState<any[]>([]);
  const [openPunchItemsLoading, setOpenPunchItemsLoading] = useState(true);
  const [scheduleOverview, setScheduleOverview] = useState<any | null>(null);
  const [reportsSummary, setReportsSummary] = useState<any | null>(null);

  const estimatesDueIn7Days = dashboardWidgets.dueIn7Days;
  const estimatesSubmittedLast7Days = dashboardWidgets.submittedLast7Days;
  const upcomingTasks = Array.isArray(scheduleOverview?.upcoming_tasks) ? scheduleOverview.upcoming_tasks : [];

  const loadDashboard = async () => {
    try {
      const [summaryResponse, widgetsResponse, leadsResponse, reportsResponse, scheduleResponse] = await Promise.all([
        apiService.getProjectDashboardSummary(),
        apiService.getProjectDashboardWidgets(25),
        leadsApi.list({ limit: 5, offset: 0 }),
        reportsApi.getOverview(),
        scheduleApi.getOverview(),
      ]);
      const summary = (summaryResponse as any)?.data || {};
      const widgets = (widgetsResponse as any)?.data || {};

      setDashboardSummary({
        leadsCount: Number(summary.leadsCount || 0),
        estimatesCount: Number(summary.estimatesCount || 0),
        submittedJobsCount: Number(summary.submittedJobsCount || 0),
        activeContractsCount: Number(summary.activeContractsCount || 0),
        activeContractsValue: Number(summary.activeContractsValue || 0),
      });

      setDashboardWidgets({
        dueIn7Days: Array.isArray(widgets.dueIn7Days) ? widgets.dueIn7Days : [],
        dueIn7DaysCount: Number(widgets.dueIn7DaysCount || 0),
        submittedLast7Days: Array.isArray(widgets.submittedLast7Days) ? widgets.submittedLast7Days : [],
        submittedLast7DaysCount: Number(widgets.submittedLast7DaysCount || 0),
      });

      const leadsPayload = (leadsResponse as any)?.data || {};
      const leadRows = Array.isArray(leadsPayload?.data) ? leadsPayload.data : [];
      setRecentLeads(leadRows);

      const reportsPayload = (reportsResponse as any)?.data?.data || (reportsResponse as any)?.data || null;
      setReportsSummary(reportsPayload);

      const schedulePayload = (scheduleResponse as any)?.data?.data || (scheduleResponse as any)?.data || null;
      setScheduleOverview(schedulePayload);
    } catch (summaryError) {
      console.error('Error fetching dashboard summary:', summaryError);
    } finally {
      setWidgetsLoading(false);
    }
  };

  const normalizeStatus = (value?: string) =>
    (value || '').trim().toUpperCase().replace(/[\s-]+/g, '_');

  const isActiveContract = (project: any) => {
    const outcome = normalizeStatus(project?.outcome_state);
    const submission = normalizeStatus(project?.submission_state);
    const fallback = normalizeStatus(project?.project_status || project?.status);
    return outcome === 'WON' || submission === 'WON' || fallback === 'WON';
  };

  useEffect(() => {
    void loadDashboard();
  }, []);

  useEffect(() => {
    const loadPendingChangeOrders = async () => {
      if (!projects.length) {
        setPendingChangeOrders([]);
        setPendingChangeOrdersLoading(false);
        return;
      }

      setPendingChangeOrdersLoading(true);
      try {
        const sampleProjects = projects.slice(0, 5);
        const responses = await Promise.all(sampleProjects.map((project) => changeOrdersApi.listByProject(project.id)));
        const rows = responses.flatMap((response, index) => {
          const payload = (response as any)?.data ?? response;
          const items = Array.isArray(payload?.data) ? payload.data : [];
          return items.map((item: any) => ({ ...item, projectName: sampleProjects[index]?.project_name || sampleProjects[index]?.name || `Project #${sampleProjects[index]?.id}` }));
        });
        setPendingChangeOrders(rows.filter((row: any) => String(row.status || '').toLowerCase() !== 'approved'));
      } catch {
        setPendingChangeOrders([]);
      } finally {
        setPendingChangeOrdersLoading(false);
      }
    };

    void loadPendingChangeOrders();
  }, [projects]);

  useEffect(() => {
    const loadOpenPunchItems = async () => {
      if (!projects.length) {
        setOpenPunchItems([]);
        setOpenPunchItemsLoading(false);
        return;
      }

      setOpenPunchItemsLoading(true);
      try {
        const sampleProjects = projects.slice(0, 5);
        const responses = await Promise.all(sampleProjects.map((project) => qualityApi.listProjectPunchItems(project.id)));
        const rows = responses.flatMap((response, index) => {
          const payload = (response as any)?.data ?? response;
          const items = Array.isArray(payload?.data?.items) ? payload.data.items : Array.isArray(payload?.data) ? payload.data : [];
          return items
            .filter((item: any) => String(item.status || '').toUpperCase() === 'OPEN')
            .map((item: any) => ({
              ...item,
              projectName: sampleProjects[index]?.project_name || sampleProjects[index]?.name || `Project #${sampleProjects[index]?.id}`,
            }));
        });
        rows.sort((a: any, b: any) => {
          const aDue = new Date(a.due_date || a.dueDate || 0).getTime();
          const bDue = new Date(b.due_date || b.dueDate || 0).getTime();
          return aDue - bDue;
        });
        setOpenPunchItems(rows);
      } catch {
        setOpenPunchItems([]);
      } finally {
        setOpenPunchItemsLoading(false);
      }
    };

    void loadOpenPunchItems();
  }, [projects]);

  // Block customization state
  const [blocks, setBlocks] = useState<DashboardBlock[]>(() => {
    const saved = localStorage.getItem('dashboardBlocks');
    return mergeBlocksWithDefaults(saved ? JSON.parse(saved) : null);
  });
  const [showBlockCustomizer, setShowBlockCustomizer] = useState(false);

  useEffect(() => {
    localStorage.setItem('dashboardBlocks', JSON.stringify(blocks));
  }, [blocks]);

  // Filter state
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sectorFilter, setSectorFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('recent');

  // Filter projects based on criteria
  const filteredProjects = useMemo(() => {
    let filtered = [...projects];

    if (statusFilter !== 'all') {
      filtered = filtered.filter(p => {
        const status = (p.submission_state || p.status || '').toLowerCase();
        return status.includes(statusFilter.toLowerCase());
      });
    }

    if (sectorFilter !== 'all') {
      filtered = filtered.filter(p => {
        return (p as any).market_sector?.toLowerCase().includes(sectorFilter.toLowerCase()) ||
               (p as any).trade?.toLowerCase().includes(sectorFilter.toLowerCase());
      });
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(p =>
        p.project_name.toLowerCase().includes(term) ||
        (p.client_company_name || p.client_name || '').toLowerCase().includes(term)
      );
    }

    if (sortBy === 'value-high') {
      filtered.sort((a, b) => (b.estimated_value || 0) - (a.estimated_value || 0));
    } else if (sortBy === 'value-low') {
      filtered.sort((a, b) => (a.estimated_value || 0) - (b.estimated_value || 0));
    } else if (sortBy === 'name') {
      filtered.sort((a, b) => a.project_name.localeCompare(b.project_name));
    } else if (sortBy === 'recent') {
      filtered.sort((a, b) => new Date(b.updated_at || 0).getTime() - new Date(a.updated_at || 0).getTime());
    }

    return filtered;
  }, [projects, statusFilter, sectorFilter, searchTerm, sortBy]);

  const uniqueStatuses = useMemo(() => {
    const statuses = new Set(projects.map(p => p.submission_state || p.status || '').filter(Boolean));
    return Array.from(statuses).sort();
  }, [projects]);

  const uniqueSectors = useMemo(() => {
    const sectors = new Set(
      projects.map(p => (p as any).market_sector || (p as any).trade || '').filter(Boolean)
    );
    return Array.from(sectors).sort();
  }, [projects]);

  const metrics = useMemo(() => {
    return [
      {
        title: 'Projects in Leads',
        value: dashboardSummary.leadsCount,
        icon: <ConstructionIcon fontSize="small" />,
        color: '#f59e0b',
        trend: 'lead opportunities',
      },
      {
        title: 'Submitted Jobs',
        value: dashboardSummary.submittedJobsCount,
        icon: <AssignmentIcon fontSize="small" />,
        color: '#191970',
        trend: 'projects with SUBMITTED status',
      },
      {
        title: 'Active Contracts',
        value: dashboardSummary.activeContractsCount,
        icon: <PeopleIcon fontSize="small" />,
        color: '#10b981',
        trend: 'awarded projects',
      },
      {
        title: 'Active Contract Value',
        value: `$${(dashboardSummary.activeContractsValue / 1000000).toFixed(1)}M`,
        icon: <AttachMoneyIcon fontSize="small" />,
        color: '#6366f1',
        trend: 'total active value',
      },
    ];
  }, [dashboardSummary]);

  const recentLeadRiskSummary = useMemo(() => {
    const dueSoon = recentLeads.filter((lead) => {
      if (!lead?.dueDate) return false;
      const due = new Date(lead.dueDate).getTime();
      return Number.isFinite(due) && due >= now.getTime() && due <= now.getTime() + 7 * 24 * 60 * 60 * 1000;
    });
    const critical = dueSoon.filter((lead) => String(lead.aiSeverity || '').toLowerCase() === 'critical').length;
    const major = dueSoon.filter((lead) => String(lead.aiSeverity || '').toLowerCase() === 'major').length;
    return { dueSoon: dueSoon.length, critical, major };
  }, [recentLeads, now]);

  const reviewRecentLead = async (lead: any) => {
    const images = await Promise.all((lead.attachedDrawings || []).map((attachment: any) => attachmentToPossibleImage(attachment)));
    const filtered = images.filter(Boolean) as Array<{ data_url: string; name?: string; mime_type?: string }>;
    if (!filtered.length) return;
    aiReviewBus.emit({
      mode: 'construction_review',
      provider: 'local',
      images: filtered,
      drawingLabel: lead.title || lead.leadNumber || `Lead #${lead.id}`,
      userMessage: leadReviewContext(lead),
      context: leadReviewContext(lead),
      onSave: async () => {
        await leadsApi.runAiReview(lead.id);
        await loadDashboard();
      },
    });
  };

  const summaryStats = useMemo(() => {
    const totalValue = filteredProjects.reduce((sum, p) => sum + (p.estimated_value || 0), 0);
    const avgValue = filteredProjects.length > 0 ? totalValue / filteredProjects.length : 0;
    
    return {
      totalValue,
      avgValue,
      minValue: filteredProjects.length > 0 ? Math.min(...filteredProjects.map(p => p.estimated_value || 0)) : 0,
      maxValue: filteredProjects.length > 0 ? Math.max(...filteredProjects.map(p => p.estimated_value || 0)) : 0,
    };
  }, [filteredProjects]);

  const projectsBySector = useMemo(() => {
    const sectors: { [key: string]: number } = {};
    filteredProjects.forEach(p => {
      const sector = (p as any).market_sector || (p as any).trade || 'Other';
      sectors[sector] = (sectors[sector] || 0) + 1;
    });
    return Object.entries(sectors).sort((a, b) => b[1] - a[1]);
  }, [filteredProjects]);

  const getStatusColor = (status: string) => {
    const normalizedStatus = status?.toLowerCase() || '';
    if (normalizedStatus.includes('active') || normalizedStatus.includes('won')) return 'success';
    if (normalizedStatus.includes('submitted') || normalizedStatus.includes('pending')) return 'warning';
    if (normalizedStatus.includes('estimated')) return 'info';
    return 'default';
  };

  const getDisplayStatus = (project: any) => {
    return project.submission_state || project.project_status || 'Unknown';
  };

  const toggleBlock = (id: string) => {
    setBlocks(blocks.map(b => b.id === id ? { ...b, enabled: !b.enabled } : b));
  };

  const resetBlocks = () => {
    setBlocks(DEFAULT_BLOCKS);
  };

  const enabledBlocks = blocks.filter(b => b.enabled).sort((a, b) => a.position - b.position);

  return (
    <Box>
      {/* Header with Block Customizer Button */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 4 }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            Welcome back, {user?.full_name || 'User'}!
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Here's what's happening with your construction projects.
          </Typography>
        </Box>
        <Button
          startIcon={<TuneIcon />}
          variant="outlined"
          size="small"
          onClick={() => setShowBlockCustomizer(true)}
        >
          Customize
        </Button>
      </Box>

      {/* Block Customizer Dialog */}
      <Dialog open={showBlockCustomizer} onClose={() => setShowBlockCustomizer(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Customize Your Dashboard</DialogTitle>
        <DialogContent>
          <Box sx={{ pt: 2 }}>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
              Choose which blocks appear on your dashboard
            </Typography>
            <Stack spacing={2}>
              {blocks.map((block) => (
                <Paper
                  key={block.id}
                  sx={{
                    p: 2,
                    border: block.enabled ? '1.5px solid' : '1px solid',
                    borderColor: block.enabled ? 'primary.main' : 'divider',
                    bgcolor: block.enabled ? 'primary.50' : 'transparent',
                    cursor: 'pointer',
                    transition: 'all 0.15s',
                    borderRadius: 2,
                    '&:hover': { borderColor: 'primary.main' },
                  }}
                  onClick={() => toggleBlock(block.id)}
                >
                  <FormControlLabel
                    control={
                      <Checkbox
                        checked={block.enabled}
                        onChange={() => toggleBlock(block.id)}
                      />
                    }
                    label={
                      <Box>
                        <Typography variant="subtitle2" fontWeight="600">
                          {block.name}
                        </Typography>
                        {block.description && (
                          <Typography variant="caption" color="text.secondary">
                            {block.description}
                          </Typography>
                        )}
                      </Box>
                    }
                    sx={{ m: 0, width: '100%' }}
                  />
                </Paper>
              ))}
            </Stack>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2, gap: 1 }}>
          <Button variant="outlined" onClick={resetBlocks}>
            Reset to Default
          </Button>
          <Button variant="contained" onClick={() => setShowBlockCustomizer(false)}>
            Done
          </Button>
        </DialogActions>
      </Dialog>

      {/* Dynamic Block Rendering */}
      {enabledBlocks.map((block) => (
        <Box key={block.id} sx={{ mb: 4 }}>
          {block.id === 'metrics' && (
            <Grid container spacing={3}>
              {metrics.map((metric, index) => (
                <Grid size={{ xs: 12, sm: 6, md: 3 }} key={index}>
                  <MetricCard {...metric} />
                </Grid>
              ))}
            </Grid>
          )}

          {block.id === 'due7days' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                <CalendarTodayIcon sx={{ color: '#f59e0b', fontSize: 20 }} />
                <Typography variant="h6" fontWeight={600}>
                  Estimates Due — Next 7 Days
                </Typography>
                <Chip
                  label={dashboardWidgets.dueIn7DaysCount}
                  size="small"
                  sx={{ bgcolor: '#fef3c7', color: '#92400e', fontWeight: 700, ml: 0.5, fontSize: '0.75rem' }}
                />
                <IconButton size="small" sx={{ ml: 'auto', color: 'text.disabled' }}>
                  <MoreVertIcon fontSize="small" />
                </IconButton>
              </Box>
              {widgetsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                  <CircularProgress size={32} />
                </Box>
              ) : estimatesDueIn7Days.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No estimates due in the next 7 days.
                </Typography>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Project</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Client</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Due Date</TableCell>
                        <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Value</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Days Left</TableCell>
                        <TableCell sx={{ borderBottom: '2px solid', borderColor: 'divider' }} />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {estimatesDueIn7Days.map((p) => {
                        const due = new Date(p.due_date!);
                        const msLeft = due.getTime() - now.getTime();
                        const daysLeft = Math.ceil(msLeft / (1000 * 60 * 60 * 24));
                        const urgent = daysLeft <= 2;
                        return (
                          <TableRow key={p.id} hover>
                            <TableCell>
                              <Typography
                                variant="body2"
                                fontWeight={600}
                                sx={{ color: 'primary.main', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                                onClick={() => navigate(`/projects/${p.id}?context=estimates`)}
                              >
                                {p.project_name}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">{p.client_company_name || p.client_name || '—'}</Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">{due.toLocaleDateString()}</Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">${(p.estimated_value || 0).toLocaleString()}</Typography>
                            </TableCell>
                            <TableCell>
                              <Chip
                                label={daysLeft === 0 ? 'Today' : daysLeft === 1 ? '1 day' : `${daysLeft} days`}
                                size="small"
                                sx={{
                                  bgcolor: urgent ? '#fee2e2' : '#fef3c7',
                                  color: urgent ? '#991b1b' : '#92400e',
                                  fontWeight: 600,
                                  fontSize: '0.7rem',
                                }}
                              />
                            </TableCell>
                            <TableCell>
                              <OpenInNewIcon
                                fontSize="small"
                                sx={{ color: '#cbd5e1', cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
                                onClick={() => navigate(`/projects/${p.id}?context=estimates`)}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Paper>
          )}

          {block.id === 'submitted7days' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2 }}>
                <CheckCircleOutlineIcon sx={{ color: '#10b981', fontSize: 20 }} />
                <Typography variant="h6" fontWeight={600}>
                  Estimates Submitted — Last 7 Days
                </Typography>
                <Chip
                  label={dashboardWidgets.submittedLast7DaysCount}
                  size="small"
                  sx={{ bgcolor: '#d1fae5', color: '#065f46', fontWeight: 700, ml: 0.5, fontSize: '0.75rem' }}
                />
                <IconButton size="small" sx={{ ml: 'auto', color: 'text.disabled' }}>
                  <MoreVertIcon fontSize="small" />
                </IconButton>
              </Box>
              {widgetsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                  <CircularProgress size={32} />
                </Box>
              ) : estimatesSubmittedLast7Days.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No estimates submitted in the last 7 days.
                </Typography>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Project</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Client</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Submitted</TableCell>
                        <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Value</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Status</TableCell>
                        <TableCell sx={{ borderBottom: '2px solid', borderColor: 'divider' }} />
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {estimatesSubmittedLast7Days.map((p) => {
                        const submittedAt = new Date((p.proposal_submitted_at || p.submission_date) as string);
                        return (
                          <TableRow key={p.id} hover>
                            <TableCell>
                              <Typography
                                variant="body2"
                                fontWeight={600}
                                sx={{ color: 'primary.main', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                                onClick={() => navigate(`/projects/${p.id}?context=estimates`)}
                              >
                                {p.project_name}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">{p.client_company_name || p.client_name || '—'}</Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">{submittedAt.toLocaleDateString()}</Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">${(p.estimated_value || 0).toLocaleString()}</Typography>
                            </TableCell>
                            <TableCell>
                              <Chip
                                label={p.submission_state || p.status || 'Submitted'}
                                size="small"
                                color="success"
                                variant="outlined"
                                sx={{ fontSize: '0.7rem', fontWeight: 600 }}
                              />
                            </TableCell>
                            <TableCell>
                              <OpenInNewIcon
                                fontSize="small"
                                sx={{ color: '#94a3b8', cursor: 'pointer', '&:hover': { color: 'primary.main' } }}
                                onClick={() => navigate(`/projects/${p.id}?context=estimates`)}
                              />
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Paper>
          )}

          {block.id === 'filters' && (
            <Paper sx={{ p: 3, mb: 2 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <FilterListIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 20 }} />
                <Typography variant="h6" fontWeight={600} sx={{ flex: 1 }}>
                  Filter Projects
                </Typography>
                <IconButton size="small" sx={{ color: 'text.disabled' }}>
                  <MoreVertIcon fontSize="small" />
                </IconButton>
              </Box>

              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Search by name or client..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    variant="outlined"
                  />
                </Grid>

                <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Status</InputLabel>
                    <Select value={statusFilter} label="Status" onChange={(e) => setStatusFilter(e.target.value)}>
                      <MenuItem value="all">All Statuses</MenuItem>
                      {uniqueStatuses.map((status) => (
                        <MenuItem key={status} value={status}>{status}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Sector</InputLabel>
                    <Select value={sectorFilter} label="Sector" onChange={(e) => setSectorFilter(e.target.value)}>
                      <MenuItem value="all">All Sectors</MenuItem>
                      {uniqueSectors.map((sector) => (
                        <MenuItem key={sector} value={sector}>{sector}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>

                <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Sort</InputLabel>
                    <Select value={sortBy} label="Sort" onChange={(e) => setSortBy(e.target.value)}>
                      <MenuItem value="recent">Recent First</MenuItem>
                      <MenuItem value="name">Name (A-Z)</MenuItem>
                      <MenuItem value="value-high">Value (High to Low)</MenuItem>
                      <MenuItem value="value-low">Value (Low to High)</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>

                <Grid size={{ xs: 12, sm: 6, md: 2 }}>
                  <Button
                    fullWidth
                    variant="outlined"
                    color="inherit"
                    startIcon={<RestartAltIcon />}
                    onClick={() => {
                      setStatusFilter('all');
                      setSectorFilter('all');
                      setSearchTerm('');
                      setSortBy('recent');
                    }}
                  >
                    Reset
                  </Button>
                </Grid>
              </Grid>

              <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                {(statusFilter !== 'all' || sectorFilter !== 'all' || searchTerm) && (
                  <>
                    <Chip
                      label={`${filteredProjects.length} projects`}
                      size="small"
                      color="primary"
                      variant="filled"
                    />
                    {statusFilter !== 'all' && <Chip label={`Status: ${statusFilter}`} size="small" variant="outlined" />}
                    {sectorFilter !== 'all' && <Chip label={`Sector: ${sectorFilter}`} size="small" variant="outlined" />}
                    {searchTerm && <Chip label={`Search: ${searchTerm}`} size="small" variant="outlined" />}
                  </>
                )}
              </Box>
            </Paper>
          )}

          {block.id === 'projects' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Projects
                </Typography>
                <IconButton size="small" sx={{ color: 'text.disabled' }}>
                  <MoreVertIcon fontSize="small" />
                </IconButton>
              </Box>
              {loading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
                  <CircularProgress size={40} />
                </Box>
              ) : error ? (
                <Typography color="error">{error}</Typography>
              ) : filteredProjects.length === 0 ? (
                <Typography color="text.secondary">No projects match your filters</Typography>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Project</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Client</TableCell>
                        <TableCell align="right" sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Value</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Status</TableCell>
                        <TableCell sx={{ color: 'text.secondary', fontWeight: 600, fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em', borderBottom: '2px solid', borderColor: 'divider' }}>Location</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {filteredProjects.map((project) => (
                        <TableRow key={project.id} hover>
                          <TableCell>
                            <Typography
                              variant="body2"
                              fontWeight="600"
                              sx={{ color: 'primary.main', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                              onClick={() => {
                                const stage = (project.submission_state || project.status || '').toLowerCase();
                                const ctx = stage.includes('lead') ? 'leads'
                                  : stage.includes('estimat') || stage.includes('submitted') ? 'estimates'
                                  : 'active-projects';
                                navigate(`/projects/${project.id}?context=${ctx}`);
                              }}
                            >
                              {project.project_name}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">{project.client_company_name}</Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Typography variant="body2">${(project.estimated_value || 0).toLocaleString()}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={getDisplayStatus(project)}
                              color={getStatusColor(getDisplayStatus(project)) as any}
                              size="small"
                            />
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">
                              {project.location_city}, {project.location_state}
                            </Typography>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Paper>
          )}

          {block.id === 'activity' && (
            <ActivityFeedWidget limit={6} compact />
          )}

          {block.id === 'recentleads' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Recent Leads
                </Typography>
                <Button size="small" onClick={() => navigate('/leads')}>
                  View all
                </Button>
              </Box>
              <Stack direction="row" spacing={1} flexWrap="wrap" sx={{ mb: 2 }}>
                <Chip label={`${recentLeads.length} recent`} />
                <Chip color={recentLeadRiskSummary.critical > 0 ? 'error' : 'default'} label={`${recentLeadRiskSummary.critical} Critical bids this week`} />
                <Chip color={recentLeadRiskSummary.major > 0 ? 'warning' : 'default'} label={`${recentLeadRiskSummary.major} Major risks`} />
              </Stack>
              {widgetsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                  <CircularProgress size={32} />
                </Box>
              ) : recentLeads.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No recent leads found.
                </Typography>
              ) : (
                <TableContainer>
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Lead</TableCell>
                        <TableCell>GC</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Win %</TableCell>
                        <TableCell>Risk</TableCell>
                        <TableCell align="right">Action</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {recentLeads.map((lead) => (
                        <TableRow key={lead.id} hover>
                          <TableCell>
                            <Typography
                              variant="body2"
                              fontWeight={600}
                              sx={{ color: 'primary.main', cursor: 'pointer', '&:hover': { textDecoration: 'underline' } }}
                              onClick={() => navigate(`/leads/${lead.id}`)}
                            >
                              {lead.lead_number || lead.title || `Lead #${lead.id}`}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              {lead.title || 'Untitled opportunity'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            <Typography variant="body2">{lead.gcCompanyName || lead.gc_company_name || lead.clientName || lead.client_name || '—'}</Typography>
                          </TableCell>
                          <TableCell>
                            <Chip size="small" label={statusLabel(String(lead.bidStatus || lead.bid_status || lead.status || 'INVITED') as any)} color={statusChipColor(String(lead.bidStatus || lead.bid_status || lead.status || 'INVITED') as any)} />
                          </TableCell>
                          <TableCell>
                            <Stack spacing={0.5}>
                              <Typography variant="body2" fontWeight={700}>{Math.round(Number(lead.winProbability || lead.win_probability || 0))}%</Typography>
                              <LinearProgress
                                variant="determinate"
                                value={Number(lead.winProbability || lead.win_probability || 0)}
                                sx={{ height: 6, borderRadius: 999, bgcolor: '#E5E7EB', '& .MuiLinearProgress-bar': { bgcolor: winProbabilityColor(Number(lead.winProbability || lead.win_probability || 0)) } }}
                              />
                            </Stack>
                          </TableCell>
                          <TableCell>
                            <Chip size="small" label={severityLabel(String(lead.aiSeverity || lead.ai_severity || 'none') as any)} color={severityChipColor(String(lead.aiSeverity || lead.ai_severity || 'none') as any)} variant="outlined" />
                            <Typography variant="caption" color="text.secondary" display="block">
                              {lead.dueDate || lead.due_date ? formatDate(lead.dueDate || lead.due_date) : 'No due date'}
                            </Typography>
                          </TableCell>
                          <TableCell align="right">
                            <Button
                              size="small"
                              variant="outlined"
                              sx={{ color: '#7C3AED', borderColor: '#7C3AED', whiteSpace: 'nowrap' }}
                              onClick={() => void reviewRecentLead(lead)}
                              disabled={!Array.isArray(lead.attachedDrawings) || lead.attachedDrawings.length === 0}
                            >
                              Bid Feasibility Review
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Paper>
          )}

          {block.id === 'pendingcos' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Pending Change Orders
                </Typography>
                <Chip label={`${pendingChangeOrders.length} pending`} color={pendingChangeOrders.length > 0 ? 'warning' : 'default'} />
              </Box>
              {pendingChangeOrdersLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                  <CircularProgress size={32} />
                </Box>
              ) : pendingChangeOrders.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No pending change orders found.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {pendingChangeOrders.slice(0, 5).map((co) => (
                    <Card key={co.id} variant="outlined">
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                          <Box>
                            <Typography variant="subtitle2" fontWeight={700}>{co.co_number || co.coNumber || `CO #${co.id}`}</Typography>
                            <Typography variant="body2" color="text.secondary">{co.title || co.description || 'Change order'}</Typography>
                            <Typography variant="caption" color="text.secondary">{co.projectName}</Typography>
                          </Box>
                          <Stack spacing={0.5} alignItems="flex-end">
                            <Chip size="small" label={String(co.status || 'draft').toUpperCase()} color={String(co.status || '').toLowerCase() === 'approved' ? 'success' : 'warning'} />
                            <Chip size="small" label={`Risk: ${String(co.reason?.severity || co.reason?.overall_severity || 'minor')}`} color={String(co.reason?.severity || co.reason?.overall_severity || '').toLowerCase() === 'critical' ? 'error' : 'warning'} variant="outlined" />
                          </Stack>
                        </Stack>
                      </CardContent>
                    </Card>
                  ))}
                </Stack>
              )}
            </Paper>
          )}

          {block.id === 'punchitems' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <ConstructionIcon sx={{ mr: 1, color: '#7C3AED', fontSize: 20 }} />
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Open Punch Items
                </Typography>
                <Chip
                  label={`${openPunchItems.length} open`}
                  color={openPunchItems.length > 0 ? 'warning' : 'default'}
                />
              </Box>
              {openPunchItemsLoading ? (
                <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
                  <CircularProgress size={32} />
                </Box>
              ) : openPunchItems.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No open punch items found.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {openPunchItems.slice(0, 5).map((item) => (
                    <Card key={item.id} variant="outlined">
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="subtitle2" fontWeight={700} noWrap>
                              {item.punch_number || `Punch #${item.id}`} • {item.description || 'Punch item'}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                              {item.projectName}
                              {item.location ? ` • ${item.location}` : ''}
                            </Typography>
                          </Box>
                          <Stack spacing={0.5} alignItems="flex-end">
                            <Chip
                              size="small"
                              label={String(item.severity || 'minor').toUpperCase()}
                              color={String(item.severity || '').toLowerCase() === 'critical' ? 'error' : String(item.severity || '').toLowerCase() === 'major' ? 'warning' : 'info'}
                              variant="outlined"
                            />
                            <Typography variant="caption" color="text.secondary">
                              {item.due_date || item.dueDate ? `Due ${formatDate(item.due_date || item.dueDate)}` : 'No due date'}
                            </Typography>
                          </Stack>
                        </Stack>
                        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 1.5 }}>
                          <Button
                            size="small"
                            variant="outlined"
                            onClick={() => navigate(`/projects/${item.project_id || item.projectId}?tab=14`)}
                          >
                            Open Punch List
                          </Button>
                        </Box>
                      </CardContent>
                    </Card>
                  ))}
                </Stack>
              )}
            </Paper>
          )}

          {block.id === 'scheduleoverview' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <CalendarTodayIcon sx={{ mr: 1, color: '#7C3AED', fontSize: 20 }} />
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Schedule Overview
                </Typography>
                <Stack direction="row" spacing={1}>
                  <Chip
                    size="small"
                    label={`${scheduleOverview?.summary?.upcoming_count || upcomingTasks.length} upcoming`}
                    color={upcomingTasks.length > 0 ? 'primary' : 'default'}
                  />
                  <Chip
                    size="small"
                    label={`${scheduleOverview?.summary?.delayed_project_count || 0} delayed projects`}
                    color={Number(scheduleOverview?.summary?.delayed_project_count || 0) > 0 ? 'warning' : 'default'}
                  />
                </Stack>
              </Box>
              {upcomingTasks.length === 0 ? (
                <Typography color="text.secondary" variant="body2">
                  No upcoming schedule tasks were found.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {upcomingTasks.slice(0, 5).map((task: any) => (
                    <Card key={task.id || `${task.project_id}-${task.title}`} variant="outlined">
                      <CardContent>
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                          <Box sx={{ minWidth: 0 }}>
                            <Typography variant="subtitle2" fontWeight={700} noWrap>
                              {task.project_name || task.projectName || `Project #${task.project_id || task.projectId}`}
                            </Typography>
                            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                              {task.title || 'Schedule task'}
                              {task.description ? ` • ${task.description}` : ''}
                            </Typography>
                          </Box>
                          <Stack spacing={0.5} alignItems="flex-end">
                            <Chip
                              size="small"
                              label={String(task.status || 'planned').toUpperCase()}
                              color={String(task.status || '').toLowerCase() === 'done' ? 'success' : String(task.status || '').toLowerCase() === 'in_progress' ? 'info' : 'default'}
                              variant="outlined"
                            />
                            <Typography variant="caption" color="text.secondary">
                              {task.start_date || task.startDate || task.due_date || task.dueDate ? `Start ${formatDate(task.start_date || task.startDate || task.due_date || task.dueDate)}` : 'No start date'}
                            </Typography>
                          </Stack>
                        </Stack>
                      </CardContent>
                    </Card>
                  ))}
                </Stack>
              )}
            </Paper>
          )}

          {block.id === 'reportsummary' && (
            <Paper sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <AssessmentIcon sx={{ mr: 1, color: '#7C3AED', fontSize: 20 }} />
                <Typography variant="h6" fontWeight="bold" sx={{ flex: 1 }}>
                  Reports Summary
                </Typography>
                <Button size="small" variant="outlined" onClick={() => navigate('/reports')}>
                  Open Reports
                </Button>
              </Box>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}><ReportCard title="Win Rate" value={`${Math.round(reportsSummary?.kpis?.avg_win_probability || 0)}%`} /></Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}><ReportCard title="Open Punch" value={reportsSummary?.kpis?.open_punch_items || 0} /></Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}><ReportCard title="Critical AI" value={reportsSummary?.kpis?.critical_punch_items || 0} /></Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}><ReportCard title="Vendor Response" value={`${Math.round(reportsSummary?.kpis?.vendor_response_rate || 0)}%`} /></Grid>
              </Grid>
            </Paper>
          )}

          {block.id === 'summary' && (
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" fontWeight="bold" gutterBottom>
                Summary Statistics
              </Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Card>
                    <CardContent>
                      <Typography color="text.secondary" variant="body2">Total Value</Typography>
                      <Typography variant="h5" fontWeight="bold">
                        ${(summaryStats.totalValue / 1000000).toFixed(1)}M
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Card>
                    <CardContent>
                      <Typography color="text.secondary" variant="body2">Average Value</Typography>
                      <Typography variant="h5" fontWeight="bold">
                        ${(summaryStats.avgValue / 1000).toFixed(0)}K
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Card>
                    <CardContent>
                      <Typography color="text.secondary" variant="body2">Min Value</Typography>
                      <Typography variant="h5" fontWeight="bold">
                        ${(summaryStats.minValue / 1000).toFixed(0)}K
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Card>
                    <CardContent>
                      <Typography color="text.secondary" variant="body2">Max Value</Typography>
                      <Typography variant="h5" fontWeight="bold">
                        ${(summaryStats.maxValue / 1000).toFixed(0)}K
                      </Typography>
                    </CardContent>
                  </Card>
                </Grid>
              </Grid>
            </Paper>
          )}

          {block.id === 'bysector' && (
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" fontWeight={600} gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <PieChartIcon sx={{ color: 'primary.main', fontSize: 20 }} />
                Projects by Sector
              </Typography>
              <List>
                {projectsBySector.map(([sector, count]) => {
                  const percentage = (count / filteredProjects.length) * 100;
                  return (
                    <ListItem key={sector} sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                        <Typography variant="body2" fontWeight="600">{sector}</Typography>
                        <Typography variant="body2" fontWeight="600">{count} projects ({percentage.toFixed(0)}%)</Typography>
                      </Box>
                      <LinearProgress variant="determinate" value={percentage} sx={{ width: '100%', height: 8 }} />
                    </ListItem>
                  );
                })}
              </List>
            </Paper>
          )}

          {block.id === 'quickactions' && (
            <Paper sx={{ p: 3 }}>
              <Typography variant="h6" fontWeight="bold" gutterBottom>
                Quick Actions
              </Typography>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Button variant="contained" fullWidth startIcon={<AssignmentIcon />}>
                    New Estimate
                  </Button>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Button variant="outlined" fullWidth startIcon={<ConstructionIcon />}>
                    Add Project
                  </Button>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Button variant="outlined" fullWidth startIcon={<TrendingUpIcon />}>
                    View Analytics
                  </Button>
                </Grid>
                <Grid size={{ xs: 12, sm: 6, md: 3 }}>
                  <Button variant="outlined" fullWidth startIcon={<PeopleIcon />}>
                    Team Reports
                  </Button>
                </Grid>
              </Grid>
            </Paper>
          )}
        </Box>
      ))}
    </Box>
  );
};

export default DashboardHome;

