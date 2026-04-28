import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Chip,
  Button,
  TextField,
  InputAdornment,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Tooltip,
  LinearProgress,
} from '@mui/material';
import {
  Search as SearchIcon,
  FilterList as FilterIcon,
  Edit as EditIcon,
  Visibility as ViewIcon,
  Add as AddIcon,
} from '@mui/icons-material';

interface Project {
  id: number;
  projectName: string;
  clientName: string;
  status: string;
  estimatedValue: number;
  progress: number;
  startDate: string;
  location: string;
  trade: string;
}

const AllProjects: React.FC = () => {
  const [projects, setProjects] = useState<Project[]>([]);
  const [filteredProjects, setFilteredProjects] = useState<Project[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [tradeFilter, setTradeFilter] = useState('all');

  // Mock data
  useEffect(() => {
    const mockProjects: Project[] = [
      {
        id: 1,
        projectName: 'Fort Knox Barracks Renovation',
        clientName: 'U.S. Army Corps of Engineers',
        status: 'active',
        estimatedValue: 2500000,
        progress: 75,
        startDate: '2024-01-15',
        location: 'Fort Knox, KY',
        trade: 'General Construction',
      },
      {
        id: 2,
        projectName: 'West Point Dining Facility',
        clientName: 'U.S. Military Academy',
        status: 'planning',
        estimatedValue: 1800000,
        progress: 25,
        startDate: '2024-03-01',
        location: 'West Point, NY',
        trade: 'Commercial Kitchen',
      },
      {
        id: 3,
        projectName: 'Pentagon Office Complex',
        clientName: 'Department of Defense',
        status: 'estimate',
        estimatedValue: 5200000,
        progress: 60,
        startDate: '2024-05-15',
        location: 'Arlington, VA',
        trade: 'Office Renovation',
      },
      {
        id: 4,
        projectName: 'Fort Bragg Training Center',
        clientName: 'U.S. Army',
        status: 'completed',
        estimatedValue: 3100000,
        progress: 100,
        startDate: '2023-08-01',
        location: 'Fort Bragg, NC',
        trade: 'Military Facilities',
      },
      {
        id: 5,
        projectName: 'Naval Academy Library',
        clientName: 'U.S. Naval Academy',
        status: 'on-hold',
        estimatedValue: 1500000,
        progress: 40,
        startDate: '2024-02-10',
        location: 'Annapolis, MD',
        trade: 'Educational Facilities',
      },
    ];
    setProjects(mockProjects);
    setFilteredProjects(mockProjects);
  }, []);

  // Filter and search logic
  useEffect(() => {
    let filtered = projects;

    if (searchTerm) {
      filtered = filtered.filter(
        (project) =>
          project.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          project.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          project.location.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((project) => project.status === statusFilter);
    }

    if (tradeFilter !== 'all') {
      filtered = filtered.filter((project) => project.trade === tradeFilter);
    }

    setFilteredProjects(filtered);
  }, [projects, searchTerm, statusFilter, tradeFilter]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active': return 'success';
      case 'planning': return 'warning';
      case 'estimate': return 'info';
      case 'completed': return 'primary';
      case 'on-hold': return 'error';
      default: return 'default';
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  return (
    <Box>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            All Projects
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Manage and view all construction projects
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          color="primary"
        >
          New Project
        </Button>
      </Box>

      {/* Filters */}
      <Paper sx={{ p: 3, mb: 3 }}>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Search Projects"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                value={statusFilter}
                label="Status"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="all">All Statuses</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="planning">Planning</MenuItem>
                <MenuItem value="estimate">Estimate</MenuItem>
                <MenuItem value="completed">Completed</MenuItem>
                <MenuItem value="on-hold">On Hold</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Trade</InputLabel>
              <Select
                value={tradeFilter}
                label="Trade"
                onChange={(e) => setTradeFilter(e.target.value)}
              >
                <MenuItem value="all">All Trades</MenuItem>
                <MenuItem value="General Construction">General Construction</MenuItem>
                <MenuItem value="Commercial Kitchen">Commercial Kitchen</MenuItem>
                <MenuItem value="Office Renovation">Office Renovation</MenuItem>
                <MenuItem value="Military Facilities">Military Facilities</MenuItem>
                <MenuItem value="Educational Facilities">Educational Facilities</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={2}>
            <Button
              variant="outlined"
              startIcon={<FilterIcon />}
              fullWidth
              color="primary"
            >
              Filter
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Projects Table */}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow sx={{ bgcolor: 'grey.50' }}>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Project Name</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Client</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Status</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Value</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Progress</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Start Date</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Location</TableCell>
              <TableCell sx={{ fontWeight: 700, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: 'text.secondary', borderBottom: '2px solid', borderColor: 'divider' }}>Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredProjects.map((project) => (
              <TableRow key={project.id} hover>
                <TableCell>
                  <Typography variant="subtitle2" fontWeight="medium">
                    {project.projectName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {project.trade}
                  </Typography>
                </TableCell>
                <TableCell>{project.clientName}</TableCell>
                <TableCell>
                  <Chip
                    label={project.status.charAt(0).toUpperCase() + project.status.slice(1)}
                    color={getStatusColor(project.status) as any}
                    size="small"
                  />
                </TableCell>
                <TableCell>{formatCurrency(project.estimatedValue)}</TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <LinearProgress
                      variant="determinate"
                      value={project.progress}
                      sx={{ width: 60, height: 6, borderRadius: 3 }}
                    />
                    <Typography variant="caption">{project.progress}%</Typography>
                  </Box>
                </TableCell>
                <TableCell>{formatDate(project.startDate)}</TableCell>
                <TableCell>{project.location}</TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <Tooltip title="View Details">
                      <IconButton size="small" color="primary">
                        <ViewIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit Project">
                      <IconButton size="small" color="warning">
                        <EditIcon />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {filteredProjects.length === 0 && (
        <Paper sx={{ p: 4, textAlign: 'center', mt: 3 }}>
          <Typography variant="h6" color="text.secondary">
            No projects found
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try adjusting your search criteria or filters
          </Typography>
        </Paper>
      )}

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mt: 3 }}>
        <Grid item xs={12} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" color="primary">
                {projects.length}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Total Projects
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" color="success.main">
                {projects.filter(p => p.status === 'active').length}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Active Projects
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" color="warning.main">
                {formatCurrency(projects.reduce((sum, p) => sum + p.estimatedValue, 0))}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Total Value
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card>
            <CardContent>
              <Typography variant="h6" color="info.main">
                {Math.round(projects.reduce((sum, p) => sum + p.progress, 0) / projects.length)}%
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Average Progress
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default AllProjects;

