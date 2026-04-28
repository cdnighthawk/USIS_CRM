/**
 * Color Utility Exports – Div 6/8/10 Finish-Work Construction Platform
 * Use these constants for consistent theming across components
 */

import {
  PRIMARY_BLUE,
  SECONDARY_GREEN,
  ACCENT_ORANGE,
  LOCAL_AI_PURPLE,
  GROK_TEAL,
  BG_DEFAULT,
  SURFACE_WHITE,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  DIVIDER_GRAY,
  SUCCESS_GREEN,
  WARNING_AMBER,
  ERROR_RED,
  INFO_BLUE,
  CRITICAL_RED,
  HIGH_ORANGE,
  MEDIUM_AMBER,
  LOW_GREEN,
} from './index';

/**
 * AI Provider Colors
 */
export const AI_COLORS = {
  localLlama: LOCAL_AI_PURPLE,  // #7C3AED – Llama 4 Scout
  grokXai: GROK_TEAL,            // #14B8A6 – xAI/Grok
} as const;

/**
 * AI Severity Colors (for plan reviews, compliance checks, Div 6/8/10 code flags)
 */
export const AI_SEVERITY_COLORS = {
  critical: CRITICAL_RED,    // #B91C1C
  high: HIGH_ORANGE,        // #EA580C
  medium: MEDIUM_AMBER,     // #D97706
  low: LOW_GREEN,           // #15803D
} as const;

/**
 * Semantic Colors
 */
export const SEMANTIC_COLORS = {
  success: SUCCESS_GREEN,    // #00A36C
  warning: WARNING_AMBER,    // #F59E0B
  error: ERROR_RED,          // #DC2626
  info: INFO_BLUE,           // #3B82F6
} as const;

/**
 * Div 6/8/10-Specific Status Colors (Finish Trades Identity)
 */
export const DIV_6_8_10_COLORS = {
  div6Carpentry: '#8B4513',   // Saddle brown – woodwork precision
  div8Openings: PRIMARY_BLUE, // California blue – clean, secure openings
  div10Specialties: '#D2691E', // Chocolate brown – detailed specialty work
  compliance: SECONDARY_GREEN, // Fresh green – code-compliant, inspected
  incomplete: '#94A3B8',      // Slate – awaiting completion
} as const;

/**
 * Helper: Get contrast-appropriate text color for a background
 */
export const getContrastText = (bgColor: string): string => {
  // Simple luminance check – adjust thresholds as needed
  const hex = bgColor.replace('#', '');
  const r = parseInt(hex.substring(0, 2), 16);
  const g = parseInt(hex.substring(2, 4), 16);
  const b = parseInt(hex.substring(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.5 ? TEXT_PRIMARY : SURFACE_WHITE;
};

/**
 * Helper: Create alpha variant for hover/focus states
 */
export const alphaColor = (hex: string, alpha: number): string => {
  const r = parseInt(hex.substring(1, 3), 16);
  const g = parseInt(hex.substring(3, 5), 16);
  const b = parseInt(hex.substring(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Export all core colors for direct import if needed
export {
  PRIMARY_BLUE,
  SECONDARY_GREEN,
  ACCENT_ORANGE,
  LOCAL_AI_PURPLE,
  GROK_TEAL,
  BG_DEFAULT,
  SURFACE_WHITE,
  TEXT_PRIMARY,
  TEXT_SECONDARY,
  DIVIDER_GRAY,
  SUCCESS_GREEN,
  WARNING_AMBER,
  ERROR_RED,
  INFO_BLUE,
  CRITICAL_RED,
  HIGH_ORANGE,
  MEDIUM_AMBER,
  LOW_GREEN,
};
