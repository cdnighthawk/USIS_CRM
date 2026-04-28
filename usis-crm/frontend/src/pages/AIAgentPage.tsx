import React, { useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  List,
  ListItemButton,
  ListItemText,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import apiService, { aiAgentApi } from '../services/api';

type AIAgentTab = 'agent' | 'estimating';

type AgentEvent = {
  tool?: string;
  status?: string;
  args?: any;
  result?: any;
};

type Message = {
  role: 'user' | 'assistant';
  content: string;
  toolEvents?: AgentEvent[];
};

type ComparisonRow = {
  item?: string;
  description?: string;
  spec_section?: string;
  variance?: boolean;
  projects?: Record<string, any>;
};

type GeneratedArtifact = {
  markdownTable?: string;
  reportMarkdown?: string;
  items?: any[];
  excelDownloadUrl?: string;
  viewUrl?: string;
  visionUsed?: boolean;
  visionModel?: string;
  visionImagesCount?: number;
  comparisonRows?: ComparisonRow[];
  projectSummaries?: any[];
  isBatch?: boolean;
};

type Project = {
  id: number;
  project_name?: string;
  project_number?: string;
};

type SyncProject = {
  id: string;
  name?: string;
  platform?: string;
  enabled?: boolean;
};

type BatchReportSummary = {
  id: string;
  report_type?: string;
  created_at?: string;
  view_url?: string;
  download_url?: string;
  vision_used?: boolean;
  vision_images_count?: number;
};

type PastSession = {
  session_id: string;
  title: string;
  started_at: string;
  last_at: string;
};

const STORAGE_KEY = 'crm_agent_session_id';

const AIAgentPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<AIAgentTab>('agent');
  const [sessionId, setSessionId] = useState<string>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) return stored;
    const id = `agent-${Date.now()}`;
    localStorage.setItem(STORAGE_KEY, id);
    return id;
  });
  const [pastSessions, setPastSessions] = useState<PastSession[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [syncProjects, setSyncProjects] = useState<SyncProject[]>([]);
  const [recentBatchReports, setRecentBatchReports] = useState<BatchReportSummary[]>([]);
  const [projectId, setProjectId] = useState<number | ''>('');
  const [batchProjectIds, setBatchProjectIds] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [includeDrawings, setIncludeDrawings] = useState(false);

  const estimatingAgentUrl = ((import.meta as any)?.env?.VITE_ESTIMATING_AGENT_URL || 'http://localhost:8501').trim();

  const latestArtifact: GeneratedArtifact | null = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const msg = messages[i];
      if (!Array.isArray(msg.toolEvents) || msg.toolEvents.length === 0) continue;
      for (let j = msg.toolEvents.length - 1; j >= 0; j--) {
        const ev = msg.toolEvents[j];
        const result = ev?.result || {};
        const payload = result?.data || result;
        const nested = payload?.data || {};
        const jsonContent = payload?.json_content || nested?.json_content || {};
        const markdownTable = payload?.markdown_table || nested?.markdown_table || jsonContent?.markdown_table;
        const reportMarkdown = payload?.report_markdown || nested?.report_markdown || payload?.markdown_content;
        const items = nested?.items || payload?.items || jsonContent?.items;
        const excelDownloadUrl = payload?.excel_download_url || nested?.excel_download_url || payload?.ai_report_download_url;
        const comparisonRows = payload?.comparison_rows || nested?.comparison_rows || jsonContent?.comparison_rows;
        const projectSummaries = payload?.projects || nested?.projects || jsonContent?.projects;
        const visionUsed = Boolean(
          payload?.vision_used ||
          nested?.vision_used ||
          payload?.ai_report_vision_used ||
          nested?.ai_report_vision_used ||
          jsonContent?.vision_used
        );
        const visionModel = payload?.vision_model || nested?.vision_model || payload?.ai_report_vision_model || nested?.ai_report_vision_model || jsonContent?.vision_model;
        const visionImagesCount = Number(
          payload?.vision_images_count ||
          nested?.vision_images_count ||
          payload?.ai_report_vision_images_count ||
          nested?.ai_report_vision_images_count ||
          jsonContent?.vision_images_count ||
          0
        );
        const viewUrl = payload?.view_url || payload?.ai_report_view_url;
        const isBatch = ev?.tool === 'extract_bid_items_batch' || Array.isArray(comparisonRows);
        if (markdownTable || reportMarkdown || (Array.isArray(items) && items.length > 0) || excelDownloadUrl || visionUsed || isBatch) {
          return {
            markdownTable,
            reportMarkdown,
            items,
            excelDownloadUrl,
            viewUrl,
            visionUsed,
            visionModel,
            visionImagesCount,
            comparisonRows: Array.isArray(comparisonRows) ? comparisonRows : [],
            projectSummaries: Array.isArray(projectSummaries) ? projectSummaries : [],
            isBatch,
          };
        }
      }
    }
    return null;
  }, [messages]);

  const selectedBatchProjects = useMemo(
    () => syncProjects.filter((project) => batchProjectIds.includes(project.id)),
    [syncProjects, batchProjectIds]
  );

  const comparisonProjectColumns = useMemo(() => {
    if (selectedBatchProjects.length > 0) {
      return selectedBatchProjects.map((project) => ({ id: project.id, name: project.name || project.id }));
    }
    return (latestArtifact?.projectSummaries || []).map((project: any) => ({
      id: String(project?.project_id || ''),
      name: project?.project_name || String(project?.project_id || 'Project'),
    })).filter((project: { id: string }) => Boolean(project.id));
  }, [selectedBatchProjects, latestArtifact]);

  const pendingConfirmation = useMemo(() => {
    if (!messages.length) return false;
    const last = messages[messages.length - 1];
    return last.role === 'assistant' && /reply 'yes' to confirm/i.test(last.content);
  }, [messages]);

  const loadRecentBatchReports = React.useCallback(async () => {
    try {
      const res = await aiAgentApi.listRecentBatchReports({ limit: 5 });
      const rows = res?.data?.data || res?.data || [];
      setRecentBatchReports(Array.isArray(rows) ? rows : []);
    } catch {
      // non-blocking
    }
  }, []);

  const loadPastSessions = React.useCallback(async () => {
    try {
      const res = await apiService.get('/grok/agent/sessions');
      const rows = res?.data?.data || [];
      setPastSessions(Array.isArray(rows) ? rows : []);
    } catch {
      // non-blocking
    }
  }, []);

  const loadSessionHistory = React.useCallback(async (sid: string) => {
    try {
      const res = await apiService.get(`/grok/agent/sessions/${sid}/history`);
      const rows: { role: string; content: string }[] = res?.data?.data || [];
      setMessages(
        rows.map(r => ({ role: r.role as 'user' | 'assistant', content: r.content, toolEvents: [] }))
      );
    } catch {
      setMessages([]);
    }
  }, []);

  const switchToSession = React.useCallback(async (sid: string) => {
    setSessionId(sid);
    localStorage.setItem(STORAGE_KEY, sid);
    await loadSessionHistory(sid);
  }, [loadSessionHistory]);

  const startNewSession = React.useCallback(() => {
    const id = `agent-${Date.now()}`;
    localStorage.setItem(STORAGE_KEY, id);
    setSessionId(id);
    setMessages([]);
    setError('');
    loadPastSessions();
  }, [loadPastSessions]);

  const deleteSession = React.useCallback(async (sid: string) => {
    try {
      await apiService.delete(`/grok/agent/sessions/${sid}`);
      if (sid === sessionId) startNewSession();
      loadPastSessions();
    } catch { /* non-blocking */ }
  }, [sessionId, startNewSession, loadPastSessions]);

  React.useEffect(() => {
    const loadData = async () => {
      try {
        const [crmProjectsRes, syncProjectsRes] = await Promise.all([
          apiService.get('/projects'),
          aiAgentApi.listSyncProjects({ enabled_only: true }),
        ]);
        const crmRows = crmProjectsRes?.data?.data || crmProjectsRes?.data || [];
        const syncRows = syncProjectsRes?.data?.data || syncProjectsRes?.data || [];
        setProjects(Array.isArray(crmRows) ? crmRows : []);
        setSyncProjects(Array.isArray(syncRows) ? syncRows : []);
      } catch {
        // non-blocking
      }
      await Promise.all([loadRecentBatchReports(), loadPastSessions(), loadSessionHistory(sessionId)]);
    };
    loadData();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendMessage = async (message: string, options?: { projectIds?: string[] }) => {
    setLoading(true);
    setError('');
    setMessages((m) => [...m, { role: 'user', content: message }]);
    try {
      const res = await aiAgentApi.run({
        message,
        session_id: sessionId,
        project_id: projectId === '' ? undefined : Number(projectId),
        project_ids: options?.projectIds,
      });
      const data = res?.data || {};
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: data?.reply || 'No reply',
          toolEvents: Array.isArray(data?.tool_events) ? data.tool_events : [],
        },
      ]);
      await loadRecentBatchReports();
      loadPastSessions();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Agent request failed');
    } finally {
      setLoading(false);
    }
  };

  const onSubmit = async () => {
    const trimmed = input.trim();
    if (!trimmed || loading) return;
    await sendMessage(trimmed, batchProjectIds.length >= 2 ? { projectIds: batchProjectIds } : undefined);
    setInput('');
  };

  const onQuickExtract = async () => {
    if (!projectId) {
      setError('Select a project before running Extract Bid Items');
      return;
    }
    const message = includeDrawings
      ? 'Extract bid items for this project and give me the finishes and bathroom accessories table. Include drawing images for analysis and use the latest drawings where relevant.'
      : 'Extract bid items for this project and give me the finishes and bathroom accessories table.';
    await sendMessage(message);
  };

  const onRunBatchEstimate = async () => {
    if (batchProjectIds.length < 2) {
      setError('Select at least two sync projects for batch estimating');
      return;
    }
    const names = selectedBatchProjects.map((project) => project.name || project.id).join(', ');
    const message = includeDrawings
      ? `Run batch bid item extraction on ${names}. Compare finishes and bathroom accessories across these projects and include drawings where available.`
      : `Run batch bid item extraction on ${names}. Compare finishes and bathroom accessories across these projects.`;
    await sendMessage(message, { projectIds: batchProjectIds });
  };

  const copyTableAsCsv = async () => {
    if (!latestArtifact) return;
    if (latestArtifact.isBatch && Array.isArray(latestArtifact.comparisonRows) && latestArtifact.comparisonRows.length > 0) {
      const projectColumns = comparisonProjectColumns.map((project) => project.name);
      const headers = ['Item', 'Description', 'Spec Section', ...projectColumns.map((name) => `${name} Qty`), ...projectColumns.map((name) => `${name} Cost`), 'Variance'];
      const escape = (value: any) => {
        const text = String(value ?? '');
        return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
      };
      const lines = [
        headers.join(','),
        ...latestArtifact.comparisonRows.map((row) => {
          const qtyCells = comparisonProjectColumns.map((project) => escape(row?.projects?.[project.id]?.quantity ?? ''));
          const costCells = comparisonProjectColumns.map((project) => escape(row?.projects?.[project.id]?.extended_price ?? ''));
          return [
            escape(row?.item || ''),
            escape(row?.description || ''),
            escape(row?.spec_section || ''),
            ...qtyCells,
            ...costCells,
            escape(row?.variance ? 'Yes' : 'No'),
          ].join(',');
        }),
      ];
      await navigator.clipboard.writeText(lines.join('\n'));
      return;
    }

    const rows = Array.isArray(latestArtifact.items) ? latestArtifact.items : [];
    const headers = ['Item', 'Description', 'Manufacturer', 'Model', 'Qty', 'Spec Section', 'Revision', 'Notes'];
    const csvEscape = (value: any) => {
      const text = String(value ?? '');
      return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    const csvLines = [
      headers.join(','),
      ...rows.map((r: any) => [
        csvEscape(r?.item || ''),
        csvEscape(r?.description || r?.item || ''),
        csvEscape(r?.manufacturer || ''),
        csvEscape(r?.model || ''),
        csvEscape(r?.quantity || r?.qty || ''),
        csvEscape(r?.spec_section || ''),
        csvEscape(r?.revision || ''),
        csvEscape(r?.notes || ''),
      ].join(',')),
    ];
    const text = rows.length > 0 ? csvLines.join('\n') : (latestArtifact.markdownTable || '');
    await navigator.clipboard.writeText(text);
  };

  const downloadExcel = () => {
    if (!latestArtifact?.excelDownloadUrl) return;
    window.open(latestArtifact.excelDownloadUrl, '_blank', 'noopener,noreferrer');
  };

  const openReport = () => {
    if (!latestArtifact?.viewUrl) return;
    window.open(latestArtifact.viewUrl, '_blank', 'noopener,noreferrer');
  };

  const saveAsReport = () => {
    if (!latestArtifact) return;
    const content = latestArtifact.reportMarkdown || latestArtifact.markdownTable || 'No report content';
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `estimate-report-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" mb={2}>
        <Typography variant="h5" fontWeight={700}>AI Agent Mode</Typography>
        <Chip color="warning" label="Write tools require confirmation" />
      </Stack>

      <Paper sx={{ mb: 2 }}>
        <Tabs value={activeTab} onChange={(_, value) => setActiveTab(value)} sx={{ px: 1, pt: 1 }}>
          <Tab label="CRM Agent" value="agent" />
          <Tab label="Estimating Agent" value="estimating" />
        </Tabs>
      </Paper>

      {activeTab === 'estimating' ? (
        <Stack spacing={2}>
          <Alert severity="info">
            Embedded Estimating Agent from [D:/CRM-New/estimating-agent](D:/CRM-New/estimating-agent). Start the Streamlit app, then use it here inside the AI Agent workspace.
          </Alert>

          <Paper sx={{ p: 2 }}>
            <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={1.5}>
              <Box>
                <Typography variant="subtitle1" fontWeight={700}>Estimating Agent</Typography>
                <Typography variant="body2" color="text.secondary">
                  This tab embeds the external estimating workflow UI so estimators can stay inside the CRM.
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  URL: {estimatingAgentUrl}
                </Typography>
              </Box>
              <Button variant="outlined" onClick={() => window.open(estimatingAgentUrl, '_blank', 'noopener,noreferrer')}>
                Open in New Window
              </Button>
            </Stack>
          </Paper>

          <Paper sx={{ p: 1.5 }}>
            <Box
              sx={{
                width: '100%',
                minHeight: '75vh',
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 1,
                overflow: 'hidden',
                bgcolor: '#fff',
              }}
            >
              <iframe
                title="Estimating Agent"
                src={estimatingAgentUrl}
                style={{ width: '100%', height: '75vh', border: 0 }}
              />
            </Box>
          </Paper>
        </Stack>
      ) : null}

      {activeTab === 'agent' ? (
        <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
          {/* ── Past Sessions Sidebar ── */}
          <Paper variant="outlined" sx={{ width: 220, flexShrink: 0, p: 1.5, borderRadius: 2 }}>
            <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
              <Typography variant="subtitle2" fontWeight={700} color="primary.main">Conversations</Typography>
              <Tooltip title="New conversation">
                <IconButton size="small" onClick={startNewSession}><AddCircleOutlineIcon fontSize="small" /></IconButton>
              </Tooltip>
            </Stack>
            <Divider sx={{ mb: 1 }} />
            {pastSessions.length === 0 && (
              <Typography variant="caption" color="text.secondary">No past conversations yet.</Typography>
            )}
            <List dense disablePadding>
              {pastSessions.map(s => (
                <ListItemButton
                  key={s.session_id}
                  selected={s.session_id === sessionId}
                  onClick={() => switchToSession(s.session_id)}
                  sx={{ borderRadius: 1, pr: 0.5, '&.Mui-selected': { bgcolor: 'rgba(25,25,112,0.08)' } }}
                >
                  <ListItemText
                    primary={s.title.length > 40 ? s.title.slice(0, 40) + '…' : s.title}
                    secondary={new Date(s.last_at).toLocaleDateString()}
                    primaryTypographyProps={{ variant: 'caption', fontWeight: s.session_id === sessionId ? 700 : 400 }}
                    secondaryTypographyProps={{ variant: 'caption' }}
                  />
                  <Tooltip title="Delete">
                    <IconButton size="small" onClick={e => { e.stopPropagation(); deleteSession(s.session_id); }}>
                      <DeleteOutlineIcon fontSize="small" sx={{ color: 'text.disabled' }} />
                    </IconButton>
                  </Tooltip>
                </ListItemButton>
              ))}
            </List>
          </Paper>

          {/* ── Main Chat Area ── */}
          <Box sx={{ flex: 1, minWidth: 0 }}>

      <Alert severity="info" sx={{ mb: 2 }}>
        Agent mode can read and operate tools. Destructive actions require explicit yes/no confirmation.
      </Alert>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1}>
          <TextField
            select
            label="Project (optional)"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : '')}
            sx={{ minWidth: 280 }}
          >
            <MenuItem value="">No project context</MenuItem>
            {projects.map((p) => (
              <MenuItem key={p.id} value={p.id}>
                {p.project_number ? `${p.project_number} - ` : ''}{p.project_name || `Project ${p.id}`}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Batch sync projects"
            value={batchProjectIds}
            SelectProps={{
              multiple: true,
              renderValue: (selected) => {
                const ids = (selected as string[]) || [];
                return syncProjects.filter((project) => ids.includes(project.id)).map((project) => project.name || project.id).join(', ');
              },
            }}
            onChange={(e) => setBatchProjectIds(typeof e.target.value === 'string' ? e.target.value.split(',') : (e.target.value as string[]))}
            sx={{ minWidth: 320 }}
          >
            {syncProjects.map((project) => (
              <MenuItem key={project.id} value={project.id}>
                <Checkbox checked={batchProjectIds.includes(project.id)} />
                {project.name || project.id}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            fullWidth
            label="Ask the agent"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                onSubmit();
              }
            }}
          />
          <Button variant="contained" onClick={onSubmit} disabled={loading}>Send</Button>
          <Button variant="outlined" color="secondary" onClick={onQuickExtract} disabled={loading || !projectId}>
            Extract Bid Items
          </Button>
          {batchProjectIds.length >= 2 ? (
            <Button variant="outlined" color="success" onClick={onRunBatchEstimate} disabled={loading}>
              Run Batch Estimate
            </Button>
          ) : null}
          {pendingConfirmation ? (
            <>
              <Button variant="outlined" color="success" disabled={loading} onClick={() => sendMessage('yes')}>
                Confirm
              </Button>
              <Button variant="outlined" color="error" disabled={loading} onClick={() => sendMessage('no')}>
                Cancel
              </Button>
            </>
          ) : null}
        </Stack>
        <FormControlLabel
          sx={{ mt: 1 }}
          control={<Checkbox checked={includeDrawings} onChange={(e) => setIncludeDrawings(e.target.checked)} />}
          label="Include drawing images for analysis"
        />
      </Paper>

      <Stack spacing={1.5}>
        {latestArtifact ? (
          <Paper sx={{ p: 1.5, borderLeft: '4px solid #2e7d32' }}>
            <Typography variant="subtitle2" fontWeight={700}>Generated Estimating Output</Typography>
            <Stack direction="row" spacing={1} sx={{ my: 1, flexWrap: 'wrap' }}>
              {latestArtifact.isBatch ? <Chip size="small" color="secondary" label="Batch comparison" /> : null}
              {latestArtifact.visionUsed ? (
                <Chip size="small" color="info" label={latestArtifact.visionImagesCount ? `Vision used (${latestArtifact.visionImagesCount} images)` : 'Vision used'} />
              ) : null}
              {latestArtifact.visionModel ? (
                <Chip size="small" variant="outlined" label={latestArtifact.visionModel} />
              ) : null}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ my: 1, flexWrap: 'wrap' }}>
              <Button size="small" variant="outlined" onClick={copyTableAsCsv}>Copy Table as CSV</Button>
              <Button size="small" variant="outlined" onClick={saveAsReport}>Save as Report</Button>
              {latestArtifact.viewUrl ? (
                <Button size="small" variant="outlined" onClick={openReport}>View Report</Button>
              ) : null}
              {latestArtifact.excelDownloadUrl ? (
                <Button size="small" variant="outlined" color="success" onClick={downloadExcel}>Download Excel</Button>
              ) : null}
            </Stack>

            {latestArtifact.isBatch && Array.isArray(latestArtifact.comparisonRows) && latestArtifact.comparisonRows.length > 0 ? (
              <Box mt={1}>
                <Typography variant="caption" color="text.secondary">Batch Comparison</Typography>
                <TableContainer component={Paper} variant="outlined" sx={{ mt: 0.5, maxHeight: 420 }}>
                  <Table size="small" stickyHeader>
                    <TableHead>
                      <TableRow>
                        <TableCell>Item</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell>Spec Section</TableCell>
                        {comparisonProjectColumns.map((project) => (
                          <React.Fragment key={project.id}>
                            <TableCell>{project.name} Qty</TableCell>
                            <TableCell>{project.name} Cost</TableCell>
                          </React.Fragment>
                        ))}
                        <TableCell>Variance</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {latestArtifact.comparisonRows.slice(0, 50).map((row, idx) => (
                        <TableRow key={idx} sx={{ backgroundColor: row?.variance ? 'rgba(255, 243, 205, 0.65)' : undefined }}>
                          <TableCell>{row?.item || '—'}</TableCell>
                          <TableCell>{row?.description || '—'}</TableCell>
                          <TableCell>{row?.spec_section || '—'}</TableCell>
                          {comparisonProjectColumns.map((project) => (
                            <React.Fragment key={`${idx}-${project.id}`}>
                              <TableCell>{row?.projects?.[project.id]?.quantity ?? '—'}</TableCell>
                              <TableCell>
                                {row?.projects?.[project.id]?.extended_price != null ? `$${Number(row.projects[project.id].extended_price).toLocaleString()}` : '—'}
                              </TableCell>
                            </React.Fragment>
                          ))}
                          <TableCell>
                            <Chip size="small" color={row?.variance ? 'warning' : 'default'} label={row?.variance ? 'Difference' : 'Match'} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            ) : null}

            {latestArtifact.markdownTable ? (
              <Paper variant="outlined" sx={{ p: 1.2, mt: 1, whiteSpace: 'pre-wrap', fontFamily: 'monospace', bgcolor: '#fafafa' }}>
                {latestArtifact.markdownTable}
              </Paper>
            ) : null}
            {latestArtifact.reportMarkdown ? (
              <Box mt={1}>
                <Typography variant="caption" color="text.secondary">Report Preview</Typography>
                <Paper variant="outlined" sx={{ p: 1.2, whiteSpace: 'pre-wrap', fontFamily: 'monospace', bgcolor: '#fafafa' }}>
                  {latestArtifact.reportMarkdown}
                </Paper>
              </Box>
            ) : null}
          </Paper>
        ) : null}

        {recentBatchReports.length > 0 ? (
          <Paper sx={{ p: 1.5 }}>
            <Typography variant="subtitle2" fontWeight={700}>Recent Batch Reports</Typography>
            <Stack spacing={0.75} sx={{ mt: 1 }}>
              {recentBatchReports.map((report) => (
                <Box key={report.id} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Chip size="small" color="secondary" label="Batch report" />
                  {report.vision_used ? (
                    <Chip size="small" color="info" label={report.vision_images_count ? `Vision used (${report.vision_images_count} images)` : 'Vision used'} />
                  ) : null}
                  <Typography variant="caption" color="text.secondary">{report.created_at ? new Date(report.created_at).toLocaleString() : report.id}</Typography>
                  {report.view_url ? <a href={report.view_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>View report</a> : null}
                  {report.download_url ? <a href={report.download_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Download Excel</a> : null}
                </Box>
              ))}
            </Stack>
          </Paper>
        ) : null}

        {messages.map((m, idx) => (
          <Paper key={idx} sx={{ p: 1.5, borderLeft: m.role === 'user' ? '4px solid #1976d2' : '4px solid #9c27b0' }}>
            <Typography variant="caption" color="text.secondary">{m.role.toUpperCase()}</Typography>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{m.content}</Typography>
            {Array.isArray(m.toolEvents) && m.toolEvents.length > 0 ? (
              <Box mt={1}>
                <Typography variant="caption" color="text.secondary">Tool Calls</Typography>
                <Stack spacing={0.5}>
                  {m.toolEvents.map((ev, i) => {
                    const payload = ev?.result?.data || ev?.result || {};
                    return (
                      <Paper key={i} variant="outlined" sx={{ p: 1, bgcolor: '#fafafa' }}>
                        <Typography variant="body2" fontWeight={600}>{ev.tool || 'tool'}</Typography>
                        <Typography variant="caption" color="text.secondary">status: {ev.status || 'done'}</Typography>
                        {ev.tool === 'extract_bid_items_batch' ? (
                          <Box mt={0.5} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
                            <Chip size="small" color="secondary" label="Batch report generated" />
                            {payload?.view_url ? <a href={payload.view_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>View report</a> : null}
                            {payload?.excel_download_url ? <a href={payload.excel_download_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>Download Excel</a> : null}
                          </Box>
                        ) : null}
                        {ev.tool === 'list_sync_jobs' && Array.isArray((ev as any)?.result?.data) ? (
                          <Box mt={0.5}>
                            {((ev as any).result.data as any[])
                              .filter((job) => Boolean(job?.ai_report_generated))
                              .slice(0, 5)
                              .map((job, jobIdx) => (
                                <Box key={jobIdx} sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap', mb: 0.5 }}>
                                  <Chip size="small" color="success" label="AI Report Generated" />
                                  {job?.ai_report_vision_used ? (
                                    <Chip
                                      size="small"
                                      color="info"
                                      label={job?.ai_report_vision_images_count ? `Vision used (${job.ai_report_vision_images_count} images)` : 'Vision used'}
                                    />
                                  ) : null}
                                  {job?.ai_report_view_url ? (
                                    <a href={job.ai_report_view_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                                      View report ({job.id})
                                    </a>
                                  ) : null}
                                  {job?.ai_report_download_url ? (
                                    <a href={job.ai_report_download_url} target="_blank" rel="noreferrer" style={{ fontSize: 12 }}>
                                      Download Excel
                                    </a>
                                  ) : null}
                                </Box>
                              ))}
                          </Box>
                        ) : null}
                      </Paper>
                    );
                  })}
                </Stack>
              </Box>
            ) : null}
          </Paper>
        ))}
      </Stack>
          </Box>{/* end main chat area */}
        </Box>
      ) : null}
    </Box>
  );
};

export default AIAgentPage;
