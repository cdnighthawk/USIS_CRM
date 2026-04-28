import React, { useEffect, useMemo, useState } from 'react';
import {
  alpha,
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  Divider,
  InputAdornment,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';
import WorkIcon from '@mui/icons-material/Work';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import DescriptionIcon from '@mui/icons-material/Description';
import PeopleIcon from '@mui/icons-material/People';
import AssessmentOutlinedIcon from '@mui/icons-material/AssessmentOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import HistoryIcon from '@mui/icons-material/History';
import NorthWestIcon from '@mui/icons-material/NorthWest';
import { useNavigate } from 'react-router-dom';
import { searchApi } from '../services/api';
import type { GlobalSearchResult } from '../types/search';

const RECENT_SEARCHES_KEY = 'usis-global-search-recent';
const DEBOUNCE_MS = 180;

interface GlobalSearchProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
}

const iconForType = (type: string) => {
  switch (type) {
    case 'project':
      return <WorkIcon fontSize="small" />;
    case 'rfp':
      return <RequestQuoteIcon fontSize="small" />;
    case 'drawing':
    case 'takeoff':
      return <DescriptionIcon fontSize="small" />;
    case 'employee':
    case 'contact':
    case 'onboarding':
      return <PeopleIcon fontSize="small" />;
    case 'bid_package':
    case 'report_template':
      return <AssessmentOutlinedIcon fontSize="small" />;
    default:
      return <Inventory2OutlinedIcon fontSize="small" />;
  }
};

const highlightText = (text: string, query: string) => {
  const value = String(text || '');
  const q = String(query || '').trim();
  if (!q) return value;
  const pattern = new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig');
  const parts = value.split(pattern);
  return parts.map((part, index) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <Box key={`${part}-${index}`} component="mark" sx={{ backgroundColor: '#A8D8FF', color: '#111827', px: 0.25, borderRadius: 0.5 }}>
        {part}
      </Box>
    ) : (
      <React.Fragment key={`${part}-${index}`}>{part}</React.Fragment>
    )
  );
};

