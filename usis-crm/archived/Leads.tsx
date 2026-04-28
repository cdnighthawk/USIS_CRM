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
  Card,
  CardContent,
  Grid,
} from '@mui/material';
import {
  Add as AddIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  Business as BusinessIcon,
  Person as PersonIcon,
} from '@mui/icons-material';
import {
  TableSortLabel,
  Pagination,
} from '@mui/material';
import axios from 'axios';
import SimpleProjectDetails from './SimpleProjectDetails';

const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Lead {
  id: number;
  name: string; // project name
  client_name: string; // client company
  location_city: string; // project city
  location_state: string; // project state
  project_type: string;
  due_date: string; // bid due date
  status: string;
  source: string;
  notes: string;
  created_date: string;
  follow_up_date: string;
  // Parent-child relationship fields
  parent_trade?: string; // parent project trade name
  child_count?: number; // number of child projects
  active_children?: number; // number of active child projects
  // Legacy fields for backward compatibility
  company_name?: string;
  contact_name?: string;
  email?: string;
  phone?: string;
  city?: string; // legacy field
  state?: string; // legacy field
}

// Default form data to prevent React error #310
const defaultFormData = {
  name: '',
  client_name: '',
  location_city: '',
  location_state: '',
  project_type: '',
  due_date: '',
  status: 'new',
  source: '',
  notes: '',
  follow_up_date: '',
};

interface LeadsProps {
  onProjectSelect?: (projectId: number) => void;
}

