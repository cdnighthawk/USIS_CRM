import { createTheme, darken, lighten } from '@mui/material/styles';

/**
 * USIS CRM Color Palette – Finish-Work Subcontracting (Div 6, 8, 10 Focus)
 * Precision carpentry, clean openings, quality specialties – mobile-first, field-ready
 * Government bid–trusted, commercial modern
 */

declare module '@mui/material/styles' {
  interface Palette {
    custom: {
      localAI: string;
      grokAI: string;
      accentOrange: string;
      safetyGreen: string;
    };
  }
  interface PaletteOptions {
    custom?: {
      localAI?: string;
      grokAI?: string;
      accentOrange?: string;
      safetyGreen?: string;
    };
  }
}

// Core Brand Colors
export const PRIMARY_BLUE = '#191970';      // Midnight Blue – authoritative, professional dashboard primary
export const SECONDARY_GREEN = '#00A36C';  // Fresh Teal/Green (success, compliance, Div 6/8/10 badges)
export const ACCENT_ORANGE = '#FF8C00';    // Vibrant Safety Orange (urgency, RFP deadlines, critical flags)

// Local AI & xAI Differentiation
export const LOCAL_AI_PURPLE = '#7C3AED';  // Llama 4 Scout (review buttons, provider selector, code-compliance)
export const GROK_TEAL = '#14B8A6';        // xAI/Grok (unchanged, existing styling)

// Neutral Palette (clean, professional, field-ready)
export const BG_DEFAULT = '#f0f4f8';
export const SURFACE_WHITE = '#FFFFFF';
export const TEXT_PRIMARY = '#1F2937';
export const TEXT_SECONDARY = '#4B5563';
export const DIVIDER_GRAY = '#E5E7EB';

// Semantic Colors (AI review severity for Div 6/8/10 code compliance)
export const CRITICAL_RED = '#B91C1C';
export const HIGH_ORANGE = '#EA580C';
export const MEDIUM_AMBER = '#D97706';
export const LOW_GREEN = '#15803D';
export const SUCCESS_GREEN = '#00A36C';
export const WARNING_AMBER = '#F59E0B';
export const ERROR_RED = '#DC2626';
export const INFO_BLUE = '#3B82F6';

export interface ThemeColorConfig {
  primary: string;
  secondary: string;
  accent: string;
  success: string;
  warning: string;
  error: string;
  backgroundDefault: string;
  textPrimary: string;
  textSecondary: string;
  divider: string;
}

export const DEFAULT_THEME_COLORS: ThemeColorConfig = {
  primary: PRIMARY_BLUE,
  secondary: SECONDARY_GREEN,
  accent: ACCENT_ORANGE,
  success: SUCCESS_GREEN,
  warning: WARNING_AMBER,
  error: ERROR_RED,
  backgroundDefault: BG_DEFAULT,
  textPrimary: TEXT_PRIMARY,
  textSecondary: TEXT_SECONDARY,
  divider: DIVIDER_GRAY,
};

const HEX_COLOR_PATTERN = /^#[0-9A-F]{6}$/i;

export const normalizeHexColor = (value: unknown, fallback: string): string => {
  const raw = String(value || '').trim();
  if (!raw) return fallback;
  const normalized = raw.startsWith('#') ? raw.toUpperCase() : `#${raw.toUpperCase()}`;
  return HEX_COLOR_PATTERN.test(normalized) ? normalized : fallback;
};

const hexToRgb = (hex: string): { r: number; g: number; b: number } => {
  const normalized = normalizeHexColor(hex, '#000000').replace('#', '');
  return {
    r: parseInt(normalized.slice(0, 2), 16),
    g: parseInt(normalized.slice(2, 4), 16),
    b: parseInt(normalized.slice(4, 6), 16),
  };
};

