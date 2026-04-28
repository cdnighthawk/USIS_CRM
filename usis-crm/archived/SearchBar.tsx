import React, { useState, useEffect } from 'react';
import {
  Box,
  TextField,
  Popover,
  Paper,
  List,
  ListItem,
  ListItemText,
  Button,
  Typography,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Chip
} from '@mui/material';
import {
  Search as SearchIcon,
  BookmarkAdd as BookmarkAddIcon,
  Close as CloseIcon
} from '@mui/icons-material';
import { useCrmStore, type BuildingConnectedProject } from '../store/crmStore';

interface SearchBarProps {
  onProjectSelect?: (project: BuildingConnectedProject) => void;
  placeholder?: string;
}

const SearchBar: React.FC<SearchBarProps> = ({
  onProjectSelect,
  placeholder = "Search projects..."
}) => {
  const { projects } = useCrmStore();

  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BuildingConnectedProject[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  // Debounced search
  useEffect(() => {
    const delayedSearch = setTimeout(() => {
      if (searchQuery.trim()) {
        setIsLoading(true);
        try {
          const query = searchQuery.toLowerCase();
          const results = projects.filter(project => 
            project.name.toLowerCase().includes(query) ||
            project.number.toLowerCase().includes(query) ||
            project.client_company_name.toLowerCase().includes(query) ||
            project.location_city.toLowerCase().includes(query) ||
            project.tradeName.toLowerCase().includes(query)
          ).slice(0, 5); // Limit to 5 results
          
          setSearchResults(results);
        } catch (error) {
          console.error('Search failed:', error);
          setSearchResults([]);
        } finally {
          setIsLoading(false);
        }
      } else {
        setSearchResults([]);
      }
    }, 300);

    return () => clearTimeout(delayedSearch);
  }, [searchQuery, projects]);

  const handleSearchOpen = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleSearchClose = () => {
    setAnchorEl(null);
  };

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
  };

  const handleProjectSelect = (project: BuildingConnectedProject) => {
    onProjectSelect?.(project);
    handleSearchClose();
    setSearchQuery('');
    setSearchResults([]);
  };

  const open = Boolean(anchorEl);

  return (
    <>
      <Box sx={{ position: 'relative', minWidth: 300 }}>
        <TextField
          size="small"
          placeholder={placeholder}
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          onClick={handleSearchOpen}
          InputProps={{
            startAdornment: <SearchIcon sx={{ mr: 1, color: colors.gray }} />,
            endAdornment: searchQuery && (
              <IconButton
                size="small"
                onClick={() => {
                  setSearchQuery('');
                  setSearchResults([]);
                }}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            ),
            sx: {
              bgcolor: colors.white,
              '& .MuiOutlinedInput-notchedOutline': {
                borderColor: colors.gray
              },
              '&:hover .MuiOutlinedInput-notchedOutline': {
                borderColor: colors.gold
              },
              '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
                borderColor: colors.gold
              }
            }
          }}
          sx={{ width: '100%' }}
        />

        <Popover
          open={open}
          anchorEl={anchorEl}
          onClose={handleSearchClose}
          anchorOrigin={{
            vertical: 'bottom',
            horizontal: 'left'
          }}
          transformOrigin={{
            vertical: 'top',
            horizontal: 'left'
          }}
          PaperProps={{
            sx: {
              width: anchorEl?.offsetWidth || 300,
              maxHeight: 400,
              mt: 1,
              boxShadow: '0 8px 32px rgba(0,0,0,0.1)',
              border: `1px solid ${colors.gray}20`
            }
          }}
        >
          <Paper>
            {/* Live search results */}
            <Box>
              <Box sx={{ p: 2, bgcolor: colors.richBlack, color: colors.white }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
                  {isLoading ? 'Searching...' : `Search Results (${searchResults.length})`}
                </Typography>
              </Box>

              {searchResults.length > 0 ? (
                <List dense sx={{ maxHeight: 300, overflow: 'auto' }}>
                  {searchResults.map((project) => (
                    <ListItem
                      key={project.id}
                      button
                      onClick={() => handleProjectSelect(project)}
                      sx={{ 
                        '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                        borderBottom: `1px solid ${colors.gray}30`
                      }}
                    >
                      <Box sx={{ width: '100%' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                          <Chip
                            label="PROJECT"
                            size="small"
                            sx={{
                              bgcolor: colors.gold,
                              color: colors.richBlack,
                              fontSize: '0.7rem',
                              height: 20
                            }}
                          />
                          <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                            #{project.number}
                          </Typography>
                          <Typography variant="body2">
                            {project.name}
                          </Typography>
                        </Box>
                        
                        <Box sx={{ mt: 0.5 }}>
                          <Typography variant="caption" sx={{ color: colors.gray }}>
                            📍 {project.location_city}, {project.location_state}
                          </Typography>
                          <Typography variant="caption" sx={{ color: colors.gray, ml: 2 }}>
                            🏢 {project.client_company_name}
                          </Typography>
                        </Box>
                      </Box>
                    </ListItem>
                  ))}
                </List>
              ) : searchQuery && !isLoading ? (
                <Box sx={{ p: 3, textAlign: 'center' }}>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    No projects found for "{searchQuery}"
                  </Typography>
                </Box>
              ) : !searchQuery ? (
                <Box sx={{ p: 3, textAlign: 'center' }}>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Start typing to search projects...
                  </Typography>
                </Box>
              ) : null}
            </Box>
          </Paper>
        </Popover>
      </Box>
    </>
  );
};

export default SearchBar;
