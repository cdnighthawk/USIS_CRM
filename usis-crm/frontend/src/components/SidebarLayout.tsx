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
  ListItemIcon,
  Menu,
  MenuItem,
  Divider,
  Badge,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  Home as HomeIcon,
  People as PeopleIcon,
  Contacts as ContactsIcon,
  Work as WorkIcon,
  AssessmentOutlined as ReportsIcon,
  AccountBalance as EstimatesIcon,
  AttachMoney as FinancialsIcon,
  Inventory as MaterialsIcon,
  Brush as BrushIcon,
  Email as CommunicationsIcon,
  AccountCircle as AccountIcon,
  Logout as LogoutIcon,
  Build as BuildIcon,
  Business as BusinessIcon,
  AutoMode as WorkflowsIcon,
  History as HistoryIcon,
  SmartToy as SmartToyIcon,
  SmartDisplay as SmartDisplayIcon,
  AdminPanelSettings as AdminPanelSettingsIcon,
  Construction as ConstructionIcon,
  Percent as PercentIcon,
  Menu as MenuIcon,
  RequestQuote as RequestQuoteIcon,
  Badge as BadgeIcon,
  AssignmentTurnedIn as AssignmentTurnedInIcon,
  Search as SearchIcon,
  Notifications as NotificationsIcon,
  Apps as AppsIcon,
  VpnKey as VpnKeyIcon,
} from '@mui/icons-material';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';
import PrimarySidebar from './sidebar/PrimarySidebar';
import SecondarySidebar from './sidebar/SecondarySidebar';
import type { NavItemConfig, PanelConfig, SecondaryPanelKey } from './sidebar/types';

const expandedPrimaryWidth = 260;
const collapsedPrimaryWidth = 72;

interface SidebarLayoutProps {
  children?: React.ReactNode;
  onOpenGlobalSearch?: () => void;
}

