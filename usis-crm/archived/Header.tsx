import React from 'react';
import {
  AppBar,
  Toolbar,
  Typography,
  Box,
  IconButton,
  Badge,
  Avatar,
  Menu,
  MenuItem,
  Divider
} from '@mui/material';
import {
  Notifications as NotificationsIcon,
  Settings as SettingsIcon,
  AccountCircle as AccountCircleIcon,
  ExitToApp as LogoutIcon
} from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import SearchBar from './SearchBar';
import { useCrmStore } from '../store/crmStore';

interface HeaderProps {
  onLogout: () => void;
}

const Header: React.FC<HeaderProps> = ({ onLogout }) => {
  const navigate = useNavigate();
  const { currentUser, notifications, projects } = useCrmStore();
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const handleProfileMenuOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleProfileClick = () => {
    handleMenuClose();
    navigate('/account');
  };

  const handleSettingsClick = () => {
    handleMenuClose();
    navigate('/settings');
  };

  const handleLogoutClick = () => {
    handleMenuClose();
    onLogout();
  };

  const handleProjectSelect = (project: any) => {
    if (project) {
      // Navigate to appropriate page based on project state
      if (project.submissionState === 'UNDECIDED_ACTIVE_ORPHAN') {
  navigate(`/leads/${project.id}`);
      } else if (project.submissionState === 'ACCEPTED') {
  navigate(`/active-projects/${project.id}`);
      } else {
  navigate(`/estimates/${project.id}`);
      }
    }
  };

  const unreadNotifications = notifications.filter(n => !n.read).length;

  return (
    <AppBar
      position="fixed"
      sx={{
        zIndex: (theme) => theme.zIndex.drawer + 1,
        bgcolor: colors.white,
        color: colors.richBlack,
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        borderBottom: `1px solid ${colors.gray}30`
      }}
    >
      <Toolbar sx={{ justifyContent: 'space-between' }}>
        {/* Left side - Logo and Title */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box
            sx={{
              width: 40,
              height: 40,
              bgcolor: colors.richBlack,
              color: colors.gold,
              borderRadius: 1,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 'bold',
              fontSize: '1.2rem'
            }}
          >
            CRM
          </Box>
          <Typography
            variant="h6"
            sx={{
              fontWeight: 'bold',
              color: colors.richBlack,
              display: { xs: 'none', sm: 'block' }
            }}
          >
            Construction CRM
          </Typography>
        </Box>

        {/* Center - Search Bar */}
        <Box sx={{ flexGrow: 1, maxWidth: 600, mx: 3 }}>
          <SearchBar
            placeholder="Search projects, clients, contacts..."
            onProjectSelect={handleProjectSelect}
          />
        </Box>

        {/* Right side - Actions and Profile */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          {/* Notifications */}
          <IconButton
            size="large"
            onClick={() => navigate('/notifications')}
            sx={{ color: colors.richBlack }}
          >
            <Badge badgeContent={unreadNotifications} color="error">
              <NotificationsIcon />
            </Badge>
          </IconButton>

          {/* Settings */}
          <IconButton
            size="large"
            onClick={handleSettingsClick}
            sx={{ color: colors.richBlack }}
          >
            <SettingsIcon />
          </IconButton>

          {/* Profile Menu */}
          <IconButton
            size="large"
            edge="end"
            onClick={handleProfileMenuOpen}
            sx={{ ml: 1 }}
          >
            <Avatar
              sx={{
                bgcolor: colors.gold,
                color: colors.richBlack,
                fontWeight: 'bold'
              }}
            >
              {currentUser?.initials || 'DU'}
            </Avatar>
          </IconButton>

          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
            onClick={handleMenuClose}
            PaperProps={{
              elevation: 0,
              sx: {
                overflow: 'visible',
                filter: 'drop-shadow(0px 2px 8px rgba(0,0,0,0.32))',
                mt: 1.5,
                '& .MuiAvatar-root': {
                  width: 32,
                  height: 32,
                  ml: -0.5,
                  mr: 1,
                },
                '&:before': {
                  content: '""',
                  display: 'block',
                  position: 'absolute',
                  top: 0,
                  right: 14,
                  width: 10,
                  height: 10,
                  bgcolor: 'background.paper',
                  transform: 'translateY(-50%) rotate(45deg)',
                  zIndex: 0,
                },
              },
            }}
            transformOrigin={{ horizontal: 'right', vertical: 'top' }}
            anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
          >
            <MenuItem onClick={handleProfileClick}>
              <Avatar
                sx={{
                  bgcolor: colors.gold,
                  color: colors.richBlack,
                  fontWeight: 'bold'
                }}
              >
                {currentUser?.initials || 'DU'}
              </Avatar>
              <Box>
                <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                  {currentUser?.name || 'Demo User'}
                </Typography>
                <Typography variant="caption" sx={{ color: colors.gray }}>
                  {currentUser?.email || 'demo@company.com'}
                </Typography>
              </Box>
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleProfileClick}>
              <AccountCircleIcon sx={{ mr: 2, color: colors.gray }} />
              My Account
            </MenuItem>
            <MenuItem onClick={handleSettingsClick}>
              <SettingsIcon sx={{ mr: 2, color: colors.gray }} />
              Settings
            </MenuItem>
            <Divider />
            <MenuItem onClick={handleLogoutClick}>
              <LogoutIcon sx={{ mr: 2, color: '#f44336' }} />
              Sign Out
            </MenuItem>
          </Menu>
        </Box>
      </Toolbar>
    </AppBar>
  );
};

export default Header;
