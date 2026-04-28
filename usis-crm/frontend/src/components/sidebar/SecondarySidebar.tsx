import React, { useMemo, useState } from 'react';
import {
  Box,
  IconButton,
  InputAdornment,
  List,
  TextField,
  Tooltip,
  Typography,
  useTheme,
} from '@mui/material';
import {
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Close as CloseIcon,
  Search as SearchIcon,
} from '@mui/icons-material';
import NavItem from './NavItem';
import type { PanelConfig } from './types';

interface SecondarySidebarProps {
  panel: PanelConfig;
  currentPath: string;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onClose: () => void;
  onNavigate: (path: string) => void;
}

const SecondarySidebar: React.FC<SecondarySidebarProps> = ({
  panel,
  currentPath,
  collapsed,
  onToggleCollapsed,
  onClose,
  onNavigate,
}) => {
  const theme = useTheme();
  const [query, setQuery] = useState('');

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return panel.items;
    return panel.items.filter((item) => item.text.toLowerCase().includes(q));
  }, [panel.items, query]);

  const isPathActive = (path: string) =>
    currentPath === path || currentPath.startsWith(`${path}/`);

  return (
    <Box
      component="aside"
      sx={{
        width: collapsed ? 84 : 268,
        bgcolor: theme.palette.primary.main,
        borderRight: `1px solid ${theme.palette.primary.light}`,
        transition: 'width 220ms ease, transform 220ms ease, opacity 220ms ease',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }}
    >
      <Box sx={{ p: 1, display: 'flex', alignItems: 'center', gap: 1, justifyContent: collapsed ? 'center' : 'space-between' }}>
        {!collapsed && (
          <Typography variant="subtitle2" sx={{ color: '#FFFFFF', fontWeight: 700 }}>
            {panel.label}
          </Typography>
        )}
        <Box>
          <Tooltip title={collapsed ? 'Expand panel' : 'Collapse panel'}>
            <IconButton onClick={onToggleCollapsed} size="small" aria-label="Toggle secondary panel width">
              {collapsed ? <ChevronRightIcon sx={{ color: '#FFFFFF' }} /> : <ChevronLeftIcon sx={{ color: '#FFFFFF' }} />}
            </IconButton>
          </Tooltip>
          <Tooltip title="Close panel">
            <IconButton onClick={onClose} size="small" aria-label="Close secondary panel">
              <CloseIcon sx={{ color: '#FFFFFF' }} />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>

      {!collapsed && (
        <Box sx={{ px: 1.5, pb: 1 }}>
          <TextField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            size="small"
            fullWidth
            placeholder="Search tools..."
            inputProps={{ 'aria-label': `Search ${panel.label}` }}
            sx={{
              '& .MuiOutlinedInput-root': {
                color: '#FFFFFF',
                bgcolor: theme.palette.primary.dark,
                '& fieldset': { borderColor: theme.palette.primary.light },
                '&:hover fieldset': { borderColor: '#FFFFFF' },
                '&.Mui-focused fieldset': { borderColor: theme.palette.custom.accentOrange },
              },
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ color: 'rgba(255,255,255,0.75)', fontSize: 18 }} />
                </InputAdornment>
              ),
            }}
          />
        </Box>
      )}

      <List sx={{ px: 0.5, overflowY: 'auto' }}>
        {filteredItems.map((item) => (
          <NavItem
            key={item.text}
            label={item.text}
            icon={item.icon}
            active={isPathActive(item.path)}
            collapsed={collapsed}
            onClick={() => onNavigate(item.path)}
            onDarkBg
          />
        ))}
      </List>
    </Box>
  );
};

export default SecondarySidebar;