const alphaHex = (hex: string, alpha: number): string => {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const sanitizeThemeColors = (input?: Partial<ThemeColorConfig> | null): ThemeColorConfig => ({
  primary: normalizeHexColor(input?.primary, DEFAULT_THEME_COLORS.primary),
  secondary: normalizeHexColor(input?.secondary, DEFAULT_THEME_COLORS.secondary),
  accent: normalizeHexColor(input?.accent, DEFAULT_THEME_COLORS.accent),
  success: normalizeHexColor(input?.success, DEFAULT_THEME_COLORS.success),
  warning: normalizeHexColor(input?.warning, DEFAULT_THEME_COLORS.warning),
  error: normalizeHexColor(input?.error, DEFAULT_THEME_COLORS.error),
  backgroundDefault: normalizeHexColor(input?.backgroundDefault, DEFAULT_THEME_COLORS.backgroundDefault),
  textPrimary: normalizeHexColor(input?.textPrimary, DEFAULT_THEME_COLORS.textPrimary),
  textSecondary: normalizeHexColor(input?.textSecondary, DEFAULT_THEME_COLORS.textSecondary),
  divider: normalizeHexColor(input?.divider, DEFAULT_THEME_COLORS.divider),
});

export const createUsisTheme = (colorConfig?: Partial<ThemeColorConfig>) => {
  const colors = sanitizeThemeColors(colorConfig);
  const PRIMARY = colors.primary;
  const PRIMARY_DARK = darken(PRIMARY, 0.18);
  const PRIMARY_LIGHT = lighten(PRIMARY, 0.22);
  const SECONDARY = colors.secondary;
  const SECONDARY_DARK = darken(SECONDARY, 0.18);
  const SECONDARY_LIGHT = lighten(SECONDARY, 0.2);
  const ACCENT = colors.accent;
  const SUCCESS = colors.success;
  const SUCCESS_DARK = darken(SUCCESS, 0.16);
  const SUCCESS_LIGHT = lighten(SUCCESS, 0.18);
  const WARNING = colors.warning;
  const WARNING_DARK = darken(WARNING, 0.18);
  const WARNING_LIGHT = lighten(WARNING, 0.18);
  const ERROR = colors.error;
  const ERROR_DARK = darken(ERROR, 0.18);
  const ERROR_LIGHT = lighten(ERROR, 0.18);
  const BG = colors.backgroundDefault;
  const TEXT_PRI = colors.textPrimary;
  const TEXT_SEC = colors.textSecondary;
  const DIVIDER = colors.divider;

  return createTheme({
  palette: {
    primary: {
      main: PRIMARY,
      dark: PRIMARY_DARK,
      light: PRIMARY_LIGHT,
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: SECONDARY,
      dark: SECONDARY_DARK,
      light: SECONDARY_LIGHT,
      contrastText: '#FFFFFF',
    },
    success: {
      main: SUCCESS,
      dark: SUCCESS_DARK,
      light: SUCCESS_LIGHT,
    },
    warning: {
      main: WARNING,
      dark: WARNING_DARK,
      light: WARNING_LIGHT,
    },
    error: {
      main: ERROR,
      dark: ERROR_DARK,
      light: ERROR_LIGHT,
    },
    info: {
      main: INFO_BLUE,
      dark: '#1E40AF',
      light: '#60A5FA',
    },
    background: {
      default: BG,
      paper: SURFACE_WHITE,
    },
    text: {
      primary: TEXT_PRI,
      secondary: TEXT_SEC,
    },
    divider: DIVIDER,
    custom: {
      localAI: LOCAL_AI_PURPLE,
      grokAI: GROK_TEAL,
      accentOrange: ACCENT,
      safetyGreen: SECONDARY,
    },
  },
  typography: {
    fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: {
      color: TEXT_PRI,
      fontWeight: 700,
      fontSize: '2.5rem',
    },
    h2: {
      color: TEXT_PRI,
      fontWeight: 600,
      fontSize: '2rem',
    },
    h3: {
      color: TEXT_PRI,
      fontWeight: 600,
      fontSize: '1.75rem',
    },
    h4: {
      color: TEXT_PRI,
      fontWeight: 600,
      fontSize: '1.5rem',
    },
    h5: {
      color: TEXT_PRI,
      fontWeight: 600,
      fontSize: '1.25rem',
    },
    h6: {
      color: TEXT_PRI,
      fontWeight: 600,
      fontSize: '1rem',
    },
    subtitle1: {
      color: TEXT_SEC,
      fontWeight: 500,
    },
    body1: {
      color: TEXT_PRI,
      lineHeight: 1.6,
    },
    body2: {
      color: TEXT_SEC,
      lineHeight: 1.5,
    },
    caption: {
      color: TEXT_SEC,
    },
  },
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundColor: SURFACE_WHITE,
          color: TEXT_PRI,
          boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
        },
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          backgroundColor: SURFACE_WHITE,
          color: TEXT_PRI,
          borderRight: `1px solid ${DIVIDER}`,
          boxShadow: '2px 0 8px rgba(0,0,0,0.06)',
        },
      },
    },
    MuiToolbar: {
      styleOverrides: {
        root: {
          backgroundColor: SURFACE_WHITE,
          color: TEXT_PRI,
          borderBottom: `1px solid ${DIVIDER}`,
          boxShadow: '0 1px 4px rgba(0,0,0,0.07)',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
          borderRadius: '8px',
        },
        contained: {
          backgroundColor: PRIMARY,
          color: SURFACE_WHITE,
          '&:hover': {
            backgroundColor: PRIMARY_DARK,
          },
          '&:disabled': {
            backgroundColor: DIVIDER,
            color: TEXT_SEC,
          },
        },
        outlined: {
          borderColor: PRIMARY,
          color: PRIMARY,
          '&:hover': {
            backgroundColor: alphaHex(PRIMARY, 0.08),
            borderColor: PRIMARY_DARK,
          },
        },
      },
      variants: [
        {
          props: { variant: 'contained', color: 'success' },
          style: {
            backgroundColor: SUCCESS,
            '&:hover': {
              backgroundColor: SUCCESS_DARK,
            },
          },
        },
        {
          props: { variant: 'contained', color: 'error' },
          style: {
            backgroundColor: ERROR,
            '&:hover': {
              backgroundColor: ERROR_DARK,
            },
          },
        },
      ],
    },
    MuiChip: {
      styleOverrides: {
        filled: {
          backgroundColor: alphaHex(PRIMARY, 0.12),
          color: PRIMARY,
        },
        colorSuccess: {
          backgroundColor: alphaHex(SECONDARY, 0.12),
          color: SECONDARY,
        },
        colorError: {
          backgroundColor: alphaHex(ERROR, 0.12),
          color: ERROR,
        },
        colorWarning: {
          backgroundColor: alphaHex(WARNING, 0.12),
          color: WARNING,
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: SURFACE_WHITE,
          border: 'none',
          borderRadius: '12px',
          boxShadow: '0 2px 12px rgba(0,0,0,0.08)',
        },
      },
    },
    MuiTableHead: {
      styleOverrides: {
        root: {
          backgroundColor: PRIMARY,
          '& .MuiTableCell-head': {
            color: SURFACE_WHITE,
            fontWeight: 700,
            backgroundColor: PRIMARY,
          },
        },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          borderColor: DIVIDER,
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: {
          borderColor: DIVIDER,
          color: TEXT_PRI,
          '&.Mui-selected': {
            backgroundColor: alphaHex(PRIMARY, 0.12),
            color: PRIMARY,
          },
          '&.Mui-selected:hover': {
            backgroundColor: alphaHex(PRIMARY, 0.18),
          },
        },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          '& .MuiOutlinedInput-notchedOutline': {
            borderColor: DIVIDER,
          },
          '&:hover .MuiOutlinedInput-notchedOutline': {
            borderColor: PRIMARY,
          },
          '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
            borderColor: PRIMARY,
          },
        },
      },
    },
    MuiAlert: {
      styleOverrides: {
        standardSuccess: {
          backgroundColor: alphaHex(SECONDARY, 0.12),
          color: '#00704C',
          '& .MuiAlert-icon': {
            color: SECONDARY,
          },
        },
        standardError: {
          backgroundColor: alphaHex(ERROR, 0.12),
          color: '#7F1D1D',
          '& .MuiAlert-icon': {
            color: ERROR,
          },
        },
        standardWarning: {
          backgroundColor: alphaHex(WARNING, 0.12),
          color: '#92400E',
          '& .MuiAlert-icon': {
            color: WARNING,
          },
        },
      },
    },
  },
  });
};

const theme = createUsisTheme(DEFAULT_THEME_COLORS);

export default theme;