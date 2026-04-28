import React from 'react';
import {
  Box,
  Typography,
  IconButton,
  Menu,
  MenuItem,
  Container,
  ButtonBase,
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
} from '@mui/icons-material';
import { useAuth } from '../hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';

const MinimalHeader: React.FC = () => {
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

  return (
    <>
      {/* Top Header */}
      <Box
        sx={{
          backgroundColor: 'white',
          borderBottom: '1px solid #e0e0e0',
          py: 2,
          position: 'sticky',
          top: 0,
          zIndex: 1100,
        }}
      >
        <Container maxWidth="xl">
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography
              variant="h5"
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
                <Typography variant="body2" sx={{ color: '#666' }}>
                  {user.firstName} {user.lastName}
                </Typography>
                
                <IconButton
                  onClick={handleMenu}
                  sx={{ color: '#666' }}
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

      {/* Navigation Strip */}
      <Box
        sx={{
          backgroundcolor: 'text.primary',
          py: 1,
          position: 'sticky',
          top: 73, // Height of top header
          zIndex: 1099,
        }}
      >
        <Container maxWidth="xl">
          <Box display="flex" gap={0} justifyContent="center">
            {navigationItems.map((item) => {
              const isActive = location.pathname === item.path;
              return (
                <ButtonBase
                  key={item.path}
                  onClick={() => navigate(item.path)}
                  sx={{
                    px: 3,
                    py: 1.5,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1,
                    color: isActive ? '#191970' : '#ccc',
                    backgroundColor: isActive ? 'rgba(217, 119, 87, 0.1)' : 'transparent',
                    borderBottom: isActive ? '3px solid #191970' : '3px solid transparent',
                    transition: 'all 0.2s ease',
                    '&:hover': {
                      color: 'primary.main',
                      backgroundColor: 'rgba(217, 119, 87, 0.05)',
                    },
                  }}
                >
                  {item.icon}
                  <Typography
                    variant="body2"
                    sx={{
                      fontWeight: isActive ? 600 : 400,
                      fontSize: '0.875rem',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.label}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Box>
        </Container>
      </Box>
    </>
  );
};

export default MinimalHeader;

