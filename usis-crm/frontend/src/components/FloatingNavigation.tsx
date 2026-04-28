import React from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  IconButton,
  Menu,
  MenuItem,
  Container,
  Avatar,
  Chip,
} from '@mui/material';
import { 
  AccountCircle, 
  Dashboard, 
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
  Logout,
} from '@mui/icons-material';
import { useAuth } from '../hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';

const FloatingNavigation: React.FC = () => {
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

  const navigationItems = [
    { label: 'Dashboard', path: '/', icon: <Dashboard sx={{ fontSize: 40 }} />, color: '#2196f3' },
    { label: 'Leads', path: '/leads', icon: <Business sx={{ fontSize: 40 }} />, color: 'primary.main' },
    { label: 'Estimates', path: '/estimates', icon: <Assessment sx={{ fontSize: 40 }} />, color: '#4caf50' },
    { label: 'Active Projects', path: '/active-projects', icon: <Construction sx={{ fontSize: 40 }} />, color: '#ff9800' },
    { label: 'All Projects', path: '/all-projects', icon: <Folder sx={{ fontSize: 40 }} />, color: '#9c27b0' },
    { label: 'Communications', path: '/communications', icon: <Message sx={{ fontSize: 40 }} />, color: '#00bcd4' },
    { label: 'Submittals', path: '/submittals', icon: <Description sx={{ fontSize: 40 }} />, color: '#795548' },
    { label: 'Materials', path: '/materials', icon: <Inventory sx={{ fontSize: 40 }} />, color: '#607d8b' },
    { label: 'Approvals', path: '/approvals', icon: <CheckCircle sx={{ fontSize: 40 }} />, color: '#8bc34a' },
    { label: 'Analytics', path: '/analytics', icon: <Analytics sx={{ fontSize: 40 }} />, color: '#e91e63' },
    { label: 'Users', path: '/users', icon: <People sx={{ fontSize: 40 }} />, color: '#673ab7' },
  ];

  return (
    <Box sx={{ backgroundColor: '#F8F9FA', minHeight: '100vh', py: 3 }}>
      {/* Header */}
      <Container maxWidth="xl">
        <Box display="flex" justifyContent="space-between" alignItems="center" mb={4}>
          <Typography
            variant="h3"
            sx={{
              fontFamily: 'Roboto Condensed, sans-serif',
              fontWeight: 700,
              color: 'text.primary',
              cursor: 'pointer',
            }}
            onClick={() => navigate('/')}
          >
            USIS Construction CRM
          </Typography>

          {user && (
            <Box display="flex" alignItems="center" gap={2}>
              <Chip
                avatar={<Avatar><AccountCircle /></Avatar>}
                label={`${user.firstName} ${user.lastName}`}
                onClick={handleMenu}
                sx={{
                  backgroundColor: 'white',
                  color: 'text.primary',
                  fontWeight: 600,
                  '&:hover': { backgroundColor: '#f0f0f0' },
                  cursor: 'pointer',
                }}
              />
              
              <IconButton
                onClick={handleLogout}
                sx={{
                  backgroundColor: '#f44336',
                  color: 'white',
                  '&:hover': { backgroundColor: '#d32f2f' },
                }}
              >
                <Logout />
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

        {/* Navigation Cards */}
        <Grid container spacing={3}>
          {navigationItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Grid item xs={12} sm={6} md={4} lg={3} xl={2.4} key={item.path}>
                <Card
                  sx={{
                    cursor: 'pointer',
                    height: 160,
                    transition: 'all 0.3s ease',
                    backgroundColor: isActive ? item.color : 'white',
                    color: isActive ? 'white' : '#333',
                    border: isActive ? 'none' : '2px solid transparent',
                    '&:hover': {
                      transform: 'translateY(-8px)',
                      boxShadow: 8,
                      backgroundColor: isActive ? item.color : 'white',
                      borderColor: item.color,
                    },
                  }}
                  onClick={() => navigate(item.path)}
                >
                  <CardContent
                    sx={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: '100%',
                      textAlign: 'center',
                    }}
                  >
                    <Box
                      sx={{
                        color: isActive ? 'white' : item.color,
                        mb: 1,
                        transition: 'color 0.3s ease',
                      }}
                    >
                      {item.icon}
                    </Box>
                    <Typography
                      variant="h6"
                      fontWeight={600}
                      sx={{
                        color: 'inherit',
                        fontSize: '1rem',
                      }}
                    >
                      {item.label}
                    </Typography>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      </Container>
    </Box>
  );
};

export default FloatingNavigation;

