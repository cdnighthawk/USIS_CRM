import React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  activateLicenseKey,
  clearLicenseKey,
  getLicenseState,
  type LicenseState,
} from '../../services/licenseService';

const statusColorMap: Record<LicenseState['status'], 'success' | 'warning' | 'error'> = {
  licensed: 'success',
  trial: 'warning',
  expired: 'error',
};

const LicenseSettings: React.FC = () => {
  const [licenseState, setLicenseState] = React.useState<LicenseState>(() => getLicenseState());
  const [keyInput, setKeyInput] = React.useState(licenseState.key || '');
  const [busy, setBusy] = React.useState(false);

  const handleValidate = async () => {
    setBusy(true);
    try {
      const nextState = await activateLicenseKey(keyInput);
      setLicenseState(nextState);
    } finally {
      setBusy(false);
    }
  };

  const handleClear = () => {
    setLicenseState(clearLicenseKey());
    setKeyInput('');
  };

  return (
    <Box sx={{ p: 3, maxWidth: 860 }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 0.5 }}>
        License Settings
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Manage USISPDF / DPF Viewer licensing for this device.
      </Typography>

      <Card variant="outlined">
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ xs: 'flex-start', sm: 'center' }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
              Current Status
            </Typography>
            <Chip
              color={statusColorMap[licenseState.status]}
              label={licenseState.status === 'licensed'
                ? 'Licensed'
                : licenseState.status === 'trial'
                  ? `Trial (${licenseState.trialDaysLeft} day${licenseState.trialDaysLeft === 1 ? '' : 's'} left)`
                  : 'Expired'}
            />
            <Chip variant="outlined" size="small" label={`Validation: ${licenseState.source}`} />
          </Stack>

          <Divider sx={{ my: 2 }} />

          <TextField
            fullWidth
            label="License Key"
            placeholder="USISPDF-XXXX-XXXX-XXXX"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value.toUpperCase())}
            helperText="Placeholder validation is enabled. Set VITE_LICENSE_API_URL to use a server validator."
          />

          <Stack direction="row" spacing={1.5} sx={{ mt: 2 }}>
            <Button variant="contained" onClick={handleValidate} disabled={busy || !keyInput.trim()}>
              {busy ? 'Validating…' : 'Validate'}
            </Button>
            <Button variant="outlined" color="inherit" onClick={handleClear}>
              Clear Key
            </Button>
          </Stack>

          <Alert severity={licenseState.status === 'expired' ? 'error' : 'info'} sx={{ mt: 2 }}>
            {licenseState.message}
          </Alert>

          <Box sx={{ mt: 2 }}>
            <Typography variant="caption" color="text.secondary">
              Trial ends: {new Date(licenseState.trialEndsAt).toLocaleString()}
            </Typography>
            <br />
            <Typography variant="caption" color="text.secondary">
              Last validation: {licenseState.validatedAt ? new Date(licenseState.validatedAt).toLocaleString() : 'Not validated yet'}
            </Typography>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
};

export default LicenseSettings;
