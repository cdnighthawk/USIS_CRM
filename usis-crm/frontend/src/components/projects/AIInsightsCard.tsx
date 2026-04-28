import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Link,
  Stack,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { Link as RouterLink } from 'react-router-dom';
import { projectsApi } from '../../services/api';

interface AIInsightsCardProps {
  projectId: number;
  showSubmittalsAction?: boolean;
  showSubmittalsStat?: boolean;
}

interface AIInsightLogEntry {
  action_type: string;
  items_created: number;
  details: string;
  created_at: string;
}

interface AIInsightsResponse {
  summary: {
    submittals_created: number;
    estimates_created: number;
    last_activity: string | null;
  };
  recent_log: AIInsightLogEntry[];
}

const formatAction = (value: string) =>
  value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');

const StatCard = ({ label, value, color }: { label: string; value: number; color: string }) => (
  <Box
    sx={{
      p: 2,
      borderRadius: 2,
      bgcolor: `${color}.50`,
      border: '1px solid',
      borderColor: `${color}.100`,
    }}
  >
    <Typography variant="body2" sx={{ color: `${color}.700` }}>
      {label}
    </Typography>
    <Typography variant="h4" sx={{ mt: 1, fontWeight: 700, color: `${color}.800` }}>
      {value || 0}
    </Typography>
  </Box>
);

const AIInsightsCard: React.FC<AIInsightsCardProps> = ({ projectId, showSubmittalsAction = true, showSubmittalsStat = true }) => {
  const [insights, setInsights] = useState<AIInsightsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [regenerating, setRegenerating] = useState<'submittals' | 'estimates' | null>(null);

  const loadInsights = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await projectsApi.getAIInsights(projectId);
      const payload = res?.data ?? res;
      setInsights(payload || null);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to load AI insights');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInsights();
  }, [projectId]);

  const handleRegenerate = async (mode: 'submittals' | 'estimates') => {
    setRegenerating(mode);
    setMessage(null);
    setError(null);
    try {
      const res = mode === 'submittals'
        ? await projectsApi.regenerateSubmittals(projectId)
        : await projectsApi.regenerateEstimates(projectId);
      const payload = res?.data ?? res;
      const created = payload?.items_created ?? 0;
      setMessage(
        mode === 'submittals'
          ? `AI regenerated submittals. ${created} item(s) created.`
          : `AI regenerated estimate items. ${created} item(s) created.`
      );
      await loadInsights();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to regenerate with AI');
    } finally {
      setRegenerating(null);
    }
  };

  if (loading) {
    return (
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <CircularProgress size={20} />
            <Typography variant="body2">Loading AI insights...</Typography>
          </Stack>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Alert severity="error">{error}</Alert>
        </CardContent>
      </Card>
    );
  }

  if (!insights) {
    return null;
  }

  const latest = insights.recent_log?.[0];

  return (
    <Card sx={{ mb: 3, borderRadius: 3, boxShadow: 2 }}>
      <CardContent sx={{ p: 3 }}>
        <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
          🤖 AI Insights
        </Typography>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: showSubmittalsStat ? '1fr 1fr' : '1fr' }, gap: 2 }}>
          {showSubmittalsStat ? (
            <StatCard label="Submittals Auto-Created" value={insights.summary.submittals_created || 0} color="success" />
          ) : null}
          <StatCard label="Estimate Items Auto-Created" value={insights.summary.estimates_created || 0} color="primary" />
        </Box>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2.5 }}>
          {showSubmittalsAction ? (
            <Button
              variant="contained"
              startIcon={<AutoAwesomeIcon />}
              onClick={() => handleRegenerate('submittals')}
              disabled={regenerating !== null}
              sx={{ backgroundColor: '#2e7d32', '&:hover': { backgroundColor: '#1b5e20' } }}
            >
              {regenerating === 'submittals' ? 'Regenerating...' : 'Regenerate Submittals with AI'}
            </Button>
          ) : null}
          <Button
            variant="contained"
            startIcon={<AutoAwesomeIcon />}
            onClick={() => handleRegenerate('estimates')}
            disabled={regenerating !== null}
          >
            {regenerating === 'estimates' ? 'Regenerating...' : 'Regenerate Estimates with AI'}
          </Button>
        </Stack>

        {message ? <Alert severity="success" sx={{ mt: 2 }}>{message}</Alert> : null}

        {latest ? (
          <Box sx={{ mt: 3 }}>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600 }}>
              Last AI Activity
            </Typography>
            <Typography variant="body2" sx={{ mt: 1 }}>
              {new Date(latest.created_at).toLocaleString()}
            </Typography>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
              {formatAction(latest.action_type)}
            </Typography>
            {latest.details ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                {latest.details}
              </Typography>
            ) : null}
          </Box>
        ) : null}

        <Link component={RouterLink} to="/activity-log" underline="hover" sx={{ display: 'inline-block', mt: 3 }}>
          View full activity log →
        </Link>
      </CardContent>
    </Card>
  );
};

export default AIInsightsCard;
