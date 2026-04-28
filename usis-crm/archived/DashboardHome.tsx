import React from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Paper,
  List,
  ListItem,
  ListItemText,
  Button,
  Chip,
  LinearProgress
} from '@mui/material';
import {
  TrendingUp,
  Assignment,
  Schedule,
  Notifications,
  BusinessCenter,
  AttachMoney,
  People,
  CalendarToday
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import { useCrmStore } from '../store/crmStore';

interface DashboardHomeProps {
  onProjectClick?: (projectId: string) => void;
}

const USMA_COLORS = {
  richBlack: '#1C2526',
  gold: '#D4BF91',
  gray: '#B2B4B3',
  white: '#FFFFFF'
};

const DashboardHome: React.FC<DashboardHomeProps> = ({ onProjectClick }) => {
  const navigate = useNavigate();
  const { projects, notifications, users } = useCrmStore();

  // Calculate dashboard metrics
  const pendingLeads = projects.filter(p => p.submissionState === 'UNDECIDED_ACTIVE_ORPHAN');
  const approvedProjects = projects.filter(p => p.submissionState === 'ACCEPTED');
  const activeProjects = projects.filter(p => 
    p.submissionState !== 'DISAPPROVED' && p.submissionState !== 'DECLINED'
  );
  const autoProcessedLeads = projects.filter(p => p.isAutoProcessed);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  // Calculate total project value
  const totalValue = activeProjects.reduce((sum, project) => {
    return sum + (project.estimatedValue || 0);
  }, 0);

  const getDashboardCards = () => {
    return [
      {
        title: 'Active Projects',
        value: activeProjects.length,
        subtitle: formatCurrency(totalValue),
        icon: <Assignment sx={{ fontSize: 40, color: USMA_COLORS.gold }} />,
        color: USMA_COLORS.gold,
        onClick: () => navigate('/active-projects'),
        trend: '+12%'
      },
      {
        title: 'Pending Leads',
        value: pendingLeads.length,
        subtitle: `${autoProcessedLeads.length} auto-processed`,
        icon: <Schedule sx={{ fontSize: 40, color: '#FF9800' }} />,
        color: '#FF9800',
        onClick: () => navigate('/leads'),
        trend: '+5%'
      },
      {
        title: 'Won Projects',
        value: approvedProjects.length,
        subtitle: 'This month: 3',
        icon: <TrendingUp sx={{ fontSize: 40, color: '#4CAF50' }} />,
        color: '#4CAF50',
        onClick: () => navigate('/active-projects?status=approved'),
        trend: '+8%'
      },
      {
        title: 'Team Members',
        value: users.length,
        subtitle: 'Active users',
        icon: <People sx={{ fontSize: 40, color: '#2196F3' }} />,
        color: '#2196F3',
        onClick: () => navigate('/clients'),
        trend: '0%'
      }
    ];
  };

  // Recent activity items
  const recentActivity = [
    {
      title: 'New lead auto-approved',
      description: 'Walsh Construction - Downtown Office Building',
      time: '2 hours ago',
      type: 'approval'
    },
    {
      title: 'Estimate submitted',
      description: 'Turner Construction - Medical Center Expansion',
      time: '4 hours ago',
      type: 'estimate'
    },
    {
      title: 'Lead auto-declined',
      description: 'Alaska Commercial Project - Out of service area',
      time: '6 hours ago',
      type: 'decline'
    },
    {
      title: 'New vendor registered',
      description: 'US Interior Supply - Bathroom accessories',
      time: '1 day ago',
      type: 'vendor'
    },
    {
      title: 'Project completed',
      description: 'Skanska - Hospital Renovation Phase 2',
      time: '2 days ago',
      type: 'completion'
    }
  ];

  const getActivityIcon = (type: string) => {
    switch (type) {
      case 'approval': return '✅';
      case 'estimate': return '📊';
      case 'decline': return '❌';
      case 'vendor': return '🏢';
      case 'completion': return '🎉';
      default: return '📝';
    }
  };

  return (
    <Box sx={{ p: 3, bgcolor: 'background.default', minHeight: '100vh' }}>
      <Typography 
        variant="h4" 
        sx={{ 
          mb: 3, 
          fontWeight: 'bold',
          color: USMA_COLORS.richBlack 
        }}
      >
        Dashboard Overview
      </Typography>

      {/* Dashboard Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        {getDashboardCards().map((card, index) => (
          <Grid item xs={12} sm={6} md={3} key={index}>
            <Card 
              sx={{ 
                height: '100%',
                cursor: 'pointer',
                transition: 'transform 0.2s, box-shadow 0.2s',
                '&:hover': {
                  transform: 'translateY(-2px)',
                  boxShadow: 6
                },
                border: `1px solid ${card.color}20`,
                position: 'relative'
              }}
              onClick={card.onClick}
            >
              <CardContent sx={{ textAlign: 'center', p: 3 }}>
                {card.icon}
                <Typography variant="h4" sx={{ mt: 1, fontWeight: 'bold', color: card.color }}>
                  {card.value}
                </Typography>
                <Typography variant="h6" sx={{ color: USMA_COLORS.richBlack, mb: 1 }}>
                  {card.title}
                </Typography>
                <Typography variant="body2" sx={{ color: USMA_COLORS.gray }}>
                  {card.subtitle}
                </Typography>
                {card.trend && (
                  <Chip
                    label={card.trend}
                    size="small"
                    sx={{
                      position: 'absolute',
                      top: 12,
                      right: 12,
                      bgcolor: card.trend.startsWith('+') ? '#4CAF50' : '#f44336',
                      color: 'white',
                      fontSize: '0.7rem'
                    }}
                  />
                )}
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Content Grid */}
      <Grid container spacing={3}>
        {/* Recent Projects */}
        <Grid item xs={12} md={8}>
          <Paper sx={{ p: 3, height: '500px' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
              <Typography variant="h6" sx={{ color: USMA_COLORS.richBlack, fontWeight: 'bold' }}>
                Recent Projects
              </Typography>
              <Button
                variant="outlined"
                size="small"
                onClick={() => navigate('/active-projects')}
                sx={{
                  borderColor: USMA_COLORS.gold,
                  color: USMA_COLORS.gold,
                  '&:hover': {
                    borderColor: USMA_COLORS.richBlack,
                    color: USMA_COLORS.richBlack
                  }
                }}
              >
                View All
              </Button>
            </Box>
            <Box sx={{ height: '420px', overflow: 'auto' }}>
              <List>
                {activeProjects.slice(0, 8).map((project, index) => (
                  <ListItem 
                    key={project.id}
                    sx={{ 
                      borderBottom: `1px solid ${USMA_COLORS.gray}30`,
                      cursor: 'pointer',
                      '&:hover': { bgcolor: `${USMA_COLORS.gray}10` }
                    }}
                    onClick={() => {
                      if (onProjectClick) {
                        onProjectClick(project.id);
                      } else {
                        if (project.submissionState === 'UNDECIDED_ACTIVE_ORPHAN') {
                          navigate(`/leads/${project.id}`);
                        } else if (project.submissionState === 'ACCEPTED') {
                          navigate(`/active-projects/${project.id}`);
                        } else {
                          navigate(`/estimates/${project.id}`);
                        }
                      }
                    }}
                  >
                    <Box sx={{ width: '100%' }}>
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                        <Typography variant="body1" sx={{ fontWeight: 'medium' }}>
                          {project.name}
                        </Typography>
                        <Typography variant="body2" sx={{ color: USMA_COLORS.gold, fontWeight: 'bold' }}>
                          {formatCurrency(project.estimatedValue || 0)}
                        </Typography>
                      </Box>
                      
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                        <Typography variant="caption" sx={{ color: USMA_COLORS.gray }}>
                          📍 {project.location_city}{project.location_state ? `, ${project.location_state}` : ''}
                        </Typography>
                        <Typography variant="caption" sx={{ color: USMA_COLORS.gray }}>
                          • 🏢 {project.client_company_name}
                        </Typography>
                        <Chip
                          label={project.submissionState.replace('_', ' ')}
                          size="small"
                          sx={{
                            bgcolor: project.submissionState === 'ACCEPTED' ? '#4CAF50' : 
                                    project.submissionState.includes('DISAPPROV') ? '#F44336' : '#FF9800',
                            color: 'white',
                            fontSize: '0.7rem',
                            ml: 'auto'
                          }}
                        />
                      </Box>
                      
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="caption" sx={{ color: USMA_COLORS.gray }}>
                          Due: {formatDate(project.dueAt)}
                        </Typography>
                        {project.isAutoProcessed && (
                          <Chip
                            label="Auto-processed"
                            size="small"
                            sx={{
                              bgcolor: USMA_COLORS.gold,
                              color: USMA_COLORS.richBlack,
                              fontSize: '0.6rem',
                              height: 18
                            }}
                          />
                        )}
                      </Box>
                    </Box>
                  </ListItem>
                ))}
              </List>
            </Box>
          </Paper>
        </Grid>

        {/* Recent Activity */}
        <Grid item xs={12} md={4}>
          <Paper sx={{ p: 3, height: '500px' }}>
            <Typography variant="h6" sx={{ mb: 3, color: USMA_COLORS.richBlack, fontWeight: 'bold' }}>
              Recent Activity
            </Typography>
            <Box sx={{ height: '420px', overflow: 'auto' }}>
              <List>
                {recentActivity.map((activity, index) => (
                  <ListItem 
                    key={index}
                    sx={{ 
                      borderBottom: `1px solid ${USMA_COLORS.gray}30`,
                      py: 2
                    }}
                  >
                    <ListItemText
                      primary={
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="body2">
                            {getActivityIcon(activity.type)}
                          </Typography>
                          <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                            {activity.title}
                          </Typography>
                        </Box>
                      }
                      secondary={
                        <Box sx={{ mt: 0.5 }}>
                          <Typography variant="caption" sx={{ color: USMA_COLORS.gray, display: 'block' }}>
                            {activity.description}
                          </Typography>
                          <Typography variant="caption" sx={{ color: USMA_COLORS.gray, fontStyle: 'italic' }}>
                            {activity.time}
                          </Typography>
                        </Box>
                      }
                    />
                  </ListItem>
                ))}
              </List>
            </Box>
          </Paper>
        </Grid>
      </Grid>

      {/* Quick Actions */}
      <Paper sx={{ p: 3, mt: 3 }}>
        <Typography variant="h6" sx={{ mb: 2, color: USMA_COLORS.richBlack, fontWeight: 'bold' }}>
          Quick Actions
        </Typography>
        <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <Button
            variant="contained"
            startIcon={<Schedule />}
            onClick={() => navigate('/leads')}
            sx={{
              bgcolor: USMA_COLORS.gold,
              color: USMA_COLORS.richBlack,
              '&:hover': { bgcolor: `${USMA_COLORS.gold}CC` }
            }}
          >
            Review Leads ({pendingLeads.length})
          </Button>
          <Button
            variant="outlined"
            startIcon={<Assignment />}
            onClick={() => navigate('/active-projects')}
            sx={{
              borderColor: USMA_COLORS.richBlack,
              color: USMA_COLORS.richBlack,
              '&:hover': { 
                borderColor: USMA_COLORS.gold,
                color: USMA_COLORS.gold 
              }
            }}
          >
            View All Projects
          </Button>
          <Button
            variant="outlined"
            startIcon={<CalendarToday />}
            onClick={() => navigate('/calendar')}
            sx={{
              borderColor: USMA_COLORS.richBlack,
              color: USMA_COLORS.richBlack,
              '&:hover': { 
                borderColor: USMA_COLORS.gold,
                color: USMA_COLORS.gold 
              }
            }}
          >
            View Calendar
          </Button>
          <Button
            variant="outlined"
            startIcon={<BusinessCenter />}
            onClick={() => navigate('/clients')}
            sx={{
              borderColor: USMA_COLORS.richBlack,
              color: USMA_COLORS.richBlack,
              '&:hover': { 
                borderColor: USMA_COLORS.gold,
                color: USMA_COLORS.gold 
              }
            }}
          >
            Manage Contacts
          </Button>
        </Box>
      </Paper>
    </Box>
  );
};

export default DashboardHome;
