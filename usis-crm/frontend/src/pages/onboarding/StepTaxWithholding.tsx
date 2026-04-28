import React from 'react';
import { Box, Typography, TextField, MenuItem, Divider, FormControlLabel, Checkbox, Alert } from '@mui/material';
import Grid from '@mui/material/GridLegacy';

interface Props {
  data: Record<string, any>;
  onChange: (field: string, value: any) => void;
  onboarding: any;
  errors: Record<string, string>;
}

const FEDERAL_FILING_STATUS = [
  { value: 'single', label: 'Single or Married filing separately' },
  { value: 'married_joint', label: 'Married filing jointly (or Qualifying surviving spouse)' },
  { value: 'head_of_household', label: 'Head of household' },
];

const CA_FILING_STATUS = [
  { value: 'single', label: 'Single' },
  { value: 'married', label: 'Married (with two or more incomes)' },
  { value: 'married_one_income', label: 'Married (one income)' },
  { value: 'head_of_household', label: 'Head of Household' },
];

const StepTaxWithholding: React.FC<Props> = ({ data, onChange, onboarding, errors }) => {
  const isCA = (() => {
    const state = (data['home_address_state'] || onboarding?.personal_info?.home_address_state || '').toUpperCase();
    const workLoc = (onboarding?.employment_details?.work_location || '').toUpperCase();
    return state === 'CA' || workLoc.includes('CA') || workLoc.includes('CALIFORNIA');
  })();

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>Tax Withholding</Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Complete your federal W-4 information. California employees must also complete the CA DE 4.
      </Typography>

      {/* ── Federal W-4 ─────────────────────────────────────────────── */}
      <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1.5 }}>
        Federal W-4 Withholding
      </Typography>
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12}>
          <TextField
            select fullWidth size="small" label="Federal Filing Status" required
            value={data['federal_filing_status'] ?? ''}
            onChange={e => onChange('federal_filing_status', e.target.value)}
            error={!!errors['federal_filing_status']}
            helperText={errors['federal_filing_status']}
          >
            {FEDERAL_FILING_STATUS.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
          </TextField>
        </Grid>
        <Grid item xs={6}>
          <TextField
            fullWidth size="small" label="Multiple Jobs / Spouse Works (Step 2 amount)"
            value={data['multiple_jobs_amount'] ?? ''}
            onChange={e => onChange('multiple_jobs_amount', e.target.value)}
            helperText="From W-4 Step 2(b)(iii)"
            type="number"
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={6}>
          <TextField
            fullWidth size="small" label="Dependents Amount (Step 3)"
            value={data['dependents_amount'] ?? ''}
            onChange={e => onChange('dependents_amount', e.target.value)}
            helperText="Total from W-4 Step 3"
            type="number"
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={6}>
          <TextField
            fullWidth size="small" label="Other Income (Step 4a)"
            value={data['other_income'] ?? ''}
            onChange={e => onChange('other_income', e.target.value)}
            type="number"
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={6}>
          <TextField
            fullWidth size="small" label="Deductions (Step 4b)"
            value={data['deductions_amount'] ?? ''}
            onChange={e => onChange('deductions_amount', e.target.value)}
            type="number"
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={6}>
          <TextField
            fullWidth size="small" label="Additional Withholding per Period (Step 4c)"
            value={data['federal_additional_withholding'] ?? ''}
            onChange={e => onChange('federal_additional_withholding', e.target.value)}
            type="number"
            inputProps={{ min: 0, step: 0.01 }}
          />
        </Grid>
        <Grid item xs={6}>
          <FormControlLabel
            control={
              <Checkbox
                checked={!!data['federal_exempt']}
                onChange={e => onChange('federal_exempt', e.target.checked)}
              />
            }
            label="Claim exemption from federal withholding"
          />
        </Grid>
      </Grid>

      {/* ── CA DE 4 ─────────────────────────────────────────────────── */}
      {isCA && (
        <>
          <Divider sx={{ my: 3 }} />
          <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 0.5 }}>
            California DE 4 — State Income Tax Withholding
          </Typography>
          <Alert severity="info" sx={{ mb: 2, fontSize: '0.8rem' }}>
            You are working in California. Please complete the CA DE 4 withholding form below.
          </Alert>
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField
                select fullWidth size="small" label="CA Filing Status" required
                value={data['ca_filing_status'] ?? ''}
                onChange={e => onChange('ca_filing_status', e.target.value)}
                error={!!errors['ca_filing_status']}
                helperText={errors['ca_filing_status'] || 'DE 4 Part A — Filing Status'}
              >
                {CA_FILING_STATUS.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
              </TextField>
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth size="small" label="CA Allowances (DE 4 Line 1)"
                type="number" required
                value={data['ca_allowances'] ?? ''}
                onChange={e => onChange('ca_allowances', e.target.value)}
                error={!!errors['ca_allowances']}
                helperText={errors['ca_allowances'] || 'Enter 0 if unsure'}
                inputProps={{ min: 0, step: 1 }}
              />
            </Grid>
            <Grid item xs={6}>
              <TextField
                fullWidth size="small" label="CA Additional Withholding (DE 4 Line 2)"
                type="number"
                value={data['ca_additional_withholding'] ?? ''}
                onChange={e => onChange('ca_additional_withholding', e.target.value)}
                inputProps={{ min: 0, step: 0.01 }}
                helperText="Optional extra amount per pay period"
              />
            </Grid>
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Checkbox
                    checked={!!data['ca_exempt']}
                    onChange={e => onChange('ca_exempt', e.target.checked)}
                  />
                }
                label="Claim exemption from California withholding (DE 4 Line 3)"
              />
            </Grid>
          </Grid>
        </>
      )}
    </Box>
  );
};

export default StepTaxWithholding;

