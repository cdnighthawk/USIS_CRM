import React from 'react';
import {
  Box,
  IconButton,
  List,
  Tooltip,
  Divider,
  Typography,
  useTheme,
} from '@mui/material';
import {
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Construction as ConstructionIcon,
} from '@mui/icons-material';
import NavItem from './NavItem';
import type { NavItemConfig, PanelConfig, SecondaryPanelKey } from './types';

interface PrimarySidebarProps {
  width: number;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  mainItems: NavItemConfig[];
  bottomPanels: PanelConfig[];
  currentPath: string;
  activePanel: SecondaryPanelKey | null;
  onNavigate: (path: string) => void;
  onTogglePanel: (panel: SecondaryPanelKey) => void;
}

const PrimarySidebar: React.FC<PrimarySidebarProps> = ({
  width,
  collapsed,
  onToggleCollapsed,
  mainItems,
  bottomPanels,
  currentPath,
  activePanel,
  onNavigate,
  onTogglePanel,
}) => {
  const theme = useTheme();
  const isPathActive = (path: string) =>
    currentPath === path || currentPath.startsWith(`${path}/`);

  return (
    <Box
      component="aside"
      sx={{
        width,
        bgcolor: '#ffffff',
        borderRight: `1px solid ${theme.palette.divider}`,
        display: 'flex',
        flexDirection: 'column',
        transition: 'width 220ms ease',
        overflow: 'hidden',
        boxShadow: '2px 0 8px rgba(0,0,0,0.05)',
      }}
    >
      {/* Brand / Logo area */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          px: collapsed ? 1 : 2,
          py: 1.5,
          minHeight: 64,
          borderBottom: `1px solid ${theme.palette.divider}`,
        }}
      >
        {!collapsed && (
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <Box
              sx={{
                width: 32,
                height: 32,
                borderRadius: 1.5,
                bgcolor: theme.palette.primary.main,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ConstructionIcon sx={{ color: '#fff', fontSize: 18 }} />
            </Box>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, color: 'text.primary', letterSpacing: '-0.01em', lineHeight: 1 }}>
              USIS CRM
            </Typography>
          </Box>
        )}
        {collapsed && (
          <Box
            sx={{
              width: 32,
              height: 32,
              borderRadius: 1.5,
              bgcolor: theme.palette.primary.main,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ConstructionIcon sx={{ color: '#fff', fontSize: 18 }} />
          </Box>
        )}
        <Tooltip title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
          <IconButton onClick={onToggleCollapsed} size="small" aria-label="Toggle primary sidebar" sx={{ ml: collapsed ? 0 : 0.5 }}>
            {collapsed ? <ChevronRightIcon sx={{ color: 'text.secondary' }} /> : <ChevronLeftIcon sx={{ color: 'text.secondary' }} />}
          </IconButton>
        </Tooltip>
      </Box>

      {/* Main nav section */}
      {!collapsed && (
        <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 700, px: 2, pt: 1.5, pb: 0.5, display: 'block', letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: 10 }}>
          Main Navigation
        </Typography>
      )}

      <List sx={{ px: 0.5, flex: 1, minHeight: 0, overflowY: 'auto', pt: collapsed ? 1 : 0 }}>
        {mainItems.map((item) => (
          <NavItem
            key={item.text}
            label={item.text}
            icon={item.icon}
            active={isPathActive(item.path)}
            collapsed={collapsed}
            onClick={() => onNavigate(item.path)}
          />
        ))}
      </List>

      <Box sx={{ mt: 'auto', pb: 1 }}>
        <Divider sx={{ borderColor: theme.palette.divider, mb: 1 }} />
        {!collapsed && (
          <Typography variant="caption" sx={{ color: 'text.disabled', fontWeight: 700, px: 2, pb: 0.5, display: 'block', letterSpacing: '0.08em', textTransform: 'uppercase', fontSize: 10 }}>
            Tools & Admin
          </Typography>
        )}
        <List sx={{ px: 0.5 }}>
          {bottomPanels.map((panel) => (
            <NavItem
              key={panel.key}
              label={panel.label}
              icon={panel.icon}
              active={activePanel === panel.key}
              collapsed={collapsed}
              onClick={() => onTogglePanel(panel.key as SecondaryPanelKey)}
            />
          ))}
        </List>
      </Box>
    </Box>
  );
};

export default PrimarySidebar;
