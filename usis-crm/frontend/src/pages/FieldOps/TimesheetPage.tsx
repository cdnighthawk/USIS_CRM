import React from 'react';
import { Autocomplete, Alert, Box, Button, Card, CardContent, Grid, MenuItem, Snackbar, Stack, TextField, Typography } from '@mui/material';
import SaveIcon from '@mui/icons-material/Save';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import { useNavigate } from 'react-router-dom';
import apiService from '../../services/api';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';
import { offlineSync } from '../../services/offlineSync';

const TRADE_OPTIONS = ['Drywall', 'Painting', 'Flooring', 'Ceilings', 'Trim', 'Framing', 'Acoustical'];

interface ProjectOption {
  id: number;
  project_name?: string;
  project_number?: string;
  client_name?: string;
}

const draftKey = (projectId: number | null, workDate: string) => `timesheet:${projectId ?? 'none'}:${workDate}`;

// Mobile-first + PWA ready

const TimesheetPage: React.FC = () => {
  const navigate = useNavigate();
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [selectedProject, setSelectedProject] = React.useState<ProjectOption | null>(null);
  const [workDate, setWorkDate] = React.useState(() => new Date().toISOString().slice(0, 10));
  const [trade, setTrade] = React.useState('Drywall');
  const [hours, setHours] = React.useState('8');
  const [notes, setNotes] = React.useState('');
  const [loadingProjects, setLoadingProjects] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    const loadProjects = async () => {
      setLoadingProjects(true);
      try {
        const response = await apiService.getProjects('active', { limit: 100 });
        const payload = (response as any)?.data ?? response;
        const data = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setProjects(data.map((project: any) => ({
          id: Number(project.id),
          project_name: project.project_name || project.projectName,
          project_number: project.project_number || project.projectNumber,
          client_name: project.client_name || project.clientName,
        })));
      } catch {
        setProjects([]);
      } finally {
        setLoadingProjects(false);
      }
    };

    void loadProjects();
  }, []);

  React.useEffect(() => {
    const key = draftKey(selectedProject?.id ?? null, workDate);
    void offlineSync.loadDraft<{ trade?: string; hours?: string; notes?: string; projectId?: number }>(key).then((draft) => {
      if (!draft) return;
      if (draft.trade) setTrade(draft.trade);
      if (typeof draft.hours === 'string') setHours(draft.hours);
      if (draft.notes) setNotes(draft.notes);
      if (draft.projectId) {
        const project = projects.find((item) => item.id === draft.projectId) || null;
        if (project) setSelectedProject(project);
      }
    });
  }, [projects, selectedProject?.id, workDate]);

  React.useEffect(() => {
    const key = draftKey(selectedProject?.id ?? null, workDate);
    void offlineSync.saveDraft(key, {
      projectId: selectedProject?.id ?? null,
      workDate,
      trade,
      hours,
      notes,
    });
  }, [hours, notes, selectedProject?.id, trade, workDate]);

  const submitEntry = async () => {
    if (!selectedProject) {
      setMessage('Select a project first.');
      return;
    }

    setSaving(true);
    try {
      await offlineSync.queueTimesheetEntry({
        project_id: selectedProject.id,
        work_date: workDate,
        trade,
        hours: Number(hours || 0),
        notes,
      });
      setMessage(navigator.onLine ? 'Timesheet saved and queued for sync.' : 'Offline timesheet saved locally.');
      await offlineSync.syncQueuedActions();
      await offlineSync.clearDraft(draftKey(selectedProject.id, workDate));
      setNotes('');
    } catch (err: any) {
      setMessage(err?.message || 'Unable to save timesheet.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Stack spacing={2.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} flexWrap="wrap">
          <Box>
            <Typography variant="h4" fontWeight={900}>Field Timesheet</Typography>
            <Typography variant="body2" color="text.secondary">Offline-capable daily hours entry for field crews.</Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <OfflineStatusIndicator compact />
            <Button variant="outlined" onClick={() => void offlineSync.syncQueuedActions()} startIcon={<CloudSyncIcon />}>
              Sync Queue
            </Button>
            <Button variant="contained" onClick={() => void submitEntry()} startIcon={<SaveIcon />} disabled={saving || !selectedProject}>
              {saving ? 'Saving…' : 'Save Entry'}
            </Button>
          </Stack>
        </Stack>

        <Grid container spacing={2}>
          <Grid item xs={12} md={8}>
            <Card sx={{ borderRadius: 3 }}>
              <CardContent>
                <Stack spacing={2}>
                  <Autocomplete
                    options={projects}
                    loading={loadingProjects}
                    getOptionLabel={(option) => `${option.project_number || option.id} • ${option.project_name || 'Project'}${option.client_name ? ` • ${option.client_name}` : ''}`}
                    value={selectedProject}
                    onChange={(_, next) => setSelectedProject(next)}
                    renderInput={(params) => <TextField {...params} label="Project" placeholder="Select active project" />}
                  />

                  <Grid container spacing={2}>
                    <Grid item xs={12} sm={4}>
                      <TextField label="Work Date" type="date" value={workDate} onChange={(e) => setWorkDate(e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField select label="Trade" value={trade} onChange={(e) => setTrade(e.target.value)} fullWidth>
                        {TRADE_OPTIONS.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
                      </TextField>
                    </Grid>
                    <Grid item xs={12} sm={4}>
                      <TextField label="Hours" type="number" value={hours} onChange={(e) => setHours(e.target.value)} fullWidth inputProps={{ min: 0, step: 0.25 }} />
                    </Grid>
                  </Grid>

                  <TextField
                    label="Notes"
                    multiline
                    minRows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Crew scope, location, materials, or issues to capture for the day."
                    fullWidth
                  />

                  <Alert severity={navigator.onLine ? 'success' : 'warning'}>
                    {navigator.onLine ? 'Online now — entries will sync automatically.' : 'Offline now — entries are stored locally and synced later.'}
                  </Alert>
                </Stack>
              </CardContent>
            </Card>
          </Grid>

          <Grid item xs={12} md={4}>
            <Stack spacing={2}>
              <Card sx={{ borderRadius: 3 }}>
                <CardContent>
                  <Typography variant="subtitle2" color="text.secondary">Quick links</Typography>
                  <Stack spacing={1.25} sx={{ mt: 1.5 }}>
                    <Button variant="outlined" fullWidth onClick={() => navigate('/field')}>
                      Field Dashboard
                    </Button>
                    <Button variant="outlined" fullWidth onClick={() => navigate('/reports')}>
                      Reports
                    </Button>
                    <Button variant="outlined" fullWidth onClick={() => navigate('/leads')}>
                      Leads & Bids
                    </Button>
                    <Button variant="outlined" fullWidth onClick={() => navigate(selectedProject ? `/project/${selectedProject.id}?tab=5` : '/field')}>
                      Punch List
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
              <Card sx={{ borderRadius: 3 }}>
                <CardContent>
                  <Typography variant="subtitle2" color="text.secondary">Mobile-first + PWA ready</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    Drafts auto-save locally in IndexedDB and are restored when you reopen this page.
                  </Typography>
                </CardContent>
              </Card>
            </Stack>
          </Grid>
        </Grid>
      </Stack>

      <Snackbar open={Boolean(message)} autoHideDuration={3500} onClose={() => setMessage(null)} message={message || ''} />
    </Box>
  );
};

export default TimesheetPage;
