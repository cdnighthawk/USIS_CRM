import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  MenuItem,
  Snackbar,
  TextField,
  Stack,
  Typography,
} from '@mui/material';
import HistoryIcon from '@mui/icons-material/History';
import DescriptionIcon from '@mui/icons-material/Description';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import ConstructionIcon from '@mui/icons-material/Construction';
import ShareIcon from '@mui/icons-material/Share';
import PeopleIcon from '@mui/icons-material/People';
import { Link as RouterLink } from 'react-router-dom';
import { activityApi, feedbackApi } from '../services/api';

export interface ActivityEntry {
  id: number;
  user_id?: number | null;
  user_name?: string | null;
  project_id?: number | null;
  project_name?: string | null;
  action_type: string;
  entity_type?: string | null;
  entity_id?: number | null;
  description: string;
  details?: string | null;
  subtitle?: string | null;
  items_created?: number;
  triggered_by?: string | null;
  metadata?: Record<string, any>;
  created_at: string;
}

const formatRelativeTime = (value?: string | null) => {
  if (!value) return 'Just now';
  const diffMs = Date.now() - new Date(value).getTime();
  const diffMinutes = Math.max(Math.floor(diffMs / 60000), 0);
  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
};

const iconForAction = (actionType: string) => {
  const action = String(actionType || '').toLowerCase();
  if (action.includes('rfp') || action.includes('quote')) return <RequestQuoteIcon fontSize="small" />;
  if (action.includes('report') || action.includes('bid_package')) return <DescriptionIcon fontSize="small" />;
  if (action.includes('drawing') || action.includes('takeoff')) return <ConstructionIcon fontSize="small" />;
  if (action.includes('share')) return <ShareIcon fontSize="small" />;
  if (action.includes('employee') || action.includes('onboarding')) return <PeopleIcon fontSize="small" />;
  return <HistoryIcon fontSize="small" />;
};

interface ActivityFeedWidgetProps {
  limit?: number;
  title?: string;
  projectId?: number;
  compact?: boolean;
}

const ActivityFeedWidget: React.FC<ActivityFeedWidgetProps> = ({
  limit = 8,
  title = 'Recent Activity',
  projectId,
  compact = false,
}) => {
  const [items, setItems] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState('');
  const [feedbackSubject, setFeedbackSubject] = useState('');
  const [feedbackSeverity, setFeedbackSeverity] = useState<'info' | 'minor' | 'major' | 'critical'>('info');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackToast, setFeedbackToast] = useState<{ severity: 'success' | 'error' | 'info'; message: string } | null>(null);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const response = await activityApi.list({ limit, project_id: projectId });
        const payload = response?.data ?? response;
        const data = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setItems(data);
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to load activity.');
        setItems([]);
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [limit, projectId]);

  const handleSendFeedback = async () => {
    const trimmedMessage = feedbackMessage.trim();
    if (!trimmedMessage) {
      setFeedbackToast({ severity: 'error', message: 'Please enter a feedback message.' });
      return;
    }

    setFeedbackSubmitting(true);
    try {
      await feedbackApi.create({
        message: trimmedMessage,
        subject: feedbackSubject.trim() || undefined,
        severity: feedbackSeverity,
        page_url: window.location.href,
        project_id: projectId ?? null,
        environment: (import.meta as any)?.env?.VITE_APP_ENV || (import.meta as any)?.env?.MODE || 'production',
        app_mode: navigator.onLine ? 'online' : 'offline',
      });
      setFeedbackToast({ severity: 'success', message: 'Feedback sent. Thank you.' });
      setFeedbackOpen(false);
      setFeedbackMessage('');
      setFeedbackSubject('');
      setFeedbackSeverity('info');
    } catch (err: any) {
      setFeedbackToast({ severity: 'error', message: err?.response?.data?.message || err?.message || 'Failed to send feedback.' });
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
          <Stack direction="row" spacing={1} alignItems="center">
            <HistoryIcon sx={{ color: 'primary.main' }} />
            <Typography variant="h6" fontWeight={700}>{title}</Typography>
          </Stack>
          <Stack direction="row" spacing={1} alignItems="center">
            <Button size="small" variant="outlined" onClick={() => setFeedbackOpen(true)}>
              Send feedback
            </Button>
            <Button component={RouterLink} to="/activity-log" size="small" sx={{ color: 'primary.main' }}>
              View all
            </Button>
          </Stack>
        </Stack>

        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: compact ? 3 : 5 }}>
            <CircularProgress size={28} />
          </Box>
        ) : error ? (
          <Alert severity="error">{error}</Alert>
        ) : items.length === 0 ? (
          <Alert severity="info">No recent activity yet.</Alert>
        ) : (
          <Stack spacing={1.25}>
            {items.map((item) => (
              <Box key={item.id} sx={{ border: '1px solid #E5E7EB', borderRadius: 2, p: 1.25, backgroundColor: '#FCFCFD' }}>
                <Stack direction="row" spacing={1.25} alignItems="flex-start">
                  <Box sx={{ mt: 0.25, color: 'primary.main' }}>{iconForAction(item.action_type)}</Box>
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="center">
                      <Typography variant="body2" fontWeight={700} sx={{ color: '#111827' }}>
                        {item.description}
                      </Typography>
                      <Chip label={formatRelativeTime(item.created_at)} size="small" variant="outlined" />
                    </Stack>
                    {item.subtitle ? (
                      <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.35 }}>
                        {item.subtitle}
                      </Typography>
                    ) : null}
                  </Box>
                </Stack>
              </Box>
            ))}
          </Stack>
        )}
      </CardContent>

      <Dialog open={feedbackOpen} onClose={() => !feedbackSubmitting && setFeedbackOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Beta feedback</DialogTitle>
        <DialogContent sx={{ pt: 1 }}>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField
              select
              label="Severity"
              value={feedbackSeverity}
              onChange={(event) => setFeedbackSeverity(event.target.value as any)}
              fullWidth
            >
              <MenuItem value="info">Info</MenuItem>
              <MenuItem value="minor">Minor issue</MenuItem>
              <MenuItem value="major">Major issue</MenuItem>
              <MenuItem value="critical">Critical blocker</MenuItem>
            </TextField>
            <TextField
              label="Subject"
              value={feedbackSubject}
              onChange={(event) => setFeedbackSubject(event.target.value)}
              fullWidth
              placeholder="Optional short summary"
            />
            <TextField
              label="Message"
              value={feedbackMessage}
              onChange={(event) => setFeedbackMessage(event.target.value)}
              fullWidth
              multiline
              minRows={4}
              placeholder="Describe the issue, page, and what you expected to happen."
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFeedbackOpen(false)} disabled={feedbackSubmitting}>Cancel</Button>
          <Button variant="contained" onClick={() => void handleSendFeedback()} disabled={feedbackSubmitting || !feedbackMessage.trim()}>
            {feedbackSubmitting ? 'Sending…' : 'Send'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={Boolean(feedbackToast)}
        autoHideDuration={4000}
        onClose={() => setFeedbackToast(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        {feedbackToast ? (
          <Alert severity={feedbackToast.severity} variant="filled" onClose={() => setFeedbackToast(null)} sx={{ width: '100%' }}>
            {feedbackToast.message}
          </Alert>
        ) : undefined}
      </Snackbar>
    </Card>
  );
};

export default ActivityFeedWidget;

