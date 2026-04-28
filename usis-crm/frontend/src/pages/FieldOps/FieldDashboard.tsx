import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Card, CardContent, Chip, Grid, List, ListItem, ListItemText, MenuItem, Stack, TextField, Typography } from '@mui/material';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import AssignmentRoundedIcon from '@mui/icons-material/AssignmentRounded';
import TrendingUpRoundedIcon from '@mui/icons-material/TrendingUpRounded';
import ReceiptLongRoundedIcon from '@mui/icons-material/ReceiptLongRounded';
import CloudSyncRoundedIcon from '@mui/icons-material/CloudSyncRounded';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';
import apiService, { changeOrdersApi, leadsApi, qualityApi } from '../../services/api';
import { useOfflineSync } from '../../services/offlineSync';
import type { PunchItem } from '../../types/punchList';

interface ProjectOption {
  id: number;
  project_name?: string;
  project_number?: string;
  client_name?: string;
}

const FieldDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { queuedCount, syncNow } = useOfflineSync();
  const [projects, setProjects] = React.useState<ProjectOption[]>([]);
  const [projectId, setProjectId] = React.useState<number | null>(() => {
    const stored = localStorage.getItem('field-dashboard-project-id');
    return stored ? Number(stored) || null : null;
  });
  const [punchItems, setPunchItems] = React.useState<PunchItem[]>([]);
  const [leadsCount, setLeadsCount] = React.useState(0);
  const [changeOrdersCount, setChangeOrdersCount] = React.useState(0);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    const loadProjects = async () => {
      try {
        const response = await apiService.getProjects('active', { limit: 150 });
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
      }
    };
    void loadProjects();
  }, []);

  React.useEffect(() => {
    localStorage.setItem('field-dashboard-project-id', String(projectId || ''));
  }, [projectId]);

  React.useEffect(() => {
    const load = async () => {
      if (!projectId) return;
      setLoading(true);
      try {
        const [punchResponse, leadsResponse, changeOrdersResponse] = await Promise.all([
          qualityApi.listProjectPunchItems(projectId, { status: 'OPEN' }),
          leadsApi.list({ limit: 25, search: '', q: '' }),
          changeOrdersApi.listByProject(projectId),
        ]);

        const punchPayload = (punchResponse as any)?.data ?? punchResponse;
        const punchData = punchPayload?.data || punchPayload;
        setPunchItems(Array.isArray(punchData?.items) ? punchData.items : Array.isArray(punchData) ? punchData : []);

        const leadsPayload = (leadsResponse as any)?.data ?? leadsResponse;
        const leadsData = Array.isArray(leadsPayload?.data) ? leadsPayload.data : Array.isArray(leadsPayload) ? leadsPayload : [];
        setLeadsCount(leadsData.filter((lead: any) => Number(lead.projectId || lead.project_id || lead.projectID || lead.project_id) === projectId).length || leadsData.length);

        const coPayload = (changeOrdersResponse as any)?.data ?? changeOrdersResponse;
        const coData = coPayload?.data || coPayload;
        setChangeOrdersCount(Array.isArray(coData) ? coData.length : Array.isArray(coData?.items) ? coData.items.length : 0);
      } catch {
        setPunchItems([]);
        setLeadsCount(0);
        setChangeOrdersCount(0);
      } finally {
        setLoading(false);
      }
    };

    void load();
  }, [projectId]);

  const selectedProject = projects.find((project) => project.id === projectId) || null;

  const summaryCards = [
    { label: 'Open punch items', value: String(punchItems.length), icon: <TaskAltRoundedIcon />, color: '#7c3aed' },
    { label: 'Leads', value: String(leadsCount), icon: <TrendingUpRoundedIcon />, color: '#0ea5e9' },
    { label: 'Change orders', value: String(changeOrdersCount), icon: <ReceiptLongRoundedIcon />, color: '#f59e0b' },
    { label: 'Queued offline', value: String(queuedCount), icon: <CloudSyncRoundedIcon />, color: '#10b981' },
  ];

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Stack spacing={2.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} flexWrap="wrap">
          <Box>
            <Typography variant="h4" fontWeight={900}>Field Ops</Typography>
            <Typography variant="body2" color="text.secondary">Mobile-first work hub for crews in the field.</Typography>
          </Box>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <OfflineStatusIndicator compact />
            <Button variant="outlined" startIcon={<CloudSyncRoundedIcon />} onClick={() => void syncNow()}>
              Sync Now
            </Button>
            <Button variant="contained" startIcon={<AssignmentRoundedIcon />} onClick={() => navigate('/field/timesheet')}>
              Timesheet
            </Button>
          </Stack>
        </Stack>

        <Card sx={{ borderRadius: 3 }}>
          <CardContent>
            <Stack spacing={2}>
              <TextField
                select
                SelectProps={{ native: false }}
                label="Project"
                value={projectId || ''}
                onChange={(e) => setProjectId(Number(e.target.value) || null)}
                helperText="Select the active job for punch list, leads, and change order access."
              >
                <MenuItem value="">Select a project</MenuItem>
                {projects.map((project) => (
                  <MenuItem key={project.id} value={project.id}>
                    {project.project_number || project.id} • {project.project_name || 'Project'}{project.client_name ? ` • ${project.client_name}` : ''}
                  </MenuItem>
                ))}
              </TextField>
              {selectedProject ? (
                <Chip
                  label={`${selectedProject.project_number || selectedProject.id} • ${selectedProject.project_name || 'Project'}`}
                  color="primary"
                  variant="outlined"
                  sx={{ width: 'fit-content' }}
                />
              ) : null}
            </Stack>
          </CardContent>
        </Card>

        <Grid container spacing={2}>
          {summaryCards.map((card) => (
            <Grid item xs={12} sm={6} lg={3} key={card.label}>
              <Card sx={{ borderRadius: 3, height: '100%' }}>
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Box>
                      <Typography variant="body2" color="text.secondary">{card.label}</Typography>
                      <Typography variant="h4" fontWeight={900} sx={{ mt: 0.5 }}>{card.value}</Typography>
                    </Box>
                    <Box sx={{ color: card.color }}>{card.icon}</Box>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>

        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Card sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent>
                <Typography variant="h6" fontWeight={800}>Quick actions</Typography>
                <Stack spacing={1.25} sx={{ mt: 2 }}>
                  <Button variant="outlined" fullWidth onClick={() => navigate('/field/timesheet')}>Open Timesheet</Button>
                  <Button variant="outlined" fullWidth onClick={() => navigate('/reports')}>View Reports</Button>
                  <Button variant="outlined" fullWidth onClick={() => navigate('/leads')}>Assigned Leads</Button>
                  <Button variant="outlined" fullWidth onClick={() => navigate(projectId ? `/projects/${projectId}/change-orders` : '/field')}>Change Orders</Button>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} md={6}>
            <Card sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent>
                <Typography variant="h6" fontWeight={800}>Open punch items</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                  {loading ? 'Loading assigned work…' : `${punchItems.length} item(s) waiting on the selected project.`}
                </Typography>
                <List dense sx={{ mt: 1.5 }}>
                  {punchItems.slice(0, 4).map((item) => (
                    <ListItem key={item.id} sx={{ px: 0 }}>
                      <ListItemText
                        primary={item.description || item.title || item.punch_number}
                        secondary={`${item.severity || 'minor'} • ${item.trade_type || item.trade_name || 'General'}`}
                      />
                    </ListItem>
                  ))}
                </List>
                {!punchItems.length ? (
                  <Typography variant="body2" color="text.secondary">No open punch items for this project.</Typography>
                ) : null}
              </CardContent>
            </Card>
          </Grid>
        </Grid>
      </Stack>
    </Box>
  );
};

export default FieldDashboard;
