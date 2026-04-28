import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  BottomNavigation,
  BottomNavigationAction,
  Paper,
  Typography,
  IconButton,
  Avatar,
  Menu,
  MenuItem,
  Divider,
  AppBar,
  Toolbar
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
  MoreHoriz as MoreIcon
} from '@mui/icons-material';

const BottomNavLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const [moreMenuAnchor, setMoreMenuAnchor] = React.useState<null | HTMLElement>(null);

  const primaryMenuItems = [
    { text: 'Dashboard', icon: <DashboardIcon />, path: '/dashboard' },
    { text: 'Leads', icon: <PeopleIcon />, path: '/leads' },
    { text: 'Projects', icon: <WorkIcon />, path: '/active-projects' },
    { text: 'Analytics', icon: <AnalyticsIcon />, path: '/analytics' }
  ];

  const secondaryMenuItems = [
    { text: 'All Projects', icon: <WorkIcon />, path: '/all-projects' },
    { text: 'Estimates', icon: <EstimatesIcon />, path: '/estimates' },
    { text: 'Materials', icon: <MaterialsIcon />, path: '/materials' },
    { text: 'Communications', icon: <CommunicationsIcon />, path: '/communications' },
    { text: 'Submittals', icon: <SubmittalsIcon />, path: '/submittals' },
    { text: 'Approvals', icon: <ApprovalsIcon />, path: '/approvals' },
    { text: 'Users', icon: <PeopleIcon />, path: '/users' }
  ];

  const getCurrentPageTitle = () => {
    const allItems = [...primaryMenuItems, ...secondaryMenuItems];
    const currentItem = allItems.find(item => item.path === location.pathname);
    return currentItem?.text || 'USIS CRM';
  };

  const handleMenuClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleMoreClick = (event: React.MouseEvent<HTMLElement>) => {
    setMoreMenuAnchor(event.currentTarget);
  };

  const handleMoreClose = () => {
    setMoreMenuAnchor(null);
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    navigate('/login');
    handleMenuClose();
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* Top App Bar */}
      <AppBar position="fixed" sx={{ bgcolor: 'text.primary', zIndex: 1300 }}>
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: 'primary.main', fontWeight: 600 }}>
            {getCurrentPageTitle()}
          </Typography>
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

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          bgcolor: '#ffffff',
          mt: 8,
          mb: 7, // Account for bottom navigation
          p: 3,
          overflow: 'auto'
        }}
      >
        <Outlet />
      </Box>

      {/* Bottom Navigation */}
      <Paper 
        sx={{ 
          position: 'fixed', 
          bottom: 0, 
          left: 0, 
          right: 0, 
          zIndex: 1300,
          borderTop: '2px solid primary.main'
        }} 
        elevation={3}
      >
        <BottomNavigation
          value={location.pathname}
          onChange={(_, newValue) => {
            if (newValue) navigate(newValue);
          }}
          sx={{
            bgcolor: '#f8f9fa',
            '& .MuiBottomNavigationAction-root': {
              color: 'text.primary',
              '&.Mui-selected': {
                color: 'primary.main'
              }
            }
          }}
        >
          {primaryMenuItems.map((item) => (
            <BottomNavigationAction
              key={item.text}
              label={item.text}
              value={item.path}
              icon={item.icon}
              sx={{
                fontWeight: location.pathname === item.path ? 600 : 400,
                '& .MuiBottomNavigationAction-label': {
                  fontSize: '0.75rem'
                }
              }}
            />
          ))}
          <BottomNavigationAction
            label="More"
            icon={<MoreIcon />}
            onClick={handleMoreClick}
            sx={{
              '& .MuiBottomNavigationAction-label': {
                fontSize: '0.75rem'
              }
            }}
          />
        </BottomNavigation>
      </Paper>

      {/* More Menu */}
      <Menu
        anchorEl={moreMenuAnchor}
        open={Boolean(moreMenuAnchor)}
        onClose={handleMoreClose}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
        sx={{
          '& .MuiPaper-root': {
            minWidth: 200
          }
        }}
      >
        {secondaryMenuItems.map((item) => (
          <MenuItem
            key={item.text}
            onClick={() => {
              navigate(item.path);
              handleMoreClose();
            }}
            selected={location.pathname === item.path}
            sx={{
              '&.Mui-selected': {
                bgcolor: 'rgba(217, 119, 87, 0.1)',
                color: 'primary.main'
              }
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {item.icon}
              {item.text}
            </Box>
          </MenuItem>
        ))}
      </Menu>
    </Box>
  );
};

export default BottomNavLayout;

