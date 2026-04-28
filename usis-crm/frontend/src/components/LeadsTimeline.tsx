import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  Paper,
  Avatar,
  Chip,
  Button,
  TextField,
  Grid,
  CircularProgress,
  Alert,
  Stack,
  Divider,
  IconButton,
} from '@mui/material';
import {
  Business,
  LocationOn,
  CalendarToday,
  AttachMoney,
  TrendingUp,
  Visibility,
  Edit,
  Schedule,
  Assignment,
  Circle,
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

const LeadsTimeline: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<'dueDate' | 'value' | 'created'>('dueDate');
  const [searchTerm, setSearchTerm] = useState('');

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

  const filteredAndSortedLeads = leads
    .filter(lead => 
      searchTerm === '' || 
      lead.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      lead.clientName.toLowerCase().includes(searchTerm.toLowerCase())
    )
    .sort((a, b) => {
      switch (sortBy) {
        case 'dueDate':
          return new Date(a.dueDate || '').getTime() - new Date(b.dueDate || '').getTime();
        case 'value':
          return b.estimatedValue - a.estimatedValue;
        case 'created':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        default:
          return 0;
      }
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
    if (!dateString) return 'No due date';
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    const formattedDate = date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric',
      year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
    });

    if (diffDays < 0) {
      return `${formattedDate} (${Math.abs(diffDays)} days overdue)`;
    } else if (diffDays === 0) {
      return `${formattedDate} (Due today)`;
    } else if (diffDays <= 7) {
      return `${formattedDate} (${diffDays} days left)`;
    } else {
      return formattedDate;
    }
  };

  const getDueDateColor = (dateString: string) => {
    if (!dateString) return '#757575';
    const date = new Date(dateString);
    const now = new Date();
    const diffDays = Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    
    if (diffDays < 0) return '#f44336'; // Red for overdue
    if (diffDays <= 7) return '#ff9800'; // Orange for due soon
    return '#4caf50'; // Green for future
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

  const getDaysUntilDue = (dateString: string) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    const now = new Date();
    return Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 4, backgroundColor: '#fafafa', minHeight: '100vh' }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" fontWeight={700} color="text.primary" gutterBottom>
          Leads Timeline
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Chronological view of leads organized by due dates and priorities
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Controls */}
      <Paper sx={{ p: 3, mb: 4 }}>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={6}>
            <TextField
              fullWidth
              label="Search leads..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              size="small"
            />
          </Grid>
          <Grid item xs={12} md={6}>
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Button
                variant={sortBy === 'dueDate' ? 'contained' : 'outlined'}
                onClick={() => setSortBy('dueDate')}
                startIcon={<Schedule />}
                size="small"
                sx={{ 
                  bgcolor: sortBy === 'dueDate' ? 'primary.main' : 'transparent',
                  bordercolor: 'primary.main',
                  color: sortBy === 'dueDate' ? 'white' : 'primary.main',
                  '&:hover': { bgcolor: sortBy === 'dueDate' ? '#A0750A' : 'rgba(217, 119, 87, 0.1)' }
                }}
              >
                Due Date
              </Button>
              <Button
                variant={sortBy === 'value' ? 'contained' : 'outlined'}
                onClick={() => setSortBy('value')}
                startIcon={<AttachMoney />}
                size="small"
                sx={{ 
                  bgcolor: sortBy === 'value' ? 'primary.main' : 'transparent',
                  bordercolor: 'primary.main',
                  color: sortBy === 'value' ? 'white' : 'primary.main',
                  '&:hover': { bgcolor: sortBy === 'value' ? '#A0750A' : 'rgba(217, 119, 87, 0.1)' }
                }}
              >
                Value
              </Button>
              <Button
                variant={sortBy === 'created' ? 'contained' : 'outlined'}
                onClick={() => setSortBy('created')}
                startIcon={<Assignment />}
                size="small"
                sx={{ 
                  bgcolor: sortBy === 'created' ? 'primary.main' : 'transparent',
                  bordercolor: 'primary.main',
                  color: sortBy === 'created' ? 'white' : 'primary.main',
                  '&:hover': { bgcolor: sortBy === 'created' ? '#A0750A' : 'rgba(217, 119, 87, 0.1)' }
                }}
              >
                Created
              </Button>
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      {/* Custom Timeline */}
      {filteredAndSortedLeads.length === 0 ? (
        <Paper sx={{ p: 6, textAlign: 'center' }}>
          <Typography variant="h6" color="text.secondary" gutterBottom>
            No leads found
          </Typography>
          <Typography color="text.secondary">
            No leads match your current search criteria.
          </Typography>
        </Paper>
      ) : (
        <Box sx={{ position: 'relative', pl: 4 }}>
          {/* Timeline Line */}
          <Box 
            sx={{
              position: 'absolute',
              left: 24,
              top: 0,
              bottom: 0,
              width: 2,
              bgcolor: '#e0e0e0',
              zIndex: 0,
            }}
          />
          
          {filteredAndSortedLeads.map((lead) => {
            const daysUntilDue = getDaysUntilDue(lead.dueDate);
            const isOverdue = daysUntilDue !== null && daysUntilDue < 0;
            const isDueSoon = daysUntilDue !== null && daysUntilDue >= 0 && daysUntilDue <= 7;

            return (
              <Box key={lead.id} sx={{ position: 'relative', mb: 4, pl: 3 }}>
                {/* Timeline Dot */}
                <Box
                  sx={{
                    position: 'absolute',
                    left: -8,
                    top: 24,
                    width: 16,
                    height: 16,
                    borderRadius: '50%',
                    bgcolor: getDueDateColor(lead.dueDate),
                    border: '3px solid white',
                    boxShadow: 2,
                    zIndex: 1,
                  }}
                />
                
                <Paper 
                  elevation={2} 
                  sx={{ 
                    p: 3,
                    border: isOverdue ? '2px solid #f44336' : isDueSoon ? '2px solid #ff9800' : '1px solid #e0e0e0',
                    borderRadius: 2,
                    ml: 2,
                    transition: 'all 0.3s ease',
                    '&:hover': {
                      boxShadow: 6,
                      transform: 'translateX(4px)',
                    }
                  }}
                >
                  {/* Header */}
                  <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                    <Box display="flex" alignItems="center" gap={2}>
                      <Avatar
                        sx={{
                          bgcolor: getPriorityColor(lead.priority),
                          width: 48,
                          height: 48,
                          fontSize: '1.1rem',
                          fontWeight: 600,
                        }}
                      >
                        {getInitials(lead.projectName)}
                      </Avatar>
                      <Box>
                        <Typography 
                          variant="h6" 
                          component={Link}
                          to={`/project/${lead.id}`}
                          sx={{
                            color: 'text.primary',
                            textDecoration: 'none',
                            '&:hover': { color: 'primary.main' },
                            fontWeight: 600,
                          }}
                        >
                          {lead.projectName}
                        </Typography>
                        <Typography variant="body2" color="text.secondary">
                          #{lead.projectNumber || lead.id} • {lead.trade}
                        </Typography>
                      </Box>
                    </Box>
                    <Box display="flex" alignItems="center" gap={1}>
                      <Chip
                        label={lead.priority || 'Unknown'}
                        size="small"
                        sx={{
                          backgroundColor: getPriorityColor(lead.priority),
                          color: 'white',
                          fontWeight: 600,
                        }}
                      />
                      <IconButton
                        size="small"
                        component={Link}
                        to={`/project/${lead.id}`}
                        sx={{ color: 'primary.main' }}
                      >
                        <Visibility />
                      </IconButton>
                      <IconButton size="small" sx={{ color: '#666' }}>
                        <Edit />
                      </IconButton>
                    </Box>
                  </Box>

                  {/* Content Grid */}
                  <Grid container spacing={3}>
                    <Grid item xs={12} md={6}>
                      <Stack spacing={2}>
                        <Box>
                          <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Client & Location
                          </Typography>
                          <Box display="flex" alignItems="center" gap={1} mb={1}>
                            <Business fontSize="small" sx={{ color: 'primary.main' }} />
                            <Typography variant="body2">
                              {lead.clientName || 'N/A'}
                            </Typography>
                          </Box>
                          <Box display="flex" alignItems="center" gap={1}>
                            <LocationOn fontSize="small" sx={{ color: 'primary.main' }} />
                            <Typography variant="body2">
                              {lead.locationCity && lead.locationState
                                ? `${lead.locationCity}, ${lead.locationState}`
                                : lead.location || 'N/A'
                              }
                            </Typography>
                          </Box>
                        </Box>

                        <Box>
                          <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Due Date
                          </Typography>
                          <Box display="flex" alignItems="center" gap={1}>
                            <CalendarToday fontSize="small" sx={{ color: getDueDateColor(lead.dueDate) }} />
                            <Typography 
                              variant="body2" 
                              sx={{ 
                                color: getDueDateColor(lead.dueDate),
                                fontWeight: isOverdue || isDueSoon ? 600 : 400,
                              }}
                            >
                              {formatDate(lead.dueDate)}
                            </Typography>
                          </Box>
                        </Box>
                      </Stack>
                    </Grid>

                    <Grid item xs={12} md={6}>
                      <Stack spacing={2}>
                        <Box>
                          <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Estimated Value
                          </Typography>
                          <Box display="flex" alignItems="center" gap={1}>
                            <AttachMoney fontSize="small" sx={{ color: '#4caf50' }} />
                            <Typography variant="h6" fontWeight={700} color="#4caf50">
                              {formatCurrency(lead.estimatedValue)}
                            </Typography>
                          </Box>
                        </Box>

                        <Box>
                          <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                            Win Probability
                          </Typography>
                          <Box display="flex" alignItems="center" gap={1}>
                            <TrendingUp fontSize="small" sx={{ color: '#2196f3' }} />
                            <Typography variant="body1" fontWeight={600} color="#2196f3">
                              {lead.winProbability || 0}%
                            </Typography>
                          </Box>
                        </Box>
                      </Stack>
                    </Grid>
                  </Grid>

                  {/* Additional Info */}
                  {(lead.architect || lead.engineer || lead.marketSector) && (
                    <>
                      <Divider sx={{ my: 2 }} />
                      <Box>
                        <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                          Additional Information
                        </Typography>
                        <Stack direction="row" spacing={2} flexWrap="wrap">
                          {lead.architect && (
                            <Typography variant="body2">
                              <strong>Architect:</strong> {lead.architect}
                            </Typography>
                          )}
                          {lead.engineer && (
                            <Typography variant="body2">
                              <strong>Engineer:</strong> {lead.engineer}
                            </Typography>
                          )}
                          {lead.marketSector && (
                            <Chip 
                              label={lead.marketSector} 
                              size="small" 
                              variant="outlined" 
                              sx={{ bordercolor: 'primary.main', color: 'primary.main' }}
                            />
                          )}
                        </Stack>
                      </Box>
                    </>
                  )}
                </Paper>
              </Box>
            );
          })}
        </Box>
      )}
    </Box>
  );
};

export default LeadsTimeline;

