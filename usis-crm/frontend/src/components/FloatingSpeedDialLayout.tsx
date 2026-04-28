import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  SpeedDial,
  SpeedDialAction,
  SpeedDialIcon,
  Paper,
  Typography,
  IconButton,
  Avatar,
  Menu,
  MenuItem,
  Divider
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
  Logout as LogoutIcon,
  Menu as MenuIcon,
  Close as CloseIcon
} from '@mui/icons-material';

const FloatingSpeedDialLayout: React.FC = () => {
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

  const getCurrentPageTitle = () => {
    const currentItem = menuItems.find(item => item.path === location.pathname);
    return currentItem?.text || 'USIS CRM';
  };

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
    <Box sx={{ position: 'relative', minHeight: '100vh', bgcolor: '#ffffff' }}>
      {/* Floating Header */}
      <Paper
        elevation={4}
        sx={{
          position: 'fixed',
          top: 16,
          left: 16,
          right: 16,
          zIndex: 1300,
          bgcolor: 'text.primary',
          color: 'primary.main',
          borderRadius: 2,
          p: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}
      >
        <Typography variant="h5" component="div" sx={{ fontWeight: 600 }}>
          {getCurrentPageTitle()}
        </Typography>
        <IconButton
          size="large"
          edge="end"
          aria-label="account of current user"
          aria-haspopup="true"
          onClick={handleMenuClick}
          sx={{ color: 'primary.main' }}
        >
          <Avatar sx={{ bgcolor: 'primary.main', width: 36, height: 36 }}>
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
      </Paper>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          p: 3,
          pt: 12, // Account for floating header
          minHeight: '100vh'
        }}
      >
        <Outlet />
      </Box>

      {/* Floating Speed Dial Navigation */}
      <SpeedDial
        ariaLabel="Navigation"
        sx={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          '& .MuiFab-primary': {
            bgcolor: 'primary.main',
            color: 'white',
            '&:hover': {
              bgcolor: 'primary.dark'
            }
          }
        }}
        icon={<SpeedDialIcon icon={<MenuIcon />} openIcon={<CloseIcon />} />}
      >
        {menuItems.map((item) => (
          <SpeedDialAction
            key={item.text}
            icon={item.icon}
            tooltipTitle={item.text}
            onClick={() => navigate(item.path)}
            sx={{
              bgcolor: location.pathname === item.path ? 'primary.main' : '#f8f9fa',
              color: location.pathname === item.path ? 'white' : 'text.primary',
              border: location.pathname === item.path ? '2px solid primary.main' : '2px solid transparent',
              '&:hover': {
                bgcolor: location.pathname === item.path ? '#a67600' : 'rgba(217, 119, 87, 0.1)'
              }
            }}
          />
        ))}
      </SpeedDial>
    </Box>
  );
};

export default FloatingSpeedDialLayout;

