import React from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  Typography,
  IconButton,
  Avatar,
  Menu,
  MenuItem,
  Divider,
  Collapse,
  List,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  useTheme,
  useMediaQuery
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
  MenuOpen as MenuOpenIcon,
  MenuOutlined as MenuIcon,
  ExpandLess,
  ExpandMore
} from '@mui/icons-material';

const CollapsibleSidebarLayout: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const [sidebarOpen, setSidebarOpen] = React.useState(!isMobile);
  const [projectsExpanded, setProjectsExpanded] = React.useState(true);

  const drawerWidth = 280;
  const collapsedWidth = 72;

  const menuItems = [
    { text: 'Dashboard', icon: <DashboardIcon />, path: '/dashboard' },
    { text: 'Leads', icon: <PeopleIcon />, path: '/leads' },
    { text: 'Analytics', icon: <AnalyticsIcon />, path: '/analytics' },
    { text: 'Estimates', icon: <EstimatesIcon />, path: '/estimates' },
    { text: 'Materials', icon: <MaterialsIcon />, path: '/materials' },
    { text: 'Communications', icon: <CommunicationsIcon />, path: '/communications' },
    { text: 'Submittals', icon: <SubmittalsIcon />, path: '/submittals' },
    { text: 'Approvals', icon: <ApprovalsIcon />, path: '/approvals' },
    { text: 'Users', icon: <PeopleIcon />, path: '/users' }
  ];

  const projectMenuItems = [
    { text: 'Active Projects', icon: <WorkIcon />, path: '/active-projects' },
    { text: 'All Projects', icon: <WorkIcon />, path: '/all-projects' }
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

  const toggleSidebar = () => {
    setSidebarOpen(!sidebarOpen);
  };

  const currentWidth = sidebarOpen ? drawerWidth : collapsedWidth;

  return (
    <Box sx={{ display: 'flex' }}>
      {/* App Bar */}
      <AppBar
        position="fixed"
        sx={{
          width: isMobile ? '100%' : `calc(100% - ${currentWidth}px)`,
          ml: isMobile ? 0 : `${currentWidth}px`,
          bgcolor: 'text.primary',
          transition: theme.transitions.create(['width', 'margin'], {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.leavingScreen,
          }),
        }}
      >
        <Toolbar>
          <IconButton
            color="inherit"
            aria-label="toggle drawer"
            onClick={toggleSidebar}
            edge="start"
            sx={{ mr: 2, color: 'primary.main' }}
          >
            {sidebarOpen ? <MenuOpenIcon /> : <MenuIcon />}
          </IconButton>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: 'primary.main', fontWeight: 600 }}>
            USIS CRM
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

      {/* Sidebar Drawer */}
      <Drawer
        variant={isMobile ? 'temporary' : 'permanent'}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        sx={{
          width: currentWidth,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: currentWidth,
            boxSizing: 'border-box',
            bgcolor: '#f8f9fa',
            borderRight: '2px solid primary.main',
            transition: theme.transitions.create('width', {
              easing: theme.transitions.easing.sharp,
              duration: theme.transitions.duration.enteringScreen,
            }),
            overflowX: 'hidden'
          },
        }}
      >
        <Toolbar />
        <Box sx={{ overflow: 'auto', mt: 1 }}>
          <List>
            {menuItems.map((item) => (
              <ListItem key={item.text} disablePadding>
                <ListItemButton
                  onClick={() => navigate(item.path)}
                  selected={location.pathname === item.path}
                  sx={{
                    mx: 1,
                    borderRadius: 1,
                    minHeight: 48,
                    justifyContent: sidebarOpen ? 'initial' : 'center',
                    px: 2.5,
                    '&.Mui-selected': {
                      bgcolor: 'primary.main',
                      color: 'white',
                      '& .MuiListItemIcon-root': {
                        color: 'white'
                      },
                      '&:hover': {
                        bgcolor: 'primary.dark'
                      }
                    },
                    '&:hover': {
                      bgcolor: 'rgba(217, 119, 87, 0.1)'
                    }
                  }}
                >
                  <ListItemIcon
                    sx={{
                      minWidth: 0,
                      mr: sidebarOpen ? 3 : 'auto',
                      justifyContent: 'center',
                      color: location.pathname === item.path ? 'white' : 'text.primary'
                    }}
                  >
                    {item.icon}
                  </ListItemIcon>
                  <ListItemText
                    primary={item.text}
                    sx={{
                      opacity: sidebarOpen ? 1 : 0,
                      '& .MuiListItemText-primary': {
                        fontWeight: location.pathname === item.path ? 600 : 400
                      }
                    }}
                  />
                </ListItemButton>
              </ListItem>
            ))}

            {/* Projects Submenu */}
            <ListItem disablePadding>
              <ListItemButton
                onClick={() => setProjectsExpanded(!projectsExpanded)}
                sx={{
                  mx: 1,
                  borderRadius: 1,
                  minHeight: 48,
                  justifyContent: sidebarOpen ? 'initial' : 'center',
                  px: 2.5,
                  '&:hover': {
                    bgcolor: 'rgba(217, 119, 87, 0.1)'
                  }
                }}
              >
                <ListItemIcon
                  sx={{
                    minWidth: 0,
                    mr: sidebarOpen ? 3 : 'auto',
                    justifyContent: 'center',
                    color: 'text.primary'
                  }}
                >
                  <WorkIcon />
                </ListItemIcon>
                <ListItemText
                  primary="Projects"
                  sx={{ opacity: sidebarOpen ? 1 : 0 }}
                />
                {sidebarOpen && (projectsExpanded ? <ExpandLess /> : <ExpandMore />)}
              </ListItemButton>
            </ListItem>
            
            <Collapse in={projectsExpanded && sidebarOpen} timeout="auto" unmountOnExit>
              <List component="div" disablePadding>
                {projectMenuItems.map((item) => (
                  <ListItem key={item.text} disablePadding>
                    <ListItemButton
                      onClick={() => navigate(item.path)}
                      selected={location.pathname === item.path}
                      sx={{
                        mx: 1,
                        ml: 3,
                        borderRadius: 1,
                        pl: 4,
                        '&.Mui-selected': {
                          bgcolor: 'primary.main',
                          color: 'white',
                          '& .MuiListItemIcon-root': {
                            color: 'white'
                          },
                          '&:hover': {
                            bgcolor: 'primary.dark'
                          }
                        },
                        '&:hover': {
                          bgcolor: 'rgba(217, 119, 87, 0.1)'
                        }
                      }}
                    >
                      <ListItemIcon sx={{ color: location.pathname === item.path ? 'white' : 'text.primary' }}>
                        {item.icon}
                      </ListItemIcon>
                      <ListItemText
                        primary={item.text}
                        sx={{
                          '& .MuiListItemText-primary': {
                            fontWeight: location.pathname === item.path ? 600 : 400,
                            fontSize: '0.875rem'
                          }
                        }}
                      />
                    </ListItemButton>
                  </ListItem>
                ))}
              </List>
            </Collapse>
          </List>
        </Box>
      </Drawer>

      {/* Main Content */}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          bgcolor: '#ffffff',
          minHeight: '100vh',
          mt: 8,
          p: 3,
          width: isMobile ? '100%' : `calc(100% - ${currentWidth}px)`,
          transition: theme.transitions.create('width', {
            easing: theme.transitions.easing.sharp,
            duration: theme.transitions.duration.leavingScreen,
          }),
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
};

export default CollapsibleSidebarLayout;

