import React from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import SendRoundedIcon from '@mui/icons-material/SendRounded';
import ForumRoundedIcon from '@mui/icons-material/ForumRounded';
import { vendorPortalApi } from '../../services/vendorPortalApi';
import type { VendorPortalMessage } from '../../types/vendorPortal';
import type { VendorPortalOutletContext } from './VendorPortalLayout';

const PortalMessages: React.FC = () => {
  const { token: routeToken = '' } = useParams<{ token: string }>();
  const { token: outletToken } = useOutletContext<VendorPortalOutletContext>();
  const token = routeToken || outletToken;

  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<VendorPortalMessage[]>([]);
  const [subject, setSubject] = React.useState('');
  const [message, setMessage] = React.useState('');

  const loadMessages = React.useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await vendorPortalApi.listMessages(token);
      const data = response?.data?.data || response?.data;
      setMessages(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load messages.');
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void loadMessages();
  }, [loadMessages]);

  const sendMessage = async () => {
    if (!token || !message.trim()) return;
    try {
      setSaving(true);
      await vendorPortalApi.createMessage(token, {
        subject: subject.trim() || undefined,
        message: message.trim(),
        message_type: 'message',
      });
      setSubject('');
      setMessage('');
      await loadMessages();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to send message.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack spacing={2.5}>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <ForumRoundedIcon color="primary" />
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Portal messages
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Track message and RFI history for the token-based portal.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {error ? <Alert severity="error">{error}</Alert> : null}

      <Card variant="outlined" sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <TextField label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} fullWidth />
            <TextField
              label="Message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              fullWidth
              multiline
              minRows={4}
            />
            <Stack direction="row" justifyContent="flex-end">
              <Button startIcon={<SendRoundedIcon />} variant="contained" onClick={sendMessage} disabled={saving || !message.trim()}>
                {saving ? 'Sending…' : 'Send message'}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      {loading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : messages.length ? (
        <Stack spacing={1.5}>
          {messages.map((entry) => (
            <Card key={entry.id} variant="outlined" sx={{ borderRadius: 3 }}>
              <CardContent>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                  <Box>
                    <Typography variant="subtitle1" fontWeight={800}>
                      {entry.subject || entry.message_type.toUpperCase()}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {entry.created_at ? new Date(entry.created_at).toLocaleString() : 'Recently'}
                    </Typography>
                  </Box>
                  <Chip size="small" label={entry.status} />
                </Stack>
                <Typography variant="body2" sx={{ mt: 1.5, whiteSpace: 'pre-wrap' }}>
                  {entry.message}
                </Typography>
                {entry.response_message ? (
                  <Alert severity="info" sx={{ mt: 1.5 }}>
                    {entry.response_message}
                  </Alert>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </Stack>
      ) : (
        <Card variant="outlined" sx={{ borderRadius: 3 }}>
          <CardContent>
            <Typography variant="body2" color="text.secondary">
              No messages or RFIs yet.
            </Typography>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
};

export default PortalMessages;
