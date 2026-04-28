import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import apiService, { onboardingApi, rfpsApi } from '../../services/api';
import { ReportContextSelection, ReportTypeId } from '../../types/reports';

interface ProjectOption {
  id: number;
  name?: string;
  project_name?: string;
  title?: string;
  project_number?: string;
}

interface DrawingOption {
  id: number;
  sheet_number?: string;
  title?: string;
}

interface RfpOption {
  id: number;
  title?: string;
  status?: string;
  project_id?: number;
}

interface OnboardingOption {
  id: number;
  status?: string;
  contact_name?: string;
  employee_name?: string;
}

interface ReportContextPickerProps {
  open: boolean;
  reportType: ReportTypeId | string;
  onClose: () => void;
  onConfirm: (selection: ReportContextSelection) => void;
}

const getProjectDisplayName = (project: ProjectOption): string => {
  const number = project.project_number?.trim();
  const name = (project.name || project.project_name || project.title || '').trim();
  if (number && name) return `${number} — ${name}`;
  if (number) return number;
  if (name) return name;
  return `Project #${project.id}`;
};

const ReportContextPicker: React.FC<ReportContextPickerProps> = ({ open, reportType, onClose, onConfirm }) => {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [rfps, setRfps] = useState<RfpOption[]>([]);
  const [drawings, setDrawings] = useState<DrawingOption[]>([]);
  const [onboardings, setOnboardings] = useState<OnboardingOption[]>([]);

  const [projectId, setProjectId] = useState<number | ''>('');
  const [rfpId, setRfpId] = useState<number | ''>('');
  const [drawingId, setDrawingId] = useState<number | ''>('');
  const [onboardingId, setOnboardingId] = useState<number | ''>('');
  const [status, setStatus] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    if (!open) return;
    const loadContextData = async () => {
      setLoading(true);
      setError(null);
      try {
        const [projectsRes, rfpsRes, onboardingsRes] = await Promise.all([
          apiService.get('/projects'),
          rfpsApi.list(),
          onboardingApi.list(),
        ]);

        const projectList = Array.isArray(projectsRes)
          ? projectsRes
          : Array.isArray(projectsRes?.data)
          ? projectsRes.data
          : Array.isArray(projectsRes?.projects)
          ? projectsRes.projects
          : [];
        const rfpList = Array.isArray(rfpsRes?.data)
          ? rfpsRes.data
          : Array.isArray(rfpsRes)
          ? rfpsRes
          : [];
        const onboardingList = Array.isArray(onboardingsRes?.data)
          ? onboardingsRes.data
          : Array.isArray(onboardingsRes)
          ? onboardingsRes
          : [];

        setProjects(projectList);
        setRfps(rfpList);
        setOnboardings(onboardingList);
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || 'Failed to load report context options.');
      } finally {
        setLoading(false);
      }
    };

    void loadContextData();
  }, [open]);

  useEffect(() => {
    if (!open || !projectId) {
      setDrawings([]);
      setDrawingId('');
      return;
    }

    const loadDrawings = async () => {
      try {
        const res = await apiService.get(`/projects/${projectId}/drawings`);
        const drawingList = Array.isArray(res?.data)
          ? res.data
          : Array.isArray(res)
          ? res
          : [];
        setDrawings(drawingList);
      } catch {
        setDrawings([]);
      }
    };

    void loadDrawings();
  }, [open, projectId]);

  const filteredRfps = useMemo(
    () => (projectId ? rfps.filter((item) => Number(item.project_id) === Number(projectId)) : rfps),
    [rfps, projectId]
  );

  const isSelectionValid = useMemo(() => {
    if (reportType === 'bid_comparison') return Boolean(rfpId);
    if (reportType === 'takeoff_summary') return Boolean(projectId || drawingId);
    if (reportType === 'project_status') return Boolean(projectId);
    if (reportType === 'job_cost_variance') return Boolean(projectId);
    if (reportType === 'onboarding_summary') return true;
    return Boolean(projectId || rfpId || onboardingId || drawingId);
  }, [reportType, rfpId, projectId, drawingId, onboardingId]);

  const submit = () => {
    if (!isSelectionValid) return;

    if (reportType === 'bid_comparison') {
      onConfirm({ referenceId: Number(rfpId), parameters: { rfp_id: Number(rfpId) } });
      return;
    }

    if (reportType === 'takeoff_summary') {
      onConfirm({
        referenceId: Number(drawingId || projectId),
        parameters: {
          project_id: projectId ? Number(projectId) : undefined,
          drawing_id: drawingId ? Number(drawingId) : undefined,
        },
      });
      return;
    }

    if (reportType === 'project_status' || reportType === 'job_cost_variance') {
      onConfirm({ referenceId: Number(projectId), parameters: { project_id: Number(projectId) } });
      return;
    }

    if (reportType === 'onboarding_summary') {
      onConfirm({
        referenceId: onboardingId ? Number(onboardingId) : 0,
        parameters: {
          onboarding_id: onboardingId ? Number(onboardingId) : undefined,
          status: status || undefined,
          start_date: startDate || undefined,
          end_date: endDate || undefined,
        },
      });
      return;
    }

    onConfirm({ referenceId: Number(projectId || 0), parameters: { project_id: projectId ? Number(projectId) : undefined } });
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Select Report Context</DialogTitle>
      <DialogContent dividers>
        {loading ? (
          <Box py={5} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Choose the data context for {reportType} before generating the PDF.
            </Typography>

            {error && <Alert severity="error">{error}</Alert>}

            {(reportType === 'takeoff_summary' || reportType === 'project_status' || reportType === 'job_cost_variance') && (
              <FormControl fullWidth size="small">
                <InputLabel>Project</InputLabel>
                <Select value={projectId} label="Project" onChange={(e) => setProjectId(e.target.value as number | '')}>
                  <MenuItem value="">— Select Project —</MenuItem>
                  {projects.map((project) => (
                    <MenuItem key={project.id} value={project.id}>
                      {getProjectDisplayName(project)}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            {reportType === 'bid_comparison' && (
              <>
                <FormControl fullWidth size="small">
                  <InputLabel>Filter by Project (Optional)</InputLabel>
                  <Select value={projectId} label="Filter by Project (Optional)" onChange={(e) => setProjectId(e.target.value as number | '')}>
                    <MenuItem value="">All Projects</MenuItem>
                    {projects.map((project) => (
                      <MenuItem key={project.id} value={project.id}>
                        {getProjectDisplayName(project)}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>

                <FormControl fullWidth size="small">
                  <InputLabel>RFP</InputLabel>
                  <Select value={rfpId} label="RFP" onChange={(e) => setRfpId(e.target.value as number | '')}>
                    <MenuItem value="">— Select RFP —</MenuItem>
                    {filteredRfps.map((rfp) => (
                      <MenuItem key={rfp.id} value={rfp.id}>
                        #{rfp.id} — {rfp.title || 'Untitled RFP'}{rfp.status ? ` (${rfp.status})` : ''}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </>
            )}

            {reportType === 'takeoff_summary' && (
              <FormControl fullWidth size="small" disabled={!projectId}>
                <InputLabel>Drawing (Optional)</InputLabel>
                <Select value={drawingId} label="Drawing (Optional)" onChange={(e) => setDrawingId(e.target.value as number | '')}>
                  <MenuItem value="">All Drawings in Project</MenuItem>
                  {drawings.map((drawing) => (
                    <MenuItem key={drawing.id} value={drawing.id}>
                      {(drawing.sheet_number || `Drawing #${drawing.id}`)}{drawing.title ? ` — ${drawing.title}` : ''}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}

            {reportType === 'onboarding_summary' && (
              <Stack spacing={2}>
                <Box>
                  <FormControl fullWidth size="small">
                    <InputLabel>Onboarding Record (Optional)</InputLabel>
                    <Select value={onboardingId} label="Onboarding Record (Optional)" onChange={(e) => setOnboardingId(e.target.value as number | '')}>
                      <MenuItem value="">All Onboardings</MenuItem>
                      {onboardings.map((item) => (
                        <MenuItem key={item.id} value={item.id}>
                          #{item.id} — {item.employee_name || item.contact_name || 'Employee'}{item.status ? ` (${item.status})` : ''}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>

                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
                  <TextField fullWidth size="small" label="Status" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="completed" />
                  <TextField fullWidth size="small" label="Start Date" type="date" InputLabelProps={{ shrink: true }} value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                  <TextField fullWidth size="small" label="End Date" type="date" InputLabelProps={{ shrink: true }} value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </Stack>
              </Stack>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          onClick={submit}
          disabled={loading || !isSelectionValid}
        >
          Generate PDF
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default ReportContextPicker;

