import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  IconButton,
  TextField,
  Grid,
  CircularProgress,
  Alert,
  Divider,
} from '@mui/material';
import {
  Visibility,
  Edit,
  Business,
  LocationOn,
  CalendarToday,
} from '@mui/icons-material';
import api from '../services/api';

interface Lead {
  id: number;
  projectNumber: string;
  projectName: string;
  clientName: string;
  status: string;
  submissionState: string;
  priority: string;
  dueDate: string;
  estimatedValue: number;
  winProbability: number;
  location: string;
  locationCity: string;
  locationState: string;
  trade: string;
  marketSector: string;
  architect: string;
  engineer: string;
  createdAt: string;
}

const LeadsMinimalist: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clientFilter, setClientFilter] = useState('');
  const [tradeFilter, setTradeFilter] = useState('');

  const fetchLeads = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const filters: { client?: string; trade_name?: string } = {};
      if (clientFilter) filters.client = clientFilter;
      if (tradeFilter) filters.trade_name = tradeFilter;
      
      const response = await api.getLeads(filters);
      setLeads(response.data || []);
      setError(null);
    } catch (err: any) {
      setError(`Failed to load leads: ${err.response?.data?.message || err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeads();
  }, [clientFilter, tradeFilter]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString();
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'active': return 'success';
      case 'pending': return 'warning';
      case 'undecided': return 'info';
      default: return 'default';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'high': return 'error';
      case 'medium': return 'warning';
      case 'low': return 'success';
      default: return 'default';
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ maxWidth: 1400, mx: 'auto', p: 4 }}>
      {/* Header */}
      <Box sx={{ mb: 6, textAlign: 'center' }}>
        <Typography 
          variant="h2" 
          component="h1" 
          sx={{ 
            fontWeight: 300,
            color: '#333',
            mb: 1,
            letterSpacing: '-0.02em'
          }}
        >
          Leads
        </Typography>
        <Typography variant="body1" sx={{ color: '#666', maxWidth: 600, mx: 'auto' }}>
          Projects with undecided submission status that are not archived.
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Filters */}
      <Box sx={{ mb: 4 }}>
        <Grid container spacing={3} justifyContent="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Filter by Client"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              variant="outlined"
              size="small"
              sx={{
                '& .MuiOutlinedInput-root': {
                  '& fieldset': { borderColor: '#e0e0e0' },
                  '&:hover fieldset': { bordercolor: 'primary.main' },
                  '&.Mui-focused fieldset': { bordercolor: 'primary.main' },
                }
              }}
            />
          </Grid>
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Filter by Trade"
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              variant="outlined"
              size="small"
              sx={{
                '& .MuiOutlinedInput-root': {
                  '& fieldset': { borderColor: '#e0e0e0' },
                  '&:hover fieldset': { bordercolor: 'primary.main' },
                  '&.Mui-focused fieldset': { bordercolor: 'primary.main' },
                }
              }}
            />
          </Grid>
        </Grid>
      </Box>

      {/* Leads Table */}
      <Paper elevation={0} sx={{ border: '1px solid #e0e0e0', borderRadius: 0 }}>
        <TableContainer>
          <Table sx={{ minWidth: 650 }}>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#fafafa' }}>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Project</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Client</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Location</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Value</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Priority</TableCell>
                <TableCell sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Due Date</TableCell>
                <TableCell align="center" sx={{ fontWeight: 600, color: '#333', border: 'none' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {leads.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 6, border: 'none' }}>
                    <Typography variant="h6" color="text.secondary" gutterBottom>
                      No leads found
                    </Typography>
                    <Typography color="text.secondary">
                      No leads match your current criteria.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                leads.map((lead, index) => (
                  <TableRow 
                    key={lead.id} 
                    sx={{ 
                      '&:hover': { backgroundColor: 'rgba(217, 119, 87, 0.02)' },
                      borderBottom: index === leads.length - 1 ? 'none' : '1px solid #f0f0f0'
                    }}
                  >
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Box>
                        <Typography
                          variant="subtitle2"
                          fontWeight={600}
                          component={Link}
                          to={`/project/${lead.id}`}
                          sx={{
                            color: '#333',
                            textDecoration: 'none',
                            '&:hover': { color: 'primary.main' },
                          }}
                        >
                          {lead.projectName}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          #{lead.projectNumber || lead.id}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Box display="flex" alignItems="center" gap={1}>
                        <Business fontSize="small" sx={{ color: '#999' }} />
                        <Typography variant="body2">
                          {lead.clientName || 'N/A'}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Box display="flex" alignItems="center" gap={1}>
                        <LocationOn fontSize="small" sx={{ color: '#999' }} />
                        <Typography variant="body2">
                          {lead.locationCity && lead.locationState
                            ? `${lead.locationCity}, ${lead.locationState}`
                            : lead.location || 'N/A'
                          }
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Typography variant="body2" fontWeight={500}>
                        {formatCurrency(lead.estimatedValue)}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Chip
                        label={lead.status || 'Undecided'}
                        color={getStatusColor(lead.status)}
                        size="small"
                        variant="outlined"
                        sx={{ borderRadius: 1 }}
                      />
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Chip
                        label={lead.priority || 'Unknown'}
                        color={getPriorityColor(lead.priority)}
                        size="small"
                        variant="outlined"
                        sx={{ borderRadius: 1 }}
                      />
                    </TableCell>
                    <TableCell sx={{ border: 'none', py: 2 }}>
                      <Box display="flex" alignItems="center" gap={1}>
                        <CalendarToday fontSize="small" sx={{ color: '#999' }} />
                        <Typography variant="body2">
                          {formatDate(lead.dueDate)}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell align="center" sx={{ border: 'none', py: 2 }}>
                      <Box display="flex" gap={0.5} justifyContent="center">
                        <IconButton
                          size="small"
                          component={Link}
                          to={`/project/${lead.id}`}
                          sx={{ color: '#666', '&:hover': { color: 'primary.main' } }}
                        >
                          <Visibility fontSize="small" />
                        </IconButton>
                        <IconButton 
                          size="small" 
                          sx={{ color: '#666', '&:hover': { color: 'primary.main' } }}
                        >
                          <Edit fontSize="small" />
                        </IconButton>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Summary Stats */}
      {leads.length > 0 && (
        <Box sx={{ mt: 6 }}>
          <Divider sx={{ mb: 3 }} />
          <Grid container spacing={4} justifyContent="center">
            <Grid item xs={12} md={4} textAlign="center">
              <Typography variant="h3" fontWeight={300} color="primary">
                {leads.length}
              </Typography>
              <Typography variant="body2" color="text.secondary" textTransform="uppercase" letterSpacing={1}>
                Total Leads
              </Typography>
            </Grid>
            <Grid item xs={12} md={4} textAlign="center">
              <Typography variant="h3" fontWeight={300} color="primary">
                {formatCurrency(leads.reduce((sum, lead) => sum + lead.estimatedValue, 0))}
              </Typography>
              <Typography variant="body2" color="text.secondary" textTransform="uppercase" letterSpacing={1}>
                Total Est. Value
              </Typography>
            </Grid>
            <Grid item xs={12} md={4} textAlign="center">
              <Typography variant="h3" fontWeight={300} color="primary">
                {leads.length > 0 
                  ? `${Math.round(leads.reduce((sum, lead) => sum + (lead.winProbability || 0), 0) / leads.length)}%`
                  : '0%'
                }
              </Typography>
              <Typography variant="body2" color="text.secondary" textTransform="uppercase" letterSpacing={1}>
                Avg. Win Probability
              </Typography>
            </Grid>
          </Grid>
        </Box>
      )}
    </Box>
  );
};

export default LeadsMinimalist;

