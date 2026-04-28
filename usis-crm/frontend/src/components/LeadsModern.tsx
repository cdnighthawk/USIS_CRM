import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Card,
  CardContent,
  CardActions,
  Chip,
  IconButton,
  Tooltip,
  TextField,
  Grid,
  CircularProgress,
  Alert,
  Button,
  Avatar,
  LinearProgress,
} from '@mui/material';
import {
  Visibility,
  Edit,
  Business,
  LocationOn,
  CalendarToday,
  AttachMoney,
  TrendingUp,
  Search,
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

const LeadsModern: React.FC = () => {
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
      case 'active': return '#4CAF50';
      case 'pending': return '#FF9800';
      case 'undecided': return '#2196F3';
      default: return '#9E9E9E';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'high': return '#f44336';
      case 'medium': return '#ff9800';
      case 'low': return '#4caf50';
      default: return '#9e9e9e';
    }
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress size={60} sx={{ color: 'primary.main' }} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, backgroundColor: '#f8f9fa', minHeight: '100vh' }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography 
          variant="h3" 
          component="h1" 
          sx={{ 
            mb: 1, 
            color: 'text.primary',
            fontWeight: 700,
            background: 'linear-gradient(45deg, #0d0d4a 30%, #191970 90%)',
            backgroundClip: 'text',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
          }}
        >
          Sales Opportunities
        </Typography>
        
        <Typography variant="h6" sx={{ color: '#6c757d', fontWeight: 400 }}>
          Track and manage your potential projects
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3, borderRadius: 2 }}>
          {error}
        </Alert>
      )}

      {/* Filters */}
      <Box sx={{ mb: 4 }}>
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              placeholder="Search by client name..."
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              InputProps={{
                startAdornment: <Search sx={{ color: 'primary.main', mr: 1 }} />,
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: 3,
                  backgroundColor: 'white',
                  '&:hover .MuiOutlinedInput-notchedOutline': {
                    bordercolor: 'primary.main',
                  },
                  '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                    bordercolor: 'primary.main',
                  }
                }
              }}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              placeholder="Filter by trade..."
              value={tradeFilter}
              onChange={(e) => setTradeFilter(e.target.value)}
              InputProps={{
                startAdornment: <Search sx={{ color: 'primary.main', mr: 1 }} />,
              }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  borderRadius: 3,
                  backgroundColor: 'white',
                  '&:hover .MuiOutlinedInput-notchedOutline': {
                    bordercolor: 'primary.main',
                  },
                  '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                    bordercolor: 'primary.main',
                  }
                }
              }}
            />
          </Grid>
        </Grid>
      </Box>

      {/* Lead Cards */}
      <Grid container spacing={3}>
        {leads.map((lead) => (
          <Grid item xs={12} lg={6} xl={4} key={lead.id}>
            <Card 
              sx={{ 
                height: '100%',
                borderRadius: 3,
                boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
                transition: 'all 0.3s ease',
                '&:hover': {
                  transform: 'translateY(-4px)',
                  boxShadow: '0 8px 40px rgba(0,0,0,0.12)',
                }
              }}
            >
              <CardContent sx={{ p: 3 }}>
                {/* Header */}
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', mb: 2 }}>
                  <Box sx={{ flex: 1 }}>
                    <Typography 
                      variant="h6" 
                      component={Link}
                      to={`/project/${lead.id}`}
                      sx={{
                        color: 'text.primary',
                        textDecoration: 'none',
                        fontWeight: 600,
                        '&:hover': { color: 'primary.main' },
                        display: 'block',
                        mb: 0.5
                      }}
                    >
                      {lead.projectName}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      #{lead.projectNumber || lead.id}
                    </Typography>
                  </Box>
                  <Chip
                    size="small"
                    label={lead.priority || 'Medium'}
                    sx={{
                      backgroundColor: getPriorityColor(lead.priority),
                      color: 'white',
                      fontWeight: 600,
                    }}
                  />
                </Box>

                {/* Client & Location */}
                <Box sx={{ mb: 2 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <Business sx={{ fontSize: 16, color: 'primary.main', mr: 1 }} />
                    <Typography variant="body2" fontWeight={500}>
                      {lead.clientName || 'N/A'}
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <LocationOn sx={{ fontSize: 16, color: 'primary.main', mr: 1 }} />
                    <Typography variant="body2" color="text.secondary">
                      {lead.locationCity && lead.locationState
                        ? `${lead.locationCity}, ${lead.locationState}`
                        : lead.location || 'N/A'
                      }
                    </Typography>
                  </Box>
                  <Box sx={{ display: 'flex', alignItems: 'center' }}>
                    <CalendarToday sx={{ fontSize: 16, color: 'primary.main', mr: 1 }} />
                    <Typography variant="body2" color="text.secondary">
                      Due: {formatDate(lead.dueDate)}
                    </Typography>
                  </Box>
                </Box>

                {/* Value & Probability */}
                <Box sx={{ mb: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                    <Typography variant="body2" color="text.secondary">Value</Typography>
                    <Typography variant="h6" color="primary" fontWeight={600}>
                      {formatCurrency(lead.estimatedValue)}
                    </Typography>
                  </Box>
                  
                  {lead.winProbability > 0 && (
                    <Box>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.5 }}>
                        <Typography variant="body2" color="text.secondary">Win Probability</Typography>
                        <Typography variant="body2" fontWeight={600}>
                          {lead.winProbability}%
                        </Typography>
                      </Box>
                      <LinearProgress
                        variant="determinate"
                        value={lead.winProbability}
                        sx={{
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: '#e0e0e0',
                          '& .MuiLinearProgress-bar': {
                            backgroundColor: lead.winProbability > 70 ? '#4CAF50' : 
                                           lead.winProbability > 40 ? '#FF9800' : '#f44336',
                            borderRadius: 3,
                          }
                        }}
                      />
                    </Box>
                  )}
                </Box>

                {/* Status */}
                <Box sx={{ mb: 2 }}>
                  <Chip
                    label={lead.status || 'Undecided'}
                    size="small"
                    sx={{
                      backgroundColor: getStatusColor(lead.status),
                      color: 'white',
                      fontWeight: 500,
                    }}
                  />
                </Box>
              </CardContent>

              <CardActions sx={{ px: 3, pb: 3, pt: 0 }}>
                <Button
                  component={Link}
                  to={`/project/${lead.id}`}
                  variant="contained"
                  size="small"
                  startIcon={<Visibility />}
                  sx={{
                    backgroundColor: 'primary.main',
                    '&:hover': { backgroundColor: '#a67600' },
                    borderRadius: 2,
                    textTransform: 'none',
                    fontWeight: 500,
                  }}
                >
                  View Details
                </Button>
                <IconButton 
                  size="small" 
                  sx={{ 
                    ml: 'auto',
                    color: '#6c757d',
                    '&:hover': { color: 'primary.main' }
                  }}
                >
                  <Edit fontSize="small" />
                </IconButton>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Summary Stats */}
      {leads.length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={4}>
              <Card sx={{ p: 3, borderRadius: 3, background: 'linear-gradient(135deg, #FF8C00 0%, #D4A622 100%)', color: 'white' }}>
                <Typography variant="h4" fontWeight="bold">
                  {leads.length}
                </Typography>
                <Typography variant="body1">Total Opportunities</Typography>
              </Card>
            </Grid>
            <Grid item xs={12} md={4}>
              <Card sx={{ p: 3, borderRadius: 3, background: 'linear-gradient(135deg, #0d0d4a 0%, #191970 100%)', color: 'white' }}>
                <Typography variant="h4" fontWeight="bold">
                  {formatCurrency(leads.reduce((sum, lead) => sum + lead.estimatedValue, 0))}
                </Typography>
                <Typography variant="body1">Total Pipeline Value</Typography>
              </Card>
            </Grid>
            <Grid item xs={12} md={4}>
              <Card sx={{ p: 3, borderRadius: 3, background: 'linear-gradient(135deg, #4CAF50 0%, #66BB6A 100%)', color: 'white' }}>
                <Typography variant="h4" fontWeight="bold">
                  {leads.length > 0 
                    ? `${Math.round(leads.reduce((sum, lead) => sum + (lead.winProbability || 0), 0) / leads.length)}%`
                    : '0%'
                  }
                </Typography>
                <Typography variant="body1">Avg Win Rate</Typography>
              </Card>
            </Grid>
          </Grid>
        </Box>
      )}
    </Box>
  );
};

export default LeadsModern;

