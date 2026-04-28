import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Typography,
} from '@mui/material';
import { activityApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import ActivityFeedWidget, { ActivityEntry } from '../components/ActivityFeedWidget';

const ACTION_OPTIONS = [
  { value: '', label: 'All Actions' },
  { value: 'report_generated', label: 'Reports' },
  { value: 'report_shared', label: 'Shared Reports' },
  { value: 'bid_package_created', label: 'Bid Packages' },
  { value: 'rfp', label: 'RFP Activity' },
];

const ENTITY_OPTIONS = [
  { value: '', label: 'All Modules' },
  { value: 'report', label: 'Reports' },
  { value: 'bid_package', label: 'Bid Packages' },
  { value: 'rfp', label: 'RFPs' },
  { value: 'drawing', label: 'Drawings' },
  { value: 'contact', label: 'Contacts' },
];

const ActivityLogPage: React.FC = () => {
  const { user } = useAuth();
  const [log, setLog] = useState<ActivityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionType, setActionType] = useState('');
  const [entityType, setEntityType] = useState('');

  useEffect(() => {
    const loadActivity = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await activityApi.list({ limit: 100, ...(actionType ? { action_type: actionType } : {}), ...(entityType ? { entity_type: entityType } : {}) });
        const payload = res?.data ?? res;
        const data = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setLog(data);
      } catch (err: any) {
        setError(err?.response?.data?.error || err?.message || 'Failed to load activity log');
        setLog([]);
      } finally {
        setLoading(false);
      }
    };

    loadActivity();
  }, [actionType, entityType]);

  if (user?.role !== 'admin') {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, maxWidth: 1200, mx: 'auto' }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
        Activity Feed
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Track reports, bid packages, shares, and other recent changes across the CRM.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper sx={{ p: 2, mb: 3, backgroundColor: '#FAFAFA' }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ xs: 'stretch', md: 'center' }}>
          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel>Action</InputLabel>
            <Select value={actionType} label="Action" onChange={(e) => setActionType(e.target.value)}>
              {ACTION_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 220 }}>
            <InputLabel>Module</InputLabel>
            <Select value={entityType} label="Module" onChange={(e) => setEntityType(e.target.value)}>
              {ENTITY_OPTIONS.map((option) => (
                <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Chip label={`${log.length} events`} sx={{ backgroundColor: 'primary.main', color: 'white' }} />
            {actionType ? <Chip label={`Action: ${actionType}`} variant="outlined" onDelete={() => setActionType('')} /> : null}
            {entityType ? <Chip label={`Module: ${entityType}`} variant="outlined" onDelete={() => setEntityType('')} /> : null}
          </Stack>
        </Stack>
      </Paper>

      {loading ? (
        <Stack direction="row" justifyContent="center" sx={{ py: 8 }}>
          <CircularProgress />
        </Stack>
      ) : (
        <Stack spacing={2}>
          <ActivityFeedWidget limit={8} title="Latest Changes" />

          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h6" fontWeight={700} sx={{ mb: 2 }}>
              Detailed Timeline
            </Typography>
            <Stack spacing={1.5}>
              {log.map((entry) => (
                <Box key={entry.id} sx={{ border: '1px solid #E5E7EB', borderRadius: 2, p: 2 }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                    <Box>
                      <Typography variant="subtitle2" fontWeight={700}>
                        {entry.description}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        {entry.subtitle || entry.details || 'System activity event'}
                      </Typography>
                    </Box>
                    <Stack direction="row" spacing={1} flexWrap="wrap">
                      {entry.project_name ? <Chip size="small" label={entry.project_name} /> : null}
                      {entry.user_name ? <Chip size="small" variant="outlined" label={entry.user_name} /> : null}
                      <Chip size="small" variant="outlined" label={new Date(entry.created_at).toLocaleString()} />
                    </Stack>
                  </Stack>
                </Box>
              ))}
              {log.length === 0 ? <Alert severity="info">No activity found for the selected filters.</Alert> : null}
            </Stack>
          </Paper>
        </Stack>
      )}
    </Box>
  );
};

export default ActivityLogPage;

