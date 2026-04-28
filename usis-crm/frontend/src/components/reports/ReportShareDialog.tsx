import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';

export type ShareExpiryOption = 7 | 30 | 'never';

export interface ReportShareDialogPayload {
  expires_in_days: ShareExpiryOption;
  password?: string;
}

interface ReportShareDialogProps {
  open: boolean;
  reportName?: string;
  loading?: boolean;
  error?: string | null;
  generatedLink?: string | null;
  onClose: () => void;
  onGenerate: (payload: ReportShareDialogPayload) => Promise<void> | void;
}

const ReportShareDialog: React.FC<ReportShareDialogProps> = ({
  open,
  reportName,
  loading = false,
  error,
  generatedLink,
  onClose,
  onGenerate,
}) => {
  const [expiresInDays, setExpiresInDays] = useState<ShareExpiryOption>(30);
  const [passwordEnabled, setPasswordEnabled] = useState(false);
  const [password, setPassword] = useState('');
  const [copySuccess, setCopySuccess] = useState(false);

  const normalizedLabel = useMemo(() => (reportName || 'report').trim(), [reportName]);

  const handleGenerate = async () => {
    setCopySuccess(false);
    const payload: ReportShareDialogPayload = {
      expires_in_days: expiresInDays,
      password: passwordEnabled ? password.trim() : '',
    };
    await onGenerate(payload);
  };

  const handleCopyLink = async () => {
    if (!generatedLink) return;
    try {
      await navigator.clipboard.writeText(generatedLink);
      setCopySuccess(true);
    } catch {
      setCopySuccess(false);
    }
  };

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Share {normalizedLabel}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Create a secure, view-only link for this report.
          </Typography>

          {error ? <Alert severity="error">{error}</Alert> : null}

          <FormControl fullWidth size="small">
            <InputLabel>Link Expiration</InputLabel>
            <Select
              value={expiresInDays}
              label="Link Expiration"
              onChange={(event) => setExpiresInDays(event.target.value as ShareExpiryOption)}
            >
              <MenuItem value={7}>7 days</MenuItem>
              <MenuItem value={30}>30 days</MenuItem>
              <MenuItem value={'never'}>Never</MenuItem>
            </Select>
          </FormControl>

          <FormControlLabel
            control={
              <Switch
                checked={passwordEnabled}
                onChange={(event) => setPasswordEnabled(event.target.checked)}
                color="warning"
              />
            }
            label="Password protect this link"
          />

          {passwordEnabled ? (
            <TextField
              size="small"
              fullWidth
              type="password"
              label="Link Password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              helperText="Recipients must provide this password to open the shared report."
            />
          ) : null}

          {generatedLink ? (
            <Box sx={{ border: '1px solid #e5e7eb', borderRadius: 1, p: 1.5, backgroundColor: '#fafafa' }}>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                Share URL
              </Typography>
              <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>
                {generatedLink}
              </Typography>
            </Box>
          ) : null}

          {copySuccess ? <Alert severity="success">Link copied to clipboard.</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>Close</Button>
        <Button variant="outlined" onClick={handleCopyLink} disabled={!generatedLink || loading}>
          Copy Link
        </Button>
        <Button
          variant="contained"
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          onClick={() => void handleGenerate()}
          disabled={loading || (passwordEnabled && !password.trim())}
        >
          {loading ? 'Generating…' : 'Generate Link'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReportShareDialog;

