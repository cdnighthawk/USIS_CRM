import React, { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Box,
  Card,
  Grid,
  Typography,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
  CircularProgress,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Stack,
  Link,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Edit as EditIcon,
  FileDownload as FileDownloadIcon,
  AssignmentInd as AssignmentIcon,
  PhotoCamera as PhotoCameraIcon,
  Timer as TimerIcon,
  AttachMoney as AttachMoneyIcon,
  RequestQuote as RequestQuoteIcon,
} from '@mui/icons-material';
import { useProjects } from '../hooks/useProjects';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

const ActiveProjects: React.FC = () => {
  const { user } = useAuth();
  const { projects, loading, error } = useProjects(100);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  // Filter to only active projects
  const activeProjects = useMemo(() => {
    return projects.filter(p => {
      const status = (p.submission_state || p.status || '').toLowerCase();
      return status.includes('won') || status.includes('active');
    });
  }, [projects]);

  // Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [tradeFilter, setTradeFilter] = useState('all');
  const [clientFilter, setClientFilter] = useState('all');
  const [sortBy, setSortBy] = useState('name');

  if (!hasTabAccess(user, 'projects')) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Access Denied</Typography>
      </Box>
    );
  }

  // Get unique trades and clients
  const uniqueTrades = useMemo(() => {
    const trades = new Set(activeProjects.map(p => (p as any).trade || (p as any).market_sector || '').filter(Boolean));
    return Array.from(trades).sort();
  }, [activeProjects]);

  const uniqueClients = useMemo(() => {
    const clients = new Set(activeProjects.map(p => p.client_company_name || p.client_name || '').filter(Boolean));
    return Array.from(clients).sort();
  }, [activeProjects]);

  // Calculate days remaining
  const getDaysRemaining = (dueDate: string): number => {
    if (!dueDate) return 0;
    const today = new Date();
    const due = new Date(dueDate);
    const diffTime = due.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  // Get days remaining color
  const getDaysRemainingColor = (daysRemaining: number): 'success' | 'warning' | 'error' | 'default' => {
    if (daysRemaining > 30) return 'success';
    if (daysRemaining > 7) return 'warning';
    if (daysRemaining >= 0) return 'error';
    return 'error'; // overdue
  };

  // Filter and sort projects
  const filteredProjects = useMemo(() => {
    let filtered = [...activeProjects];

    // Search filter
    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(p =>
        p.project_name.toLowerCase().includes(term) ||
        (p.client_company_name || p.client_name || '').toLowerCase().includes(term)
      );
    }

    // Trade filter
    if (tradeFilter !== 'all') {
      filtered = filtered.filter(p => {
        const trade = (p as any).trade || (p as any).market_sector || '';
        return trade === tradeFilter;
      });
    }

    // Client filter
    if (clientFilter !== 'all') {
      filtered = filtered.filter(p => {
        const client = p.client_company_name || p.client_name || '';
        return client === clientFilter;
      });
    }

    // Sorting
    if (sortBy === 'name') {
      filtered.sort((a, b) => a.project_name.localeCompare(b.project_name));
    } else if (sortBy === 'duedate') {
      filtered.sort((a, b) => new Date(b.due_date || 0).getTime() - new Date(a.due_date || 0).getTime());
    } else if (sortBy === 'value') {
      filtered.sort((a, b) => (b.estimated_value || 0) - (a.estimated_value || 0));
    }

    return filtered;
  }, [activeProjects, searchTerm, tradeFilter, clientFilter, sortBy]);

  // Calculate summary statistics
  const totalBudget = useMemo(
    () => activeProjects.reduce((sum, p) => sum + (p.estimated_value || 0), 0),
    [activeProjects],
  );

  const formatCurrency = (v: number) =>
    v >= 1_000_000
      ? `$${(v / 1_000_000).toFixed(1)}M`
      : `$${(v / 1_000).toFixed(0)}K`;

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography color="error">Error loading projects: {error}</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, gap: 2, flexDirection: { xs: 'column', md: 'row' } }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            Active Projects
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Manage {activeProjects.length} active construction projects
          </Typography>
        </Box>
        <Button
          component={RouterLink}
          to="/rfps"
          variant="outlined"
          startIcon={<RequestQuoteIcon />}
        >
          Go to RFPs
        </Button>
      </Box>

      {/* Summary Cards */}
      <Box sx={{ display: 'flex', gap: 2, mb: 4, flexWrap: 'wrap' }}>
        <Paper variant="outlined" sx={{ flex: '1 1 180px', p: 2.5, borderLeft: '4px solid', borderColor: 'primary.main', borderRadius: 2 }}>
          <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>Active Projects</Typography>
          <Typography variant="h4" fontWeight={700} sx={{ color: 'primary.main', my: 0.5 }}>{activeProjects.length}</Typography>
          <Typography variant="caption" color="text.secondary">Currently under management</Typography>
        </Paper>
        <Paper variant="outlined" sx={{ flex: '1 1 180px', p: 2.5, borderLeft: '4px solid', borderColor: 'primary.main', borderRadius: 2 }}>
          <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>Total Budget</Typography>
          <Typography variant="h4" fontWeight={700} sx={{ color: 'primary.main', my: 0.5 }}>{formatCurrency(totalBudget)}</Typography>
          <Typography variant="caption" color="text.secondary">Combined project value</Typography>
        </Paper>
      </Box>

      {/* Filters */}
      <Paper variant="outlined" sx={{ p: 2.5, mb: 4, borderRadius: 2 }}>
        <Typography variant="subtitle2" fontWeight={700} sx={{ mb: 2, color: 'primary.main' }}>
          Filter & Search
        </Typography>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by project or client..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              variant="outlined"
            />
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Trade</InputLabel>
              <Select value={tradeFilter} label="Trade" onChange={(e) => setTradeFilter(e.target.value)}>
                <MenuItem value="all">All Trades</MenuItem>
                {uniqueTrades.map((trade) => (
                  <MenuItem key={trade} value={trade}>{trade}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Client</InputLabel>
              <Select value={clientFilter} label="Client" onChange={(e) => setClientFilter(e.target.value)}>
                <MenuItem value="all">All Clients</MenuItem>
                {uniqueClients.map((client) => (
                  <MenuItem key={client} value={client}>{client}</MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 2.5 }}>
            <FormControl fullWidth size="small">
              <InputLabel>Sort By</InputLabel>
              <Select value={sortBy} label="Sort By" onChange={(e) => setSortBy(e.target.value)}>
                <MenuItem value="name">Project Name</MenuItem>
                <MenuItem value="duedate">Due Date</MenuItem>
                <MenuItem value="value">Budget</MenuItem>
              </Select>
            </FormControl>
          </Grid>

          <Grid size={{ xs: 12, sm: 6, md: 1.5 }}>
            <Button
              fullWidth
              variant="outlined"
              onClick={() => {
                setSearchTerm('');
                setTradeFilter('all');
                setClientFilter('all');
                setSortBy('name');
              }}
              color="primary"
            >
              Reset
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Mobile Card View */}
      {isMobile ? (
        <Stack spacing={2}>
          {filteredProjects.map((project) => {
            const daysRemaining = getDaysRemaining(project.due_date);
            const daysColor = getDaysRemainingColor(daysRemaining);
            
            return (
              <Card key={project.id} sx={{ p: 2 }}>
                <Box sx={{ mb: 2 }}>
                  <Link component={RouterLink} to={`/project/${project.id}?from=active-projects`} underline="hover">
                    <Typography variant="h6" fontWeight="bold" sx={{ mb: 1, color: '#1976d2' }}>
                      {project.project_name}
                    </Typography>
                  </Link>
                  <Chip
                    label={project.client_company_name || project.client_name || 'N/A'}
                    size="small"
                    variant="outlined"
                    sx={{ mb: 1, mr: 1 }}
                  />
                  <Chip
                    label={(project as any).trade || (project as any).market_sector || 'N/A'}
                    size="small"
                    sx={{ backgroundColor: 'rgba(25,25,112,0.1)', mb: 1 }}
                  />
                </Box>

                <Box sx={{ mb: 2, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 1 }}>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Budget</Typography>
                    <Typography variant="body2" fontWeight="600">
                      ${(project.estimated_value || 0).toLocaleString()}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Days Remaining</Typography>
                    <Chip
                      label={daysRemaining > 0 ? `${daysRemaining} days` : 'Overdue'}
                      size="small"
                      color={daysColor}
                      sx={{ mt: 0.5 }}
                    />
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Location</Typography>
                    <Typography variant="body2">
                      {project.location_city}, {project.location_state}
                    </Typography>
                  </Box>
                  <Box>
                    <Typography variant="caption" color="text.secondary">Due Date</Typography>
                    <Typography variant="body2">
                      {new Date(project.due_date || '').toLocaleDateString()}
                    </Typography>
                  </Box>
                </Box>

                <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                  <Button size="small" startIcon={<EditIcon />} variant="outlined">Report</Button>
                  <Button size="small" startIcon={<FileDownloadIcon />} variant="outlined">Plans</Button>
                  <Button size="small" startIcon={<PhotoCameraIcon />} variant="outlined">Photos</Button>
                </Stack>
              </Card>
            );
          })}
        </Stack>
      ) : (
        /* Desktop Table View */
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell sx={{ fontWeight: 'bold' }}>Project Name</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Client</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Trade</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Location</TableCell>
                <TableCell align="right" sx={{ fontWeight: 'bold' }}>Budget</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Due Date</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }}>Days Remaining</TableCell>
                <TableCell sx={{ fontWeight: 'bold' }} align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredProjects.map((project) => {
                const daysRemaining = getDaysRemaining(project.due_date);
                const daysColor = getDaysRemainingColor(daysRemaining);

                return (
                  <TableRow key={project.id} hover sx={{ '&:hover': { backgroundColor: '#f9f9f9' } }}>
                    <TableCell>
                      <Link component={RouterLink} to={`/project/${project.id}?from=active-projects`} underline="hover">
                        <Typography variant="body2" fontWeight="600">
                          {project.project_name}
                        </Typography>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {project.client_company_name || project.client_name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {(project as any).trade || (project as any).market_sector || 'N/A'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {project.location_city}, {project.location_state}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Typography variant="body2" fontWeight="600">
                        ${(project.estimated_value || 0).toLocaleString()}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {new Date(project.due_date || '').toLocaleDateString()}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={daysRemaining > 0 ? `${daysRemaining} days` : 'Overdue'}
                        size="small"
                        color={daysColor}
                      />
                    </TableCell>
                    <TableCell align="center">
                      <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'center' }}>
                        <Button
                          size="small"
                          startIcon={<EditIcon />}
                          variant="text"
                          sx={{ minWidth: 'auto', p: '4px 8px' }}
                          title="Daily Report"
                        >
                          Report
                        </Button>
                        <Button
                          size="small"
                          startIcon={<PhotoCameraIcon />}
                          variant="text"
                          sx={{ minWidth: 'auto', p: '4px 8px' }}
                          title="Upload Photos"
                        >
                          Photos
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {filteredProjects.length === 0 && (
        <Box sx={{ textAlign: 'center', py: 4 }}>
          <Typography color="text.secondary">No active projects match your filters</Typography>
        </Box>
      )}
    </Box>
  );
};

export default ActiveProjects;

