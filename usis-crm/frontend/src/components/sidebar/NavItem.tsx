import React from 'react';
import {
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Tooltip,
  useTheme,
} from '@mui/material';

interface NavItemProps {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  collapsed?: boolean;
  onClick: () => void;
  ariaLabel?: string;
  onDarkBg?: boolean; // when true, use white/translucent styling for dark backgrounds
}

const NavItem: React.FC<NavItemProps> = ({
  label,
  icon,
  active,
  collapsed = false,
  onClick,
  ariaLabel,
  onDarkBg = false,
}) => {
  const theme = useTheme();

  // Colour tokens that change depending on whether we sit on a dark background
  const idleIconColor   = onDarkBg ? 'rgba(255,255,255,0.75)' : theme.palette.text.secondary;
  const idleTextColor   = onDarkBg ? '#FFFFFF'                : theme.palette.text.primary;
  const hoverBg         = onDarkBg ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.05)';
  const activeBg        = onDarkBg ? 'rgba(255,255,255,0.22)' : theme.palette.primary.main;
  const activeHoverBg   = onDarkBg ? 'rgba(255,255,255,0.28)' : theme.palette.primary.dark;
  const activeIconColor = 'white';
  const activeTextColor = 'white';
  const button = (
    <ListItem disablePadding sx={{ mb: 0.5 }}>
      <ListItemButton
        onClick={onClick}
        aria-label={ariaLabel || label}
        selected={active}
        sx={{
          mx: 1,
          borderRadius: 2,
          minHeight: 42,
          justifyContent: collapsed ? 'center' : 'flex-start',
          px: collapsed ? 1 : 1.5,
          '&.Mui-selected': {
            bgcolor: activeBg,
            color: activeTextColor,
            '& .MuiListItemIcon-root': {
              color: activeIconColor,
            },
            '&:hover': {
              bgcolor: activeHoverBg,
            },
          },
          '&:hover': {
            bgcolor: hoverBg,
          },
        }}
      >
        <ListItemIcon
          sx={{
            color: active ? activeIconColor : idleIconColor,
            minWidth: collapsed ? 0 : 36,
            justifyContent: 'center',
          }}
        >
          {icon}
        </ListItemIcon>
        {!collapsed && (
          <ListItemText
            primary={label}
            primaryTypographyProps={{
              fontSize: 14,
              fontWeight: active ? 600 : 500,
              color: active ? activeTextColor : idleTextColor,
            }}
          />
        )}
      </ListItemButton>
    </ListItem>
  );

  if (!collapsed) return button;

  return (
    <Tooltip title={label} placement="right" arrow>
      {button}
    </Tooltip>
  );
};

export default NavItem;

