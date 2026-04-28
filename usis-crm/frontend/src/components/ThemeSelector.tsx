import React, { useState, useEffect } from 'react';
import {
  Box,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Typography,
  Chip,
  Grid,
  Card,
  CardContent,
  Fab,
  Drawer,
  IconButton,
  Divider
} from '@mui/material';
import {
  Palette as PaletteIcon,
  Close as CloseIcon,
  Brush as BrushIcon
} from '@mui/icons-material';

interface ThemeOption {
  id: string;
  name: string;
  description: string;
  primaryColor: string;
  accentColor: string;
  className: string;
  category: string;
}

const themeOptions: ThemeOption[] = [
  {
    id: 'black',
    name: 'USIS Blue (Default)',
    description: 'Default production palette with primary blue and accent orange',
    primaryColor: '#0066CC',
    accentColor: 'primary.main',
    className: '', // Default theme, no class needed
    category: 'Military'
  },
  {
    id: 'navy',
    name: 'Navy Blue',
    description: 'Professional corporate theme with navy and silver',
    primaryColor: '#1e3a8a',
    accentColor: '#60a5fa',
    className: 'sidebar-theme-navy',
    category: 'Corporate'
  },
  {
    id: 'forest',
    name: 'Forest Green',
    description: 'Nature-inspired theme with forest green and cream',
    primaryColor: '#064e3b',
    accentColor: '#34d399',
    className: 'sidebar-theme-forest',
    category: 'Nature'
  },
  {
    id: 'purple',
    name: 'Deep Purple',
    description: 'Luxury premium theme with purple and gold',
    primaryColor: '#581c87',
    accentColor: '#fbbf24',
    className: 'sidebar-theme-purple',
    category: 'Luxury'
  },
  {
    id: 'charcoal',
    name: 'Charcoal Gray',
    description: 'Modern tech theme with charcoal and cyan',
    primaryColor: '#374151',
    accentColor: '#06b6d4',
    className: 'sidebar-theme-charcoal',
    category: 'Modern'
  },
  {
    id: 'brown',
    name: 'Warm Brown',
    description: 'Earthy construction theme with brown and orange',
    primaryColor: '#92400e',
    accentColor: '#f97316',
    className: 'sidebar-theme-brown',
    category: 'Construction'
  }
];

