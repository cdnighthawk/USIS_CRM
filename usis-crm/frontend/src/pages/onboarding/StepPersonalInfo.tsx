import React from 'react';
import { Box, TextField, Typography } from '@mui/material';
import Grid from '@mui/material/GridLegacy';

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
  onboarding: any;
}

const StepPersonalInfo: React.FC<Props> = ({ data, onChange, onboarding }) => {
  const field = (label: string, key: string, opts?: { required?: boolean; type?: string; half?: boolean }) => (
    <Grid item xs={opts?.half === false ? 12 : 6}>
      <TextField
        fullWidth
        label={label}
        type={opts?.type || 'text'}
        required={!!opts?.required}
        value={data[key] ?? ''}
        onChange={e => onChange(key, e.target.value)}
        size="small"
        InputLabelProps={opts?.type === 'date' ? { shrink: true } : undefined}
      />
    </Grid>
  );

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>Personal Information</Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Please confirm and complete your personal details. Pre-filled information can be updated if incorrect.
      </Typography>

      <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1.5 }}>Contact Details</Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {field('First Name', 'first_name', { required: true })}
        {field('Last Name', 'last_name', { required: true })}
        {field('Preferred Name / Nickname', 'preferred_name')}
        {field('Email Address', 'email', { type: 'email' })}
        {field('Phone', 'phone')}
        {field('Mobile', 'mobile')}
      </Grid>

      <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1.5 }}>Personal Details</Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {field('Date of Birth', 'date_of_birth', { type: 'date' })}
        {field('Social Security Number (last 4)', 'ssn_last4')}
        {field('Marital Status', 'marital_status')}
        {field('Gender (optional)', 'gender')}
      </Grid>

      <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1.5 }}>Home Address</Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12}>
          <TextField fullWidth label="Street Address" value={data['home_address_street'] ?? ''} onChange={e => onChange('home_address_street', e.target.value)} size="small" />
        </Grid>
        {field('City', 'home_address_city')}
        {field('State', 'home_address_state')}
        {field('ZIP Code', 'home_address_zip')}
        {field('Country', 'home_address_country')}
      </Grid>

      <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1.5 }}>Emergency Contact</Typography>
      <Grid container spacing={2}>
        {field('Emergency Contact Name', 'emergency_name', { required: true })}
        {field('Relationship', 'emergency_relationship')}
        {field('Emergency Phone', 'emergency_phone', { required: true })}
        {field('Emergency Email', 'emergency_email', { type: 'email' })}
      </Grid>
    </Box>
  );
};

export default StepPersonalInfo;

