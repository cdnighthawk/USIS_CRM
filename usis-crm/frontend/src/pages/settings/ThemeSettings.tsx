import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Grid,
  Snackbar,
  Stack,
  Tab,
  Tabs,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import MuiAlert from '@mui/material/Alert';
import { useAuth } from '../../hooks/useAuth';
import { useThemeSettings } from '../../contexts/ThemeSettingsContext';
import {
  DEFAULT_THEME_COLORS,
  GROK_TEAL,
  LOCAL_AI_PURPLE,
  normalizeHexColor,
  type ThemeColorConfig,
} from '../../theme';

type TabKey = 'brand' | 'semantic' | 'neutrals' | 'protected';

type ToastState = {
  open: boolean;
  severity: 'success' | 'error' | 'info';
  text: string;
};

const colorFieldLabels: Record<keyof ThemeColorConfig, string> = {
  primary: 'Primary',
  secondary: 'Secondary',
  accent: 'Accent',
  success: 'Success',
  warning: 'Warning',
  error: 'Error',
  backgroundDefault: 'Background',
  textPrimary: 'Text Primary',
  textSecondary: 'Text Secondary',
  divider: 'Divider',
};

const BRAND_KEYS: Array<keyof ThemeColorConfig> = ['primary', 'secondary', 'accent'];
const SEMANTIC_KEYS: Array<keyof ThemeColorConfig> = ['success', 'warning', 'error'];
const NEUTRAL_KEYS: Array<keyof ThemeColorConfig> = ['backgroundDefault', 'textPrimary', 'textSecondary', 'divider'];

const toLinear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = (hex: string) => {
  const normalized = normalizeHexColor(hex, '#000000').replace('#', '');
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
};

const contrastRatio = (a: string, b: string) => {
  const l1 = luminance(a);
  const l2 = luminance(b);
  const bright = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (bright + 0.05) / (dark + 0.05);
};

