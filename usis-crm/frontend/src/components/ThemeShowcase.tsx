import React from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Paper,
  Button,
  Chip,
  Divider
} from '@mui/material';
import {
  Palette as PaletteIcon,
  Brush as BrushIcon,
  ColorLens as ColorLensIcon,
  Dashboard as DashboardIcon
} from '@mui/icons-material';

const ThemeShowcase: React.FC = () => {
  const themeExamples = [
    {
      id: 'black',
      name: 'Army Black (Default)',
      description: 'Classic USMA military theme with black and gold',
      primary: '#0F3460',
      accent: '#FF8C00',
      className: '',
      category: 'Military',
      features: ['Professional', 'Military Heritage', 'High Contrast']
    },
    {
      id: 'navy',
      name: 'Navy Blue',
      description: 'Professional corporate theme with navy and silver',
      primary: '#1e3a8a',
      accent: '#60a5fa',
      className: 'sidebar-theme-navy',
      category: 'Corporate',
      features: ['Corporate', 'Professional', 'Trust & Reliability']
    },
    {
      id: 'forest',
      name: 'Forest Green',
      description: 'Nature-inspired theme with forest green and cream',
      primary: '#064e3b',
      accent: '#34d399',
      className: 'sidebar-theme-forest',
      category: 'Nature',
      features: ['Eco-Friendly', 'Calming', 'Growth & Stability']
    },
    {
      id: 'purple',
      name: 'Deep Purple',
      description: 'Luxury premium theme with purple and gold',
      primary: '#581c87',
      accent: '#fbbf24',
      className: 'sidebar-theme-purple',
      category: 'Luxury',
      features: ['Premium', 'Creative', 'Sophisticated']
    },
    {
      id: 'charcoal',
      name: 'Charcoal Gray',
      description: 'Modern tech theme with charcoal and cyan',
      primary: '#374151',
      accent: '#06b6d4',
      className: 'sidebar-theme-charcoal',
      category: 'Modern',
      features: ['Modern', 'Tech-Forward', 'Clean Design']
    },
    {
      id: 'brown',
      name: 'Warm Brown',
      description: 'Earthy construction theme with brown and orange',
      primary: '#92400e',
      accent: '#f97316',
      className: 'sidebar-theme-brown',
      category: 'Construction',
      features: ['Construction', 'Earthy', 'Warm & Inviting']
    }
  ];

  const applyTheme = (className: string, themeId: string) => {
    const body = document.body;
    
    // Remove all existing theme classes
    themeExamples.forEach(theme => {
      if (theme.className) {
        body.classList.remove(theme.className);
      }
    });
    
    // Apply new theme class
    if (className) {
      body.classList.add(className);
    }
    
    // Save theme preference
    localStorage.setItem('crm-sidebar-theme', themeId);
    
    // Trigger a storage event for same-window updates
    window.dispatchEvent(new Event('storage'));
  };

  const ColorPreview: React.FC<{ color: string; label: string }> = ({ color, label }) => (
    <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
      <Box
        sx={{
          width: 32,
          height: 32,
          backgroundColor: color,
          borderRadius: 1,
          border: '2px solid #fff',
          boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
          mr: 2
        }}
      />
      <Box>
        <Typography variant="body2" fontWeight={600}>
          {label}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {color.toUpperCase()}
        </Typography>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Box sx={{ mb: 4 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
          <PaletteIcon sx={{ mr: 2, fontSize: 32, color: 'primary.main' }} />
          <Typography variant="h4" fontWeight={600}>
            Sidebar Theme Showcase
          </Typography>
        </Box>
        <Typography variant="body1" color="text.secondary" sx={{ mb: 2 }}>
          Explore different color themes for the sidebar navigation. Click "Apply Theme" to test each option.
        </Typography>
        <Paper sx={{ p: 2, backgroundColor: '#e3f2fd' }}>
          <Typography variant="body2">
            <strong>💡 How to use:</strong> Click the floating palette button (bottom-right) 
            to access the theme selector from any page, or use the buttons below to preview themes instantly.
          </Typography>
        </Paper>
      </Box>

      {/* Theme Grid */}
      <Grid container spacing={3}>
        {themeExamples.map((theme, index) => (
          <Grid item xs={12} md={6} lg={4} key={index}>
            <Card 
              sx={{ 
                height: '100%',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                '&:hover': {
                  transform: 'translateY(-4px)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.15)'
                }
              }}
            >
              <CardContent sx={{ p: 3 }}>
                {/* Theme Header */}
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                  <BrushIcon sx={{ mr: 1, color: theme.primary }} />
                  <Typography variant="h6" fontWeight={600}>
                    {theme.name}
                  </Typography>
                  <Box sx={{ ml: 'auto' }}>
                    <Chip 
                      label={theme.category}
                      size="small"
                      sx={{ 
                        backgroundColor: theme.primary,
                        color: 'white',
                        fontWeight: 600
                      }}
                    />
                  </Box>
                </Box>

                {/* Description */}
                <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                  {theme.description}
                </Typography>

                {/* Color Swatches */}
                <Box sx={{ mb: 3 }}>
                  <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                    Color Palette
                  </Typography>
                  <ColorPreview color={theme.primary} label="Primary" />
                  <ColorPreview color={theme.accent} label="Accent" />
                </Box>

                <Divider sx={{ my: 2 }} />

                {/* Features */}
                <Box sx={{ mb: 3 }}>
                  <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                    Features
                  </Typography>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {theme.features.map((feature, featureIndex) => (
                      <Chip
                        key={featureIndex}
                        label={feature}
                        size="small"
                        variant="outlined"
                        sx={{ fontSize: '0.7rem' }}
                      />
                    ))}
                  </Box>
                </Box>

                {/* Apply Button */}
                <Button
                  fullWidth
                  variant="contained"
                  onClick={() => applyTheme(theme.className, theme.id)}
                  sx={{
                    backgroundColor: theme.primary,
                    color: 'white',
                    fontWeight: 600,
                    '&:hover': {
                      backgroundColor: theme.accent,
                      color: theme.primary
                    }
                  }}
                  startIcon={<ColorLensIcon />}
                >
                  Apply Theme
                </Button>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Additional Information */}
      <Box sx={{ mt: 4 }}>
        <Paper sx={{ p: 3 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
            <DashboardIcon sx={{ mr: 1, color: 'primary.main' }} />
            <Typography variant="h6" fontWeight={600}>
              Theme Information
            </Typography>
          </Box>
          
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                🎨 Design Principles
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Each theme is designed with specific use cases in mind:
              </Typography>
              <Box component="ul" sx={{ pl: 2, m: 0 }}>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  <strong>Military:</strong> Professional, authoritative, heritage-based
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  <strong>Corporate:</strong> Trust, reliability, business-focused
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  <strong>Nature:</strong> Calm, sustainable, growth-oriented
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  <strong>Luxury:</strong> Premium, sophisticated, high-end
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  <strong>Modern:</strong> Tech-forward, clean, minimalist
                </Typography>
                <Typography component="li" variant="body2">
                  <strong>Construction:</strong> Earthy, practical, industry-specific
                </Typography>
              </Box>
            </Grid>
            
            <Grid item xs={12} md={6}>
              <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1 }}>
                ⚙️ Technical Features
              </Typography>
              <Box component="ul" sx={{ pl: 2, m: 0 }}>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  Automatic theme persistence across sessions
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  Smooth animations and transitions
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  Hover effects and interactive feedback
                </Typography>
                <Typography component="li" variant="body2" sx={{ mb: 0.5 }}>
                  Responsive design for all screen sizes
                </Typography>
                <Typography component="li" variant="body2">
                  Easy theme switching via floating selector
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </Paper>
      </Box>
    </Box>
  );
};

export default ThemeShowcase;

