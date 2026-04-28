import React from 'react';
import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  IconButton,
  Menu,
  MenuItem,
  Tabs,
  Tab,
  Container,
} from '@mui/material';
import { AccountCircle, Dashboard, Business, Assessment, Construction, Folder, Message, Description, Inventory, CheckCircle, Analytics, People } from '@mui/icons-material';
import { useAuth } from '../hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';

const ModernHeader: React.FC = () => {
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
    { label: 'Dashboard', path: '/', icon: <Dashboard fontSize="small" /> },
    { label: 'Leads', path: '/leads', icon: <Business fontSize="small" /> },
    { label: 'Estimates', path: '/estimates', icon: <Assessment fontSize="small" /> },
    { label: 'Active Projects', path: '/active-projects', icon: <Construction fontSize="small" /> },
    { label: 'All Projects', path: '/all-projects', icon: <Folder fontSize="small" /> },
    { label: 'Communications', path: '/communications', icon: <Message fontSize="small" /> },
    { label: 'Submittals', path: '/submittals', icon: <Description fontSize="small" /> },
    { label: 'Materials', path: '/materials', icon: <Inventory fontSize="small" /> },
    { label: 'Approvals', path: '/approvals', icon: <CheckCircle fontSize="small" /> },
    { label: 'Analytics', path: '/analytics', icon: <Analytics fontSize="small" /> },
    { label: 'Users', path: '/users', icon: <People fontSize="small" /> },
  ];

  const currentTabIndex = navigationItems.findIndex(item => item.path === location.pathname);

  return (
    <AppBar 
      position="sticky" 
      elevation={0}
      sx={{ 
        backgroundColor: 'white',
        borderBottom: '1px solid #e0e0e0',
      }}
    >
      <Container maxWidth="xl">
        <Toolbar sx={{ px: 0 }}>
          {/* Logo */}
          <Typography
            variant="h5"
            component="div"
            sx={{
              fontFamily: 'Roboto Condensed, sans-serif',
              fontWeight: 700,
              color: 'text.primary',
              mr: 4,
              cursor: 'pointer',
            }}
            onClick={() => navigate('/')}
          >
            USIS CRM
          </Typography>

          {/* Navigation Tabs */}
          <Box sx={{ flexGrow: 1 }}>
            <Tabs
              value={currentTabIndex >= 0 ? currentTabIndex : false}
              onChange={(_, newValue) => navigate(navigationItems[newValue].path)}
              sx={{
                '& .MuiTab-root': {
                  color: '#666',
                  fontWeight: 500,
                  textTransform: 'none',
                  minHeight: 48,
                  '&.Mui-selected': {
                    color: 'primary.main',
                  },
                },
                '& .MuiTabs-indicator': {
                  backgroundColor: 'primary.main',
                  height: 3,
                },
              }}
            >
              {navigationItems.map((item) => (
                <Tab
                  key={item.path}
                  label={item.label}
                  icon={item.icon}
                  iconPosition="start"
                  sx={{ minWidth: 'auto', px: 2 }}
                />
              ))}
            </Tabs>
          </Box>

          {/* User Menu */}
          {user && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <Typography variant="body2" sx={{ color: '#666' }}>
                {user.firstName} {user.lastName}
              </Typography>
              
              <IconButton
                size="large"
                onClick={handleMenu}
                sx={{ color: '#666' }}
              >
                <AccountCircle />
              </IconButton>
              
              <Menu
                anchorEl={anchorEl}
                open={Boolean(anchorEl)}
                onClose={handleClose}
                anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                transformOrigin={{ vertical: 'top', horizontal: 'right' }}
              >
                <MenuItem onClick={handleClose}>Profile</MenuItem>
                <MenuItem onClick={handleClose}>Settings</MenuItem>
                <MenuItem onClick={handleLogout}>Logout</MenuItem>
              </Menu>
            </Box>
          )}
        </Toolbar>
      </Container>
    </AppBar>
  );
};

export default ModernHeader;

