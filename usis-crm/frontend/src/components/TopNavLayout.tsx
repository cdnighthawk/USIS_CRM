import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Avatar,
  Menu,
  MenuItem,
  Divider,
  Chip,
  Stack,
  Paper
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  People as PeopleIcon,
  Work as WorkIcon,
  Assessment as AnalyticsIcon,
  AccountBalance as EstimatesIcon,
  Inventory as MaterialsIcon,
  Email as CommunicationsIcon,
  Assignment as SubmittalsIcon,
  CheckCircle as ApprovalsIcon,
  AccountCircle as AccountIcon,
  Logout as LogoutIcon
} from '@mui/icons-material';

const TopNavLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);

  const menuItems = [
    { text: 'Dashboard', icon: <DashboardIcon />, path: '/dashboard' },
    { text: 'Leads', icon: <PeopleIcon />, path: '/leads' },
    { text: 'Active Projects', icon: <WorkIcon />, path: '/active-projects' },
    { text: 'All Projects', icon: <WorkIcon />, path: '/all-projects' },
    { text: 'Analytics', icon: <AnalyticsIcon />, path: '/analytics' },
    { text: 'Estimates', icon: <EstimatesIcon />, path: '/estimates' },
    { text: 'Materials', icon: <MaterialsIcon />, path: '/materials' },
    { text: 'Communications', icon: <CommunicationsIcon />, path: '/communications' },
    { text: 'Submittals', icon: <SubmittalsIcon />, path: '/submittals' },
    { text: 'Approvals', icon: <ApprovalsIcon />, path: '/approvals' },
    { text: 'Users', icon: <PeopleIcon />, path: '/users' }
  ];

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    navigate('/login');
    handleMenuClose();
  };

  return (
    <Box>
      {/* Top App Bar */}
      <AppBar position="fixed" sx={{ bgcolor: '#0066CC', zIndex: 1300 }}>
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ color: '#FFFFFF', fontWeight: 600 }}>
            USIS CRM
          </Typography>
          <Box sx={{ flexGrow: 1 }} />
          <IconButton
            size="large"
            edge="end"
            aria-label="account of current user"
            aria-haspopup="true"
            onClick={handleMenuClick}
            color="inherit"
          >
            <Avatar sx={{ bgcolor: 'primary.main', width: 32, height: 32 }}>
              <AccountIcon />
            </Avatar>
          </IconButton>
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
            anchorOrigin={{
              vertical: 'bottom',
              horizontal: 'right',
            }}
            transformOrigin={{
              vertical: 'top',
              horizontal: 'right',
            }}
          >
            <MenuItem onClick={handleMenuClose}>
              <AccountIcon sx={{ mr: 1 }} fontSize="small" />
              Profile
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleLogout}>
              <LogoutIcon sx={{ mr: 1 }} fontSize="small" />
              Logout
            </MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>

      {/* Navigation Chips Bar */}
      <Paper 
        elevation={2} 
        sx={{ 
          position: 'fixed', 
          top: 64, 
          left: 0, 
          right: 0, 
          zIndex: 1200,
          bgcolor: '#F8F9FA',
          borderBottom: '2px solid #0066CC',
          borderRadius: 0
        }}
      >
        <Box sx={{ p: 2, overflowX: 'auto' }}>
          <Stack direction="row" spacing={1} sx={{ minWidth: 'fit-content' }}>
            {menuItems.map((item) => (
              <Chip
                key={item.text}
                icon={item.icon}
                label={item.text}
                onClick={() => navigate(item.path)}
                variant={location.pathname === item.path ? 'filled' : 'outlined'}
                sx={{
                  bgcolor: location.pathname === item.path ? '#0066CC' : 'transparent',
                  color: location.pathname === item.path ? 'white' : '#1F2937',
                  borderColor: '#0066CC',
                  fontWeight: location.pathname === item.path ? 600 : 400,
                  minWidth: 120,
                  '& .MuiChip-icon': {
                    color: location.pathname === item.path ? 'white' : '#1F2937'
                  },
                  '&:hover': {
                    bgcolor: location.pathname === item.path ? '#0052A3' : 'rgba(255, 140, 0, 0.1)'
                  }
                }}
              />
            ))}
          </Stack>
        </Box>
      </Paper>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          bgcolor: '#ffffff',
          minHeight: '100vh',
          mt: '140px', // Account for both app bar and chips bar
          p: 3
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
};

export default TopNavLayout;