const Leads: React.FC<LeadsProps> = ({ onProjectSelect }) => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);
  const [page, setPage] = useState(1);
  const [rowsPerPage] = useState(100);
  const [orderBy, setOrderBy] = useState<keyof Lead>('created_date');
  const [order, setOrder] = useState<'asc' | 'desc'>('desc');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [showProjectDetails, setShowProjectDetails] = useState(false);
  const [formData, setFormData] = useState(defaultFormData);

  const projectTypes = [
    'Commercial Construction',
    'Residential Construction', 
    'Industrial Construction',
    'Infrastructure',
    'Renovation/Remodel',
    'Other'
  ];

  const leadStatuses = [
    'new',
    'contacted',
    'qualified',
    'proposal_sent',
    'follow_up',
    'won',
    'lost',
    'inactive'
  ];

  const leadSources = [
    'Website',
    'Referral',
    'Cold Call',
    'Trade Show',
    'Social Media',
    'BuildingConnected',
    'Other'
  ];

  useEffect(() => {
    // Test connectivity first
    const testConnection = async () => {
      try {
        console.log('Testing basic connectivity to backend...');
        const response = await axios.get('http://localhost:3001/api/test', {
          timeout: 5000
        });
        console.log('Basic connectivity test successful:', response.status);
      } catch (error) {
        console.error('Basic connectivity test failed:', error);
      }
    };
    
    testConnection();
    fetchLeads();
  }, []);

  const handleRequestSort = (property: keyof Lead) => {
    const isAsc = orderBy === property && order === 'asc';
    setOrder(isAsc ? 'desc' : 'asc');
    setOrderBy(property);
  };

  const handleChangePage = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleProjectSelect = (projectId: number) => {
    setSelectedProjectId(projectId);
    setShowProjectDetails(true);
  };

  const handleBackToLeads = () => {
    setShowProjectDetails(false);
    setSelectedProjectId(null);
  };

  const sortedLeads = leads.sort((a, b) => {
    if (orderBy === 'due_date') {
      const aDate = a[orderBy] ? new Date(a[orderBy]).getTime() : 0;
      const bDate = b[orderBy] ? new Date(b[orderBy]).getTime() : 0;
      return order === 'asc' ? aDate - bDate : bDate - aDate;
    }
    if (orderBy === 'created_date') {
      return order === 'asc' 
        ? new Date(a[orderBy]).getTime() - new Date(b[orderBy]).getTime()
        : new Date(b[orderBy]).getTime() - new Date(a[orderBy]).getTime();
    }
    const aValue = a[orderBy]?.toString().toLowerCase() || '';
    const bValue = b[orderBy]?.toString().toLowerCase() || '';
    return order === 'asc' 
      ? aValue.localeCompare(bValue) 
      : bValue.localeCompare(aValue);
  });

  const paginatedLeads = sortedLeads.slice((page - 1) * rowsPerPage, page * rowsPerPage);

  const fetchLeads = async () => {
    try {
      setLoading(true);
      setError(null);
      const token = localStorage.getItem('token');
      console.log('Token exists:', !!token);
      console.log('Making API request to:', 'http://localhost:3001/api/projects/grouped');
      
      // Use the new grouped projects endpoint to eliminate trade package duplicates
      const response = await axios.get('http://localhost:3001/api/projects/grouped', {
        headers: { Authorization: `Bearer ${token}` },
        params: {
          submissionState: 'undecided',
          is_archived: false, // Explicitly exclude archived projects
        }
      });
      
      console.log('API response status:', response.status);
      console.log('API grouped response data type:', typeof response.data);
      console.log('API grouped response:', response.data);
      console.log('Total projects fetched:', response.data.length);
      
      // Map the response to our interface
      const mappedLeads = response.data.map((project: any) => ({
        id: project.id,
        name: project.name || '',
        client_name: project.client || '',
        location_city: project.location_city || '',
        location_state: project.location_state || '',
        status: project.status || 'active',
        due_date: project.due_date || '',
        parent_trade: project.tradename || '',
        child_count: project.trade_count || 0,
        active_children: project.active_children || 0,
        project_type: '',
        source: '',
        notes: '',
        created_date: '',
        follow_up_date: ''
      }));
      
      console.log('Final mapped leads count:', mappedLeads.length);
      console.log('Sample mapped lead:', mappedLeads[0]);
      setLeads(mappedLeads);
    } catch (error) {
      console.error('Error fetching leads - full error:', error);
      if (axios.isAxiosError(error)) {
        console.error('Axios error details:', {
          message: error.message,
          status: error.response?.status,
          statusText: error.response?.statusText,
          data: error.response?.data
        });
        setError(`Error ${error.response?.status}: ${error.response?.data?.message || error.message}`);
      } else {
        setError('Unknown error occurred while fetching leads');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    try {
      const token = localStorage.getItem('token');
      const submitData = {
        ...formData,
        due_date: formData.due_date || null,
      };

      if (editingLead) {
        await axios.put(`http://localhost:3001/api/leads/${editingLead.id}`, submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      } else {
        await axios.post('http://localhost:3001/api/leads', submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      
      fetchLeads();
      handleCloseDialog();
    } catch (error) {
      console.error('Error saving lead:', error);
    }
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingLead(null);
    setFormData({
      name: '',
      client_name: '',
      location_city: '',
      location_state: '',
      project_type: '',
      due_date: '',
      status: 'new',
      source: '',
      notes: '',
      follow_up_date: '',
    });
  };

  const getStatusColor = (status: string) => {
    const colors: { [key: string]: string } = {
      new: '#2196f3',
      contacted: '#ff9800',
      qualified: '#4caf50',
      proposal_sent: '#9c27b0',
      follow_up: '#f44336',
      won: '#4caf50',
      lost: '#757575',
      inactive: '#607d8b'
    };
    return colors[status] || '#757575';
  };

  const stats = {
    total: leads.length,
    new: leads.filter(l => l.status === 'new').length,
    qualified: leads.filter(l => l.status === 'qualified').length,
    proposals: leads.filter(l => l.status === 'proposal_sent').length,
    dueSoon: leads.filter(l => {
      if (!l.due_date) return false;
      const dueDate = new Date(l.due_date);
      const today = new Date();
      const diffDays = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      return diffDays <= 7 && diffDays >= 0;
    }).length,
  };

  return (
    <>
      {showProjectDetails && selectedProjectId ? (
        <SimpleProjectDetails 
          projectId={selectedProjectId} 
          onBack={handleBackToLeads}
        />
      ) : (
        <Box sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
            <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
              Leads Management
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
          Add New Lead
        </Button>
      </Box>

      {/* Error Display */}
      {error && (
        <Box sx={{ mb: 3, p: 2, backgroundColor: '#ffebee', border: '1px solid #f44336', borderRadius: 1 }}>
          <Typography color="error" variant="h6">Error loading leads:</Typography>
          <Typography color="error">{error}</Typography>
        </Box>
      )}

      {/* Loading Display */}
      {loading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', mb: 3 }}>
          <Typography variant="h6">Loading leads...</Typography>
        </Box>
      )}

      {/* Debug Info */}
      <Box sx={{ mb: 2, p: 1, backgroundColor: '#f5f5f5', borderRadius: 1 }}>
        <Typography variant="caption">
          Debug: {leads.length} leads loaded, Loading: {loading.toString()}, Error: {error || 'none'}
        </Typography>
      </Box>

      {/* Stats Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total Leads
              </Typography>
              <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
                {stats.total}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                New Leads
              </Typography>
              <Typography variant="h4" sx={{ color: '#2196f3' }}>
                {stats.new}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Qualified
              </Typography>
              <Typography variant="h4" sx={{ color: '#4caf50' }}>
                {stats.qualified}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Due Soon (7 days)
              </Typography>
              <Typography variant="h4" sx={{ color: '#f44336' }}>
                {stats.dueSoon}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Leads Table */}
      <Paper sx={{ border: `1px solid ${USIS_COLORS.gold}` }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ backgroundColor: `${USIS_COLORS.gold}20` }}>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'name'}
                    direction={orderBy === 'name' ? order : 'asc'}
                    onClick={() => handleRequestSort('name')}
                  >
                    <strong>Project Name</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'location_city'}
                    direction={orderBy === 'location_city' ? order : 'asc'}
                    onClick={() => handleRequestSort('location_city')}
                  >
                    <strong>Project City</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'location_state'}
                    direction={orderBy === 'location_state' ? order : 'asc'}
                    onClick={() => handleRequestSort('location_state')}
                  >
                    <strong>Project State</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'client_name'}
                    direction={orderBy === 'client_name' ? order : 'asc'}
                    onClick={() => handleRequestSort('client_name')}
                  >
                    <strong>Client Company</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'parent_trade'}
                    direction={orderBy === 'parent_trade' ? order : 'asc'}
                    onClick={() => handleRequestSort('parent_trade')}
                  >
                    <strong>Trade</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'due_date'}
                    direction={orderBy === 'due_date' ? order : 'asc'}
                    onClick={() => handleRequestSort('due_date')}
                  >
                    <strong>Bid Due Date</strong>
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={orderBy === 'status'}
                    direction={orderBy === 'status' ? order : 'asc'}
                    onClick={() => handleRequestSort('status')}
                  >
                    <strong>Status</strong>
                  </TableSortLabel>
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {paginatedLeads.map((lead) => (
                <TableRow key={lead.id} hover>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <BusinessIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                      <Typography 
                        variant="subtitle2"
                        onClick={() => handleProjectSelect(lead.id)}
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
                        {lead.name}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{lead.location_city || 'N/A'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{lead.location_state || 'N/A'}</Typography>
                  </TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <PersonIcon sx={{ mr: 1, color: 'gray' }} />
                      <Typography variant="subtitle2">{lead.client_name}</Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                      {lead.parent_trade || 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {lead.due_date ? new Date(lead.due_date).toLocaleDateString() : 'N/A'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={lead.status?.replace('_', ' ').toUpperCase() || 'UNKNOWN'}
                      size="small"
                      sx={{
                        backgroundColor: getStatusColor(lead.status),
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
            count={Math.ceil(leads.length / rowsPerPage)}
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

      {/* Add/Edit Lead Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="md" fullWidth>
        <DialogTitle>
          {editingLead ? 'Edit Lead' : 'Add New Lead'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 1 }}>
            <TextField
              label="Project Name"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              fullWidth
            />
            <TextField
              label="Client Company"
              value={formData.client_name}
              onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
              fullWidth
            />
            <TextField
              label="Project City"
              value={formData.location_city}
              onChange={(e) => setFormData({ ...formData, location_city: e.target.value })}
              fullWidth
            />
            <TextField
              label="Project State"
              value={formData.location_state}
              onChange={(e) => setFormData({ ...formData, location_state: e.target.value })}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Project Type</InputLabel>
              <Select
                value={formData.project_type}
                onChange={(e) => setFormData({ ...formData, project_type: e.target.value })}
              >
                {projectTypes.map((type) => (
                  <MenuItem key={type} value={type}>{type}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Bid Due Date"
              type="date"
              value={formData.due_date}
              onChange={(e) => setFormData({ ...formData, due_date: e.target.value })}
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
            <FormControl fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              >
                {leadStatuses.map((status) => (
                  <MenuItem key={status} value={status}>
                    {status.replace('_', ' ').toUpperCase()}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Source</InputLabel>
              <Select
                value={formData.source}
                onChange={(e) => setFormData({ ...formData, source: e.target.value })}
              >
                {leadSources.map((source) => (
                  <MenuItem key={source} value={source}>{source}</MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Follow Up Date"
              type="date"
              value={formData.follow_up_date}
              onChange={(e) => setFormData({ ...formData, follow_up_date: e.target.value })}
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
          </Box>
          <TextField
            label="Notes"
            multiline
            rows={3}
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            fullWidth
            sx={{ mt: 2 }}
          />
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
            {editingLead ? 'Update' : 'Add'} Lead
          </Button>
        </DialogActions>
      </Dialog>
        </Box>
      )}
    </>
  );
};

export default Leads;