const ThemeSelector: React.FC = () => {
  const [selectedTheme, setSelectedTheme] = useState<string>('black');
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Load saved theme on component mount
  useEffect(() => {
    const savedTheme = localStorage.getItem('crm-sidebar-theme') || 'black';
    setSelectedTheme(savedTheme);
    applyTheme(savedTheme);
  }, []);

  const applyTheme = (themeId: string) => {
    const theme = themeOptions.find(t => t.id === themeId);
    const body = document.body;
    
    // Remove all existing theme classes
    themeOptions.forEach(t => {
      if (t.className) {
        body.classList.remove(t.className);
      }
    });
    
    // Apply new theme class
    if (theme && theme.className) {
      body.classList.add(theme.className);
    }
    
    // Save theme preference
    localStorage.setItem('crm-sidebar-theme', themeId);
    
    // Trigger a storage event for same-window updates
    window.dispatchEvent(new Event('storage'));
  };

  const handleThemeChange = (themeId: string) => {
    setSelectedTheme(themeId);
    applyTheme(themeId);
  };

  const ColorPreview: React.FC<{ color: string; size?: number }> = ({ color, size = 20 }) => (
    <Box
      sx={{
        width: size,
        height: size,
        backgroundColor: color,
        borderRadius: '50%',
        border: '2px solid #fff',
        boxShadow: '0 1px 3px rgba(0,0,0,0.3)',
        flexShrink: 0
      }}
    />
  );

  const ThemeCard: React.FC<{ theme: ThemeOption; isSelected: boolean }> = ({ theme, isSelected }) => (
    <Card
      sx={{
        cursor: 'pointer',
        border: isSelected ? '2px solid #0066CC' : '1px solid #e0e0e0',
        transition: 'all 0.2s ease',
        '&:hover': {
          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
          transform: 'translateY(-2px)'
        }
      }}
      onClick={() => handleThemeChange(theme.id)}
    >
      <CardContent sx={{ p: 2 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
          <ColorPreview color={theme.primaryColor} size={24} />
          <Box sx={{ mx: 1 }} />
          <ColorPreview color={theme.accentColor} size={24} />
          <Box sx={{ ml: 'auto' }}>
            <Chip 
              label={theme.category} 
              size="small" 
              variant="outlined"
              sx={{ fontSize: '0.7rem' }}
            />
          </Box>
        </Box>
        <Typography variant="h6" sx={{ fontSize: '1rem', fontWeight: 600, mb: 0.5 }}>
          {theme.name}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.85rem' }}>
          {theme.description}
        </Typography>
      </CardContent>
    </Card>
  );

  return (
    <>
      {/* Floating Action Button */}
      <Fab
        color="primary"
        sx={{
          position: 'fixed',
          bottom: 24,
          right: 24,
          zIndex: 1000,
          background: 'linear-gradient(45deg, #0066CC, #3B82F6)',
          '&:hover': {
            background: 'linear-gradient(45deg, #0052A3, #0066CC)',
          }
        }}
        onClick={() => setIsDrawerOpen(true)}
      >
        <PaletteIcon />
      </Fab>

      {/* Theme Selection Drawer */}
      <Drawer
        anchor="right"
        open={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        sx={{
          '& .MuiDrawer-paper': {
            width: 400,
            p: 0,
            maxWidth: '90vw'
          }
        }}
      >
        <Box sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
            <BrushIcon sx={{ mr: 1, color: 'primary.main' }} />
            <Typography variant="h5" sx={{ flexGrow: 1, fontWeight: 600 }}>
              Sidebar Themes
            </Typography>
            <IconButton onClick={() => setIsDrawerOpen(false)} size="small">
              <CloseIcon />
            </IconButton>
          </Box>

          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            Choose a color theme for the sidebar navigation. Your selection will be saved automatically.
          </Typography>

          <Divider sx={{ mb: 3 }} />

          <Box sx={{ mb: 3, p: 1.5, border: '1px dashed #E5E7EB', borderRadius: 1 }}>
            <Typography variant="caption" sx={{ display: 'block', mb: 1, color: 'text.secondary' }}>
              Platform Differentiators – Do Not Change
            </Typography>
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              <Chip size="small" label="Local AI Purple #7C3AED (Locked)" sx={{ bgcolor: '#EDE9FE', color: '#6D28D9' }} />
              <Chip size="small" label="Grok Teal #14B8A6 (Locked)" sx={{ bgcolor: '#CCFBF1', color: '#0F766E' }} />
            </Box>
          </Box>

          {/* Quick Selector */}
          <Box sx={{ mb: 3 }}>
            <FormControl fullWidth>
              <InputLabel>Quick Theme Selection</InputLabel>
              <Select
                value={selectedTheme}
                label="Quick Theme Selection"
                onChange={(e) => handleThemeChange(e.target.value)}
              >
                {themeOptions.map((theme) => (
                  <MenuItem key={theme.id} value={theme.id}>
                    <Box sx={{ display: 'flex', alignItems: 'center', width: '100%' }}>
                      <ColorPreview color={theme.primaryColor} size={16} />
                      <Box sx={{ mx: 1 }} />
                      <ColorPreview color={theme.accentColor} size={16} />
                      <Box sx={{ ml: 2 }}>
                        {theme.name}
                      </Box>
                    </Box>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>

          {/* Theme Cards */}
          <Typography variant="h6" sx={{ mb: 2, fontWeight: 600 }}>
            Theme Options
          </Typography>
          
          <Grid container spacing={2}>
            {themeOptions.map((theme) => (
              <Grid item xs={12} key={theme.id}>
                <ThemeCard 
                  theme={theme} 
                  isSelected={selectedTheme === theme.id}
                />
              </Grid>
            ))}
          </Grid>

          <Box sx={{ mt: 3, p: 2, backgroundColor: '#F8F9FA', borderRadius: 1 }}>
            <Typography variant="body2" color="text.secondary">
              <strong>Tip:</strong> Themes are applied instantly and saved to your browser. 
              You can change themes anytime using this panel.
            </Typography>
          </Box>
        </Box>
      </Drawer>
    </>
  );
};

export default ThemeSelector;
