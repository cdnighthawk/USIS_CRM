import React from 'react';
import { useParams } from 'react-router-dom';
import { Alert, Box, Button, Card, CardContent, Chip, Grid, Stack, TextField, Typography } from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DownloadIcon from '@mui/icons-material/Download';
import AddIcon from '@mui/icons-material/Add';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';
import { scheduleApi } from '../../services/api';
import { useOfflineSync } from '../../services/offlineSync';
import type { ProjectSchedule, ScheduleTask } from '../../types/schedule';

const draftKey = (projectId: number) => `project-schedule:${projectId}:draft`;

interface ProjectScheduleViewProps {
  projectId?: number;
}

const ProjectScheduleView: React.FC<ProjectScheduleViewProps> = ({ projectId: projectIdProp }) => {
  const { projectId: projectIdParam } = useParams<{ projectId: string }>();
  const projectId = Number(projectIdProp || projectIdParam || 0);
  const { online, queuedCount, syncNow } = useOfflineSync();
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [schedule, setSchedule] = React.useState<ProjectSchedule | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [summary, setSummary] = React.useState('');
  const [taskTitle, setTaskTitle] = React.useState('');
  const [taskDescription, setTaskDescription] = React.useState('');
  const [taskDuration, setTaskDuration] = React.useState('1');

  React.useEffect(() => {
    const load = async () => {
      if (!projectId) return;
      setLoading(true);
      setError(null);
      try {
        const response = await scheduleApi.getProjectSchedule(projectId);
        const payload = (response as any)?.data ?? response;
        const data = payload?.data || payload;
        setSchedule(data || null);
        setSummary(data?.summary || '');
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || 'Unable to load schedule.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [projectId]);

  React.useEffect(() => {
    const key = draftKey(projectId);
    const saved = localStorage.getItem(key);
    if (!saved) return;
    try {
      const parsed = JSON.parse(saved);
      setTaskTitle(parsed.taskTitle || '');
      setTaskDescription(parsed.taskDescription || '');
      setTaskDuration(String(parsed.taskDuration || '1'));
    } catch {
      localStorage.removeItem(key);
    }
  }, [projectId]);

  React.useEffect(() => {
    localStorage.setItem(draftKey(projectId), JSON.stringify({ taskTitle, taskDescription, taskDuration }));
  }, [projectId, taskDescription, taskDuration, taskTitle]);

  const reload = async () => {
    const response = await scheduleApi.getProjectSchedule(projectId);
    const payload = (response as any)?.data ?? response;
    setSchedule(payload?.data || null);
    setSummary(payload?.data?.summary || '');
  };

  const generateFromAi = async () => {
    if (!projectId) return;
    try {
      setSaving(true);
      setError(null);
      if (!online) {
        setError('Offline right now. Connect to generate a schedule from AI reviews.');
        return;
      }
      const response = await scheduleApi.generateFromAi(projectId);
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload;
      setSchedule(data || null);
      setSummary(data?.summary || '');
      await syncNow();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to generate schedule.');
    } finally {
      setSaving(false);
    }
  };

  const addTask = async () => {
    if (!projectId || !taskTitle.trim()) return;
    try {
      setSaving(true);
      setError(null);
      const response = await scheduleApi.createTask(projectId, {
        title: taskTitle.trim(),
        description: taskDescription.trim(),
        duration_days: Number(taskDuration || 1),
        source_type: 'manual',
        task_meta: { mobile_first: true },
      });
      const payload = (response as any)?.data ?? response;
      const created = payload?.data || payload;
      setSchedule((prev) => {
        if (!prev) return prev;
        return { ...prev, tasks: [...(prev.tasks || []), created] };
      });
      setTaskTitle('');
      setTaskDescription('');
      setTaskDuration('1');
      await reload();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to add task.');
    } finally {
      setSaving(false);
    }
  };

  const exportJson = async () => {
    if (!projectId) return;
    try {
      const response = await scheduleApi.exportJson(projectId);
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload;
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `project-${projectId}-schedule.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to export schedule.');
    }
  };

  const tasks = (schedule?.tasks || []).slice().sort((a, b) => (a.sequence_order || 0) - (b.sequence_order || 0));
  const delayDays = schedule?.delay_days || 0;

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Stack spacing={2.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" flexWrap="wrap" spacing={2}>
          <Box>
            <Typography variant="h4" fontWeight={900}>Project Schedule</Typography>
            <Typography variant="body2" color="text.secondary">AI-generated finish-trade sequences with field-friendly cards.</Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <OfflineStatusIndicator compact />
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={() => void exportJson()}>
              Export JSON
            </Button>
            <Button variant="contained" startIcon={<AutoAwesomeIcon />} onClick={() => void generateFromAi()} disabled={saving}>
              {saving ? 'Generating…' : 'Generate Schedule from AI Reviews'}
            </Button>
          </Stack>
        </Stack>

        {error ? <Alert severity="error">{error}</Alert> : null}

        <Grid container spacing={2}>
          <Grid item xs={12} md={8}>
            <Card sx={{ borderRadius: 3, mb: 2 }}>
              <CardContent>
                <Stack spacing={1.5}>
                  <Stack direction="row" spacing={1} flexWrap="wrap">
                    <Chip label={`Tasks: ${tasks.length}`} color="primary" />
                    <Chip label={`Delay risk: ${delayDays} day(s)`} color={delayDays > 0 ? 'warning' : 'success'} />
                    <Chip label={`Queued offline: ${queuedCount}`} variant="outlined" />
                  </Stack>
                  <TextField
                    label="Schedule Summary"
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    multiline
                    minRows={3}
                    helperText="Summary is generated from saved AI reviews, punch items, and change orders."
                    fullWidth
                  />
                </Stack>
              </CardContent>
            </Card>

            <Stack spacing={1.5}>
              {loading ? (
                <Alert severity="info">Loading schedule…</Alert>
              ) : tasks.length === 0 ? (
                <Alert severity="info">No schedule exists yet. Generate one from AI reviews.</Alert>
              ) : tasks.map((task) => (
                <Card key={task.id || `${task.sequence_order}-${task.title}`} variant="outlined" sx={{ borderRadius: 3 }}>
                  <CardContent>
                    <Stack spacing={1}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" spacing={1}>
                        <Box>
                          <Typography variant="subtitle1" fontWeight={800}>{task.sequence_order}. {task.title}</Typography>
                          <Typography variant="body2" color="text.secondary">{task.description || 'No description provided.'}</Typography>
                        </Box>
                        <Stack direction="row" spacing={1} flexWrap="wrap">
                          <Chip size="small" label={`${task.duration_days || 1} day(s)`} />
                          <Chip size="small" label={task.trade_type || 'General'} variant="outlined" />
                          <Chip size="small" label={task.status || 'planned'} color={task.status === 'done' ? 'success' : task.status === 'blocked' ? 'error' : 'default'} />
                        </Stack>
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        Start offset: {task.start_offset_days || 0} days • Source: {task.source_type || 'ai'}
                        {task.punch_item_id ? ` • Punch #${task.punch_item_id}` : ''}
                        {task.change_order_id ? ` • CO #${task.change_order_id}` : ''}
                      </Typography>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          </Grid>

          <Grid item xs={12} md={4}>
            <Stack spacing={2}>
              <Card sx={{ borderRadius: 3 }}>
                <CardContent>
                  <Typography variant="h6" fontWeight={800}>Add task</Typography>
                  <Stack spacing={1.5} sx={{ mt: 1.5 }}>
                    <TextField label="Task title" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} fullWidth />
                    <TextField label="Task description" value={taskDescription} onChange={(e) => setTaskDescription(e.target.value)} multiline minRows={3} fullWidth />
                    <TextField label="Duration (days)" type="number" value={taskDuration} onChange={(e) => setTaskDuration(e.target.value)} fullWidth inputProps={{ min: 1, step: 1 }} />
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => void addTask()} disabled={saving || !taskTitle.trim()}>
                      Save Task
                    </Button>
                  </Stack>
                </CardContent>
              </Card>

              <Card sx={{ borderRadius: 3 }}>
                <CardContent>
                  <Typography variant="subtitle2" color="text.secondary">Mobile-first + offline-ready</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    The page uses cached shell assets and local draft storage for quick field updates. Reuse the schedule cards while onsite and regenerate when back online.
                  </Typography>
                </CardContent>
              </Card>
            </Stack>
          </Grid>
        </Grid>
      </Stack>
    </Box>
  );
};

export default ProjectScheduleView;
