import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import apiService, { aiTemplatesApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';

type AITemplate = {
  id: number;
  name: string;
  description?: string;
  system_prompt: string;
  user_prompt_template: string;
  task_type: string;
  is_default: boolean;
  version: number;
  project_id?: number | null;
};

type Project = {
  id: number;
  project_name?: string;
  project_number?: string;
};

const TASK_TYPES = [
  'bid_item_extraction',
  'revision_comparison',
  'general_query',
  'submittal_generation',
];

const AITemplatesPage: React.FC = () => {
  const { user } = useAuth();
  const canEdit =
    user?.role === 'admin' ||
    user?.role === 'ai_template_editor' ||
    Boolean((user as any)?.permissions?.ai_template_editor);

  const [templates, setTemplates] = useState<AITemplate[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<number | null>(null);
  const [form, setForm] = useState<any>({
    name: '',
    description: '',
    system_prompt: '',
    user_prompt_template: '',
    task_type: 'bid_item_extraction',
    is_default: false,
    project_id: '',
  });
  const [testProjectId, setTestProjectId] = useState<number | ''>('');
  const [testFocusAreas, setTestFocusAreas] = useState('finishes,toilet_accessories,bathroom_accessories');
  const [testOutput, setTestOutput] = useState<any>(null);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');
  const [loading, setLoading] = useState(false);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  const loadTemplates = async () => {
    try {
      setError('');
      const res = await aiTemplatesApi.list();
      const data = res?.data?.data || res?.data || [];
      setTemplates(Array.isArray(data) ? data : []);
      if (!selectedTemplateId && Array.isArray(data) && data.length > 0) {
        setSelectedTemplateId(data[0].id);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load templates');
    }
  };

  const loadProjects = async () => {
    try {
      const res = await apiService.get('/projects');
      const rows = res?.data?.data || res?.data || [];
      setProjects(Array.isArray(rows) ? rows : []);
    } catch {
      // non-blocking
    }
  };

  useEffect(() => {
    loadTemplates();
    loadProjects();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedTemplate) return;
    setForm({
      name: selectedTemplate.name,
      description: selectedTemplate.description || '',
      system_prompt: selectedTemplate.system_prompt,
      user_prompt_template: selectedTemplate.user_prompt_template,
      task_type: selectedTemplate.task_type,
      is_default: selectedTemplate.is_default,
      project_id: selectedTemplate.project_id || '',
    });
  }, [selectedTemplate]);

  const onCreateNew = () => {
    setSelectedTemplateId(null);
    setForm({
      name: 'Pre-Bid Finishes & Bathroom Accessories',
      description: 'Extract bid-ready finishes/toilet accessory line items.',
      system_prompt:
        'You are a senior preconstruction estimator. Extract clear bid items with columns for Item, Description, Manufacturer, Model, Qty, Spec Section, Revision, and Notes.',
      user_prompt_template:
        'Project {{project_name}} ({{project_id}}). Focus areas: {{focus_areas}}. Return bid items for Division 09/10 and bathroom accessories with columns: Item, Description, Manufacturer, Model, Qty, Spec Section, Revision, Notes.',
      task_type: 'bid_item_extraction',
      is_default: true,
      project_id: '',
    });
  };

  const onSave = async () => {
    if (!canEdit) return;
    try {
      setLoading(true);
      setError('');
      setSuccess('');
      const payload = {
        ...form,
        project_id: form.project_id === '' ? null : Number(form.project_id),
      };

      if (selectedTemplateId) {
        await aiTemplatesApi.update(selectedTemplateId, payload);
        setSuccess('Template updated');
      } else {
        await aiTemplatesApi.create(payload);
        setSuccess('Template created');
      }
      await loadTemplates();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to save template');
    } finally {
      setLoading(false);
    }
  };

  const onDelete = async () => {
    if (!canEdit || !selectedTemplateId) return;
    if (!window.confirm('Delete this template? This cannot be undone.')) return;

    try {
      setLoading(true);
      setError('');
      setSuccess('');
      await aiTemplatesApi.delete(selectedTemplateId);
      setSuccess('Template deleted');
      setSelectedTemplateId(null);
      await loadTemplates();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to delete template');
    } finally {
      setLoading(false);
    }
  };

  const onTest = async () => {
    const templateId = selectedTemplateId || templates.find((t) => t.name === form.name)?.id;
    if (!templateId || !testProjectId) {
      setError('Select a template and a project for testing');
      return;
    }

    try {
      setLoading(true);
      setError('');
      setSuccess('');
      const focus_areas = testFocusAreas
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean);

      const res = await aiTemplatesApi.useTemplate({
        project_id: Number(testProjectId),
        template_id: Number(templateId),
        variables: { focus_areas },
      });
      setTestOutput(res?.data || null);
      setSuccess('Template test completed');
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Template test failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
        <Typography variant="h5" fontWeight={700}>
          AI Prompt Templates
        </Typography>
        {canEdit ? (
          <Button variant="outlined" onClick={onCreateNew}>
            New Template
          </Button>
        ) : null}
      </Stack>

      {!canEdit ? <Alert severity="info" sx={{ mb: 2 }}>Read-only mode. Admin or AI Template Editor role required to edit.</Alert> : null}
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {success ? <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert> : null}

      <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
        <Box sx={{ flex: '1 1 340px', minWidth: 320 }}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" fontWeight={600} mb={1}>
              Templates
            </Typography>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Type</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {templates.map((t) => (
                  <TableRow
                    key={t.id}
                    hover
                    selected={selectedTemplateId === t.id}
                    onClick={() => setSelectedTemplateId(t.id)}
                    sx={{ cursor: 'pointer' }}
                  >
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <span>{t.name}</span>
                        {t.is_default ? <Chip size="small" label="Default" color="success" /> : null}
                      </Stack>
                    </TableCell>
                    <TableCell>{t.task_type}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </Box>

        <Box sx={{ flex: '2 1 620px', minWidth: 420 }}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" fontWeight={600} mb={1}>
              Template Editor
            </Typography>
            <Stack spacing={2}>
              <TextField
                label="Name"
                value={form.name}
                onChange={(e) => setForm((f: any) => ({ ...f, name: e.target.value }))}
                disabled={!canEdit}
                fullWidth
              />
              <TextField
                label="Description"
                value={form.description}
                onChange={(e) => setForm((f: any) => ({ ...f, description: e.target.value }))}
                disabled={!canEdit}
                fullWidth
              />
              <FormControl fullWidth>
                <InputLabel>Task Type</InputLabel>
                <Select
                  label="Task Type"
                  value={form.task_type}
                  onChange={(e) => setForm((f: any) => ({ ...f, task_type: e.target.value }))}
                  disabled={!canEdit}
                >
                  {TASK_TYPES.map((type) => (
                    <MenuItem key={type} value={type}>{type}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Project Scope (optional)</InputLabel>
                <Select
                  label="Project Scope (optional)"
                  value={form.project_id}
                  onChange={(e) => setForm((f: any) => ({ ...f, project_id: e.target.value }))}
                  disabled={!canEdit}
                >
                  <MenuItem value="">Global</MenuItem>
                  {projects.map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.project_number ? `${p.project_number} - ` : ''}{p.project_name || `Project ${p.id}`}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Stack direction="row" spacing={1} alignItems="center">
                <Switch
                  checked={Boolean(form.is_default)}
                  onChange={(e) => setForm((f: any) => ({ ...f, is_default: e.target.checked }))}
                  disabled={!canEdit}
                />
                <Typography>Set as default for this task type</Typography>
              </Stack>
              <TextField
                label="System Prompt"
                value={form.system_prompt}
                onChange={(e) => setForm((f: any) => ({ ...f, system_prompt: e.target.value }))}
                disabled={!canEdit}
                multiline
                minRows={5}
                fullWidth
              />
              <TextField
                label="User Prompt Template (Jinja2)"
                value={form.user_prompt_template}
                onChange={(e) => setForm((f: any) => ({ ...f, user_prompt_template: e.target.value }))}
                disabled={!canEdit}
                multiline
                minRows={6}
                fullWidth
              />
              {canEdit ? (
                <Stack direction="row" spacing={1}>
                  <Button variant="contained" onClick={onSave} disabled={loading}>
                    Save Template
                  </Button>
                  {selectedTemplateId ? (
                    <Button variant="outlined" color="error" onClick={onDelete} disabled={loading}>
                      Delete
                    </Button>
                  ) : null}
                </Stack>
              ) : null}
            </Stack>

            <Divider sx={{ my: 3 }} />

            <Typography variant="subtitle1" fontWeight={600} mb={1}>
              Test Template Workflow
            </Typography>
            <Stack spacing={2}>
              <FormControl fullWidth>
                <InputLabel>Project</InputLabel>
                <Select
                  label="Project"
                  value={testProjectId}
                  onChange={(e) => setTestProjectId(e.target.value as any)}
                >
                  {projects.map((p) => (
                    <MenuItem key={p.id} value={p.id}>
                      {p.project_number ? `${p.project_number} - ` : ''}{p.project_name || `Project ${p.id}`}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <TextField
                label="Focus Areas (comma separated)"
                value={testFocusAreas}
                onChange={(e) => setTestFocusAreas(e.target.value)}
                fullWidth
              />
              <Button variant="outlined" onClick={onTest} disabled={loading || !selectedTemplateId}>
                Test with Grok
              </Button>
            </Stack>

            {testOutput ? (
              <Box mt={3}>
                <Typography variant="subtitle2" mb={1}>Markdown Output</Typography>
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                  {testOutput?.markdown_table || 'No markdown output'}
                </Paper>
                <Typography variant="subtitle2" mt={2} mb={1}>Structured JSON</Typography>
                <Paper variant="outlined" sx={{ p: 2, whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                  {JSON.stringify(testOutput?.data || {}, null, 2)}
                </Paper>
              </Box>
            ) : null}
          </Paper>
        </Box>
      </Box>
    </Box>
  );
};

export default AITemplatesPage;
