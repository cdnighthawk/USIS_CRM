import React, { useState } from 'react';
import { useLayout } from '../contexts/LayoutContext';
import {
  Box,
  Paper,
  Typography,
  Button,
  Grid,
  Card,
  CardContent,
  CardActions,
  Chip,
  Stack,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Divider,
  Alert
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  Tab as TabIcon,
  Menu as SidebarIcon,
  Navigation as NavIcon,
  Speed as SpeedIcon,
  VerticalAlignBottom as BottomIcon,
  UnfoldMore as CollapsibleIcon,
  ViewModule as CardIcon,
  LinearScale as MinimalIcon,
  Close as CloseIcon
} from '@mui/icons-material';

interface LayoutOption {
  name: string;
  description: string;
  icon: React.ReactNode;
  features: string[];
  preview: string;
  pros: string[];
  cons: string[];
  bestFor: string[];
}

const LayoutDemo: React.FC = () => {
  const { currentLayout, setLayout } = useLayout();
  const [selectedLayout, setSelectedLayout] = useState<LayoutOption | null>(null);

  const layouts: LayoutOption[] = [
    {
      name: 'Modern Header',
      description: 'Clean horizontal tab navigation at the top',
      icon: <TabIcon />,
      features: ['Horizontal tabs', 'Clean design', 'Space efficient', 'Modern look'],
      preview: 'Currently active layout with horizontal navigation tabs',
      pros: ['Maximum content space', 'Modern appearance', 'Easy to understand', 'Works on all screen sizes'],
      cons: ['Limited menu items without scrolling', 'No submenu support'],
      bestFor: ['Clean interfaces', 'Content-focused apps', 'Modern web applications']
    },
    {
      name: 'Traditional Sidebar',
      description: 'Classic left sidebar with vertical navigation',
      icon: <SidebarIcon />,
      features: ['Fixed sidebar', 'Vertical menu', 'Icon + text labels', 'Professional look'],
      preview: 'Traditional enterprise layout with permanent left sidebar',
      pros: ['Familiar interface', 'Good for many menu items', 'Professional appearance', 'Easy categorization'],
      cons: ['Takes up horizontal space', 'Not ideal for mobile', 'Can feel outdated'],
      bestFor: ['Enterprise applications', 'Admin panels', 'Complex navigation structures']
    },
    {
      name: 'Top Navigation Chips',
      description: 'Chip-based navigation below the header',
      icon: <NavIcon />,
      features: ['Horizontal chips', 'Scrollable navigation', 'Two-tier header', 'Tag-like design'],
      preview: 'Navigation items displayed as interactive chips below main header',
      pros: ['Flexible number of items', 'Visual distinction', 'Scrollable on mobile', 'Modern chip design'],
      cons: ['Takes vertical space', 'May look busy', 'Less conventional'],
      bestFor: ['Category-based apps', 'Filter-heavy interfaces', 'Modern designs']
    },
    {
      name: 'Floating Speed Dial',
      description: 'Floating action menu with expandable options',
      icon: <SpeedIcon />,
      features: ['Floating menu', 'Expandable actions', 'Minimal header', 'Mobile-friendly'],
      preview: 'Clean interface with floating speed dial for navigation',
      pros: ['Maximum content space', 'Unique design', 'Great for mobile', 'Minimal distraction'],
      cons: ['Unusual pattern', 'Hidden navigation', 'Learning curve', 'Accessibility concerns'],
      bestFor: ['Mobile-first apps', 'Content consumption', 'Creative applications']
    },
    {
      name: 'Bottom Navigation',
      description: 'Mobile-style bottom navigation bar',
      icon: <BottomIcon />,
      features: ['Bottom nav bar', 'Mobile pattern', 'Top header', 'Overflow menu'],
      preview: 'Mobile-inspired layout with primary actions at bottom',
      pros: ['Mobile-familiar', 'Thumb-friendly', 'Primary actions visible', 'Good for frequent switching'],
      cons: ['Limited primary items', 'Desktop users unfamiliar', 'Takes bottom space'],
      bestFor: ['Mobile applications', 'Touch interfaces', 'Frequent navigation']
    },
    {
      name: 'Collapsible Sidebar',
      description: 'Expandable sidebar with toggle functionality',
      icon: <CollapsibleIcon />,
      features: ['Toggleable width', 'Icon-only collapsed', 'Submenu support', 'Responsive design'],
      preview: 'Smart sidebar that can collapse to icons or expand to full width',
      pros: ['Space efficiency', 'Flexible layout', 'Supports many items', 'Good mobile adaptation'],
      cons: ['Complex interaction', 'State management', 'Learning curve'],
      bestFor: ['Complex applications', 'Power users', 'Desktop-first apps']
    },
    {
      name: 'Card Navigation',
      description: 'Dashboard-style card-based navigation',
      icon: <CardIcon />,
      features: ['Card layout', 'Visual hierarchy', 'Dashboard style', 'Grid arrangement'],
      preview: 'Navigation presented as interactive cards in grid layout',
      pros: ['Visual appeal', 'Easy scanning', 'Flexible layout', 'Good for dashboards'],
      cons: ['Space intensive', 'Not suitable for frequent navigation', 'Mobile challenges'],
      bestFor: ['Dashboard homes', 'Infrequent navigation', 'Visual applications']
    },
    {
      name: 'Minimal Header',
      description: 'Ultra-clean two-tier header system',
      icon: <MinimalIcon />,
      features: ['Two-tier design', 'Minimal styling', 'Clean typography', 'Subtle navigation'],
      preview: 'Minimalist approach with subtle navigation elements',
      pros: ['Very clean', 'Content focused', 'Professional', 'Reduced visual noise'],
      cons: ['May be too subtle', 'Limited visual hierarchy', 'Minimal branding space'],
      bestFor: ['Content-heavy apps', 'Professional tools', 'Document-focused interfaces']
    },
    {
      name: 'Dashboard Layout',
      description: 'Dashboard-first approach with integrated navigation',
      icon: <DashboardIcon />,
      features: ['Dashboard integrated', 'No separate nav', 'Card-based', 'All-in-one view'],
      preview: 'Navigation integrated directly into dashboard content',
      pros: ['Single view', 'Reduced clicks', 'Dashboard focused', 'Comprehensive overview'],
      cons: ['Not suitable for all pages', 'Complex layout', 'Overwhelming for some users'],
      bestFor: ['Dashboard-heavy apps', 'Executive interfaces', 'Overview-focused tools']
    }
  ];

  const handlePreviewLayout = (layout: LayoutOption) => {
    setSelectedLayout(layout);
  };

  const handleImplementLayout = (layoutName: string) => {
    const layoutMap: Record<string, any> = {
      'Modern Header': 'modern',
      'Traditional Sidebar': 'sidebar',
      'Top Navigation Chips': 'topnav',
      'Floating Speed Dial': 'floating',
      'Bottom Navigation': 'bottom',
      'Collapsible Sidebar': 'collapsible',
      'Card Navigation': 'card',
      'Minimal Header': 'minimal',
      'Dashboard Layout': 'dashboard'
    };

    const layoutKey = layoutMap[layoutName];
    if (layoutKey) {
      setLayout(layoutKey);
      // Show success message
      setTimeout(() => {
        alert(`✅ Layout switched to ${layoutName}! The interface will update immediately.`);
      }, 100);
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" gutterBottom sx={{ color: 'text.primary', fontWeight: 600, mb: 3 }}>
        Layout Options
      </Typography>
      
      <Typography variant="body1" paragraph sx={{ color: '#666', mb: 4 }}>
        Choose from 9 different layout approaches for the USIS CRM interface. Each layout offers unique advantages for different use cases and user preferences.
      </Typography>

      <Grid container spacing={3}>
        {layouts.map((layout) => (
          <Grid item xs={12} md={6} lg={4} key={layout.name}>
            <Card 
              sx={{ 
                height: '100%', 
                display: 'flex', 
                flexDirection: 'column',
                border: layout.name.includes('Current') ? '2px solid primary.main' : '1px solid #e0e0e0',
                '&:hover': {
                  boxShadow: 3,
                  transform: 'translateY(-2px)',
                  transition: 'all 0.2s ease-in-out'
                }
              }}
            >
              <CardContent sx={{ flexGrow: 1 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                  <Box sx={{ color: 'primary.main', mr: 1 }}>
                    {layout.icon}
                  </Box>
                  <Typography variant="h6" component="h2" sx={{ fontWeight: 600 }}>
                    {layout.name}
                  </Typography>
                  {currentLayout === 'modern' && layout.name === 'Modern Header' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'sidebar' && layout.name === 'Traditional Sidebar' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'topnav' && layout.name === 'Top Navigation Chips' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'floating' && layout.name === 'Floating Speed Dial' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'bottom' && layout.name === 'Bottom Navigation' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'collapsible' && layout.name === 'Collapsible Sidebar' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'card' && layout.name === 'Card Navigation' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'minimal' && layout.name === 'Minimal Header' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                  {currentLayout === 'dashboard' && layout.name === 'Dashboard Layout' && (
                    <Chip 
                      label="Active" 
                      size="small" 
                      sx={{ ml: 1, bgcolor: 'primary.main', color: 'white' }} 
                    />
                  )}
                </Box>
                
                <Typography variant="body2" color="text.secondary" paragraph>
                  {layout.description}
                </Typography>

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 2 }}>
                  {layout.features.slice(0, 3).map((feature) => (
                    <Chip 
                      key={feature} 
                      label={feature} 
                      size="small" 
                      variant="outlined"
                      sx={{ fontSize: '0.75rem' }}
                    />
                  ))}
                  {layout.features.length > 3 && (
                    <Chip 
                      label={`+${layout.features.length - 3} more`} 
                      size="small" 
                      variant="outlined"
                      sx={{ fontSize: '0.75rem', opacity: 0.7 }}
                    />
                  )}
                </Stack>

                <Typography variant="body2" sx={{ fontStyle: 'italic', color: '#666' }}>
                  {layout.preview}
                </Typography>
              </CardContent>
              
              <CardActions sx={{ p: 2, pt: 0 }}>
                <Button 
                  size="small" 
                  onClick={() => handlePreviewLayout(layout)}
                  sx={{ color: 'text.primary' }}
                >
                  View Details
                </Button>
                <Button 
                  size="small" 
                  variant="contained"
                  onClick={() => handleImplementLayout(layout.name)}
                  disabled={
                    (currentLayout === 'modern' && layout.name === 'Modern Header') ||
                    (currentLayout === 'sidebar' && layout.name === 'Traditional Sidebar') ||
                    (currentLayout === 'topnav' && layout.name === 'Top Navigation Chips') ||
                    (currentLayout === 'floating' && layout.name === 'Floating Speed Dial') ||
                    (currentLayout === 'bottom' && layout.name === 'Bottom Navigation') ||
                    (currentLayout === 'collapsible' && layout.name === 'Collapsible Sidebar') ||
                    (currentLayout === 'card' && layout.name === 'Card Navigation') ||
                    (currentLayout === 'minimal' && layout.name === 'Minimal Header') ||
                    (currentLayout === 'dashboard' && layout.name === 'Dashboard Layout')
                  }
                  sx={{ 
                    bgcolor: 'primary.main', 
                    color: 'white',
                    '&:hover': { bgcolor: 'primary.dark' },
                    '&:disabled': { bgcolor: '#ccc', color: '#666' }
                  }}
                >
                  {
                    (currentLayout === 'modern' && layout.name === 'Modern Header') ||
                    (currentLayout === 'sidebar' && layout.name === 'Traditional Sidebar') ||
                    (currentLayout === 'topnav' && layout.name === 'Top Navigation Chips') ||
                    (currentLayout === 'floating' && layout.name === 'Floating Speed Dial') ||
                    (currentLayout === 'bottom' && layout.name === 'Bottom Navigation') ||
                    (currentLayout === 'collapsible' && layout.name === 'Collapsible Sidebar') ||
                    (currentLayout === 'card' && layout.name === 'Card Navigation') ||
                    (currentLayout === 'minimal' && layout.name === 'Minimal Header') ||
                    (currentLayout === 'dashboard' && layout.name === 'Dashboard Layout')
                      ? 'Currently Active' 
                      : 'Try This Layout'
                  }
                </Button>
              </CardActions>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Layout Detail Dialog */}
      <Dialog 
        open={Boolean(selectedLayout)} 
        onClose={() => setSelectedLayout(null)} 
        maxWidth="md" 
        fullWidth
        aria-labelledby="layout-dialog-title"
        aria-describedby="layout-dialog-description"
      >
        {selectedLayout && (
          <>
            <DialogTitle 
              id="layout-dialog-title"
              sx={{ 
                bgcolor: 'text.primary', 
                color: 'primary.main',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                {selectedLayout.icon}
                {selectedLayout.name}
              </Box>
              <IconButton 
                onClick={() => setSelectedLayout(null)}
                sx={{ color: 'primary.main' }}
              >
                <CloseIcon />
              </IconButton>
            </DialogTitle>
            <DialogContent id="layout-dialog-description" sx={{ mt: 2 }}>
              <Typography variant="body1" paragraph>
                {selectedLayout.description}
              </Typography>

              <Typography variant="h6" gutterBottom sx={{ color: 'text.primary', mt: 3 }}>
                Features
              </Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 3 }}>
                {selectedLayout.features.map((feature) => (
                  <Chip 
                    key={feature} 
                    label={feature} 
                    variant="outlined"
                    sx={{ bordercolor: 'primary.main' }}
                  />
                ))}
              </Stack>

              <Grid container spacing={3}>
                <Grid item xs={12} md={4}>
                  <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
                    Advantages
                  </Typography>
                  <Box component="ul" sx={{ pl: 2, color: '#2e7d2e' }}>
                    {selectedLayout.pros.map((pro, index) => (
                      <Box component="li" key={index} sx={{ mb: 1 }}>
                        <Typography variant="body2">{pro}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Grid>

                <Grid item xs={12} md={4}>
                  <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
                    Considerations
                  </Typography>
                  <Box component="ul" sx={{ pl: 2, color: '#d32f2f' }}>
                    {selectedLayout.cons.map((con, index) => (
                      <Box component="li" key={index} sx={{ mb: 1 }}>
                        <Typography variant="body2">{con}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Grid>

                <Grid item xs={12} md={4}>
                  <Typography variant="h6" gutterBottom sx={{ color: 'text.primary' }}>
                    Best For
                  </Typography>
                  <Box component="ul" sx={{ pl: 2, color: '#1976d2' }}>
                    {selectedLayout.bestFor.map((use, index) => (
                      <Box component="li" key={index} sx={{ mb: 1 }}>
                        <Typography variant="body2">{use}</Typography>
                      </Box>
                    ))}
                  </Box>
                </Grid>
              </Grid>
            </DialogContent>
            <DialogActions sx={{ p: 3 }}>
              <Button onClick={() => setSelectedLayout(null)} sx={{ color: '#2C3E50' }}>
                Close
              </Button>
              <Button 
                variant="contained"
                onClick={() => {
                  handleImplementLayout(selectedLayout.name);
                  setSelectedLayout(null);
                }}
                disabled={
                  (currentLayout === 'modern' && selectedLayout.name === 'Modern Header') ||
                  (currentLayout === 'sidebar' && selectedLayout.name === 'Traditional Sidebar') ||
                  (currentLayout === 'topnav' && selectedLayout.name === 'Top Navigation Chips') ||
                  (currentLayout === 'floating' && selectedLayout.name === 'Floating Speed Dial') ||
                  (currentLayout === 'bottom' && selectedLayout.name === 'Bottom Navigation') ||
                  (currentLayout === 'collapsible' && selectedLayout.name === 'Collapsible Sidebar') ||
                  (currentLayout === 'card' && selectedLayout.name === 'Card Navigation') ||
                  (currentLayout === 'minimal' && selectedLayout.name === 'Minimal Header') ||
                  (currentLayout === 'dashboard' && selectedLayout.name === 'Dashboard Layout')
                }
                sx={{ 
                  bgcolor: 'primary.main', 
                  color: 'white',
                  '&:hover': { bgcolor: 'primary.dark' },
                  '&:disabled': { bgcolor: '#ccc', color: '#666' }
                }}
              >
                {
                  (currentLayout === 'modern' && selectedLayout.name === 'Modern Header') ||
                  (currentLayout === 'sidebar' && selectedLayout.name === 'Traditional Sidebar') ||
                  (currentLayout === 'topnav' && selectedLayout.name === 'Top Navigation Chips') ||
                  (currentLayout === 'floating' && selectedLayout.name === 'Floating Speed Dial') ||
                  (currentLayout === 'bottom' && selectedLayout.name === 'Bottom Navigation') ||
                  (currentLayout === 'collapsible' && selectedLayout.name === 'Collapsible Sidebar') ||
                  (currentLayout === 'card' && selectedLayout.name === 'Card Navigation') ||
                  (currentLayout === 'minimal' && selectedLayout.name === 'Minimal Header') ||
                  (currentLayout === 'dashboard' && selectedLayout.name === 'Dashboard Layout')
                    ? 'Currently Active' 
                    : 'Implement This Layout'
                }
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </Box>
  );
};

export default LayoutDemo;

