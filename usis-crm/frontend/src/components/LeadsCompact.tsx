import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Box,
  Typography,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  Paper,
  Chip,
  IconButton,
  TextField,
  InputAdornment,
  Grid,
  CircularProgress,
  Alert,
  Stack,
  Divider,
  Avatar,
  Menu,
  MenuItem,
  ListItemIcon,
} from '@mui/material';
import {
  Search,
  FilterList,
  Visibility,
  Edit,
  Business,
  LocationOn,
  CalendarToday,
  AttachMoney,
  TrendingUp,
  Sort,
  MoreVert,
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

const LeadsCompact: React.FC = () => {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'value' | 'date' | 'priority'>('name');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  const [filterPriority, setFilterPriority] = useState<string>('all');
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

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
    .filter(lead => {
      const matchesSearch = searchTerm === '' || 
        lead.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        lead.clientName.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesPriority = filterPriority === 'all' || lead.priority?.toLowerCase() === filterPriority;
      
      return matchesSearch && matchesPriority;
    })
    .sort((a, b) => {
      let comparison = 0;
      
      switch (sortBy) {
        case 'name':
          comparison = a.projectName.localeCompare(b.projectName);
          break;
        case 'value':
          comparison = a.estimatedValue - b.estimatedValue;
          break;
        case 'date':
          comparison = new Date(a.dueDate || '').getTime() - new Date(b.dueDate || '').getTime();
          break;
        case 'priority':
          const priorityOrder = { high: 3, medium: 2, low: 1 };
          const aPriority = priorityOrder[a.priority?.toLowerCase() as keyof typeof priorityOrder] || 0;
          const bPriority = priorityOrder[b.priority?.toLowerCase() as keyof typeof priorityOrder] || 0;
          comparison = bPriority - aPriority;
          break;
      }
      
      return sortDirection === 'asc' ? comparison : -comparison;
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
    return new Date(dateString).toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric' 
    });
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

  const handleSort = (newSortBy: typeof sortBy) => {
    if (sortBy === newSortBy) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(newSortBy);
      setSortDirection('asc');
    }
  };

  const handleMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const getDaysUntilDue = (dateString: string) => {
    if (!dateString) return null;
    const date = new Date(dateString);
    const now = new Date();
    return Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
  };

  const getDueDateStatus = (dateString: string) => {
    const days = getDaysUntilDue(dateString);
    if (days === null) return { color: '#757575', text: 'No due date' };
    if (days < 0) return { color: '#f44336', text: `${Math.abs(days)}d overdue` };
    if (days === 0) return { color: '#ff9800', text: 'Due today' };
    if (days <= 7) return { color: '#ff9800', text: `${days}d left` };
    return { color: '#4caf50', text: formatDate(dateString) };
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 4, maxWidth: 1200, mx: 'auto' }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Typography variant="h4" fontWeight={700} color="text.primary" gutterBottom>
          Leads - Compact View
        </Typography>
        <Typography variant="body1" color="text.secondary">
          Streamlined list view for quick scanning and management
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }}>
          {error}
        </Alert>
      )}

      {/* Controls */}
      <Paper sx={{ p: 3, mb: 3 }}>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              placeholder="Search leads..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              size="small"
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <Search fontSize="small" />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>
          
          <Grid item xs={12} md={3}>
            <TextField
              fullWidth
              select
              label="Priority Filter"
              value={filterPriority}
              onChange={(e) => setFilterPriority(e.target.value)}
              size="small"
              SelectProps={{ native: true }}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <FilterList fontSize="small" />
                  </InputAdornment>
                ),
              }}
            >
              <option value="all">All Priorities</option>
              <option value="high">High Priority</option>
              <option value="medium">Medium Priority</option>
              <option value="low">Low Priority</option>
            </TextField>
          </Grid>

          <Grid item xs={12} md={5}>
            <Stack direction="row" spacing={1} justifyContent="flex-end">
              <Chip
                icon={<Sort />}
                label="Name"
                onClick={() => handleSort('name')}
                color={sortBy === 'name' ? 'primary' : 'default'}
                variant={sortBy === 'name' ? 'filled' : 'outlined'}
                size="small"
              />
              <Chip
                icon={<AttachMoney />}
                label="Value"
                onClick={() => handleSort('value')}
                color={sortBy === 'value' ? 'primary' : 'default'}
                variant={sortBy === 'value' ? 'filled' : 'outlined'}
                size="small"
              />
              <Chip
                icon={<CalendarToday />}
                label="Due Date"
                onClick={() => handleSort('date')}
                color={sortBy === 'date' ? 'primary' : 'default'}
                variant={sortBy === 'date' ? 'filled' : 'outlined'}
                size="small"
              />
              <Chip
                icon={<TrendingUp />}
                label="Priority"
                onClick={() => handleSort('priority')}
                color={sortBy === 'priority' ? 'primary' : 'default'}
                variant={sortBy === 'priority' ? 'filled' : 'outlined'}
                size="small"
              />
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      {/* Summary Stats */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={6} sm={3}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: '#f8f9fa' }}>
            <Typography variant="h5" fontWeight={700} color="primary">
              {filteredAndSortedLeads.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Total Leads
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: '#f8f9fa' }}>
            <Typography variant="h5" fontWeight={700} color="#4caf50">
              {formatCurrency(filteredAndSortedLeads.reduce((sum, lead) => sum + lead.estimatedValue, 0))}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Total Value
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: '#f8f9fa' }}>
            <Typography variant="h5" fontWeight={700} color="#f44336">
              {filteredAndSortedLeads.filter(lead => getDaysUntilDue(lead.dueDate) !== null && getDaysUntilDue(lead.dueDate)! <= 7).length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Due Soon
            </Typography>
          </Paper>
        </Grid>
        <Grid item xs={6} sm={3}>
          <Paper sx={{ p: 2, textAlign: 'center', bgcolor: '#f8f9fa' }}>
            <Typography variant="h5" fontWeight={700} color="#2196f3">
              {filteredAndSortedLeads.length > 0 
                ? `${Math.round(filteredAndSortedLeads.reduce((sum, lead) => sum + (lead.winProbability || 0), 0) / filteredAndSortedLeads.length)}%`
                : '0%'
              }
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Avg. Win Rate
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {/* Leads List */}
      <Paper>
        <List disablePadding>
          {filteredAndSortedLeads.length === 0 ? (
            <ListItem sx={{ py: 6, textAlign: 'center' }}>
              <ListItemText
                primary={
                  <Typography variant="h6" color="text.secondary">
                    No leads found
                  </Typography>
                }
                secondary="No leads match your current search and filter criteria."
              />
            </ListItem>
          ) : (
            filteredAndSortedLeads.map((lead, index) => {
              const dueDateStatus = getDueDateStatus(lead.dueDate);
              
              return (
                <React.Fragment key={lead.id}>
                  <ListItem
                    sx={{
                      py: 2,
                      '&:hover': { bgcolor: 'rgba(217, 119, 87, 0.04)' },
                      cursor: 'pointer',
                    }}
                    onClick={() => window.location.href = `/project/${lead.id}`}
                  >
                    {/* Avatar */}
                    <Avatar
                      sx={{
                        bgcolor: getPriorityColor(lead.priority),
                        width: 40,
                        height: 40,
                        mr: 2,
                        fontSize: '0.9rem',
                        fontWeight: 600,
                      }}
                    >
                      {getInitials(lead.projectName)}
                    </Avatar>

                    {/* Main Content */}
                    <ListItemText
                      primary={
                        <Box display="flex" alignItems="center" gap={2} mb={0.5}>
                          <Typography
                            variant="subtitle1"
                            fontWeight={600}
                            component={Link}
                            to={`/project/${lead.id}`}
                            sx={{
                              color: 'text.primary',
                              textDecoration: 'none',
                              '&:hover': { color: 'primary.main' },
                            }}
                          >
                            {lead.projectName}
                          </Typography>
                          <Chip
                            label={lead.priority || 'Unknown'}
                            size="small"
                            sx={{
                              backgroundColor: getPriorityColor(lead.priority),
                              color: 'white',
                              fontWeight: 500,
                              fontSize: '0.7rem',
                              height: 20,
                            }}
                          />
                        </Box>
                      }
                      secondary={
                        <Grid container spacing={2} sx={{ mt: 0.5 }}>
                          <Grid item xs={12} sm={6} md={3}>
                            <Box display="flex" alignItems="center" gap={0.5}>
                              <Business fontSize="small" sx={{ color: '#999', fontSize: 16 }} />
                              <Typography variant="body2" color="text.secondary" noWrap>
                                {lead.clientName || 'N/A'}
                              </Typography>
                            </Box>
                          </Grid>
                          <Grid item xs={12} sm={6} md={3}>
                            <Box display="flex" alignItems="center" gap={0.5}>
                              <LocationOn fontSize="small" sx={{ color: '#999', fontSize: 16 }} />
                              <Typography variant="body2" color="text.secondary" noWrap>
                                {lead.locationCity && lead.locationState
                                  ? `${lead.locationCity}, ${lead.locationState}`
                                  : lead.location || 'N/A'
                                }
                              </Typography>
                            </Box>
                          </Grid>
                          <Grid item xs={12} sm={6} md={3}>
                            <Box display="flex" alignItems="center" gap={0.5}>
                              <AttachMoney fontSize="small" sx={{ color: '#4caf50', fontSize: 16 }} />
                              <Typography variant="body2" color="#4caf50" fontWeight={600}>
                                {formatCurrency(lead.estimatedValue)}
                              </Typography>
                            </Box>
                          </Grid>
                          <Grid item xs={12} sm={6} md={3}>
                            <Box display="flex" alignItems="center" gap={0.5}>
                              <CalendarToday fontSize="small" sx={{ color: dueDateStatus.color, fontSize: 16 }} />
                              <Typography 
                                variant="body2" 
                                sx={{ 
                                  color: dueDateStatus.color,
                                  fontWeight: dueDateStatus.color !== '#4caf50' ? 600 : 400,
                                }}
                              >
                                {dueDateStatus.text}
                              </Typography>
                            </Box>
                          </Grid>
                        </Grid>
                      }
                    />

                    {/* Win Probability */}
                    <Box sx={{ minWidth: 80, textAlign: 'center', mr: 2 }}>
                      <Typography variant="body2" color="text.secondary" gutterBottom>
                        Win Rate
                      </Typography>
                      <Typography variant="h6" fontWeight={600} color="#2196f3">
                        {lead.winProbability || 0}%
                      </Typography>
                    </Box>

                    {/* Actions */}
                    <ListItemSecondaryAction>
                      <Stack direction="row" spacing={0.5}>
                        <IconButton
                          size="small"
                          component={Link}
                          to={`/project/${lead.id}`}
                          sx={{ color: 'primary.main' }}
                        >
                          <Visibility fontSize="small" />
                        </IconButton>
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMenuOpen(e);
                          }}
                          sx={{ color: '#666' }}
                        >
                          <MoreVert fontSize="small" />
                        </IconButton>
                      </Stack>
                    </ListItemSecondaryAction>
                  </ListItem>
                  {index < filteredAndSortedLeads.length - 1 && <Divider />}
                </React.Fragment>
              );
            })
          )}
        </List>
      </Paper>

      {/* Context Menu */}
      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleMenuClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <MenuItem onClick={handleMenuClose}>
          <ListItemIcon>
            <Visibility fontSize="small" />
          </ListItemIcon>
          View Details
        </MenuItem>
        <MenuItem onClick={handleMenuClose}>
          <ListItemIcon>
            <Edit fontSize="small" />
          </ListItemIcon>
          Edit Lead
        </MenuItem>
      </Menu>
    </Box>
  );
};

export default LeadsCompact;

