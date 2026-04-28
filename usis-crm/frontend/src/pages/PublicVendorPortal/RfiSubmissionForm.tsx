import React from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import RuleRoundedIcon from '@mui/icons-material/RuleRounded';
import { vendorPortalApi } from '../../services/vendorPortalApi';
import type { VendorPortalOutletContext } from './VendorPortalLayout';

const RfiSubmissionForm: React.FC = () => {
  const { token: routeToken = '' } = useParams<{ token: string }>();
  const { token: outletToken } = useOutletContext<VendorPortalOutletContext>();
  const token = routeToken || outletToken;

  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [subject, setSubject] = React.useState('');
  const [message, setMessage] = React.useState('');

  const sendRfi = async () => {
    if (!token || !message.trim()) return;
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      await vendorPortalApi.createMessage(token, {
        subject: subject.trim() || undefined,
        message: message.trim(),
        message_type: 'rfi',
      });
      setSubject('');
      setMessage('');
      setSuccess('RFI submitted successfully.');
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to submit RFI.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <RuleRoundedIcon color="primary" />
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Submit an RFI
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Simple token-based request form for portal vendors.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {error ? <Alert severity="error">{error}</Alert> : null}
      {success ? <Alert severity="success">{success}</Alert> : null}

      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <TextField label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} fullWidth />
            <TextField
              label="Question"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              fullWidth
              multiline
              minRows={6}
            />
            <Stack direction="row" justifyContent="flex-end">
              <Button variant="contained" onClick={sendRfi} disabled={saving || !message.trim()}>
                {saving ? 'Submitting…' : 'Submit RFI'}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
};

export default RfiSubmissionForm;
