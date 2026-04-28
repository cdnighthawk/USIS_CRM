import React from 'react';
import { Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AppBar,
  Box,
  BottomNavigation,
  BottomNavigationAction,
  Button,
  Container,
  IconButton,
  Paper,
  Stack,
  Toolbar,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import DashboardRoundedIcon from '@mui/icons-material/DashboardRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import ChatBubbleRoundedIcon from '@mui/icons-material/ChatBubbleRounded';
import UploadFileRoundedIcon from '@mui/icons-material/UploadFileRounded';
import LogoutRoundedIcon from '@mui/icons-material/LogoutRounded';

const PORTAL_TOKEN_KEY = 'vendorPortalToken';

export interface VendorPortalOutletContext {
  token: string;
}

const navItems = [
  { label: 'Dashboard', value: 'dashboard', icon: <DashboardRoundedIcon /> },
  { label: 'Docs', value: 'documents', icon: <DescriptionRoundedIcon /> },
  { label: 'Messages', value: 'messages', icon: <ChatBubbleRoundedIcon /> },
  { label: 'RFI', value: 'rfi', icon: <UploadFileRoundedIcon /> },
];

const VendorPortalLayout: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const pathSection = React.useMemo(() => {
    const parts = location.pathname.split('/').filter(Boolean);
    return parts[2] || 'dashboard';
  }, [location.pathname]);

  React.useEffect(() => {
    if (!token) {
      navigate('/', { replace: true });
      return;
    }

    const saved = localStorage.getItem(PORTAL_TOKEN_KEY);
    if (saved !== token) {
      localStorage.setItem(PORTAL_TOKEN_KEY, token);
    }
  }, [navigate, token]);

  const handleLogout = React.useCallback(() => {
    localStorage.removeItem(PORTAL_TOKEN_KEY);
    navigate('/', { replace: true });
  }, [navigate]);

  if (!token) {
    return <Navigate to="/" replace />;
  }

  const activeNavValue = navItems.some((item) => item.value === pathSection) ? pathSection : 'dashboard';

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#F5F7FB' }}>
      <AppBar position="sticky" elevation={0} color="inherit" sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
        <Toolbar sx={{ gap: 2, minHeight: 72 }}>
          <Stack direction="row" spacing={1.5} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
            <Box
              sx={{
                width: 42,
                height: 42,
                borderRadius: 2,
                background: 'linear-gradient(135deg, #111827 0%, #B8860B 100%)',
                display: 'grid',
                placeItems: 'center',
                color: '#fff',
                fontWeight: 800,
                boxShadow: '0 8px 24px rgba(17,24,39,0.18)',
              }}
            >
              V
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="subtitle1" fontWeight={800} noWrap>
                Vendor Portal
              </Typography>
              <Typography variant="caption" color="text.secondary" noWrap>
                Token-based access for invited vendors and subcontractors
              </Typography>
            </Box>
          </Stack>

          {!isMobile ? (
            <Stack direction="row" spacing={1} alignItems="center">
              {navItems.map((item) => (
                <Button
                  key={item.value}
                  startIcon={item.icon}
                  variant={activeNavValue === item.value ? 'contained' : 'text'}
                  onClick={() => navigate(`/portal/${token}/${item.value}`)}
                  sx={activeNavValue === item.value ? undefined : { color: 'text.primary' }}
                >
                  {item.label}
                </Button>
              ))}
            </Stack>
          ) : null}

          <IconButton aria-label="logout" onClick={handleLogout} color="primary" sx={{ ml: 'auto' }}>
            <LogoutRoundedIcon />
          </IconButton>
        </Toolbar>
      </AppBar>

      <Container maxWidth="xl" sx={{ py: 2, pb: isMobile ? 11 : 3 }}>
        <Outlet context={{ token } satisfies VendorPortalOutletContext} />
      </Container>

      {isMobile ? (
        <Paper
          elevation={8}
          sx={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            borderTopLeftRadius: 18,
            borderTopRightRadius: 18,
            overflow: 'hidden',
            zIndex: theme.zIndex.appBar + 1,
          }}
        >
          <BottomNavigation
            showLabels
            value={activeNavValue}
            onChange={(_, next) => navigate(`/portal/${token}/${next}`)}
          >
            {navItems.map((item) => (
              <BottomNavigationAction key={item.value} value={item.value} label={item.label} icon={item.icon} />
            ))}
          </BottomNavigation>
        </Paper>
      ) : null}
    </Box>
  );
};

export default VendorPortalLayout;
