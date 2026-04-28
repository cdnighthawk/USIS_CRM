import React from 'react';
import { Box, Typography, Divider, Chip } from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';

interface Props {
  onboarding: any;
}

const STEPS_OVERVIEW = [
  'Personal Information',
  'Tax Withholding (W-4 / CA DE 4)',
  'Direct Deposit & Banking',
  'Documents & Acknowledgments',
  'New Hire Questions',
  'Digital Signature',
  'Review & Submit',
];

const StepWelcome: React.FC<Props> = ({ onboarding }) => {
  const name = onboarding?.contact_name || onboarding?.first_name || 'New Hire';
  const position = onboarding?.position_title;
  const department = onboarding?.department;
  const startDate = onboarding?.start_date
    ? new Date(onboarding.start_date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
    : null;

  return (
    <Box>
      <Typography variant="h5" fontWeight={700} sx={{ color: '#1C2B4A', mb: 1 }}>
        Welcome, {name}!
      </Typography>
      <Typography variant="body1" sx={{ color: '#555', mb: 3, lineHeight: 1.75 }}>
        We're glad to have you joining the USIS team. Please complete each step below to finalize your
        onboarding. Your information is saved automatically as you progress.
      </Typography>

      {(position || department || startDate) && (
        <Box sx={{ background: '#F7F9FC', border: '1px solid #DDE3EE', borderRadius: 2, p: 2.5, mb: 3 }}>
          <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.2 }}>
            Your Assignment Details
          </Typography>
          <Box sx={{ display: 'flex', gap: 3, mt: 1.5, flexWrap: 'wrap' }}>
            {position && (
              <Box>
                <Typography variant="caption" sx={{ color: '#888' }}>Position</Typography>
                <Typography variant="body1" fontWeight={600} sx={{ color: '#1C2B4A' }}>{position}</Typography>
              </Box>
            )}
            {department && (
              <Box>
                <Typography variant="caption" sx={{ color: '#888' }}>Department</Typography>
                <Typography variant="body1" fontWeight={600} sx={{ color: '#1C2B4A' }}>{department}</Typography>
              </Box>
            )}
            {startDate && (
              <Box>
                <Typography variant="caption" sx={{ color: '#888' }}>Start Date</Typography>
                <Typography variant="body1" fontWeight={600} sx={{ color: '#1C2B4A' }}>{startDate}</Typography>
              </Box>
            )}
          </Box>
        </Box>
      )}

      <Divider sx={{ mb: 3 }} />

      <Typography variant="subtitle1" fontWeight={700} sx={{ color: '#1C2B4A', mb: 2 }}>
        What you'll complete today:
      </Typography>

      <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
        {STEPS_OVERVIEW.map((s, i) => (
          <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <CheckCircleOutlineIcon sx={{ color: 'primary.main', fontSize: 20 }} />
            <Typography variant="body2" sx={{ color: '#333' }}>{s}</Typography>
          </Box>
        ))}
      </Box>

      <Box sx={{ mt: 4, p: 2, background: '#FFFBF0', border: '1px solid #F0D080', borderRadius: 2 }}>
        <Typography variant="body2" sx={{ color: '#7A6000' }}>
          <strong>Tip:</strong> Have your Social Security number, bank routing &amp; account numbers,
          and a photo ID handy before you begin.
        </Typography>
      </Box>
    </Box>
  );
};

export default StepWelcome;

