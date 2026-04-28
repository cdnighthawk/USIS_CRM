/**
 * Custom AI & Severity Component Examples
 * For use in ChatBot.tsx, DrawingViewer.tsx, RFP modules, and plan review components
 */

import { Button, Chip, Box } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import {
  LOCAL_AI_PURPLE,
  GROK_TEAL,
  AI_SEVERITY_COLORS,
  SEMANTIC_COLORS,
  DIV_6_8_10_COLORS,
} from '../../theme/colorUtils';

/**
 * LocalAI Review Button
 * Use this for "Review with Llama 4 Scout" buttons in DrawingViewer & RFP compare
 */
export const LocalAIButton = () => (
  <Button
    variant="contained"
    sx={{
      backgroundColor: LOCAL_AI_PURPLE,
      color: '#FFFFFF',
      fontWeight: 700,
      '&:hover': {
        backgroundColor: '#6D28D9', // Darker purple
      },
      '&:disabled': {
        backgroundColor: '#E9D5FF',
        color: '#7C3AED',
      },
    }}
  >
    Review with Local Llama 4 Scout
  </Button>
);

/**
 * Grok / xAI Button
 * Keep existing styling for xAI provider toggle (do not change)
 */
export const GrokButton = () => (
  <Button
    variant="contained"
    sx={{
      backgroundColor: GROK_TEAL,
      color: '#FFFFFF',
      fontWeight: 600,
      '&:hover': {
        backgroundColor: '#0D9488',
      },
    }}
  >
    Ask Grok (xAI)
  </Button>
);

/**
 * AI Severity Chip
 * Use for plan review findings, CBC/ADA/Title 24 compliance flags
 */
export const AISeverityChip = ({
  severity,
  label,
}: {
  severity: 'critical' | 'high' | 'medium' | 'low';
  label: string;
}) => {
  const bgColor = AI_SEVERITY_COLORS[severity];
  const bgAlpha = {
    critical: 'rgba(185, 28, 28, 0.12)',
    high: 'rgba(234, 88, 12, 0.12)',
    medium: 'rgba(217, 119, 6, 0.12)',
    low: 'rgba(21, 128, 61, 0.12)',
  }[severity];

  return (
    <Chip
      label={label}
      sx={{
        backgroundColor: bgAlpha,
        color: bgColor,
        fontWeight: 600,
        borderRadius: '4px',
      }}
    />
  );
};

/**
 * Div 6/8/10 Division Status Badge
 * For project cards, takeoff rows, and completion tracking
 */
export const DivisionStatusBadge = ({
  division, // 'div6' | 'div8' | 'div10'
  status, // 'pending' | 'inProgress' | 'complete'
}: {
  division: 'div6' | 'div8' | 'div10';
  status: 'pending' | 'inProgress' | 'complete';
}) => {
  const divisionColors = {
    div6: { label: 'Div 6 - Carpentry', color: DIV_6_8_10_COLORS.div6Carpentry },
    div8: { label: 'Div 8 - Openings', color: DIV_6_8_10_COLORS.div8Openings },
    div10: { label: 'Div 10 - Specialties', color: DIV_6_8_10_COLORS.div10Specialties },
  };

  const statusColors = {
    pending: '#94A3B8',
    inProgress: '#F59E0B',
    complete: SEMANTIC_COLORS.success,
  };

  const { label, color: divColor } = divisionColors[division];
  const statusColor = statusColors[status];

  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.75,
        px: 1.25,
        py: 0.5,
        borderLeft: `4px solid ${divColor}`,
        backgroundColor: `rgba(0, 0, 0, 0.02)`,
        borderRadius: '4px',
      }}
    >
      <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#1F2937' }}>
        {label}
      </span>
      <Box
        sx={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: statusColor,
          flexShrink: 0,
        }}
      />
    </Box>
  );
};

/**
 * Code Compliance Success Badge
 * For RFP/CAD compliance checks, drawing review passes
 */
export const ComplianceBadge = ({ passed }: { passed: boolean }) => (
  <Chip
    label={passed ? '✓ CBC/ADA/Title 24 Compliant' : '⚠ Compliance Review Needed'}
    sx={{
      backgroundColor: passed ? 'rgba(0, 163, 108, 0.12)' : 'rgba(245, 158, 11, 0.12)',
      color: passed ? SEMANTIC_COLORS.success : SEMANTIC_COLORS.warning,
      fontWeight: 600,
      borderRadius: '4px',
    }}
  />
);

/**
 * Example: ChatBot Provider Toggle with Theme-Aware Colors
 */
export const ChatBotProviderToggle = () => {
  const theme = useTheme();
  return (
    <Box sx={{ display: 'flex', gap: 1 }}>
      <Button
        variant="contained"
        sx={{
          backgroundColor: GROK_TEAL,
          color: '#FFFFFF',
        }}
      >
        Grok (xAI)
      </Button>
      <Button
        variant="contained"
        sx={{
          backgroundColor: LOCAL_AI_PURPLE,
          color: '#FFFFFF',
        }}
      >
        Llama 4 Scout (Local)
      </Button>
    </Box>
  );
};
