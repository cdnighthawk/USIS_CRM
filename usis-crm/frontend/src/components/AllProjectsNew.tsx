import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
  Alert,
  Snackbar
} from '@mui/material';
import {
  Visibility as ViewIcon,
  Business as BusinessIcon,
  AccessTime as TimeIcon,
  FilterList as FilterListIcon,
  ArrowUpward as ArrowUpwardIcon,
  ArrowDownward as ArrowDownwardIcon,
  Delete as DeleteIcon
} from '@mui/icons-material';

interface Project {
  id: number;
  project_name: string;
  project_number: string;
  client_company_name: string;
  location_city: string;
  location_state: string;
  submission_state: string;
  estimated_value: number;
  assigned_estimator: string;
  created_at: string;
  updated_at: string;
  due_date: string;
  project_status: string;
}

interface AllProjectsProps {
  onProjectClick?: (projectId: string) => void;
}

const AllProjects: React.FC<AllProjectsProps> = ({ onProjectClick }) => {
  const navigate = useNavigate();

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(25);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [clientFilter, setClientFilter] = useState('');
  const [sortBy, setSortBy] = useState('updated_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'warning' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'success'
  });

  // Fetch projects
  useEffect(() => {
    fetchProjects();
  }, [page, rowsPerPage, search, statusFilter, clientFilter, sortBy, sortOrder]);

  const fetchProjects = async () => {
    try {
      setLoading(true);
      const response = await axios.get('/api/projects', {
        params: {
          page,
          limit: rowsPerPage,
          search,
          status: statusFilter,
          client: clientFilter,
          sort: sortBy,
          order: sortOrder
        }
      });

      if (response.data.success) {
        setProjects(response.data.data.projects);
        setTotal(response.data.data.total);
      }
    } catch (error) {
      console.error('Error fetching projects:', error);
      setNotification({
        open: true,
        message: 'Error fetching projects',
        severity: 'error'
      });
    } finally {
      setLoading(false);
    }
  };

  // Helper functions
  const getStatusColor = (status: string) => {
    switch (status?.toUpperCase()) {
      case 'LEAD': return '#2196f3'; // Blue
      case 'ESTIMATE': return '#ff9800'; // Orange
      case 'SUBMITTED': return '#9c27b0'; // Purple
      case 'ACCEPTED': return '#4caf50'; // Green
      case 'ACTIVE': return '#4caf50'; // Green
      case 'DECLINED': return '#f44336'; // Red
      default: return colors.gray;
    }
  };

  const getStatusDisplay = (status: string) => {
    const statusMap: { [key: string]: string } = {
      'LEAD': 'Lead',
      'ESTIMATE': 'Estimate',
      'SUBMITTED': 'Submitted',
      'ACCEPTED': 'Active',
      'ACTIVE': 'Active',
      'DECLINED': 'Declined'
    };
    return statusMap[status] || status;
  };

  // Event handlers
  const handleChangePage = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleSort = (column: string) => {
    if (sortBy === column) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(column);
      setSortOrder('asc');
    }
  };

  const handleViewProject = (project: Project) => {
    if (onProjectClick) {
      onProjectClick(project.id.toString());
    } else {
      navigate(`/project/${project.id}`);
    }
  };

  const handleDeleteProject = async (projectId: number) => {
    if (window.confirm('Are you sure you want to delete this project?')) {
      try {
        await axios.delete(`/api/projects/${projectId}`);
        setNotification({
          open: true,
          message: 'Project deleted successfully',
          severity: 'success'
        });
        fetchProjects();
      } catch (error) {
        console.error('Error deleting project:', error);
        setNotification({
          open: true,
          message: 'Error deleting project',
          severity: 'error'
        });
      }
    }
  };

  const calculateMetrics = () => {
    const totalProjects = projects.length;
    const activeProjects = projects.filter(p => p.submission_state === 'ACTIVE' || p.submission_state === 'ACCEPTED').length;
    const totalValue = projects.reduce((sum, p) => sum + (p.estimated_value || 0), 0);
    const pendingProjects = projects.filter(p => p.submission_state === 'SUBMITTED').length;

    return { totalProjects, activeProjects, totalValue, pendingProjects };
  };

  const metrics = calculateMetrics();

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
          All Projects
        </Typography>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <BusinessIcon sx={{ color: colors.gold, mr: 2 }} />
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    {total}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Total Projects
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <ViewIcon sx={{ color: colors.gold, mr: 2 }} />
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    {metrics.activeProjects}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Active Projects
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <TimeIcon sx={{ color: colors.gold, mr: 2 }} />
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    ${(metrics.totalValue / 1000000).toFixed(1)}M
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Total Value
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <FilterListIcon sx={{ color: colors.gold, mr: 2 }} />
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    {metrics.pendingProjects}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Pending
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Card elevation={2} sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2, fontWeight: 'bold', color: colors.richBlack }}>
            Filters
          </Typography>
          <Grid container spacing={2}>
            <Grid item xs={12} md={4}>
              <TextField
                label="Search Projects"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                fullWidth
                placeholder="Search by name, number, client, location..."
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={statusFilter}
                  label="Status"
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <MenuItem value="">All Statuses</MenuItem>
                  <MenuItem value="LEAD">Lead</MenuItem>
                  <MenuItem value="ESTIMATE">Estimate</MenuItem>
                  <MenuItem value="SUBMITTED">Submitted</MenuItem>
                  <MenuItem value="ACCEPTED">Active</MenuItem>
                  <MenuItem value="DECLINED">Declined</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={4}>
              <TextField
                label="Client Filter"
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                fullWidth
                placeholder="Filter by client name..."
              />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      {/* Projects Table */}
      <Card elevation={2}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2, fontWeight: 'bold', color: colors.richBlack }}>
            Projects ({total} total)
          </Typography>
          
          {loading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
              <CircularProgress />
            </Box>
          ) : (
            <>
              <TableContainer component={Paper} elevation={0}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>
                        <Button
                          onClick={() => handleSort('project_name')}
                          sx={{ fontWeight: 'bold' }}
                        >
                          Project Name
                          {sortBy === 'project_name' && (
                            sortOrder === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <Button
                          onClick={() => handleSort('submission_state')}
                          sx={{ fontWeight: 'bold' }}
                        >
                          Status
                          {sortBy === 'submission_state' && (
                            sortOrder === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell><strong>Location</strong></TableCell>
                      <TableCell>
                        <Button
                          onClick={() => handleSort('client_company_name')}
                          sx={{ fontWeight: 'bold' }}
                        >
                          Client
                          {sortBy === 'client_company_name' && (
                            sortOrder === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <Button
                          onClick={() => handleSort('estimated_value')}
                          sx={{ fontWeight: 'bold' }}
                        >
                          Value
                          {sortBy === 'estimated_value' && (
                            sortOrder === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell>
                        <Button
                          onClick={() => handleSort('updated_at')}
                          sx={{ fontWeight: 'bold' }}
                        >
                          Last Updated
                          {sortBy === 'updated_at' && (
                            sortOrder === 'asc' ? <ArrowUpwardIcon fontSize="small" /> : <ArrowDownwardIcon fontSize="small" />
                          )}
                        </Button>
                      </TableCell>
                      <TableCell><strong>Actions</strong></TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {projects.map((project) => (
                      <TableRow 
                        key={project.id}
                        sx={{ 
                          '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                          cursor: 'pointer' 
                        }}
                        onClick={() => handleViewProject(project)}
                      >
                        <TableCell>
                          <Box>
                            <Typography variant="body1" sx={{ fontWeight: 'medium', color: colors.richBlack }}>
                              {project.project_name}
                            </Typography>
                            <Typography variant="body2" sx={{ color: colors.gray, fontSize: '0.875rem' }}>
                              #{project.project_number || project.id}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={getStatusDisplay(project.submission_state)}
                            sx={{
                              bgcolor: getStatusColor(project.submission_state),
                              color: 'white',
                              fontWeight: 'bold',
                              fontSize: '0.75rem'
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            {project.location_city && project.location_state 
                              ? `${project.location_city}, ${project.location_state}` 
                              : 'Location TBD'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            {project.client_company_name || 'Client TBD'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            ${project.estimated_value?.toLocaleString() || '0'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            {new Date(project.updated_at).toLocaleDateString()}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Tooltip title="View Project">
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleViewProject(project);
                              }}
                            >
                              <ViewIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete Project">
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteProject(project.id);
                              }}
                              sx={{ color: '#f44336' }}
                            >
                              <DeleteIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <TablePagination
                rowsPerPageOptions={[10, 25, 50, 100]}
                component="div"
                count={total}
                rowsPerPage={rowsPerPage}
                page={page}
                onPageChange={handleChangePage}
                onRowsPerPageChange={handleChangeRowsPerPage}
              />
            </>
          )}
        </CardContent>
      </Card>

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

export default AllProjects;
