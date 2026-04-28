import React from 'react';
import {
  Box,
  Typography,
  Container,
  Grid,
  Paper,
  IconButton,
  Menu,
  MenuItem,
  Chip,
  Card,
  CardContent,
  Stack,
} from '@mui/material';
import { 
  AccountCircle, 
  Business, 
  Assessment, 
  Construction, 
  Folder, 
  Message, 
  Description, 
  Inventory, 
  CheckCircle, 
  Analytics, 
  People,
  TrendingUp,
} from '@mui/icons-material';
import { useAuth } from '../hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';

const DashboardLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);

  const handleMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleLogout = () => {
    logout();
    handleClose();
  };

  const quickActions = [
    { label: 'View Leads', path: '/leads', icon: <Business />, color: 'primary.main', count: '24' },
    { label: 'Active Projects', path: '/active-projects', icon: <Construction />, color: '#4caf50', count: '12' },
    { label: 'Pending Estimates', path: '/estimates', icon: <Assessment />, color: '#ff9800', count: '8' },
    { label: 'Recent Submittals', path: '/submittals', icon: <Description />, color: '#2196f3', count: '5' },
  ];

  const mainNavigation = [
    { label: 'All Projects', path: '/all-projects', icon: <Folder />, description: 'View all project data' },
    { label: 'Communications', path: '/communications', icon: <Message />, description: 'Messages and emails' },
    { label: 'Materials', path: '/materials', icon: <Inventory />, description: 'Material management' },
    { label: 'Approvals', path: '/approvals', icon: <CheckCircle />, description: 'Approval workflows' },
    { label: 'Analytics', path: '/analytics', icon: <Analytics />, description: 'Reports and insights' },
    { label: 'User Management', path: '/users', icon: <People />, description: 'Manage team access' },
  ];

  return (
    <Box sx={{ backgroundColor: '#f8f9fa', minHeight: '100vh' }}>
      {/* Clean Header */}
      <Box
        sx={{
          backgroundColor: 'white',
          borderBottom: '1px solid #e0e0e0',
          py: 3,
        }}
      >
        <Container maxWidth="xl">
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Box>
              <Typography
                variant="h4"
                sx={{
                  fontFamily: 'Roboto Condensed, sans-serif',
                  fontWeight: 700,
                  color: 'text.primary',
                  mb: 0.5,
                }}
              >
                USIS Construction CRM
              </Typography>
              <Typography variant="body1" color="text.secondary">
                Construction Project Management System
              </Typography>
            </Box>

            {user && (
              <Box display="flex" alignItems="center" gap={3}>
                <Box textAlign="right">
                  <Typography variant="body1" fontWeight={600}>
                    {user.firstName} {user.lastName}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {user.role || 'User'}
                  </Typography>
                </Box>
                
                <IconButton
                  onClick={handleMenu}
                  sx={{
                    backgroundColor: '#F8F9FA',
                    '&:hover': { backgroundColor: '#e0e0e0' },
                  }}
                >
                  <AccountCircle />
                </IconButton>
                
                <Menu
                  anchorEl={anchorEl}
                  open={Boolean(anchorEl)}
                  onClose={handleClose}
                >
                  <MenuItem onClick={handleClose}>Profile</MenuItem>
                  <MenuItem onClick={handleClose}>Settings</MenuItem>
                  <MenuItem onClick={handleLogout}>Logout</MenuItem>
                </Menu>
              </Box>
            )}
          </Box>
        </Container>
      </Box>

      {/* Dashboard Content */}
      <Container maxWidth="xl" sx={{ py: 4 }}>
        {/* Quick Actions */}
        <Box mb={4}>
          <Typography variant="h5" fontWeight={700} mb={3} color="text.primary">
            Quick Actions
          </Typography>
          <Grid container spacing={3}>
            {quickActions.map((action) => (
              <Grid item xs={12} sm={6} md={3} key={action.path}>
                <Card
                  sx={{
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    border: location.pathname === action.path ? `2px solid ${action.color}` : '1px solid #e0e0e0',
                    '&:hover': {
                      transform: 'translateY(-4px)',
                      boxShadow: 4,
                    },
                  }}
                  onClick={() => navigate(action.path)}
                >
                  <CardContent>
                    <Box display="flex" alignItems="center" justifyContent="space-between" mb={2}>
                      <Box
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          backgroundColor: `${action.color}20`,
                          color: action.color,
                        }}
                      >
                        {action.icon}
                      </Box>
                      <Chip
                        label={action.count}
                        size="small"
                        sx={{
                          backgroundColor: action.color,
                          color: 'white',
                          fontWeight: 600,
                        }}
                      />
                    </Box>
                    <Typography variant="h6" fontWeight={600} color="text.primary">
                      {action.label}
                    </Typography>
                    <Box display="flex" alignItems="center" gap={0.5} mt={1}>
                      <TrendingUp fontSize="small" color="success" />
                      <Typography variant="body2" color="success.main">
                        +12% this month
                      </Typography>
                    </Box>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Box>

        {/* Main Navigation */}
        <Box>
          <Typography variant="h5" fontWeight={700} mb={3} color="text.primary">
            Management Tools
          </Typography>
          <Grid container spacing={3}>
            {mainNavigation.map((item) => (
              <Grid item xs={12} sm={6} md={4} key={item.path}>
                <Paper
                  sx={{
                    p: 3,
                    cursor: 'pointer',
                    transition: 'all 0.3s ease',
                    backgroundColor: location.pathname === item.path ? 'primary.main' : 'white',
                    color: location.pathname === item.path ? 'white' : '#333',
                    '&:hover': {
                      transform: 'translateY(-2px)',
                      boxShadow: 3,
                      backgroundColor: location.pathname === item.path ? '#A67600' : '#f8f9fa',
                    },
                  }}
                  onClick={() => navigate(item.path)}
                >
                  <Stack direction="row" spacing={2} alignItems="center">
                    <Box
                      sx={{
                        color: location.pathname === item.path ? 'white' : 'primary.main',
                      }}
                    >
                      {item.icon}
                    </Box>
                    <Box>
                      <Typography variant="h6" fontWeight={600}>
                        {item.label}
                      </Typography>
                      <Typography
                        variant="body2"
                        sx={{
                          color: location.pathname === item.path ? 'rgba(255,255,255,0.8)' : 'text.secondary',
                        }}
                      >
                        {item.description}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              </Grid>
            ))}
          </Grid>
        </Box>
      </Container>
    </Box>
  );
};

export default DashboardLayout;

