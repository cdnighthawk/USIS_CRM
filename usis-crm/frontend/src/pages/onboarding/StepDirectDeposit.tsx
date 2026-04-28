import React from 'react';
import { Box, Typography, TextField, MenuItem, Alert, FormControlLabel, Checkbox } from '@mui/material';
import Grid from '@mui/material/GridLegacy';

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
  errors: Record<string, string>;
}

const ACCOUNT_TYPES = [
  { value: 'checking', label: 'Checking' },
  { value: 'savings', label: 'Savings' },
];

const StepDirectDeposit: React.FC<Props> = ({ data, onChange, errors }) => {
  const skip = !!data['skip_direct_deposit'];

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>
        Direct Deposit & Banking
      </Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Provide your bank account details for payroll direct deposit. Your information is encrypted and stored securely.
      </Typography>

      <FormControlLabel
        control={<Checkbox checked={skip} onChange={e => onChange('skip_direct_deposit', e.target.checked)} />}
        label="I prefer to receive a paper check (waive direct deposit)"
        sx={{ mb: 2 }}
      />

      {!skip && (
        <>
          <Alert severity="info" sx={{ mb: 3, fontSize: '0.8rem' }}>
            Routing and account numbers can be found on a voided check or in your online banking portal.
          </Alert>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                fullWidth size="small" label="Bank Name" required={!skip}
                value={data['bank_name'] ?? ''}
                onChange={e => onChange('bank_name', e.target.value)}
                error={!!errors['bank_name']}
                helperText={errors['bank_name']}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth size="small" label="Routing Number" required={!skip}
                value={data['routing_number'] ?? ''}
                onChange={e => onChange('routing_number', e.target.value)}
                error={!!errors['routing_number']}
                helperText={errors['routing_number'] || '9-digit ABA routing number'}
                inputProps={{ maxLength: 9, pattern: '[0-9]*' }}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth size="small" label="Account Number" required={!skip}
                value={data['account_number'] ?? ''}
                onChange={e => onChange('account_number', e.target.value)}
                error={!!errors['account_number']}
                helperText={errors['account_number']}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                select fullWidth size="small" label="Account Type" required={!skip}
                value={data['account_type'] ?? ''}
                onChange={e => onChange('account_type', e.target.value)}
                error={!!errors['account_type']}
                helperText={errors['account_type']}
              >
                {ACCOUNT_TYPES.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth size="small" label="Confirm Account Number" required={!skip}
                value={data['account_number_confirm'] ?? ''}
                onChange={e => onChange('account_number_confirm', e.target.value)}
                error={!!errors['account_number_confirm']}
                helperText={errors['account_number_confirm']}
              />
            </Grid>
          </Grid>
        </>
      )}
    </Box>
  );
};

export default StepDirectDeposit;
