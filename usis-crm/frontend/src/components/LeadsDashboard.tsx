import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Grid,
  Card,
  CardContent,
  CardActions,
  Button,
  Chip,
  Avatar,
  LinearProgress,
  Paper,
  TextField,
  InputAdornment,
  Stack,
  Divider,
  CircularProgress,
  Alert,
} from '@mui/material';
import {
  Search,
  TrendingUp,
  Business,
  LocationOn,
  CalendarToday,
  AttachMoney,
  Assignment,
  Visibility,
  Edit,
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

const LeadsDashboard: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');

  const fetchLeads = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.getLeads();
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
  }, []);

  const filteredLeads = leads.filter(lead => {
    const matchesSearch = searchTerm === '' || 
      lead.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      lead.clientName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      lead.trade.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesFilter = selectedFilter === 'all' || lead.priority?.toLowerCase() === selectedFilter;

    return matchesSearch && matchesFilter;
  });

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
      case 'active': return '#4caf50';
      case 'pending': return '#ff9800';
      case 'undecided': return '#2196f3';
      default: return '#757575';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority?.toLowerCase()) {
      case 'high': return '#f44336';
      case 'medium': return '#ff9800';
      case 'low': return '#4caf50';
      default: return '#757575';
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(word => word.charAt(0))
      .join('')
      .toUpperCase()
      .substring(0, 2);
  };

  const totalValue = filteredLeads.reduce((sum, lead) => sum + lead.estimatedValue, 0);
  const avgWinProbability = filteredLeads.length > 0
    ? filteredLeads.reduce((sum, lead) => sum + (lead.winProbability || 0), 0) / filteredLeads.length
    : 0;

  const priorityCounts = {
    high: filteredLeads.filter(lead => lead.priority?.toLowerCase() === 'high').length,
    medium: filteredLeads.filter(lead => lead.priority?.toLowerCase() === 'medium').length,
    low: filteredLeads.filter(lead => lead.priority?.toLowerCase() === 'low').length,
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 4, backgroundColor: '#f8f9fa', minHeight: '100vh' }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" fontWeight={700} color="text.primary" gutterBottom>
          Leads Dashboard
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Overview of all active leads and opportunities
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', background: 'linear-gradient(135deg, #191970 0%, #4a5a9a 100%)' }}>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="h4" fontWeight={700} color="white">
                    {filteredLeads.length}
                  </Typography>
                  <Typography variant="body2" color="rgba(255,255,255,0.8)">
                    Total Leads
                  </Typography>
                </Box>
                <Assignment sx={{ fontSize: 40, color: 'rgba(255,255,255,0.8)' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', background: 'linear-gradient(135deg, #4caf50 0%, #66bb6a 100%)' }}>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="h4" fontWeight={700} color="white">
                    {formatCurrency(totalValue)}
                  </Typography>
                  <Typography variant="body2" color="rgba(255,255,255,0.8)">
                    Total Value
                  </Typography>
                </Box>
                <AttachMoney sx={{ fontSize: 40, color: 'rgba(255,255,255,0.8)' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', background: 'linear-gradient(135deg, #2196f3 0%, #42a5f5 100%)' }}>
            <CardContent>
              <Box display="flex" alignItems="center" justifyContent="space-between">
                <Box>
                  <Typography variant="h4" fontWeight={700} color="white">
                    {Math.round(avgWinProbability)}%
                  </Typography>
                  <Typography variant="body2" color="rgba(255,255,255,0.8)">
                    Avg. Win Rate
                  </Typography>
                </Box>
                <TrendingUp sx={{ fontSize: 40, color: 'rgba(255,255,255,0.8)' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Priority Breakdown
              </Typography>
              <Stack spacing={2}>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Box display="flex" alignItems="center" gap={1}>
                    <Box sx={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#f44336' }} />
                    <Typography variant="body2">High</Typography>
                  </Box>
                  <Typography variant="body2" fontWeight={600}>{priorityCounts.high}</Typography>
                </Box>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Box display="flex" alignItems="center" gap={1}>
                    <Box sx={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#ff9800' }} />
                    <Typography variant="body2">Medium</Typography>
                  </Box>
                  <Typography variant="body2" fontWeight={600}>{priorityCounts.medium}</Typography>
                </Box>
                <Box display="flex" justifyContent="space-between" alignItems="center">
                  <Box display="flex" alignItems="center" gap={1}>
                    <Box sx={{ width: 12, height: 12, borderRadius: '50%', backgroundColor: '#4caf50' }} />
                    <Typography variant="body2">Low</Typography>
                  </Box>
                  <Typography variant="body2" fontWeight={600}>{priorityCounts.low}</Typography>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Search and Filters */}
      <Paper sx={{ p: 3, mb: 4 }}>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              placeholder="Search leads..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <Stack direction="row" spacing={1}>
              <Chip
                label="All"
                onClick={() => setSelectedFilter('all')}
                color={selectedFilter === 'all' ? 'primary' : 'default'}
                variant={selectedFilter === 'all' ? 'filled' : 'outlined'}
              />
              <Chip
                label="High Priority"
                onClick={() => setSelectedFilter('high')}
                color={selectedFilter === 'high' ? 'primary' : 'default'}
                variant={selectedFilter === 'high' ? 'filled' : 'outlined'}
              />
              <Chip
                label="Medium Priority"
                onClick={() => setSelectedFilter('medium')}
                color={selectedFilter === 'medium' ? 'primary' : 'default'}
                variant={selectedFilter === 'medium' ? 'filled' : 'outlined'}
              />
              <Chip
                label="Low Priority"
                onClick={() => setSelectedFilter('low')}
                color={selectedFilter === 'low' ? 'primary' : 'default'}
                variant={selectedFilter === 'low' ? 'filled' : 'outlined'}
              />
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      {/* Leads Grid */}
      <Grid container spacing={3}>
        {filteredLeads.length === 0 ? (
          <Grid item xs={12}>
            <Paper sx={{ p: 6, textAlign: 'center' }}>
              <Typography variant="h6" color="text.secondary" gutterBottom>
                No leads found
              </Typography>
              <Typography color="text.secondary">
                No leads match your current search and filter criteria.
              </Typography>
            </Paper>
          </Grid>
        ) : (
          filteredLeads.map((lead) => (
            <Grid item xs={12} sm={6} lg={4} key={lead.id}>
              <Card 
                sx={{ 
                  height: '100%',
                  display: 'flex',
                  flexDirection: 'column',
                  transition: 'all 0.3s ease',
                  '&:hover': {
                    transform: 'translateY(-4px)',
                    boxShadow: 6,
                  }
                }}
              >
                <CardContent sx={{ flexGrow: 1 }}>
                  {/* Header */}
                  <Box display="flex" alignItems="center" gap={2} mb={2}>
                    <Avatar
                      sx={{
                        bgcolor: getStatusColor(lead.status),
                        width: 48,
                        height: 48,
                        fontSize: '1.1rem',
                        fontWeight: 600,
                      }}
                    >
                      {getInitials(lead.projectName)}
                    </Avatar>
                    <Box flex={1}>
                      <Typography 
                        variant="h6" 
                        component={Link}
                        to={`/project/${lead.id}`}
                        sx={{
                          color: 'text.primary',
                          textDecoration: 'none',
                          '&:hover': { color: 'primary.main' },
                          fontWeight: 600,
                          lineHeight: 1.2,
                        }}
                      >
                        {lead.projectName}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        #{lead.projectNumber || lead.id}
                      </Typography>
                    </Box>
                    <Chip
                      label={lead.priority || 'Unknown'}
                      size="small"
                      sx={{
                        backgroundColor: getPriorityColor(lead.priority),
                        color: 'white',
                        fontWeight: 600,
                      }}
                    />
                  </Box>

                  {/* Client and Location */}
                  <Stack spacing={1} mb={2}>
                    <Box display="flex" alignItems="center" gap={1}>
                      <Business fontSize="small" sx={{ color: 'primary.main' }} />
                      <Typography variant="body2" color="text.secondary">
                        {lead.clientName || 'N/A'}
                      </Typography>
                    </Box>
                    <Box display="flex" alignItems="center" gap={1}>
                      <LocationOn fontSize="small" sx={{ color: 'primary.main' }} />
                      <Typography variant="body2" color="text.secondary">
                        {lead.locationCity && lead.locationState
                          ? `${lead.locationCity}, ${lead.locationState}`
                          : lead.location || 'N/A'
                        }
                      </Typography>
                    </Box>
                    <Box display="flex" alignItems="center" gap={1}>
                      <CalendarToday fontSize="small" sx={{ color: 'primary.main' }} />
                      <Typography variant="body2" color="text.secondary">
                        Due: {formatDate(lead.dueDate)}
                      </Typography>
                    </Box>
                  </Stack>

                  {/* Value and Win Probability */}
                  <Box mb={2}>
                    <Typography variant="h5" fontWeight={700} color="primary" gutterBottom>
                      {formatCurrency(lead.estimatedValue)}
                    </Typography>
                    <Box mb={1}>
                      <Box display="flex" justifyContent="space-between" alignItems="center" mb={0.5}>
                        <Typography variant="body2" color="text.secondary">
                          Win Probability
                        </Typography>
                        <Typography variant="body2" fontWeight={600}>
                          {lead.winProbability || 0}%
                        </Typography>
                      </Box>
                      <LinearProgress
                        variant="determinate"
                        value={lead.winProbability || 0}
                        sx={{
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: 'rgba(217, 119, 87, 0.2)',
                          '& .MuiLinearProgress-bar': {
                            backgroundColor: 'primary.main',
                            borderRadius: 3,
                          },
                        }}
                      />
                    </Box>
                  </Box>

                  {/* Status */}
                  <Chip
                    label={lead.status || 'Undecided'}
                    size="small"
                    variant="outlined"
                    sx={{
                      borderColor: getStatusColor(lead.status),
                      color: getStatusColor(lead.status),
                    }}
                  />
                </CardContent>

                <Divider />
                <CardActions sx={{ justifyContent: 'space-between', px: 2 }}>
                  <Button
                    size="small"
                    startIcon={<Visibility />}
                    component={Link}
                    to={`/project/${lead.id}`}
                    sx={{ color: 'primary.main' }}
                  >
                    View
                  </Button>
                  <Button
                    size="small"
                    startIcon={<Edit />}
                    sx={{ color: '#666' }}
                  >
                    Edit
                  </Button>
                </CardActions>
              </Card>
            </Grid>
          ))
        )}
      </Grid>
    </Box>
  );
};

export default LeadsDashboard;

