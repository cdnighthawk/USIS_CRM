import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  Alert,
  Pagination,
  Grid,
  Tabs,
  Tab,
  LinearProgress,
  SpeedDial,
  SpeedDialAction,
  SpeedDialIcon,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  ContentCopy as CopyIcon,
  Print as PrintIcon,
  Email as EmailIcon,
  Archive as ArchiveIcon,
  FileCopy as FileCopyIcon,
  Assignment as TemplateIcon,
} from '@mui/icons-material';

interface Estimate {
  id: string;
  estimate_number: string;
  project_name: string;
  client_name: string;
  description: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'ARCHIVED';
  total_labor_hours: number;
  total_material_cost: number;
  total_equipment_cost: number;
  total_subcontractor_cost: number;
  markup_percentage: number;
  total_cost: number;
  bid_date: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  version: number;
  template_id: string | null;
}

interface EstimateFormData {
  project_name: string;
  client_name: string;
  description: string;
  bid_date: string | null;
  markup_percentage: number;
  template_id: string | null;
}

interface EstimateTemplate {
  id: string;
  name: string;
  description: string;
  created_at: string;
}

const EstimatesDashboard: React.FC = () => {
  const [estimates, setEstimates] = useState<Estimate[]>([]);
  const [templates, setTemplates] = useState<EstimateTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [activeTab, setActiveTab] = useState(0);
  const [speedDialOpen, setSpeedDialOpen] = useState(false);
  
  // Dialog states
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState<'add' | 'edit' | 'copy'>('add');
  const [selectedEstimate, setSelectedEstimate] = useState<Estimate | null>(null);
  const [formData, setFormData] = useState<EstimateFormData>({
    project_name: '',
    client_name: '',
    description: '',
    bid_date: null,
    markup_percentage: 15,
    template_id: null,
  });

  // Analytics states
  const [analytics, setAnalytics] = useState<any>(null);

  // Alert states
  const [alert, setAlert] = useState<{ type: 'success' | 'error' | 'info' | 'warning'; message: string } | null>(null);

  useEffect(() => {
    fetchEstimates();
    fetchTemplates();
    fetchAnalytics();
  }, [currentPage, searchTerm, statusFilter]);

  const fetchEstimates = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: currentPage.toString(),
        limit: '20',
      });

      if (searchTerm) params.append('search', searchTerm);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);

      const response = await fetch(`/api/estimates-enhanced?${params}`);
      if (!response.ok) throw new Error('Failed to fetch estimates');
      
      const data = await response.json();
      setEstimates(data.estimates);
      setTotalPages(data.totalPages);
    } catch (error) {
      console.error('Error fetching estimates:', error);
      setAlert({ type: 'error', message: 'Failed to fetch estimates' });
    } finally {
      setLoading(false);
    }
  };

  const fetchTemplates = async () => {
    try {
      const response = await fetch('/api/estimates-enhanced/templates');
      if (!response.ok) throw new Error('Failed to fetch templates');
      
      const data = await response.json();
      setTemplates(data.templates);
    } catch (error) {
      console.error('Error fetching templates:', error);
    }
  };

  const fetchAnalytics = async () => {
    try {
      const response = await fetch('/api/estimates-enhanced/analytics');
      if (!response.ok) throw new Error('Failed to fetch analytics');
      
      const data = await response.json();
      setAnalytics(data);
    } catch (error) {
      console.error('Error fetching analytics:', error);
    }
  };

  const handleSearch = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(event.target.value);
    setCurrentPage(1);
  };

  const handleStatusFilter = (status: string) => {
    setStatusFilter(status);
    setCurrentPage(1);
  };

  const handleAddEstimate = () => {
    setDialogMode('add');
    setFormData({
      project_name: '',
      client_name: '',
      description: '',
      bid_date: null,
      markup_percentage: 15,
      template_id: null,
    });
    setOpenDialog(true);
  };

  const handleEditEstimate = (estimate: Estimate) => {
    setDialogMode('edit');
    setSelectedEstimate(estimate);
    setFormData({
      project_name: estimate.project_name,
      client_name: estimate.client_name,
      description: estimate.description,
      bid_date: estimate.bid_date ? estimate.bid_date.split('T')[0] : null,
      markup_percentage: estimate.markup_percentage,
      template_id: estimate.template_id,
    });
    setOpenDialog(true);
  };

  const handleCopyEstimate = (estimate: Estimate) => {
    setDialogMode('copy');
    setSelectedEstimate(estimate);
    setFormData({
      project_name: `${estimate.project_name} (Copy)`,
      client_name: estimate.client_name,
      description: estimate.description,
      bid_date: null,
      markup_percentage: estimate.markup_percentage,
      template_id: null,
    });
    setOpenDialog(true);
  };

  const handleSubmitEstimate = async () => {
    try {
      let url = '/api/estimates-enhanced';
      let method = 'POST';
      let body: any = { ...formData };

      if (dialogMode === 'edit' && selectedEstimate) {
        url = `/api/estimates-enhanced/${selectedEstimate.id}`;
        method = 'PUT';
      } else if (dialogMode === 'copy' && selectedEstimate) {
        url = `/api/estimates-enhanced/${selectedEstimate.id}/copy`;
        method = 'POST';
      }

      if (body.bid_date) {
        body.bid_date = new Date(body.bid_date).toISOString();
      }

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to save estimate');
      }

      const action = dialogMode === 'add' ? 'created' : dialogMode === 'edit' ? 'updated' : 'copied';
      setAlert({ type: 'success', message: `Estimate ${action} successfully` });
      setOpenDialog(false);
      fetchEstimates();
      fetchAnalytics();
    } catch (error) {
      console.error('Error saving estimate:', error);
      setAlert({ type: 'error', message: error instanceof Error ? error.message : 'Failed to save estimate' });
    }
  };

  const handleDeleteEstimate = async (id: string) => {
    if (!confirm('Are you sure you want to delete this estimate?')) return;

    try {
      const response = await fetch(`/api/estimates-enhanced/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete estimate');
      
      setAlert({ type: 'success', message: 'Estimate deleted successfully' });
      fetchEstimates();
      fetchAnalytics();
    } catch (error) {
      console.error('Error deleting estimate:', error);
      setAlert({ type: 'error', message: 'Failed to delete estimate' });
    }
  };

  const handleArchiveEstimate = async (id: string) => {
    try {
      const response = await fetch(`/api/estimates-enhanced/${id}/archive`, { method: 'POST' });
      if (!response.ok) throw new Error('Failed to archive estimate');
      
      setAlert({ type: 'success', message: 'Estimate archived successfully' });
      fetchEstimates();
    } catch (error) {
      console.error('Error archiving estimate:', error);
      setAlert({ type: 'error', message: 'Failed to archive estimate' });
    }
  };

  const getStatusColor = (status: string): "default" | "primary" | "secondary" | "error" | "info" | "success" | "warning" => {
    switch (status) {
      case 'DRAFT': return 'default';
      case 'IN_PROGRESS': return 'info';
      case 'PENDING_REVIEW': return 'warning';
      case 'APPROVED': return 'success';
      case 'REJECTED': return 'error';
      case 'ARCHIVED': return 'secondary';
      default: return 'default';
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const renderAnalytics = () => {
    if (!analytics) return null;

    return (
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Estimates Analytics
          </Typography>
          <Grid container spacing={3}>
            <Grid item xs={12} md={3}>
              <Box textAlign="center">
                <Typography variant="h4" color="primary">
                  {analytics.total_estimates}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Total Estimates
                </Typography>
              </Box>
            </Grid>
            <Grid item xs={12} md={3}>
              <Box textAlign="center">
                <Typography variant="h4" color="success.main">
                  {formatCurrency(analytics.total_value)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Total Value
                </Typography>
              </Box>
            </Grid>
            <Grid item xs={12} md={3}>
              <Box textAlign="center">
                <Typography variant="h4" color="warning.main">
                  {analytics.pending_estimates}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Pending Review
                </Typography>
              </Box>
            </Grid>
            <Grid item xs={12} md={3}>
              <Box textAlign="center">
                <Typography variant="h4" color="info.main">
                  {analytics.avg_markup}%
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Average Markup
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </CardContent>
      </Card>
    );
  };

  const renderEstimatesTable = () => (
    <TableContainer component={Paper}>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>Estimate #</TableCell>
            <TableCell>Project</TableCell>
            <TableCell>Client</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Total Cost</TableCell>
            <TableCell>Bid Date</TableCell>
            <TableCell>Version</TableCell>
            <TableCell>Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {estimates.map((estimate) => (
            <TableRow key={estimate.id}>
              <TableCell>
                <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 'bold' }}>
                  {estimate.estimate_number}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                  {estimate.project_name}
                </Typography>
                {estimate.description && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {estimate.description.substring(0, 50)}...
                  </Typography>
                )}
              </TableCell>
              <TableCell>
                <Typography variant="body2">{estimate.client_name}</Typography>
              </TableCell>
              <TableCell>
                <Chip 
                  label={estimate.status.replace('_', ' ')} 
                  size="small" 
                  color={getStatusColor(estimate.status)}
                />
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                  {formatCurrency(estimate.total_cost)}
                </Typography>
                <Typography variant="caption" color="text.secondary" display="block">
                  {estimate.markup_percentage}% markup
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2">
                  {new Date(estimate.bid_date).toLocaleDateString()}
                </Typography>
              </TableCell>
              <TableCell>
                <Chip label={`v${estimate.version}`} size="small" variant="outlined" />
              </TableCell>
              <TableCell>
                <IconButton size="small" onClick={() => handleEditEstimate(estimate)}>
                  <EditIcon />
                </IconButton>
                <IconButton size="small" onClick={() => handleCopyEstimate(estimate)}>
                  <CopyIcon />
                </IconButton>
                {estimate.status !== 'ARCHIVED' ? (
                  <IconButton size="small" onClick={() => handleArchiveEstimate(estimate.id)}>
                    <ArchiveIcon />
                  </IconButton>
                ) : (
                  <IconButton size="small" onClick={() => handleDeleteEstimate(estimate.id)}>
                    <DeleteIcon />
                  </IconButton>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );

  const renderEstimatesCards = () => (
    <Grid container spacing={2}>
      {estimates.map((estimate) => (
        <Grid item xs={12} md={6} lg={4} key={estimate.id}>
          <Card>
            <CardContent>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                <Typography variant="h6" component="div" noWrap>
                  {estimate.project_name}
                </Typography>
                <Chip 
                  label={estimate.status.replace('_', ' ')} 
                  size="small" 
                  color={getStatusColor(estimate.status)}
                />
              </Box>
              
              <Typography variant="body2" color="text.secondary" gutterBottom>
                {estimate.estimate_number} • {estimate.client_name}
              </Typography>
              
              <Typography variant="body2" sx={{ mb: 2 }}>
                {estimate.description}
              </Typography>
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                <Typography variant="h6" color="primary">
                  {formatCurrency(estimate.total_cost)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Due: {new Date(estimate.bid_date).toLocaleDateString()}
                </Typography>
              </Box>
              
              <LinearProgress 
                variant="determinate" 
                value={estimate.status === 'DRAFT' ? 20 : estimate.status === 'IN_PROGRESS' ? 60 : 100} 
                sx={{ mb: 2 }}
              />
              
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <IconButton size="small" onClick={() => handleEditEstimate(estimate)}>
                  <EditIcon />
                </IconButton>
                <IconButton size="small" onClick={() => handleCopyEstimate(estimate)}>
                  <CopyIcon />
                </IconButton>
                <IconButton size="small">
                  <PrintIcon />
                </IconButton>
                <IconButton size="small">
                  <EmailIcon />
                </IconButton>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      ))}
    </Grid>
  );

  const speedDialActions = [
    { icon: <AddIcon />, name: 'New Estimate', onClick: handleAddEstimate },
    { icon: <TemplateIcon />, name: 'From Template', onClick: () => console.log('From template') },
    { icon: <FileCopyIcon />, name: 'Import', onClick: () => console.log('Import') },
  ];

  return (
    <Box sx={{ p: 3, position: 'relative' }}>
        {alert && (
          <Alert severity={alert.type} onClose={() => setAlert(null)} sx={{ mb: 2 }}>
            {alert.message}
          </Alert>
        )}

        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h4" component="h1" gutterBottom>
              Enhanced Estimates Dashboard
            </Typography>
            <Typography variant="body1" color="text.secondary" gutterBottom>
              Comprehensive estimate management with SCM-inspired features.
            </Typography>

            <Grid container spacing={2} alignItems="center" sx={{ mt: 2 }}>
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  placeholder="Search projects, clients..."
                  value={searchTerm}
                  onChange={handleSearch}
                />
              </Grid>
              <Grid item xs={12} md={3}>
                <FormControl fullWidth>
                  <InputLabel>Status Filter</InputLabel>
                  <Select
                    value={statusFilter}
                    onChange={(e) => handleStatusFilter(e.target.value)}
                    label="Status Filter"
                  >
                    <MenuItem value="ALL">All Statuses</MenuItem>
                    <MenuItem value="DRAFT">Draft</MenuItem>
                    <MenuItem value="IN_PROGRESS">In Progress</MenuItem>
                    <MenuItem value="PENDING_REVIEW">Pending Review</MenuItem>
                    <MenuItem value="APPROVED">Approved</MenuItem>
                    <MenuItem value="REJECTED">Rejected</MenuItem>
                    <MenuItem value="ARCHIVED">Archived</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={5}>
                <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <Tabs value={activeTab} onChange={(_, newValue) => setActiveTab(newValue)}>
                    <Tab label="Table View" />
                    <Tab label="Card View" />
                  </Tabs>
                </Box>
              </Grid>
            </Grid>
          </CardContent>
        </Card>

        {renderAnalytics()}

        {loading ? (
          <Typography>Loading estimates...</Typography>
        ) : (
          <>
            {activeTab === 0 ? renderEstimatesTable() : renderEstimatesCards()}
            
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={totalPages}
                page={currentPage}
                onChange={(_, value) => setCurrentPage(value)}
                color="primary"
              />
            </Box>
          </>
        )}

        {/* Speed Dial */}
        <SpeedDial
          ariaLabel="Estimate actions"
          sx={{ position: 'fixed', bottom: 16, right: 16 }}
          icon={<SpeedDialIcon />}
          open={speedDialOpen}
          onClose={() => setSpeedDialOpen(false)}
          onOpen={() => setSpeedDialOpen(true)}
        >
          {speedDialActions.map((action) => (
            <SpeedDialAction
              key={action.name}
              icon={action.icon}
              tooltipTitle={action.name}
              onClick={action.onClick}
            />
          ))}
        </SpeedDial>

        {/* Add/Edit Dialog */}
        <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="md" fullWidth>
          <DialogTitle>
            {dialogMode === 'add' ? 'Create New Estimate' : 
             dialogMode === 'edit' ? 'Edit Estimate' : 'Copy Estimate'}
          </DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Project Name"
                  value={formData.project_name}
                  onChange={(e) => setFormData({ ...formData, project_name: e.target.value })}
                  required
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Client Name"
                  value={formData.client_name}
                  onChange={(e) => setFormData({ ...formData, client_name: e.target.value })}
                  required
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  multiline
                  rows={3}
                  label="Project Description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Bid Date"
                  type="date"
                  value={formData.bid_date || ''}
                  onChange={(e) => setFormData({ ...formData, bid_date: e.target.value })}
                  InputLabelProps={{
                    shrink: true,
                  }}
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="Markup Percentage"
                  type="number"
                  value={formData.markup_percentage}
                  onChange={(e) => setFormData({ ...formData, markup_percentage: parseFloat(e.target.value) })}
                  inputProps={{ min: 0, max: 100, step: 0.1 }}
                />
              </Grid>
              {templates.length > 0 && (
                <Grid item xs={12}>
                  <FormControl fullWidth>
                    <InputLabel>Use Template (Optional)</InputLabel>
                    <Select
                      value={formData.template_id || ''}
                      onChange={(e) => setFormData({ ...formData, template_id: e.target.value || null })}
                      label="Use Template (Optional)"
                    >
                      <MenuItem value="">None</MenuItem>
                      {templates.map((template) => (
                        <MenuItem key={template.id} value={template.id}>
                          {template.name}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
              )}
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOpenDialog(false)}>Cancel</Button>
            <Button 
              onClick={handleSubmitEstimate} 
              variant="contained"
              disabled={!formData.project_name || !formData.client_name}
            >
              {dialogMode === 'add' ? 'Create Estimate' : 
               dialogMode === 'edit' ? 'Update Estimate' : 'Copy Estimate'}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
  );
};

export default EstimatesDashboard;
