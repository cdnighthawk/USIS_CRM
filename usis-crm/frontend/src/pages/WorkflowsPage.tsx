import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  CircularProgress,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import { workflowsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';

interface WorkflowRule {
  id: number;
  trigger_status: string;
  action_type: string;
  enabled: boolean;
}

const actionLabel = (actionType: string) => {
  if (actionType === 'parse_specs') return 'Parse specs with LLM';
  if (actionType === 'generate_submittals') return 'Auto-create submittals';
  return actionType;
};

const WorkflowsPage: React.FC = () => {
  const { user } = useAuth();
  const [rules, setRules] = useState<WorkflowRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRules = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await workflowsApi.list();
      const payload = res?.data ?? res;
      const list = Array.isArray(payload) ? payload : [];
      setRules(list);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to load workflow rules');
      setRules([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const toggleRule = async (ruleId: number, enabled: boolean) => {
    const previous = [...rules];
    setRules((prev) => prev.map((r) => (r.id === ruleId ? { ...r, enabled } : r)));
    try {
      await workflowsApi.update(ruleId, { enabled });
    } catch (err: any) {
      setRules(previous);
      setError(err?.response?.data?.error || err?.message || 'Failed to update workflow rule');
    }
  };

  if (user?.role !== 'admin') {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, maxWidth: 1000, mx: 'auto' }}>
      <Typography variant="h4" sx={{ fontWeight: 700, mb: 1 }}>
        Workflow Automations
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Configure what runs automatically when a project status changes.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Stack direction="row" justifyContent="center" sx={{ py: 8 }}>
          <CircularProgress />
        </Stack>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell><strong>When project status changes to</strong></TableCell>
                <TableCell><strong>Action</strong></TableCell>
                <TableCell align="center"><strong>Enabled</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rules.map((rule) => (
                <TableRow key={rule.id} hover>
                  <TableCell sx={{ textTransform: 'capitalize' }}>{rule.trigger_status}</TableCell>
                  <TableCell>{actionLabel(rule.action_type)}</TableCell>
                  <TableCell align="center">
                    <FormControlLabel
                      control={<Switch checked={!!rule.enabled} onChange={(e) => toggleRule(rule.id, e.target.checked)} />}
                      label=""
                    />
                  </TableCell>
                </TableRow>
              ))}
              {rules.length === 0 && (
                <TableRow>
                  <TableCell colSpan={3}>No workflow rules found.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
        These rules run automatically when a project's status changes.
      </Typography>
    </Box>
  );
};

export default WorkflowsPage;
