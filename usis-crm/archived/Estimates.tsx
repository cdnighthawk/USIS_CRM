import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Chip,
  IconButton,
  Card,
  CardContent,
  Grid,
  Tabs,
  Tab,
  Divider,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Assignment as AssignmentIcon,
  Visibility as ViewIcon,
  GetApp as DownloadIcon,
  Business as BusinessIcon,
  Person as PersonIcon,
  FilterList as FilterListIcon,
} from '@mui/icons-material';
import {
  TableSortLabel,
  Pagination,
} from '@mui/material';
import axios from 'axios';

const defaultFilters = {
  project_name: '',
  location_city: '',
  location_state: '',
  client_name: '',
  parent_trade: '',
  due_date: '',
  submission_state: ''
};

const defaultShowFilters = {
  project_name: false,
  location_city: false,
  location_state: false,
  client_name: false,
  parent_trade: false,
  due_date: false,
  submission_state: false
};

const defaultFormData = {
  project_name: '',
  client_name: '',
  description: '',
  status: 'draft',
  labor_cost: '',
  material_cost: '',
  equipment_cost: '',
  overhead_percent: '15',
  profit_percent: '10',
  estimated_hours: '',
  start_date: '',
  completion_date: '',
  estimator: '',
  notes: ''
};

const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Estimate {
  id: number;
  project_name: string;
  client_name: string;
  location_city: string;
  location_state: string;
  parent_trade: string;
  due_date: string;
  child_count: number;
  active_children: number;
  description: string;
  status: string;
  submission_state: string;
  total_cost: number;
  labor_cost: number;
  material_cost: number;
  equipment_cost: number;
  overhead_percent: number;
  profit_percent: number;
  estimated_hours: number;
  start_date: string;
  completion_date: string;
  created_date: string;
  estimator: string;
  approval_status: string;
  notes: string;
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel: React.FC<TabPanelProps> = ({ children, value, index }) => {
  return (
    <div hidden={value !== index}>
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  );
};

const Estimates: React.FC = () => {
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [filteredEstimates, setFilteredEstimates] = useState<Estimate[]>([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingEstimate, setEditingEstimate] = useState<Estimate | null>(null);
  const [tabValue, setTabValue] = useState(0);
  const [page, setPage] = useState(1);
  const [rowsPerPage] = useState(100);
  const [orderBy, setOrderBy] = useState<keyof Estimate>('created_date');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [filters, setFilters] = useState(defaultFilters);
  const [showFilters, setShowFilters] = useState(defaultShowFilters);
  const [formData, setFormData] = useState(defaultFormData);

  const estimateStatuses = [
    'draft',
    'in_progress',
    'review',
    'approved',
    'sent_to_client',
    'accepted',
    'rejected',
    'on_hold'
  ];

  useEffect(() => {
    fetchEstimates();
  }, []);

  useEffect(() => {
    // Apply filters whenever estimates or filters change
    let filtered = estimates;
    
    Object.entries(filters).forEach(([key, value]) => {
      if (value.trim() !== '') {
        filtered = filtered.filter(estimate => {
          const fieldValue = estimate[key as keyof Estimate]?.toString().toLowerCase() || '';
          return fieldValue.includes(value.toLowerCase());
        });
      }
    });
    
    setFilteredEstimates(filtered);
  }, [estimates, filters]);

  const handleFilterChange = (column: string, value: string) => {
    setFilters(prev => ({
      ...prev,
      [column]: value
    }));
    setPage(1); // Reset to first page when filtering
  };

  const toggleFilter = (column: string) => {
    setShowFilters(prev => ({
      ...prev,
      [column]: !prev[column as keyof typeof prev]
    }));
  };

  const handleRequestSort = (property: keyof Estimate) => {
    const isAsc = orderBy === property && order === 'asc';
    setOrder(isAsc ? 'desc' : 'asc');
    setOrderBy(property);
  };

  const handleChangePage = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const sortedEstimates = filteredEstimates.sort((a, b) => {
    if (orderBy === 'due_date') {
      const aDate = a[orderBy] ? new Date(a[orderBy]).getTime() : 0;
      const bDate = b[orderBy] ? new Date(b[orderBy]).getTime() : 0;
      return order === 'asc' ? aDate - bDate : bDate - aDate;
    }
    if (orderBy === 'created_date') {
      const aDate = a[orderBy] ? new Date(a[orderBy]).getTime() : 0;
      const bDate = b[orderBy] ? new Date(b[orderBy]).getTime() : 0;
      return order === 'asc' ? aDate - bDate : bDate - aDate;
    }
    if (orderBy === 'total_cost') {
      return order === 'asc' ? a[orderBy] - b[orderBy] : b[orderBy] - a[orderBy];
    }
    // Handle string-based sorting for all other columns
    const aValue = a[orderBy]?.toString().toLowerCase() || '';
    const bValue = b[orderBy]?.toString().toLowerCase() || '';
    return order === 'asc' 
      ? aValue.localeCompare(bValue) 
      : bValue.localeCompare(aValue);
  });

  const paginatedEstimates = sortedEstimates.slice((page - 1) * rowsPerPage, page * rowsPerPage);

  const fetchEstimates = async () => {
    try {
      const token = localStorage.getItem('token');
      console.log('Fetching estimates - showing projects we will bid on (WILL_SUBMIT)');
      const response = await axios.get('http://localhost:3001/api/projects/grouped', {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          submissionState: 'WILL_SUBMIT',
          is_archived: false
        }
      });
      console.log('Fetched estimates:', response.data);
      
      // Map the response to our interface
      const mappedEstimates = response.data.map((project: any) => ({
        id: project.id,
        project_name: project.name || '',
        client_name: project.client || '',
        location_city: project.location_city || '',
        location_state: project.location_state || '',
        status: project.submission_state || 'UNKNOWN',
        due_date: project.due_date || '',
        parent_trade: project.tradename || '',
        child_count: project.trade_count || 0,
        active_children: project.active_children || 0,
        description: project.description || '',
        total_cost: 0,
        labor_cost: 0,
        material_cost: 0,
        equipment_cost: 0,
        overhead_percent: 15,
        profit_percent: 10,
        estimated_hours: 0,
        start_date: '',
        completion_date: '',
        created_date: project.created_at || '',
        estimator: '',
        approval_status: 'pending',
        notes: ''
      }));
      
      setEstimates(mappedEstimates);
    } catch (error) {
      console.error('Error fetching estimates:', error);
    }
  };

  const calculateTotalCost = (labor: number, material: number, equipment: number, overhead: number, profit: number) => {
    const subtotal = labor + material + equipment;
    const withOverhead = subtotal * (1 + overhead / 100);
    const total = withOverhead * (1 + profit / 100);
    return total;
  };

  const handleSubmit = async () => {
    try {
      const token = localStorage.getItem('token');
      const laborCost = parseFloat(formData.labor_cost) || 0;
      const materialCost = parseFloat(formData.material_cost) || 0;
      const equipmentCost = parseFloat(formData.equipment_cost) || 0;
      const overheadPercent = parseFloat(formData.overhead_percent) || 0;
      const profitPercent = parseFloat(formData.profit_percent) || 0;
      
      const totalCost = calculateTotalCost(laborCost, materialCost, equipmentCost, overheadPercent, profitPercent);

      const submitData = {
        ...formData,
        labor_cost: laborCost,
        material_cost: materialCost,
        equipment_cost: equipmentCost,
        overhead_percent: overheadPercent,
        profit_percent: profitPercent,
        total_cost: totalCost,
        estimated_hours: parseInt(formData.estimated_hours) || 0,
        approval_status: 'pending',
      };

      if (editingEstimate) {
        await axios.put(`http://localhost:3001/api/estimates/${editingEstimate.id}`, submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      } else {
        await axios.post('http://localhost:3001/api/estimates', submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      
      fetchEstimates();
      handleCloseDialog();
    } catch (error) {
      console.error('Error saving estimate:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this estimate?')) {
      try {
        const token = localStorage.getItem('token');
        await axios.delete(`http://localhost:3001/api/estimates/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        fetchEstimates();
      } catch (error) {
        console.error('Error deleting estimate:', error);
      }
    }
  };

  const handleEdit = (estimate: Estimate) => {
    setEditingEstimate(estimate);
    setFormData({
      project_name: estimate.project_name,
      client_name: estimate.client_name,
      description: estimate.description,
      status: estimate.status,
      labor_cost: estimate.labor_cost.toString(),
      material_cost: estimate.material_cost.toString(),
      equipment_cost: estimate.equipment_cost.toString(),
      overhead_percent: estimate.overhead_percent.toString(),
      profit_percent: estimate.profit_percent.toString(),
      estimated_hours: estimate.estimated_hours.toString(),
      start_date: estimate.start_date ? estimate.start_date.split('T')[0] : '',
      completion_date: estimate.completion_date ? estimate.completion_date.split('T')[0] : '',
      estimator: estimate.estimator,
      notes: estimate.notes,
    });
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingEstimate(null);
    setFormData({
      project_name: '',
      client_name: '',
      description: '',
      status: 'draft',
      labor_cost: '',
      material_cost: '',
      equipment_cost: '',
      overhead_percent: '15',
      profit_percent: '10',
      estimated_hours: '',
      start_date: '',
      completion_date: '',
      estimator: '',
      notes: '',
    });
  };

  const getStatusColor = (status: string) => {
    const colors: { [key: string]: string } = {
      draft: '#757575',
      in_progress: '#2196f3',
      review: '#ff9800',
      approved: '#4caf50',
      sent_to_client: '#9c27b0',
      accepted: '#4caf50',
      rejected: '#f44336',
      on_hold: '#607d8b',
      active: '#4caf50',
      inactive: '#757575',
      pending: '#ff9800',
      completed: '#4caf50',
      // Submission state colors
      'WILL_SUBMIT': '#4caf50',
      'SUBMITTED': '#2196f3',
      'UNDECIDED': '#ff9800',
      'DECLINED': '#f44336',
      'UNKNOWN': '#757575'
    };
    return colors[status] || '#757575';
  };

  const getApprovalColor = (status: string) => {
    const colors: { [key: string]: string } = {
      pending: '#ff9800',
      manager_approved: '#4caf50',
      admin_approved: '#4caf50',
      rejected: '#f44336'
    };
    return colors[status] || '#757575';
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
    }).format(amount);
  };

  const stats = {
    total: estimates.length,
    draft: estimates.filter(e => e.status === 'draft').length,
    inProgress: estimates.filter(e => e.status === 'in_progress').length,
    approved: estimates.filter(e => e.status === 'approved').length,
    totalValue: estimates.reduce((sum, estimate) => sum + estimate.total_cost, 0),
    avgValue: estimates.length > 0 ? estimates.reduce((sum, estimate) => sum + estimate.total_cost, 0) / estimates.length : 0,
  };

  const currentFormTotalCost = calculateTotalCost(
    parseFloat(formData.labor_cost) || 0,
    parseFloat(formData.material_cost) || 0,
    parseFloat(formData.equipment_cost) || 0,
    parseFloat(formData.overhead_percent) || 0,
    parseFloat(formData.profit_percent) || 0
  );

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
          Estimates Management
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setOpenDialog(true)}
          sx={{ 
            backgroundColor: USIS_COLORS.gold,
            color: USIS_COLORS.black,
            '&:hover': { backgroundColor: '#9b7c0b' }
          }}
        >
          New Estimate
        </Button>
      </Box>

      {/* Stats Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total Estimates
              </Typography>
              <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
                {stats.total}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Draft
              </Typography>
              <Typography variant="h4" sx={{ color: '#757575' }}>
                {stats.draft}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                In Progress
              </Typography>
              <Typography variant="h4" sx={{ color: '#2196f3' }}>
                {stats.inProgress}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Approved
              </Typography>
              <Typography variant="h4" sx={{ color: '#4caf50' }}>
                {stats.approved}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total Value
              </Typography>
              <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                {formatCurrency(stats.totalValue)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Avg Value
              </Typography>
              <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                {formatCurrency(stats.avgValue)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Estimates Table */}
      <Paper sx={{ border: `1px solid ${USIS_COLORS.gold}` }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ backgroundColor: `${USIS_COLORS.gold}20` }}>
              <TableRow>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'project_name'}
                      direction={orderBy === 'project_name' ? order : 'asc'}
                      onClick={() => handleRequestSort('project_name')}
                    >
                      <strong>Project Name</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('project_name')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.project_name && (
                    <TextField
                      size="small"
                      placeholder="Filter project..."
                      value={filters.project_name || ''}
                      onChange={(e) => handleFilterChange('project_name', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'location_city'}
                      direction={orderBy === 'location_city' ? order : 'asc'}
                      onClick={() => handleRequestSort('location_city')}
                    >
                      <strong>City</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('location_city')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.location_city && (
                    <TextField
                      size="small"
                      placeholder="Filter city..."
                      value={filters.location_city || ''}
                      onChange={(e) => handleFilterChange('location_city', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'location_state'}
                      direction={orderBy === 'location_state' ? order : 'asc'}
                      onClick={() => handleRequestSort('location_state')}
                    >
                      <strong>State</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('location_state')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.location_state && (
                    <TextField
                      size="small"
                      placeholder="Filter state..."
                      value={filters.location_state || ''}
                      onChange={(e) => handleFilterChange('location_state', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'client_name'}
                      direction={orderBy === 'client_name' ? order : 'asc'}
                      onClick={() => handleRequestSort('client_name')}
                    >
                      <strong>Client</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('client_name')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.client_name && (
                    <TextField
                      size="small"
                      placeholder="Filter client..."
                      value={filters.client_name || ''}
                      onChange={(e) => handleFilterChange('client_name', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'parent_trade'}
                      direction={orderBy === 'parent_trade' ? order : 'asc'}
                      onClick={() => handleRequestSort('parent_trade')}
                    >
                      <strong>Trade</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('parent_trade')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.parent_trade && (
                    <TextField
                      size="small"
                      placeholder="Filter trade..."
                      value={filters.parent_trade || ''}
                      onChange={(e) => handleFilterChange('parent_trade', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'due_date'}
                      direction={orderBy === 'due_date' ? order : 'asc'}
                      onClick={() => handleRequestSort('due_date')}
                    >
                      <strong>Due Date</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('due_date')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.due_date && (
                    <TextField
                      size="small"
                      placeholder="Filter due date..."
                      value={filters.due_date || ''}
                      onChange={(e) => handleFilterChange('due_date', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Box display="flex" alignItems="center" justifyContent="space-between">
                    <TableSortLabel
                      active={orderBy === 'submission_state'}
                      direction={orderBy === 'submission_state' ? order : 'asc'}
                      onClick={() => handleRequestSort('submission_state')}
                    >
                      <strong>Status</strong>
                    </TableSortLabel>
                    <IconButton size="small" onClick={() => toggleFilter('submission_state')}>
                      <FilterListIcon fontSize="small" />
                    </IconButton>
                  </Box>
                  {showFilters.submission_state && (
                    <TextField
                      size="small"
                      placeholder="Filter status..."
                      value={filters.submission_state || ''}
                      onChange={(e) => handleFilterChange('submission_state', e.target.value)}
                      fullWidth
                      sx={{ mt: 1 }}
                    />
                  )}
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {paginatedEstimates.map((estimate) => (
                <TableRow key={estimate.id} hover>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <AssignmentIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                      <Typography 
                        variant="subtitle2"
                        sx={{ 
                          cursor: 'pointer',
                          color: USIS_COLORS.gold,
                          fontWeight: 500,
                          '&:hover': { 
                            textDecoration: 'underline',
                            color: USIS_COLORS.black 
                          }
                        }}
                      >
                        {estimate.project_name}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{estimate.location_city || 'N/A'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{estimate.location_state || 'N/A'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <AssignmentIcon sx={{ mr: 1, color: 'gray' }} />
                      <Typography variant="subtitle2">{estimate.client_name}</Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                      {estimate.parent_trade || 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {estimate.due_date ? new Date(estimate.due_date).toLocaleDateString() : 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={estimate.status?.replace('_', ' ').toUpperCase() || 'UNKNOWN'}
                      size="small"
                      sx={{
                        backgroundColor: getStatusColor(estimate.status),
                        color: 'white',
                        fontWeight: 'bold'
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 2 }}>
          <Pagination
            count={Math.ceil(estimates.length / rowsPerPage)}
            page={page}
            onChange={handleChangePage}
            color="primary"
            sx={{
              '& .MuiPaginationItem-root': {
                '&.Mui-selected': {
                  backgroundColor: USIS_COLORS.gold,
                  color: USIS_COLORS.black,
                },
              },
            }}
          />
        </Box>
      </Paper>

      {/* Add/Edit Estimate Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="lg" fullWidth>
        <DialogTitle>
          {editingEstimate ? 'Edit Estimate' : 'New Estimate'}
        </DialogTitle>
        <DialogContent>
          <Tabs value={tabValue} onChange={(_, newValue) => setTabValue(newValue)}>
            <Tab label="Basic Info" />
            <Tab label="Cost Breakdown" />
            <Tab label="Timeline & Notes" />
          </Tabs>
          
          <TabPanel value={tabValue} index={0}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 1 }}>
              <TextField
                label="Project Name"
                value={formData.project_name}
                onChange={(e) => setFormData({ ...formData, project_name: e.target.value })}
                fullWidth
                required
              />
              <TextField
                label="Client Name"
                value={formData.client_name}
                onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                fullWidth
                required
              />
              <TextField
                label="Estimator"
                value={formData.estimator}
                onChange={(e) => setFormData({ ...formData, estimator: e.target.value })}
                fullWidth
              />
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                >
                  {estimateStatuses.map((status) => (
                    <MenuItem key={status} value={status}>
                      {status.replace('_', ' ').toUpperCase()}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <TextField
              label="Project Description"
              multiline
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              fullWidth
              sx={{ mt: 2 }}
            />
          </TabPanel>

          <TabPanel value={tabValue} index={1}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="Labor Cost"
                type="number"
                value={formData.labor_cost}
                onChange={(e) => setFormData({ ...formData, labor_cost: e.target.value })}
                fullWidth
                InputProps={{ startAdornment: '$' }}
              />
              <TextField
                label="Material Cost"
                type="number"
                value={formData.material_cost}
                onChange={(e) => setFormData({ ...formData, material_cost: e.target.value })}
                fullWidth
                InputProps={{ startAdornment: '$' }}
              />
              <TextField
                label="Equipment Cost"
                type="number"
                value={formData.equipment_cost}
                onChange={(e) => setFormData({ ...formData, equipment_cost: e.target.value })}
                fullWidth
                InputProps={{ startAdornment: '$' }}
              />
              <TextField
                label="Estimated Hours"
                type="number"
                value={formData.estimated_hours}
                onChange={(e) => setFormData({ ...formData, estimated_hours: e.target.value })}
                fullWidth
              />
              <TextField
                label="Overhead %"
                type="number"
                value={formData.overhead_percent}
                onChange={(e) => setFormData({ ...formData, overhead_percent: e.target.value })}
                fullWidth
                InputProps={{ endAdornment: '%' }}
              />
              <TextField
                label="Profit Margin %"
                type="number"
                value={formData.profit_percent}
                onChange={(e) => setFormData({ ...formData, profit_percent: e.target.value })}
                fullWidth
                InputProps={{ endAdornment: '%' }}
              />
            </Box>
            
            <Divider sx={{ my: 3 }} />
            
            <Box sx={{ p: 2, bgcolor: '#f5f5f5', borderRadius: 1 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Cost Summary</Typography>
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                <Typography>Subtotal: {formatCurrency(
                  (parseFloat(formData.labor_cost) || 0) + 
                  (parseFloat(formData.material_cost) || 0) + 
                  (parseFloat(formData.equipment_cost) || 0)
                )}</Typography>
                <Typography>Overhead: {formatCurrency(
                  ((parseFloat(formData.labor_cost) || 0) + 
                   (parseFloat(formData.material_cost) || 0) + 
                   (parseFloat(formData.equipment_cost) || 0)) * 
                  ((parseFloat(formData.overhead_percent) || 0) / 100)
                )}</Typography>
                <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                  <strong>Total Cost: {formatCurrency(currentFormTotalCost)}</strong>
                </Typography>
              </Box>
            </Box>
          </TabPanel>

          <TabPanel value={tabValue} index={2}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="Start Date"
                type="date"
                value={formData.start_date}
                onChange={(e) => setFormData({ ...formData, start_date: e.target.value })}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
              <TextField
                label="Completion Date"
                type="date"
                value={formData.completion_date}
                onChange={(e) => setFormData({ ...formData, completion_date: e.target.value })}
                fullWidth
                InputLabelProps={{ shrink: true }}
              />
            </Box>
            <TextField
              label="Notes"
              multiline
              rows={4}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              fullWidth
              sx={{ mt: 2 }}
            />
          </TabPanel>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog}>Cancel</Button>
          <Button 
            onClick={handleSubmit} 
            variant="contained"
            sx={{ 
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': { backgroundColor: '#9b7c0b' }
            }}
          >
            {editingEstimate ? 'Update' : 'Create'} Estimate
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Estimates;
