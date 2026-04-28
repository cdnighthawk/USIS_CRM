import React, { useState, useEffect } from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Grid,
  TextField,
  IconButton,
  Menu,
  Divider,
  Chip,
  Typography,
  Checkbox,
  ListItemText,
  OutlinedInput,
  SelectChangeEvent,
} from '@mui/material';
import {
  FilterList,
  Clear,
  Save,
  Bookmark,
  Delete,
  ExpandMore,
} from '@mui/icons-material';

export interface FilterConfig {
  field: string;
  label: string;
  type: 'select' | 'multiselect' | 'text' | 'date' | 'number';
  options?: string[] | { value: string; label: string }[];
  extractOptions?: (data: any[]) => string[];
}

export interface FilterState {
  [key: string]: string | number | string[];
}

export interface SavedFilter {
  id: string;
  name: string;
  filters: FilterState;
  createdAt: string;
}

interface TableFilterProps {
  data: any[];
  filterConfigs: FilterConfig[];
  onFilter: (filteredData: any[]) => void;
  storageKey?: string; // For saving filters to localStorage
  initialFilters?: FilterState;
}

const TableFilter: React.FC<TableFilterProps> = ({
  data,
  filterConfigs,
  onFilter,
  storageKey = 'tableFilters',
  initialFilters = {},
}) => {
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>(initialFilters);
  const [savedFilters, setSavedFilters] = useState<SavedFilter[]>([]);
  const [saveFilterDialogOpen, setSaveFilterDialogOpen] = useState(false);
  const [newFilterName, setNewFilterName] = useState('');
  const [savedFiltersMenuOpen, setSavedFiltersMenuOpen] = useState(false);
  const [savedFiltersAnchorEl, setSavedFiltersAnchorEl] = useState<null | HTMLElement>(null);

  // Load saved filters from localStorage on mount
  useEffect(() => {
    const saved = localStorage.getItem(`${storageKey}_saved`);
    if (saved) {
      try {
        setSavedFilters(JSON.parse(saved));
      } catch (error) {
        console.error('Error loading saved filters:', error);
      }
    }
  }, [storageKey]);

  // Apply filters whenever filters or data change
  useEffect(() => {
    const filteredData = applyFilters(data);
    onFilter(filteredData);
  }, [filters, data, onFilter]);

  // Apply filters function
  const applyFilters = (inputData: any[]): any[] => {
    return inputData.filter(item => {
      return filterConfigs.every(config => {
        const filterValue = filters[config.field];
        if (!filterValue || (Array.isArray(filterValue) && filterValue.length === 0)) return true;

        const itemValue = item[config.field];
        
        switch (config.type) {
          case 'text':
            return itemValue?.toString().toLowerCase().includes(filterValue.toString().toLowerCase());
          case 'select':
            return itemValue?.toString().toLowerCase() === filterValue.toString().toLowerCase();
          case 'multiselect':
            if (Array.isArray(filterValue) && filterValue.length > 0) {
              return filterValue.some(val => 
                itemValue?.toString().toLowerCase() === val.toLowerCase()
              );
            }
            return true;
          case 'number':
            return Number(itemValue) >= Number(filterValue);
          case 'date':
            // For date filtering, you might want to implement range filtering
            return itemValue?.toString().includes(filterValue.toString());
          default:
            return true;
        }
      });
    });
  };

  // Handle filter changes
  const handleFilterChange = (field: string, value: string | number | string[]) => {
    setFilters(prev => ({
      ...prev,
      [field]: value
    }));
  };

  // Clear all filters
  const clearAllFilters = () => {
    const emptyFilters: FilterState = {};
    filterConfigs.forEach(config => {
      emptyFilters[config.field] = config.type === 'multiselect' ? [] : '';
    });
    setFilters(emptyFilters);
  };

  // Save current filter set
  const saveCurrentFilter = () => {
    if (!newFilterName.trim()) return;

    const newFilter: SavedFilter = {
      id: Date.now().toString(),
      name: newFilterName.trim(),
      filters: { ...filters },
      createdAt: new Date().toISOString(),
    };

    const updatedFilters = [...savedFilters, newFilter];
    setSavedFilters(updatedFilters);
    localStorage.setItem(`${storageKey}_saved`, JSON.stringify(updatedFilters));
    
    setNewFilterName('');
    setSaveFilterDialogOpen(false);
  };

  // Load a saved filter
  const loadSavedFilter = (savedFilter: SavedFilter) => {
    setFilters(savedFilter.filters);
    setSavedFiltersMenuOpen(false);
  };

  // Delete a saved filter
  const deleteSavedFilter = (filterId: string) => {
    const updatedFilters = savedFilters.filter(filter => filter.id !== filterId);
    setSavedFilters(updatedFilters);
    localStorage.setItem(`${storageKey}_saved`, JSON.stringify(updatedFilters));
  };

  // Get options for select filters
  const getSelectOptions = (config: FilterConfig): Array<{ value: string; label: string }> => {
    if (config.options) {
      if (typeof config.options[0] === 'string') {
        return (config.options as string[]).map(opt => ({ value: opt, label: opt }));
      }
      return config.options as Array<{ value: string; label: string }>;
    }

    if (config.extractOptions) {
      const extractedOptions = config.extractOptions(data);
      return extractedOptions.map(opt => ({ value: opt, label: opt }));
    }

    // Auto-extract unique values from data
    const uniqueValues = Array.from(new Set(
      data.map(item => item[config.field]).filter(Boolean)
    )) as string[];
    
    return uniqueValues.map(val => ({ value: val, label: val }));
  };

  // Count active filters
  const activeFilterCount = Object.values(filters).filter(value => {
    if (Array.isArray(value)) {
      return value.length > 0;
    }
    return value && value !== '';
  }).length;

  // Handle saved filters menu
  const handleSavedFiltersClick = (event: React.MouseEvent<HTMLElement>) => {
    setSavedFiltersAnchorEl(event.currentTarget);
    setSavedFiltersMenuOpen(true);
  };

  const renderFilterControl = (config: FilterConfig) => {
    const value = filters[config.field] || (config.type === 'multiselect' ? [] : '');

    switch (config.type) {
      case 'select':
        const options = getSelectOptions(config);
        return (
          <FormControl fullWidth key={config.field}>
            <InputLabel>{config.label}</InputLabel>
            <Select
              value={value}
              label={config.label}
              onChange={(e) => handleFilterChange(config.field, e.target.value)}
            >
              <MenuItem value="">All {config.label}s</MenuItem>
              {options.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  {option.label}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        );

      case 'multiselect':
        const multiOptions = getSelectOptions(config);
        const selectedValues = Array.isArray(value) ? value : [];
        
        return (
          <FormControl fullWidth key={config.field}>
            <InputLabel>{config.label}</InputLabel>
            <Select<string[]>
              multiple
              value={selectedValues as string[]}
              label={config.label}
              onChange={(e) => {
                const selectedValue = e.target.value;
                handleFilterChange(config.field, typeof selectedValue === 'string' ? selectedValue.split(',') : selectedValue);
              }}
              input={<OutlinedInput label={config.label} />}
              renderValue={(selected) => (
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                  {(Array.isArray(selected) ? selected : [selected]).map((value) => {
                    const option = multiOptions.find(opt => opt.value === value);
                    return (
                      <Chip 
                        key={value} 
                        label={option?.label || value} 
                        size="small"
                        sx={{
                          backgroundColor: 'rgba(217, 119, 87, 0.1)',
                          color: 'primary.main',
                        }}
                      />
                    );
                  })}
                </Box>
              )}
            >
              {multiOptions.map((option) => (
                <MenuItem key={option.value} value={option.value}>
                  <Checkbox 
                    checked={selectedValues.includes(option.value)}
                    sx={{
                      color: 'primary.main',
                      '&.Mui-checked': {
                        color: 'primary.main',
                      },
                    }}
                  />
                  <ListItemText primary={option.label} />
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        );

      case 'text':
        return (
          <TextField
            key={config.field}
            fullWidth
            label={config.label}
            value={value}
            onChange={(e) => handleFilterChange(config.field, e.target.value)}
          />
        );

      case 'number':
        return (
          <TextField
            key={config.field}
            fullWidth
            type="number"
            label={config.label}
            value={value}
            onChange={(e) => handleFilterChange(config.field, e.target.value)}
          />
        );

      case 'date':
        return (
          <TextField
            key={config.field}
            fullWidth
            type="date"
            label={config.label}
            value={value}
            onChange={(e) => handleFilterChange(config.field, e.target.value)}
            InputLabelProps={{ shrink: true }}
          />
        );

      default:
        return null;
    }
  };

  return (
    <>
      {/* Filter Controls */}
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 2 }}>
        <Button
          variant="outlined"
          startIcon={<FilterList />}
          onClick={() => setFilterDialogOpen(true)}
          sx={{
            bordercolor: 'primary.main',
            color: 'primary.main',
            '&:hover': {
              bordercolor: 'text.primary',
              backgroundColor: 'rgba(217, 119, 87, 0.1)'
            }
          }}
        >
          Filters {activeFilterCount > 0 && `(${activeFilterCount})`}
        </Button>

        {savedFilters.length > 0 && (
          <Button
            variant="outlined"
            startIcon={<Bookmark />}
            endIcon={<ExpandMore />}
            onClick={handleSavedFiltersClick}
            sx={{
              bordercolor: 'primary.main',
              color: 'primary.main',
              '&:hover': {
                bordercolor: 'text.primary',
                backgroundColor: 'rgba(217, 119, 87, 0.1)'
              }
            }}
          >
            Saved Filters
          </Button>
        )}

        {activeFilterCount > 0 && (
          <Button
            variant="text"
            startIcon={<Clear />}
            onClick={clearAllFilters}
            sx={{ color: '#757575' }}
          >
            Clear All
          </Button>
        )}

        {/* Active Filter Chips */}
        {activeFilterCount > 0 && (
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {filterConfigs.map(config => {
              const value = filters[config.field];
              if (!value || (Array.isArray(value) && value.length === 0)) return null;
              
              if (Array.isArray(value)) {
                // Multi-select filter
                return value.map((val, index) => (
                  <Chip
                    key={`${config.field}-${index}`}
                    label={`${config.label}: ${val}`}
                    onDelete={() => {
                      const newValue = value.filter(v => v !== val);
                      handleFilterChange(config.field, newValue);
                    }}
                    size="small"
                    sx={{
                      backgroundColor: 'rgba(217, 119, 87, 0.1)',
                      color: 'primary.main',
                      '& .MuiChip-deleteIcon': {
                        color: 'primary.main'
                      }
                    }}
                  />
                ));
              } else {
                // Single value filter
                return (
                  <Chip
                    key={config.field}
                    label={`${config.label}: ${value}`}
                    onDelete={() => handleFilterChange(config.field, config.type === 'multiselect' ? [] : '')}
                    size="small"
                    sx={{
                      backgroundColor: 'rgba(217, 119, 87, 0.1)',
                      color: 'primary.main',
                      '& .MuiChip-deleteIcon': {
                        color: 'primary.main'
                      }
                    }}
                  />
                );
              }
            }).flat()}
          </Box>
        )}
      </Box>

      {/* Advanced Filter Dialog */}
      <Dialog 
        open={filterDialogOpen} 
        onClose={() => setFilterDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ backgroundcolor: 'text.primary', color: 'primary.main' }}>
          Advanced Filters
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Grid container spacing={2}>
            {filterConfigs.map((config) => (
              <Grid item xs={12} md={6} key={config.field}>
                {renderFilterControl(config)}
              </Grid>
            ))}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button 
            onClick={clearAllFilters}
            sx={{ color: '#757575' }}
          >
            Clear All
          </Button>
          <Button
            variant="outlined"
            startIcon={<Save />}
            onClick={() => setSaveFilterDialogOpen(true)}
            sx={{
              bordercolor: 'primary.main',
              color: 'primary.main',
              '&:hover': {
                bordercolor: 'text.primary',
                backgroundColor: 'rgba(217, 119, 87, 0.1)'
              }
            }}
          >
            Save Filter
          </Button>
          <Button 
            variant="contained"
            onClick={() => setFilterDialogOpen(false)}
            sx={{
              backgroundColor: 'primary.main',
              color: 'text.primary',
              '&:hover': {
                backgroundcolor: 'text.primary',
                color: 'primary.main'
              }
            }}
          >
            Apply
          </Button>
        </DialogActions>
      </Dialog>

      {/* Save Filter Dialog */}
      <Dialog
        open={saveFilterDialogOpen}
        onClose={() => setSaveFilterDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{ backgroundcolor: 'text.primary', color: 'primary.main' }}>
          Save Filter
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <TextField
            fullWidth
            label="Filter Name"
            value={newFilterName}
            onChange={(e) => setNewFilterName(e.target.value)}
            placeholder="Enter a name for this filter..."
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setSaveFilterDialogOpen(false)} sx={{ color: '#757575' }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={saveCurrentFilter}
            disabled={!newFilterName.trim()}
            sx={{
              backgroundColor: 'primary.main',
              color: 'text.primary',
              '&:hover': {
                backgroundcolor: 'text.primary',
                color: 'primary.main'
              }
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Saved Filters Menu */}
      <Menu
        anchorEl={savedFiltersAnchorEl}
        open={savedFiltersMenuOpen}
        onClose={() => setSavedFiltersMenuOpen(false)}
        PaperProps={{
          sx: { maxHeight: 300, width: '300px' }
        }}
      >
        {savedFilters.map((savedFilter, index) => (
          <div key={savedFilter.id}>
            <MenuItem
              onClick={() => loadSavedFilter(savedFilter)}
              sx={{ display: 'flex', justifyContent: 'space-between' }}
            >
              <Box>
                <Typography variant="body2" fontWeight={500}>
                  {savedFilter.name}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {new Date(savedFilter.createdAt).toLocaleDateString()}
                </Typography>
              </Box>
              <IconButton
                size="small"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteSavedFilter(savedFilter.id);
                }}
                sx={{ color: '#757575' }}
              >
                <Delete fontSize="small" />
              </IconButton>
            </MenuItem>
            {index < savedFilters.length - 1 && <Divider />}
          </div>
        ))}
        {savedFilters.length === 0 && (
          <MenuItem disabled>
            <Typography variant="body2" color="text.secondary">
              No saved filters
            </Typography>
          </MenuItem>
        )}
      </Menu>
    </>
  );
};

export default TableFilter;