const SidebarLayout: React.FC<SidebarLayoutProps> = ({ children, onOpenGlobalSearch }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('md'));

  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const [primaryCollapsed, setPrimaryCollapsed] = React.useState(false);
  const [secondaryCollapsed, setSecondaryCollapsed] = React.useState(false);
  const [activePanel, setActivePanel] = React.useState<SecondaryPanelKey | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = React.useState(false);

  const isAdmin = user?.role === 'admin';
  const canAiTools =
    isAdmin ||
    user?.role === 'ai_template_editor' ||
    Boolean((user as any)?.permissions?.ai_template_editor);

  const canUse = React.useCallback(
    (tabKey?: string, adminOnly?: boolean, aiOnly?: boolean) => {
      if (aiOnly) return canAiTools;
      if (adminOnly) return isAdmin;
      if (tabKey) return hasTabAccess(user, tabKey);
      return true;
    },
    [canAiTools, isAdmin, user]
  );

  const primaryItems: NavItemConfig[] = React.useMemo(
    () => [
      { text: 'Dashboard', icon: <HomeIcon />, path: '/dashboard' },
      { text: 'Field Ops', icon: <AssignmentTurnedInIcon />, path: '/field' },
      ...(canUse('projects') ? [{ text: 'Active Projects', icon: <ConstructionIcon />, path: '/active-projects' }] : []),
      ...(canUse('projects') ? [{ text: 'Leads & Bids', icon: <PeopleIcon />, path: '/leads' }] : []),
      ...(canUse('estimates') ? [{ text: 'Estimates', icon: <EstimatesIcon />, path: '/estimates' }] : []),
      ...(canUse('estimates') ? [{ text: 'Submitted Jobs', icon: <EstimatesIcon />, path: '/submitted-jobs' }] : []),
      ...(canUse('contacts') ? [{ text: 'HR', icon: <BadgeIcon />, path: '/hr' }] : []),
      ...(canUse('reports') ? [{ text: 'Reports', icon: <ReportsIcon />, path: '/reports' }] : []),
    ],
    [canUse]
  );

  const toolsItems: NavItemConfig[] = React.useMemo(
    () => [
      ...(canUse('financials') ? [{ text: 'Financials', icon: <FinancialsIcon />, path: '/financials' }] : []),
      ...(canUse('financials') ? [{ text: 'Wage Rates', icon: <WorkIcon />, path: '/wage-rates' }] : []),
      ...(canUse('financials') ? [{ text: 'Markups', icon: <FinancialsIcon />, path: '/markups' }] : []),
      ...(canUse('financials') ? [{ text: 'Tax Rates', icon: <PercentIcon />, path: '/tax-rates' }] : []),
      ...(canUse('financials') ? [{ text: 'Job Cost Codes', icon: <BuildIcon />, path: '/job-cost-codes' }] : []),
      ...(canUse('documents') ? [{ text: 'Drawing Board', icon: <BrushIcon />, path: '/drawing-board' }] : []),
      ...(canUse('materials') ? [{ text: 'Materials', icon: <MaterialsIcon />, path: '/materials' }] : []),
      ...(canUse('contacts') ? [{ text: 'Contacts', icon: <ContactsIcon />, path: '/contacts' }] : []),
      ...(canUse('rfps') ? [{ text: 'RFPs', icon: <RequestQuoteIcon />, path: '/rfps' }] : []),
      ...(canUse('rfps') ? [{ text: 'Vendor Performance', icon: <RequestQuoteIcon />, path: '/vendors/performance' }] : []),
      ...(canUse('documents') ? [{ text: 'Communications', icon: <CommunicationsIcon />, path: '/communications' }] : []),
    ],
    [canUse]
  );

  const aiItems: NavItemConfig[] = React.useMemo(
    () => [
      ...(canUse(undefined, false, true) ? [{ text: 'AI Templates', icon: <SmartToyIcon />, path: '/ai-templates' }] : []),
      ...(canUse(undefined, false, true) ? [{ text: 'AI Agent', icon: <SmartDisplayIcon />, path: '/ai-agent' }] : []),
    ],
    [canUse]
  );

  const adminItems: NavItemConfig[] = React.useMemo(
    () => [
      ...(canUse(undefined, true) ? [{ text: 'Offices', icon: <BusinessIcon />, path: '/offices' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'BC Settings', icon: <ConstructionIcon />, path: '/admin/bc-settings' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'Theme Settings', icon: <BrushIcon />, path: '/settings/theme' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'License Settings', icon: <VpnKeyIcon />, path: '/settings/license' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'Workflows', icon: <WorkflowsIcon />, path: '/workflows' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'Activity Log', icon: <HistoryIcon />, path: '/activity-log' }] : []),
      ...(canUse(undefined, true) ? [{ text: 'Users', icon: <PeopleIcon />, path: '/users' }] : []),
    ],
    [canUse]
  );

  const panelConfigs: PanelConfig[] = React.useMemo(
    () => [
      { key: 'ai', label: 'AI Tools', icon: <SmartToyIcon />, items: aiItems },
      { key: 'tools', label: 'Tools / Resources', icon: <DashboardIcon />, items: toolsItems },
      { key: 'admin', label: 'Admin', icon: <AdminPanelSettingsIcon />, items: adminItems },
    ].filter((panel) => panel.items.length > 0),
    [aiItems, toolsItems, adminItems]
  );

  const activePanelConfig = panelConfigs.find((panel) => panel.key === activePanel) || null;

  React.useEffect(() => {
    if (!activePanel) return;
    const exists = panelConfigs.some((panel) => panel.key === activePanel);
    if (!exists) setActivePanel(null);
  }, [activePanel, panelConfigs]);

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

  const handleNavigate = (path: string) => {
    navigate(path);
    if (isMobile) setMobileDrawerOpen(false);
  };

  const handleTogglePanel = (panelKey: SecondaryPanelKey) => {
    setActivePanel((prev) => (prev === panelKey ? null : panelKey));
    if (isMobile) setMobileDrawerOpen(true);
  };

  // ── Search state ─────────────────────────────────────────────────────────
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [searchValue, setSearchValue] = React.useState('');
  const searchRef = React.useRef<HTMLDivElement>(null);

  const searchHistory = [
    'Active Projects', 'Submitted Jobs', 'Estimates Due', 'HR Records', 'Materials List',
    'Drawing Board', 'Job Cost Codes', 'Vendor Performance',
  ];

  const filteredHistory = searchValue
    ? searchHistory.filter((h) => h.toLowerCase().includes(searchValue.toLowerCase()))
    : searchHistory;

  React.useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const desktopPrimaryWidth = primaryCollapsed ? collapsedPrimaryWidth : expandedPrimaryWidth;

  const drawerContent = (
    <Box sx={{ display: 'flex', height: '100%', bgcolor: '#ffffff' }}>
      <PrimarySidebar
        width={desktopPrimaryWidth}
        collapsed={primaryCollapsed}
        onToggleCollapsed={() => setPrimaryCollapsed((prev) => !prev)}
        mainItems={primaryItems}
        bottomPanels={panelConfigs}
        currentPath={location.pathname}
        activePanel={activePanel}
        onNavigate={handleNavigate}
        onTogglePanel={handleTogglePanel}
      />

      {activePanelConfig && (
        <SecondarySidebar
          panel={activePanelConfig}
          currentPath={location.pathname}
          collapsed={secondaryCollapsed}
          onToggleCollapsed={() => setSecondaryCollapsed((prev) => !prev)}
          onClose={() => setActivePanel(null)}
          onNavigate={handleNavigate}
        />
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      {/* ── Full-height sidebar (desktop) ── */}
      {!isMobile && (
        <Box sx={{ display: 'flex', flexShrink: 0, height: '100vh', zIndex: (t) => t.zIndex.drawer }}>
          {drawerContent}
        </Box>
      )}

      {/* ── Right side: topbar + main content ── */}
      <Box sx={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, height: '100vh', overflow: 'hidden' }}>
        {/* Topbar */}
        <AppBar
          position="static"
          elevation={0}
          sx={{
            bgcolor: '#ffffff',
            color: 'text.primary',
            borderBottom: '1px solid',
            borderColor: 'divider',
            flexShrink: 0,
          }}
        >
          <Toolbar sx={{ gap: 1, minHeight: '64px !important' }}>
            {/* Hamburger — always visible, toggles sidebar on desktop / opens drawer on mobile */}
            <IconButton
              edge="start"
              aria-label="toggle navigation"
              onClick={() => isMobile ? setMobileDrawerOpen(true) : setPrimaryCollapsed((prev) => !prev)}
              sx={{ color: 'text.secondary', mr: 0.5 }}
            >
              <MenuIcon />
            </IconButton>

            {/* Large search bar with dropdown */}
            <Box ref={searchRef} sx={{ position: 'relative', flex: 1, maxWidth: 560 }}>
              <Box
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 1,
                  bgcolor: searchOpen ? '#ffffff' : '#f5f6fa',
                  border: '1.5px solid',
                  borderColor: searchOpen ? 'primary.main' : 'divider',
                  borderRadius: searchOpen ? '8px 8px 0 0' : 2,
                  px: 2,
                  py: 0.875,
                  cursor: 'text',
                  transition: 'all 0.15s',
                  boxShadow: searchOpen ? '0 0 0 3px rgba(25,25,112,0.08)' : 'none',
                }}
                onClick={() => setSearchOpen(true)}
              >
                <SearchIcon sx={{ color: searchOpen ? 'primary.main' : 'text.disabled', fontSize: 20, flexShrink: 0 }} />
                <input
                  value={searchValue}
                  onChange={(e) => setSearchValue(e.target.value)}
                  onFocus={() => setSearchOpen(true)}
                  placeholder="Search projects, contacts, documents..."
                  style={{
                    border: 'none',
                    outline: 'none',
                    background: 'transparent',
                    flex: 1,
                    fontSize: 14,
                    color: '#212529',
                    fontFamily: 'inherit',
                  }}
                />
                {!searchOpen && (
                  <Typography variant="caption" sx={{ color: 'text.disabled', bgcolor: '#e9ecef', px: 0.75, py: 0.25, borderRadius: 1, fontSize: 10, flexShrink: 0 }}>⌘K</Typography>
                )}
                {searchValue && (
                  <IconButton size="small" onClick={(e) => { e.stopPropagation(); setSearchValue(''); }} sx={{ p: 0.25, color: 'text.disabled' }}>
                    <span style={{ fontSize: 16, lineHeight: 1 }}>×</span>
                  </IconButton>
                )}
              </Box>

              {/* Search history dropdown */}
              {searchOpen && (
                <Box
                  sx={{
                    position: 'absolute',
                    top: '100%',
                    left: 0,
                    right: 0,
                    bgcolor: '#ffffff',
                    border: '1.5px solid',
                    borderColor: 'primary.main',
                    borderTop: 'none',
                    borderRadius: '0 0 8px 8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    zIndex: 1400,
                    overflow: 'hidden',
                  }}
                >
                  <Box sx={{ px: 2, py: 1, borderBottom: '1px solid', borderColor: 'divider' }}>
                    <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', fontSize: 10 }}>
                      {searchValue ? 'Suggestions' : 'Recent Searches'}
                    </Typography>
                  </Box>
                  {filteredHistory.length === 0 ? (
                    <Box sx={{ px: 2, py: 1.5 }}>
                      <Typography variant="body2" color="text.disabled">No results</Typography>
                    </Box>
                  ) : (
                    filteredHistory.slice(0, 6).map((item) => (
                      <Box
                        key={item}
                        onClick={() => {
                          setSearchValue(item);
                          setSearchOpen(false);
                          if (onOpenGlobalSearch) onOpenGlobalSearch();
                        }}
                        sx={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1.5,
                          px: 2,
                          py: 1.25,
                          cursor: 'pointer',
                          '&:hover': { bgcolor: '#f5f6fa' },
                          transition: 'background 0.1s',
                        }}
                      >
                        <SearchIcon sx={{ color: 'text.disabled', fontSize: 16 }} />
                        <Typography variant="body2" sx={{ color: 'text.primary' }}>{item}</Typography>
                      </Box>
                    ))
                  )}
                  <Box sx={{ px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
                    <Typography
                      variant="caption"
                      sx={{ color: 'primary.main', cursor: 'pointer', fontWeight: 600, '&:hover': { textDecoration: 'underline' } }}
                      onClick={() => { setSearchOpen(false); if (onOpenGlobalSearch) onOpenGlobalSearch(); }}
                    >
                      Open full search (Ctrl/⌘ K)
                    </Typography>
                  </Box>
                </Box>
              )}
            </Box>

            <Box sx={{ flex: 1 }} />

            {/* Apps icon */}
            <IconButton size="medium" aria-label="apps" sx={{ color: 'text.secondary' }}>
              <AppsIcon />
            </IconButton>

            {/* Notifications */}
            <IconButton size="medium" aria-label="notifications" sx={{ color: 'text.secondary' }}>
              <Badge badgeContent={3} color="error" sx={{ '& .MuiBadge-badge': { fontSize: 10, minWidth: 16, height: 16 } }}>
                <NotificationsIcon />
              </Badge>
            </IconButton>

            {/* User avatar + name */}
            <IconButton
              aria-label="account of current user"
              aria-haspopup="true"
              onClick={handleMenuClick}
              sx={{ color: 'text.secondary', gap: 1, borderRadius: 2, px: 1 }}
            >
              <Avatar sx={{ bgcolor: theme.palette.primary.main, color: '#fff', width: 32, height: 32 }}>
                <AccountIcon sx={{ fontSize: 18 }} />
              </Avatar>
              {user?.full_name && (
                <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.primary', display: { xs: 'none', md: 'block' } }}>
                  {user.full_name}
                </Typography>
              )}
            </IconButton>

            <Menu
              anchorEl={anchorEl}
              open={Boolean(anchorEl)}
              onClose={handleMenuClose}
              anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
              transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            >
              <MenuItem onClick={handleMenuClose}>
                <ListItemIcon><AccountIcon fontSize="small" /></ListItemIcon>
                Profile
              </MenuItem>
              <Divider />
              <MenuItem onClick={handleLogout}>
                <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
                Logout
              </MenuItem>
            </Menu>
          </Toolbar>
        </AppBar>

        {/* Main content */}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            bgcolor: '#f0f4f8',
            p: 3,
            overflowY: 'auto',
            minHeight: 0,
          }}
        >
          {children || <Outlet />}
        </Box>
      </Box>

      {/* Mobile drawer */}
      <Drawer
        anchor="left"
        open={isMobile && mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        ModalProps={{ keepMounted: true }}
        PaperProps={{
          sx: { width: 340, maxWidth: '95vw', bgcolor: '#ffffff' },
        }}
      >
        {drawerContent}
      </Drawer>
    </Box>
  );
};

export default SidebarLayout;
