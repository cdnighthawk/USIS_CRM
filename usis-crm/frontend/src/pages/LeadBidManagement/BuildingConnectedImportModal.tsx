import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CloudDownloadIcon from '@mui/icons-material/CloudDownload';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import apiService, { leadsApi } from '../../services/api';

interface BuildingConnectedImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (summary: { createdLeads: number; queuedReviews: number; message?: string }) => void;
}

const BuildingConnectedImportModal: React.FC<BuildingConnectedImportModalProps> = ({ open, onClose, onImported }) => {
  const [accessToken, setAccessToken] = useState('');
  const [includeAttachments, setIncludeAttachments] = useState(true);
  const [queueAiReview, setQueueAiReview] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setInfo(null);
    setAccessToken('');
    setIncludeAttachments(true);
    setQueueAiReview(true);
  }, [open]);

  const canSubmit = useMemo(() => Boolean(accessToken.trim()) || queueAiReview || includeAttachments, [accessToken, includeAttachments, queueAiReview]);

  const startOAuth = async () => {
    setLoading(true);
    setError(null);
    try {
      const redirectUri = `${window.location.origin}/api/webhooks/autodesk/oauth/callback`;
      const response = await apiService.post('/webhooks/autodesk/oauth/start', { redirect_uri: redirectUri });
      const payload = (response as any)?.data ?? response ?? {};
      const authUrl = payload?.auth_url;
      if (authUrl) {
        window.location.href = authUrl;
        return;
      }
      setError(payload?.message || 'Failed to start Autodesk OAuth.');
    } catch (err: any) {
      setError(err?.message || 'Failed to start Autodesk OAuth.');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    setLoading(true);
    setError(null);
    setInfo('Import in progress…');
    try {
      const response = await leadsApi.importBuildingConnected({
        access_token: accessToken.trim() || undefined,
        include_attachments: includeAttachments,
        queue_ai_review: queueAiReview,
        source: 'buildingconnected',
      });
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload || {};
      onImported({
        createdLeads: Number(data.created_leads ?? data.new_leads ?? data.count ?? 0),
        queuedReviews: Number(data.queued_reviews ?? data.ai_reviews_queued ?? 0),
        message: data.message || payload?.message,
      });
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.response?.data?.message || err?.message || 'BuildingConnected import failed');
      setInfo(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Import from BuildingConnected</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">
            Import bids and attachments from BuildingConnected. Imported items can queue Local AI review automatically, matching the DrawingViewer flow.
          </Alert>

          {error ? <Alert severity="error">{error}</Alert> : null}
          {info ? <Alert severity="success">{info}</Alert> : null}
          {loading ? <LinearProgress /> : null}

          <Stack spacing={1.5}>
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
                OAuth connection
              </Typography>
              <Button
                variant="outlined"
                startIcon={<OpenInNewIcon />}
                onClick={() => void startOAuth()}
                disabled={loading}
              >
                Connect Autodesk Account
              </Button>
              <Typography variant="caption" display="block" sx={{ mt: 0.75 }} color="text.secondary">
                Uses the same Autodesk / BuildingConnected OAuth pattern as the admin settings screen.
              </Typography>
            </Box>

            <TextField
              label="Access Token"
              type="password"
              fullWidth
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              helperText="Optional. Paste a token if OAuth is not available. Stored only for this request."
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap">
            <FormControlLabel
              control={<Checkbox checked={includeAttachments} onChange={(e) => setIncludeAttachments(e.target.checked)} />}
              label="Import attachments"
            />
            <FormControlLabel
              control={<Checkbox checked={queueAiReview} onChange={(e) => setQueueAiReview(e.target.checked)} />}
              label="Queue Local AI reviews"
            />
          </Stack>

          <Alert severity="warning">
            Imported bids with drawings will be sent through the Local AI bid feasibility review path once the import completes.
          </Alert>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>Cancel</Button>
        <Button
          variant="contained"
          startIcon={<CloudDownloadIcon />}
          onClick={() => void handleImport()}
          disabled={!canSubmit || loading}
        >
          {loading ? 'Importing…' : 'Import BuildingConnected'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default BuildingConnectedImportModal;