const ThemeSettings: React.FC = () => {
  const { user } = useAuth();
  const {
    appliedColors,
    previewColors,
    setPreviewColors,
    resetPreviewToApplied,
    resetPreviewToDefault,
    savePreviewToServer,
    isSaving,
  } = useThemeSettings();

  const muiTheme = useTheme();
  const isMobile = useMediaQuery(muiTheme.breakpoints.down('md'));

  const [activeTab, setActiveTab] = useState<TabKey>('brand');
  const [toast, setToast] = useState<ToastState>({ open: false, severity: 'info', text: '' });

  if (user?.role !== 'admin') {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  const wcagError = useMemo(() => {
    const checks = [
      {
        label: 'Text Primary vs Background',
        ratio: contrastRatio(previewColors.textPrimary, previewColors.backgroundDefault),
        min: 4.5,
      },
      {
        label: 'Text Secondary vs Background',
        ratio: contrastRatio(previewColors.textSecondary, previewColors.backgroundDefault),
        min: 3,
      },
      {
        label: 'Primary vs Background',
        ratio: contrastRatio(previewColors.primary, previewColors.backgroundDefault),
        min: 3,
      },
    ];

    const failed = checks.find((c) => c.ratio < c.min);
    return failed
      ? `${failed.label} contrast is ${failed.ratio.toFixed(2)}:1 (minimum ${failed.min}:1).`
      : null;
  }, [previewColors]);

  const updateColor = (key: keyof ThemeColorConfig, value: string) => {
    setPreviewColors({ [key]: normalizeHexColor(value, previewColors[key]) });
  };

  const renderEditableColor = (key: keyof ThemeColorConfig) => (
    <Grid size={{ xs: 12, sm: 6 }} key={key}>
      <Card variant="outlined" sx={{ height: '100%' }}>
        <CardContent>
          <Stack spacing={1.25}>
            <Typography variant="subtitle2">{colorFieldLabels[key]}</Typography>
            <Stack direction="row" spacing={1.25} alignItems="center">
              <TextField
                label="Hex"
                value={previewColors[key]}
                onChange={(e) => updateColor(key, e.target.value)}
                size="small"
                fullWidth
              />
              <TextField
                type="color"
                value={previewColors[key]}
                onChange={(e) => updateColor(key, e.target.value)}
                size="small"
                sx={{ width: 76 }}
                inputProps={{ 'aria-label': `${colorFieldLabels[key]} color picker` }}
              />
              <Box
                sx={{
                  width: 28,
                  height: 28,
                  borderRadius: 0.75,
                  bgcolor: previewColors[key],
                  border: `1px solid ${previewColors.divider}`,
                }}
              />
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );

  const handleSave = async () => {
    if (wcagError) {
      setToast({ open: true, severity: 'error', text: `Cannot save: ${wcagError}` });
      return;
    }
    try {
      await savePreviewToServer();
      setToast({ open: true, severity: 'success', text: 'Theme settings saved to company settings.' });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to save theme settings.';
      setToast({ open: true, severity: 'error', text: msg });
    }
  };

  const handleResetDefault = () => {
    resetPreviewToDefault();
    setToast({ open: true, severity: 'info', text: 'Preview reset to public website defaults.' });
  };

  const handleCancel = () => {
    resetPreviewToApplied();
    setToast({ open: true, severity: 'info', text: 'Changes canceled.' });
  };

  return (
    <Box sx={{ p: { xs: 1, sm: 2 }, pb: 4 }}>
      <Stack spacing={2}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            Theme Color Customization
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Company-wide theme controls for Div 6/8/10 platform branding.
          </Typography>
        </Box>

        {wcagError ? <Alert severity="warning">{wcagError}</Alert> : null}

        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Card variant="outlined">
              <CardContent>
                <Tabs
                  value={activeTab}
                  onChange={(_, value) => setActiveTab(value)}
                  variant={isMobile ? 'scrollable' : 'standard'}
                  scrollButtons="auto"
                >
                  <Tab value="brand" label="Brand Colors" />
                  <Tab value="semantic" label="Semantic Colors" />
                  <Tab value="neutrals" label="Neutrals" />
                  <Tab value="protected" label="Protected Platform Colors" />
                </Tabs>

                <Box sx={{ pt: 2 }}>
                  {activeTab === 'brand' ? (
                    <Stack spacing={1.5}>
                      <Alert severity="info">
                        Defaults now matched to usinteriorspecialties.com (Deep Navy #003087) for consistent veteran-owned branding across Div 6/8/10 workflows.
                      </Alert>
                      <Grid container spacing={1.5}>{BRAND_KEYS.map(renderEditableColor)}</Grid>
                    </Stack>
                  ) : null}
                  {activeTab === 'semantic' ? <Grid container spacing={1.5}>{SEMANTIC_KEYS.map(renderEditableColor)}</Grid> : null}
                  {activeTab === 'neutrals' ? <Grid container spacing={1.5}>{NEUTRAL_KEYS.map(renderEditableColor)}</Grid> : null}
                  {activeTab === 'protected' ? (
                    <Stack spacing={1.5}>
                      <Alert severity="info">
                        Do Not Change – These are platform differentiators for Local AI reviews and Grok provider.
                      </Alert>
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                        <Card variant="outlined" sx={{ flex: 1 }}>
                          <CardContent>
                            <Typography variant="subtitle2">Local AI Purple (Locked)</Typography>
                            <Stack direction="row" spacing={1} alignItems="center" mt={1}>
                              <TextField value={LOCAL_AI_PURPLE} label="Hex" size="small" fullWidth disabled />
                              <TextField type="color" value={LOCAL_AI_PURPLE} size="small" disabled sx={{ width: 76 }} />
                            </Stack>
                          </CardContent>
                        </Card>
                        <Card variant="outlined" sx={{ flex: 1 }}>
                          <CardContent>
                            <Typography variant="subtitle2">Grok Teal (Locked)</Typography>
                            <Stack direction="row" spacing={1} alignItems="center" mt={1}>
                              <TextField value={GROK_TEAL} label="Hex" size="small" fullWidth disabled />
                              <TextField type="color" value={GROK_TEAL} size="small" disabled sx={{ width: 76 }} />
                            </Stack>
                          </CardContent>
                        </Card>
                      </Stack>
                    </Stack>
                  ) : null}
                </Box>
              </CardContent>
            </Card>
          </Grid>

          <Grid size={{ xs: 12, md: 5 }}>
            <Card variant="outlined" sx={{ bgcolor: previewColors.backgroundDefault }}>
              <CardContent>
                <Typography variant="subtitle1" sx={{ mb: 1.5, color: previewColors.textPrimary, fontWeight: 700 }}>
                  Live Preview
                </Typography>

                <Box sx={{ border: `1px solid ${previewColors.divider}`, borderRadius: 1, overflow: 'hidden', mb: 1.5 }}>
                  <Box sx={{ bgcolor: previewColors.primary, color: '#fff', px: 1.5, py: 1, fontWeight: 700 }}>Sample AppBar / Sidebar</Box>
                  <Box sx={{ p: 1.25, bgcolor: '#fff' }}>
                    <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                      <Chip size="small" label="Dashboard" sx={{ bgcolor: previewColors.primary, color: '#fff' }} />
                      <Chip size="small" label="Leads" variant="outlined" sx={{ borderColor: previewColors.primary, color: previewColors.primary }} />
                    </Stack>
                  </Box>
                </Box>

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1.25}>
                  <Button size="small" variant="contained" sx={{ bgcolor: LOCAL_AI_PURPLE, '&:hover': { bgcolor: LOCAL_AI_PURPLE } }}>
                    Review This Drawing
                  </Button>
                  <Chip size="small" label="Grok Provider" sx={{ bgcolor: GROK_TEAL, color: '#fff' }} />
                </Stack>

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1.25}>
                  <Chip size="small" label="RFP Sent" sx={{ bgcolor: previewColors.secondary, color: '#fff' }} />
                  <Chip size="small" label="Winner" sx={{ bgcolor: previewColors.accent, color: '#fff' }} />
                </Stack>

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap mb={1.25}>
                  <Chip size="small" label="Critical" sx={{ bgcolor: '#B91C1C', color: '#fff' }} />
                  <Chip size="small" label="High" sx={{ bgcolor: 'primary.dark', color: '#fff' }} />
                  <Chip size="small" label="Medium" sx={{ bgcolor: '#D97706', color: '#fff' }} />
                  <Chip size="small" label="Low" sx={{ bgcolor: '#15803D', color: '#fff' }} />
                </Stack>

                <Chip size="small" label="Div 6 Trim Complete" sx={{ bgcolor: previewColors.success, color: '#fff' }} />
              </CardContent>
            </Card>
          </Grid>
        </Grid>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25}>
          <Button variant="contained" onClick={handleSave} disabled={isSaving || !!wcagError}>
            Save to Company Settings
          </Button>
          <Button variant="outlined" onClick={handleResetDefault} disabled={isSaving}>
            Reset to Public Website Defaults
          </Button>
          <Button variant="text" onClick={handleCancel} disabled={isSaving}>
            Cancel
          </Button>
          <Box sx={{ flexGrow: 1 }} />
          <Typography variant="caption" color="text.secondary" sx={{ alignSelf: 'center' }}>
            Approved primary baseline: {DEFAULT_THEME_COLORS.primary}
          </Typography>
        </Stack>
      </Stack>

      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
      >
        <MuiAlert
          elevation={4}
          variant="filled"
          severity={toast.severity}
          onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        >
          {toast.text}
        </MuiAlert>
      </Snackbar>
    </Box>
  );
};

export default ThemeSettings;
