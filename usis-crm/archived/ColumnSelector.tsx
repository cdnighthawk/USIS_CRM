import React, { useState } from 'react';
import {
  IconButton,
  Menu,
  MenuList,
  MenuItem,
  FormControlLabel,
  Checkbox,
  Typography,
  Divider,
  Button,
  Box
} from '@mui/material';
import {
  ViewColumn as ViewColumnIcon,
  SelectAll as SelectAllIcon,
  ClearAll as ClearAllIcon
} from '@mui/icons-material';

// USMA Color Scheme
const colors = {
  richBlack: '#1C2526',
  gold: '#D4BF91',
  gray: '#B2B4B3',
  white: '#FFFFFF'
};

export interface ColumnConfig {
  key: string;
  label: string;
  visible: boolean;
  required?: boolean; // Some columns like "Actions" might always be required
}

interface ColumnSelectorProps {
  columns: ColumnConfig[];
  onColumnChange: (columns: ColumnConfig[]) => void;
  disabled?: boolean;
}

const ColumnSelector: React.FC<ColumnSelectorProps> = ({ 
  columns, 
  onColumnChange, 
  disabled = false 
}) => {
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  const handleClick = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleColumnToggle = (columnKey: string) => {
    const updatedColumns = columns.map(col =>
      col.key === columnKey ? { ...col, visible: !col.visible } : col
    );
    onColumnChange(updatedColumns);
  };

  const handleSelectAll = () => {
    const updatedColumns = columns.map(col => ({ ...col, visible: true }));
    onColumnChange(updatedColumns);
  };

  const handleDeselectAll = () => {
    const updatedColumns = columns.map(col => ({
      ...col,
      visible: col.required || false // Keep required columns visible
    }));
    onColumnChange(updatedColumns);
  };

  const visibleCount = columns.filter(col => col.visible).length;
  const totalCount = columns.length;

  return (
    <>
      <IconButton
        onClick={handleClick}
        disabled={disabled}
        sx={{
          color: colors.gold,
          '&:hover': {
            bgcolor: 'rgba(212, 191, 145, 0.1)'
          },
          '&:disabled': {
            color: colors.gray
          }
        }}
        title={`Columns (${visibleCount}/${totalCount} visible)`}
      >
        <ViewColumnIcon />
      </IconButton>

      <Menu
        anchorEl={anchorEl}
        open={open}
        onClose={handleClose}
        PaperProps={{
          sx: {
            maxHeight: 400,
            width: 250,
            borderRadius: 2,
            boxShadow: 3
          }
        }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
      >
        <Box sx={{ p: 2, borderBottom: `1px solid ${colors.gray}` }}>
          <Typography variant="subtitle2" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
            Column Visibility
          </Typography>
          <Typography variant="caption" sx={{ color: colors.gray }}>
            {visibleCount} of {totalCount} columns visible
          </Typography>
        </Box>

        <Box sx={{ p: 1, borderBottom: `1px solid ${colors.gray}` }}>
          <Button
            size="small"
            startIcon={<SelectAllIcon />}
            onClick={handleSelectAll}
            sx={{
              color: colors.gold,
              fontSize: '0.75rem',
              mr: 1,
              '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.1)' }
            }}
          >
            All
          </Button>
          <Button
            size="small"
            startIcon={<ClearAllIcon />}
            onClick={handleDeselectAll}
            sx={{
              color: colors.gray,
              fontSize: '0.75rem',
              '&:hover': { bgcolor: 'rgba(178, 180, 179, 0.1)' }
            }}
          >
            None
          </Button>
        </Box>

        <MenuList sx={{ py: 0 }}>
          {columns.map((column) => (
            <MenuItem
              key={column.key}
              onClick={() => !column.required && handleColumnToggle(column.key)}
              sx={{
                py: 0.5,
                px: 1,
                cursor: column.required ? 'default' : 'pointer',
                opacity: column.required ? 0.7 : 1,
                '&:hover': {
                  bgcolor: column.required ? 'transparent' : 'rgba(212, 191, 145, 0.05)'
                }
              }}
              disabled={column.required}
            >
              <FormControlLabel
                control={
                  <Checkbox
                    checked={column.visible}
                    disabled={column.required}
                    size="small"
                    sx={{
                      color: colors.gold,
                      '&.Mui-checked': {
                        color: colors.gold
                      },
                      '&.Mui-disabled': {
                        color: colors.gray
                      }
                    }}
                  />
                }
                label={
                  <Typography
                    variant="body2"
                    sx={{
                      color: column.required ? colors.gray : colors.richBlack,
                      fontSize: '0.875rem'
                    }}
                  >
                    {column.label}
                    {column.required && (
                      <Typography
                        component="span"
                        variant="caption"
                        sx={{ color: colors.gray, ml: 1 }}
                      >
                        (Required)
                      </Typography>
                    )}
                  </Typography>
                }
                sx={{ margin: 0, width: '100%' }}
              />
            </MenuItem>
          ))}
        </MenuList>
      </Menu>
    </>
  );
};

export default ColumnSelector;