const readRecentSearches = (): GlobalSearchResult[] => {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const persistRecentSearch = (item: GlobalSearchResult) => {
  try {
    const current = readRecentSearches();
    const next = [item, ...current.filter((entry) => entry.id !== item.id)].slice(0, 8);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // ignore localStorage issues
  }
};

const GlobalSearch: React.FC<GlobalSearchProps> = ({ open, onOpen, onClose }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GlobalSearchResult[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [recentSearches, setRecentSearches] = useState<GlobalSearchResult[]>(() => readRecentSearches());
  const [quickRecentItems, setQuickRecentItems] = useState<GlobalSearchResult[]>([]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onOpen();
      }
      if (event.key === 'Escape' && open) {
        event.preventDefault();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onOpen, onClose]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setError(null);
      setLoading(false);
      setResults([]);
      setQuickRecentItems([]);
      setSelectedIndex(0);
      return;
    }
    setRecentSearches(readRecentSearches());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await searchApi.global({ q: trimmed, limit: 18 });
        const data = Array.isArray(response?.data) ? response.data : [];
        if (trimmed) {
          setResults(data);
        } else {
          setQuickRecentItems(data);
          setResults([]);
        }
        setSelectedIndex(0);
      } catch (err: any) {
        setResults([]);
        setQuickRecentItems([]);
        setError(err?.response?.data?.message || err?.message || 'Search failed.');
      } finally {
        setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => window.clearTimeout(timer);
  }, [open, query]);

  const visibleResults = query.trim()
    ? results
    : [...recentSearches, ...quickRecentItems.filter((item) => !recentSearches.some((recent) => recent.id === item.id))];

  const groupedResults = useMemo(() => {
    const groups = new Map<string, GlobalSearchResult[]>();
    visibleResults.forEach((item) => {
      const key = item.group || 'Results';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)?.push(item);
    });
    return Array.from(groups.entries());
  }, [visibleResults]);

  const flatResults = useMemo(() => visibleResults, [visibleResults]);

  const openResult = (item: GlobalSearchResult) => {
    persistRecentSearch(item);
    setRecentSearches(readRecentSearches());
    onClose();
    navigate(item.url);
  };

  const handleListKeyDown = (event: React.KeyboardEvent) => {
    if (!flatResults.length) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % flatResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const item = flatResults[selectedIndex];
      if (item) openResult(item);
    }
  };

  let runningIndex = -1;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
      PaperProps={{
        sx: {
          mt: 8,
          borderRadius: 3,
          overflow: 'hidden',
          backgroundColor: alpha('#0F172A', 0.82),
          backdropFilter: 'blur(18px)',
          color: '#F8FAFC',
          boxShadow: '0 24px 80px rgba(15,23,42,0.45)',
        },
      }}
    >
      <DialogContent sx={{ p: 0 }} onKeyDown={handleListKeyDown}>
        <Box sx={{ p: 2 }}>
          <TextField
            fullWidth
            autoFocus
            placeholder="Search projects, RFPs, drawings, reports, people..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ color: '#94A3B8' }} />
                </InputAdornment>
              ),
              endAdornment: loading ? <CircularProgress size={18} sx={{ color: 'primary.main' }} /> : null,
            }}
            sx={{
              '& .MuiOutlinedInput-root': {
                backgroundColor: alpha('#111827', 0.8),
                color: '#F8FAFC',
                '& fieldset': { borderColor: alpha('#191970', 0.35) },
                '&:hover fieldset': { bordercolor: 'primary.main' },
                '&.Mui-focused fieldset': { bordercolor: 'primary.main' },
              },
            }}
          />
          <Stack direction="row" justifyContent="space-between" sx={{ mt: 1.25 }}>
            <Typography variant="caption" sx={{ color: '#94A3B8' }}>
              {query.trim() ? 'Use ↑ ↓ to navigate and Enter to open' : 'Press Ctrl/Cmd + K anytime to reopen'}
            </Typography>
            <Typography variant="caption" sx={{ color: '#94A3B8' }}>
              Esc to close
            </Typography>
          </Stack>
        </Box>

        <Divider sx={{ borderColor: alpha('#E2E8F0', 0.08) }} />

        <Box sx={{ maxHeight: 520, overflowY: 'auto' }}>
          {error ? (
            <Box sx={{ p: 3 }}>
              <Typography variant="body2" sx={{ color: '#FCA5A5' }}>{error}</Typography>
            </Box>
          ) : null}

          {!error && groupedResults.length === 0 && !loading ? (
            <Box sx={{ p: 3 }}>
              <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
                {query.trim() ? 'No results found' : 'Recent searches'}
              </Typography>
              <Typography variant="body2" sx={{ color: '#94A3B8' }}>
                {query.trim()
                  ? 'Try a project number, RFP title, drawing sheet, employee name, or report template.'
                  : 'Start typing to search across the CRM.'}
              </Typography>
            </Box>
          ) : null}

          {groupedResults.map(([group, items]) => (
            <Box key={group}>
              <Typography variant="overline" sx={{ display: 'block', px: 2, pt: 1.5, pb: 0.5, color: '#94A3B8', letterSpacing: 1.1 }}>
                {group}
              </Typography>
              <List disablePadding>
                {items.map((item) => {
                  runningIndex += 1;
                  const isSelected = runningIndex === selectedIndex;
                  return (
                    <ListItemButton
                      key={item.id}
                      selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(runningIndex)}
                      onClick={() => openResult(item)}
                      sx={{
                        px: 2,
                        py: 1.25,
                        '&.Mui-selected': {
                          backgroundColor: alpha('#191970', 0.18),
                        },
                        '&.Mui-selected:hover': {
                          backgroundColor: alpha('#191970', 0.24),
                        },
                      }}
                    >
                      <ListItemIcon sx={{ minWidth: 38, color: '#E2E8F0' }}>{iconForType(item.type)}</ListItemIcon>
                      <ListItemText
                        primary={
                          <Typography variant="body2" sx={{ color: '#F8FAFC', fontWeight: 600 }}>
                            {highlightText(item.title, query)}
                          </Typography>
                        }
                        secondary={
                          <Typography variant="caption" sx={{ color: '#94A3B8' }}>
                            {highlightText(item.subtitle || '', query)}
                          </Typography>
                        }
                      />
                      <Box sx={{ color: '#94A3B8', display: 'flex', alignItems: 'center' }}>
                        <NorthWestIcon fontSize="inherit" />
                      </Box>
                    </ListItemButton>
                  );
                })}
              </List>
            </Box>
          ))}

          {!query.trim() && recentSearches.length > 0 ? (
            <Box sx={{ px: 2, pb: 2 }}>
              <Typography variant="caption" sx={{ color: '#64748B' }}>
                Recent items are stored locally on this device.
              </Typography>
            </Box>
          ) : null}
        </Box>
      </DialogContent>
    </Dialog>
  );
};

export default GlobalSearch;

