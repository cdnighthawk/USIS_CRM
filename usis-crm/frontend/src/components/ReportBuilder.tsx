/**
 * ReportBuilder.tsx
 * Lego-style drag-and-drop report designer using react-grid-layout.
 *
 * Architecture:
 *  - Left palette: widget types the user can drag onto the canvas
 *  - Main canvas: react-grid-layout grid where widgets live
 *  - Right panel: properties editor for the selected widget
 *  - Bottom drawer: embedded ChatBot (reuses ChatBot.tsx patterns via aiApi)
 *    with tool-calling support so the AI can add/remove/rename widgets and save layouts
 *
 * Data flow:
 *  - Layout state lives in React state → saved to /api/reports/builder/:id via reportBuilderApi
 *  - AI tool calls go to /api/reports/builder/ai-tool, the response is dispatched back to layout state
 *  - Reuses aiReviewBus for "Review this report" auto-send (same pattern as DrawingViewer)
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GridLayout } from 'react-grid-layout';
import type { Layout as RGLLayout, LayoutItem } from 'react-grid-layout';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Drawer,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Snackbar,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import CloseIcon from '@mui/icons-material/Close';
import SaveIcon from '@mui/icons-material/Save';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import OpenInFullIcon from '@mui/icons-material/OpenInFull';
import TuneIcon from '@mui/icons-material/Tune';
import BarChartIcon from '@mui/icons-material/BarChart';
import AssessmentIcon from '@mui/icons-material/Assessment';
import GavelIcon from '@mui/icons-material/Gavel';
import DashboardIcon from '@mui/icons-material/Dashboard';
import ListAltIcon from '@mui/icons-material/ListAlt';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh';
import ChatIcon from '@mui/icons-material/Chat';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import axios from 'axios';
import { aiApi } from '../services/api';
import { aiReviewBus } from '../events/aiReviewBus';

// ─── Types ───────────────────────────────────────────────────────────────────

type WidgetType =
  | 'ai_compliance'
  | 'trade_profit'
  | 'rfp_comparison'
  | 'kpi_card'
  | 'punch_list'
  | 'project_list'
  | 'ai_reviews'
  | 'custom_text';

interface WidgetConfig {
  id: string;
  type: WidgetType;
  title: string;
  project_id?: number | null;
  config?: Record<string, any>;
}

interface BuilderLayout {
  id?: number;
  name: string;
  description?: string;
  layout: LayoutItem[];
  widgets: Record<string, WidgetConfig>;
  project_id?: number | null;
}

interface ChatMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolAction?: string;
}

interface ReportBuilderProps {
  open: boolean;
  onClose: () => void;
  initialLayoutId?: number;
  projectId?: number;
}

// ─── Widget Palette Definition ────────────────────────────────────────────────

const WIDGET_PALETTE: Array<{ type: WidgetType; label: string; icon: React.ReactNode; defaultSize: { w: number; h: number } }> = [
  { type: 'ai_compliance', label: 'AI Compliance Summary', icon: <CheckCircleOutlineIcon />, defaultSize: { w: 6, h: 4 } },
  { type: 'trade_profit', label: 'Trade Profitability', icon: <BarChartIcon />, defaultSize: { w: 6, h: 4 } },
  { type: 'rfp_comparison', label: 'RFP Vendor Comparison', icon: <GavelIcon />, defaultSize: { w: 8, h: 4 } },
  { type: 'kpi_card', label: 'KPI Card', icon: <DashboardIcon />, defaultSize: { w: 3, h: 2 } },
  { type: 'punch_list', label: 'Punch List', icon: <ListAltIcon />, defaultSize: { w: 6, h: 5 } },
  { type: 'project_list', label: 'Project List', icon: <AssessmentIcon />, defaultSize: { w: 8, h: 5 } },
  { type: 'ai_reviews', label: 'AI Plan Reviews', icon: <AutoFixHighIcon />, defaultSize: { w: 6, h: 4 } },
  { type: 'custom_text', label: 'Text Block', icon: <ListAltIcon />, defaultSize: { w: 4, h: 2 } },
];

// ─── Individual Widget Renderers ──────────────────────────────────────────────

const WidgetContent: React.FC<{ widget: WidgetConfig; projectId?: number | null }> = ({ widget, projectId }) => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const token = localStorage.getItem('token');
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const pid = widget.project_id ?? projectId;

    const fetchData = async () => {
      try {
        if (widget.type === 'ai_compliance' || widget.type === 'ai_reviews') {
          const url = pid
            ? `/api/reports/builder/ai-tool`
            : `/api/reports/builder/ai-tool`;
          const res = await axios.post(url, {
            tool: 'fetch_ai_reviews',
            params: { project_id: pid },
          }, { headers });
          if (!cancelled) setData(res.data?.data || []);
        } else if (widget.type === 'trade_profit') {
          const res = await axios.get(`/api/projects?limit=20`, { headers });
          if (!cancelled) setData(res.data?.data || []);
        } else if (widget.type === 'rfp_comparison') {
          const res = await axios.get(`/api/rfps${pid ? `?project_id=${pid}` : ''}`, { headers });
          if (!cancelled) setData(res.data?.data || []);
        } else if (widget.type === 'kpi_card') {
          const res = await axios.get('/api/analytics/dashboard', { headers });
          if (!cancelled) setData(res.data?.data || {});
        } else if (widget.type === 'project_list') {
          const res = await axios.get('/api/projects?limit=15', { headers });
          if (!cancelled) setData(res.data?.data || []);
        } else if (widget.type === 'punch_list') {
          if (pid) {
            const res = await axios.get(`/api/rfis/project/${pid}`, { headers });
            if (!cancelled) setData(res.data?.data || []);
          } else {
            if (!cancelled) setData([]);
          }
        } else {
          if (!cancelled) setData(null);
        }
      } catch (e: any) {
        if (!cancelled) setError(e?.message || 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchData();
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widget.type, widget.project_id, projectId]);

  if (loading) return <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}><CircularProgress size={24} /></Box>;
  if (error) return <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>;

  switch (widget.type) {
    case 'ai_compliance':
    case 'ai_reviews':
      return (
        <Box sx={{ p: 1, overflow: 'auto', height: '100%' }}>
          {(!data || data.length === 0)
            ? <Typography variant="body2" color="text.secondary">No AI plan reviews found. Use "Review with Local AI" on a drawing to generate reviews.</Typography>
            : (data as any[]).map((r: any, i: number) => (
              <Box key={i} sx={{ mb: 1.5, p: 1, bgcolor: '#F8FAFC', borderRadius: 1, borderLeft: '3px solid #7C3AED' }}>
                <Typography variant="caption" fontWeight={700}>{r.sheet_number} – {r.drawing_title}</Typography>
                <Typography variant="body2" sx={{ mt: 0.5, color: '#374151', fontSize: 12 }}>{r.summary}…</Typography>
                <Typography variant="caption" color="text.secondary">{new Date(r.created_at).toLocaleDateString()}</Typography>
              </Box>
            ))
          }
        </Box>
      );

    case 'trade_profit':
      return (
        <Box sx={{ p: 1, overflow: 'auto', height: '100%' }}>
          {(!data || data.length === 0)
            ? <Typography variant="body2" color="text.secondary">No project data available.</Typography>
            : (
              <Stack spacing={0.5}>
                {(data as any[]).slice(0, 8).map((p: any, i: number) => {
                  const contract = Number(p.contract_value || p.project_value || 0);
                  const cost = Number(p.estimated_cost || 0);
                  const margin = contract > 0 ? Math.round(((contract - cost) / contract) * 100) : null;
                  return (
                    <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="caption" sx={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.project_name || p.name}</Typography>
                      {margin !== null && (
                        <Chip size="small" label={`${margin}%`} color={margin >= 15 ? 'success' : margin >= 5 ? 'warning' : 'error'} />
                      )}
                      {contract > 0 && <Typography variant="caption" color="text.secondary">${(contract / 1000).toFixed(0)}k</Typography>}
                    </Box>
                  );
                })}
              </Stack>
            )
          }
        </Box>
      );

    case 'rfp_comparison':
      return (
        <Box sx={{ p: 1, overflow: 'auto', height: '100%' }}>
          {(!data || data.length === 0)
            ? <Typography variant="body2" color="text.secondary">No RFPs found. Create RFPs for a project to see vendor comparison data.</Typography>
            : (
              <Stack spacing={0.5}>
                {(data as any[]).slice(0, 6).map((rfp: any, i: number) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 0.5, bgcolor: '#F8FAFC', borderRadius: 1 }}>
                    <Typography variant="caption" sx={{ flex: 1 }}>{rfp.title || rfp.name || `RFP #${rfp.id}`}</Typography>
                    <Chip size="small" label={rfp.status || 'open'} />
                  </Box>
                ))}
              </Stack>
            )
          }
        </Box>
      );

    case 'kpi_card':
      return (
        <Box sx={{ p: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', height: '100%' }}>
          <Typography variant="h4" fontWeight={700} color="primary">
            {data?.active_projects ?? data?.total_projects ?? '—'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {widget.config?.label || 'Active Projects'}
          </Typography>
        </Box>
      );

    case 'project_list':
      return (
        <Box sx={{ p: 1, overflow: 'auto', height: '100%' }}>
          <Stack spacing={0.25}>
            {(!data || data.length === 0)
              ? <Typography variant="body2" color="text.secondary">No projects found.</Typography>
              : (data as any[]).map((p: any, i: number) => (
                <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Chip size="small" label={p.stage || p.status || 'active'} sx={{ fontSize: 10 }} />
                  <Typography variant="caption" sx={{ flex: 1 }}>{p.project_name || p.name}</Typography>
                </Box>
              ))
            }
          </Stack>
        </Box>
      );

    case 'punch_list':
      return (
        <Box sx={{ p: 1, overflow: 'auto', height: '100%' }}>
          {(!data || data.length === 0)
            ? <Typography variant="body2" color="text.secondary">Select a project to show the punch list (RFIs).</Typography>
            : (
              <Stack spacing={0.5}>
                {(data as any[]).slice(0, 10).map((rfi: any, i: number) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Chip size="small" label={rfi.status || 'open'} color={rfi.status === 'closed' ? 'success' : 'warning'} />
                    <Typography variant="caption">{rfi.subject || rfi.title}</Typography>
                  </Box>
                ))}
              </Stack>
            )
          }
        </Box>
      );

    case 'custom_text':
      return (
        <Box sx={{ p: 1.5 }}>
          <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
            {widget.config?.text || 'Double-click to edit this text block in the properties panel.'}
          </Typography>
        </Box>
      );

    default:
      return null;
  }
};

// ─── Main ReportBuilder Component ────────────────────────────────────────────

const ReportBuilder: React.FC<ReportBuilderProps> = ({ open, onClose, initialLayoutId, projectId }) => {
  // ── Layout state ──
  const [builderState, setBuilderState] = useState<BuilderLayout>({
    name: 'Untitled Report',
    layout: [],
    widgets: {},
    project_id: projectId ?? null,
  });
  const [currentLayoutId, setCurrentLayoutId] = useState<number | null>(initialLayoutId ?? null);
  const [savedLayouts, setSavedLayouts] = useState<Array<{ id: number; name: string; updated_at: string }>>([]);
  const [loadingLayouts, setLoadingLayouts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);

  // ── Container width for GridLayout ──
  const canvasRef = useRef<HTMLDivElement>(null);
  const [canvasWidth, setCanvasWidth] = useState(900);

  // ── AI Chat ──
  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [toolStatus, setToolStatus] = useState<string | null>(null);

  // ── Snack ──
  const [snack, setSnack] = useState<{ open: boolean; msg: string; sev: 'success' | 'error' | 'info' }>({ open: false, msg: '', sev: 'success' });
  const showSnack = (msg: string, sev: 'success' | 'error' | 'info' = 'success') => setSnack({ open: true, msg, sev });

  const token = localStorage.getItem('token');
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

  // ── Measure canvas width on open/resize ──
  useEffect(() => {
    if (!open) return;
    const measure = () => {
      if (canvasRef.current) setCanvasWidth(canvasRef.current.clientWidth || 900);
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (canvasRef.current) ro.observe(canvasRef.current);
    return () => ro.disconnect();
  }, [open]);

  // ── Load saved layouts list on open ──
  useEffect(() => {
    if (!open) return;
    setLoadingLayouts(true);
    axios.get('/api/reports/builder', { headers: authHeaders })
      .then(r => setSavedLayouts(r.data?.data || []))
      .catch(() => {})
      .finally(() => setLoadingLayouts(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // ── Load a specific layout ──
  const loadLayout = useCallback(async (id: number) => {
    try {
      const r = await axios.get(`/api/reports/builder/${id}`, { headers: authHeaders });
      const d = r.data?.data;
      if (d) {
        setBuilderState({ name: d.name, description: d.description, layout: d.layout || [], widgets: d.widgets || {}, project_id: d.project_id });
        setCurrentLayoutId(id);
      }
    } catch (e: any) {
      showSnack(e?.message || 'Failed to load layout', 'error');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── aiReviewBus: auto-open chat and send review request (same as DrawingViewer pattern) ──
  useEffect(() => {
    const unsub = aiReviewBus.subscribe(({ dataUrl, drawingLabel, userMessage }) => {
      setChatOpen(true);
      void sendAIMessage(
        userMessage || `Review this report/drawing for California CBC 2025/2026 compliance:\n\n${drawingLabel ? `Drawing: ${drawingLabel}` : ''}`,
        [{ data_url: dataUrl, mime_type: 'image/png', name: drawingLabel }]
      );
    });
    return () => unsub();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Save layout ──
  const saveLayout = useCallback(async (silent = false) => {
    setSaving(true);
    try {
      if (currentLayoutId) {
        await axios.put(`/api/reports/builder/${currentLayoutId}`, {
          name: builderState.name,
          description: builderState.description,
          layout: builderState.layout,
          widgets: builderState.widgets,
        }, { headers: authHeaders });
        if (!silent) showSnack('Layout saved ✓');
      } else {
        const r = await axios.post('/api/reports/builder', {
          name: builderState.name,
          description: builderState.description,
          layout: builderState.layout,
          widgets: builderState.widgets,
          project_id: builderState.project_id,
        }, { headers: authHeaders });
        const id = r.data?.data?.id;
        if (id) {
          setCurrentLayoutId(id);
          setSavedLayouts(prev => [{ id, name: builderState.name, updated_at: new Date().toISOString() }, ...prev]);
        }
        if (!silent) showSnack('Report created ✓');
      }
    } catch (e: any) {
      showSnack(e?.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [builderState, currentLayoutId]);

  // ── Add widget from palette ──
  const addWidget = useCallback((type: WidgetType, customTitle?: string) => {
    const def = WIDGET_PALETTE.find(p => p.type === type);
    if (!def) return;
    const id = `w_${type}_${Date.now()}`;
    const title = customTitle || def.label;
    const maxY = builderState.layout.reduce((acc, l) => Math.max(acc, l.y + l.h), 0);
    setBuilderState(prev => ({
      ...prev,
      layout: [...prev.layout, { i: id, x: 0, y: maxY, w: def.defaultSize.w, h: def.defaultSize.h, minW: 2, minH: 2 }],
      widgets: { ...prev.widgets, [id]: { id, type, title } },
    }));
  }, [builderState.layout]);

  // ── Remove widget ──
  const removeWidget = useCallback((id: string) => {
    setBuilderState(prev => {
      const widgets = { ...prev.widgets };
      delete widgets[id];
      return { ...prev, layout: prev.layout.filter(l => l.i !== id), widgets };
    });
    if (selectedWidgetId === id) setSelectedWidgetId(null);
  }, [selectedWidgetId]);

  // ── Rename widget ──
  const renameWidget = useCallback((id: string, title: string) => {
    setBuilderState(prev => ({
      ...prev,
      widgets: { ...prev.widgets, [id]: { ...prev.widgets[id], title } },
    }));
  }, []);

  // ── Update widget config ──
  const updateWidgetConfig = useCallback((id: string, config: Record<string, any>) => {
    setBuilderState(prev => ({
      ...prev,
      widgets: { ...prev.widgets, [id]: { ...prev.widgets[id], config: { ...(prev.widgets[id]?.config || {}), ...config } } },
    }));
  }, []);

  // ─────────────────────────────────────────────────────────────────────────
  // AI Chat + Tool Calling
  // Pattern: send message to /api/ai/chat (streaming), parse tool-call JSON in reply,
  // dispatch to /api/reports/builder/ai-tool, apply result to local state.
  // ─────────────────────────────────────────────────────────────────────────

  const TOOL_SYSTEM_HINT = `
You are an AI assistant embedded in a construction management report builder.
You can control the report canvas. When the user asks you to modify the report,
respond with a JSON block wrapped in \`\`\`tool\`\`\` fences like this:

\`\`\`tool
{"tool": "add_widget", "params": {"widget_type": "trade_profit", "title": "Drywall Profitability"}}
\`\`\`

Available tools:
- add_widget: params = { widget_type: string, title?: string }
  widget_type values: ai_compliance | trade_profit | rfp_comparison | kpi_card | punch_list | project_list | ai_reviews | custom_text
- remove_widget: params = { widget_id: string, title?: string }
- rename_widget: params = { widget_id: string, title: string }
- rename_layout: params = { layout_id: number, name: string }
- save_layout: params = { layout_id: number, layout: array, widgets: object }
- fetch_ai_reviews: params = { project_id?: number }

If no tool is needed, just reply normally.
Current layout name: "{{LAYOUT_NAME}}"
Current widgets: {{WIDGET_LIST}}
Current layout_id: {{LAYOUT_ID}}
`.trim();

  const extractToolCall = (text: string): { tool: string; params: any } | null => {
    const match = text.match(/```tool\s*([\s\S]*?)```/);
    if (!match) return null;
    try { return JSON.parse(match[1].trim()); } catch { return null; }
  };

  const dispatchToolCall = async (call: { tool: string; params: any }): Promise<string> => {
    setToolStatus(`AI is executing: ${call.tool}…`);
    try {
      const res = await axios.post('/api/reports/builder/ai-tool', call, { headers: authHeaders });
      const d = res.data;
      // Apply side-effects to local state
      if (d.action === 'add_widget' && d.widget_type) {
        addWidget(d.widget_type as WidgetType, d.title);
      } else if (d.action === 'remove_widget' && d.widget_id) {
        removeWidget(d.widget_id);
      } else if (d.action === 'rename_widget' && d.widget_id && d.title) {
        renameWidget(d.widget_id, d.title);
      } else if (d.action === 'rename_layout' && d.name) {
        setBuilderState(prev => ({ ...prev, name: d.name }));
      } else if (d.action === 'fetch_ai_reviews') {
        return `Found ${(d.data || []).length} AI plan reviews.`;
      }
      return d.message || `Tool ${call.tool} executed.`;
    } catch (e: any) {
      return `Tool call failed: ${e?.message || 'unknown error'}`;
    } finally {
      setToolStatus(null);
    }
  };

  const sendAIMessage = async (text: string, images?: Array<{ data_url: string; mime_type: string; name?: string }>) => {
    if (!text.trim() && !images?.length) return;

    const widgetList = Object.values(builderState.widgets)
      .map(w => `${w.id} (${w.type}): "${w.title}"`)
      .join(', ') || 'none';

    const systemHint = TOOL_SYSTEM_HINT
      .replace('{{LAYOUT_NAME}}', builderState.name)
      .replace('{{WIDGET_LIST}}', widgetList)
      .replace('{{LAYOUT_ID}}', String(currentLayoutId || 'not saved yet'));

    const userMsg: ChatMessage = { role: 'user', content: text };
    setChatMessages(prev => [...prev, userMsg]);
    setChatLoading(true);
    setChatInput('');

    let fullReply = '';
    try {
      await aiApi.chatStream(
        {
          message: `${systemHint}\n\nUser: ${text}`,
          provider: 'local',
          mode: 'general',
          images: images?.map(img => ({ data_url: img.data_url, mime_type: img.mime_type, name: img.name })),
          stream: true,
        },
        {
          onChunk: (chunk) => { fullReply += chunk; },
          onDone: async (reply) => {
            fullReply = reply;
            // Check for tool call in reply
            const toolCall = extractToolCall(reply);
            if (toolCall) {
              const toolResult = await dispatchToolCall(toolCall);
              const cleanReply = reply.replace(/```tool[\s\S]*?```/g, '').trim();
              setChatMessages(prev => [
                ...prev,
                { role: 'assistant', content: cleanReply || `I've executed the action.` },
                { role: 'tool', content: `✓ ${toolResult}`, toolAction: toolCall.tool },
              ]);
            } else {
              setChatMessages(prev => [...prev, { role: 'assistant', content: reply }]);
            }
            setChatLoading(false);
          },
          onError: (err) => {
            setChatMessages(prev => [...prev, { role: 'assistant', content: `Error: ${err}` }]);
            setChatLoading(false);
          },
        }
      );
    } catch (e: any) {
      setChatMessages(prev => [...prev, { role: 'assistant', content: `Error: ${e?.message || 'AI unavailable'}` }]);
      setChatLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Render
  // ─────────────────────────────────────────────────────────────────────────

  const selectedWidget = selectedWidgetId ? builderState.widgets[selectedWidgetId] : null;

  if (!open) return null;

  return (
    <Dialog open={open} onClose={onClose} fullScreen PaperProps={{ sx: { bgcolor: '#F1F5F9' } }}>
      {/* ── Top bar ── */}
      <Box sx={{ bgcolor: '#191970', color: '#fff', px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1.5, flexShrink: 0 }}>
        <IconButton size="small" sx={{ color: '#fff' }} onClick={onClose}><CloseIcon /></IconButton>
        <DashboardIcon fontSize="small" />
        <TextField
          value={builderState.name}
          onChange={e => setBuilderState(prev => ({ ...prev, name: e.target.value }))}
          variant="standard"
          InputProps={{ disableUnderline: true, sx: { color: '#fff', fontWeight: 700, fontSize: 16 } }}
          sx={{ flex: 1 }}
        />
        <Chip label={currentLayoutId ? `#${currentLayoutId}` : 'unsaved'} size="small" sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#fff' }} />

        {/* Load existing */}
        <FormControl size="small" sx={{ minWidth: 160 }}>
          <Select
            displayEmpty
            value=""
            onChange={e => { if (e.target.value) void loadLayout(Number(e.target.value)); }}
            sx={{ color: '#fff', '.MuiOutlinedInput-notchedOutline': { borderColor: 'rgba(255,255,255,0.3)' }, '.MuiSvgIcon-root': { color: '#fff' } }}
            renderValue={() => <Typography sx={{ color: 'rgba(255,255,255,0.7)', fontSize: 13 }}>Load saved…</Typography>}
          >
            {loadingLayouts
              ? <MenuItem disabled>Loading…</MenuItem>
              : savedLayouts.length === 0
                ? <MenuItem disabled>No saved layouts</MenuItem>
                : savedLayouts.map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)
            }
          </Select>
        </FormControl>

        <Button variant="outlined" size="small" sx={{ color: '#fff', borderColor: 'rgba(255,255,255,0.5)' }} startIcon={<SaveIcon />} onClick={() => void saveLayout()} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </Button>
        <Tooltip title="Review this report with Local AI (Llama 4 Scout)">
          <Button variant="contained" size="small" sx={{ bgcolor: '#7C3AED', '&:hover': { bgcolor: '#6D28D9' } }} startIcon={<SmartToyIcon />} onClick={() => setChatOpen(true)}>
            AI Review
          </Button>
        </Tooltip>
      </Box>

      {/* ── Main 3-column layout ── */}
      <Box sx={{ display: 'flex', flex: 1, overflow: 'hidden' }}>

        {/* ── Left palette ── */}
        <Box sx={{ width: 200, bgcolor: '#fff', borderRight: '1px solid #E5E7EB', p: 1, overflow: 'auto', flexShrink: 0 }}>
          <Typography variant="caption" fontWeight={700} sx={{ px: 0.5, mb: 1, display: 'block', color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Widgets
          </Typography>
          <Stack spacing={0.5}>
            {WIDGET_PALETTE.map(item => (
              <Tooltip key={item.type} title={`Add ${item.label}`} placement="right">
                <Paper
                  elevation={0}
                  onClick={() => addWidget(item.type)}
                  sx={{
                    p: 1, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 1,
                    border: '1px solid #E5E7EB', borderRadius: 1,
                    '&:hover': { bgcolor: '#EDE9FE', borderColor: '#7C3AED' },
                    transition: 'all 0.15s',
                  }}
                >
                  <Box sx={{ color: '#7C3AED', display: 'flex' }}>{item.icon}</Box>
                  <Typography variant="caption" fontWeight={600} sx={{ lineHeight: 1.2 }}>{item.label}</Typography>
                </Paper>
              </Tooltip>
            ))}
          </Stack>
        </Box>

        {/* ── Canvas ── */}
        <Box ref={canvasRef} sx={{ flex: 1, overflow: 'auto', p: 2 }}>
          {builderState.layout.length === 0 && (
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: 300, color: '#9CA3AF' }}>
              <AddIcon sx={{ fontSize: 48, mb: 1 }} />
              <Typography>Click a widget from the palette to add it to your report</Typography>
            </Box>
          )}
          <GridLayout
            className="layout"
            layout={builderState.layout as RGLLayout}
            width={canvasWidth}
            gridConfig={{ cols: 12, rowHeight: 60 }}
            dragConfig={{ handle: '.widget-drag-handle' }}
            onLayoutChange={(layout: RGLLayout) => setBuilderState(prev => ({ ...prev, layout: [...layout] as LayoutItem[] }))}
          >
            {builderState.layout.map(l => {
              const widget = builderState.widgets[l.i];
              if (!widget) return null;
              const isSelected = selectedWidgetId === l.i;
              return (
                <Box
                  key={l.i}
                  sx={{
                    bgcolor: '#fff',
                    borderRadius: 2,
                    border: isSelected ? '2px solid #7C3AED' : '1px solid #E5E7EB',
                    boxShadow: isSelected ? '0 0 0 3px rgba(124,58,237,0.15)' : '0 1px 3px rgba(0,0,0,0.08)',
                    display: 'flex',
                    flexDirection: 'column',
                    overflow: 'hidden',
                    cursor: 'default',
                  }}
                  onClick={() => setSelectedWidgetId(l.i)}
                >
                  {/* Widget header */}
                  <Box className="widget-drag-handle" sx={{ px: 1.5, py: 0.75, display: 'flex', alignItems: 'center', gap: 1, bgcolor: '#F8FAFC', borderBottom: '1px solid #E5E7EB', cursor: 'grab' }}>
                    <Typography variant="caption" fontWeight={700} sx={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {widget.title}
                    </Typography>
                    <Tooltip title="Properties">
                      <IconButton size="small" onClick={e => { e.stopPropagation(); setSelectedWidgetId(l.i); }}>
                        <TuneIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Remove widget">
                      <IconButton size="small" onClick={e => { e.stopPropagation(); removeWidget(l.i); }}>
                        <DeleteOutlineIcon sx={{ fontSize: 14, color: '#EF4444' }} />
                      </IconButton>
                    </Tooltip>
                  </Box>
                  {/* Widget body */}
                  <Box sx={{ flex: 1, overflow: 'hidden' }}>
                    <WidgetContent widget={widget} projectId={builderState.project_id} />
                  </Box>
                </Box>
              );
            })}
          </GridLayout>
        </Box>

        {/* ── Right properties panel ── */}
        <Box sx={{ width: 240, bgcolor: '#fff', borderLeft: '1px solid #E5E7EB', p: 1.5, overflow: 'auto', flexShrink: 0 }}>
          <Typography variant="caption" fontWeight={700} sx={{ mb: 1, display: 'block', color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Properties
          </Typography>
          {!selectedWidget
            ? <Typography variant="body2" color="text.secondary">Click a widget to configure it.</Typography>
            : (
              <Stack spacing={1.5}>
                <TextField
                  label="Widget Title"
                  size="small"
                  fullWidth
                  value={selectedWidget.title}
                  onChange={e => renameWidget(selectedWidgetId!, e.target.value)}
                />
                <Chip size="small" label={selectedWidget.type.replace(/_/g, ' ')} sx={{ alignSelf: 'flex-start' }} />

                {selectedWidget.type === 'kpi_card' && (
                  <TextField
                    label="KPI Label"
                    size="small"
                    fullWidth
                    value={selectedWidget.config?.label || ''}
                    onChange={e => updateWidgetConfig(selectedWidgetId!, { label: e.target.value })}
                  />
                )}
                {selectedWidget.type === 'custom_text' && (
                  <TextField
                    label="Text Content"
                    size="small"
                    fullWidth
                    multiline
                    rows={4}
                    value={selectedWidget.config?.text || ''}
                    onChange={e => updateWidgetConfig(selectedWidgetId!, { text: e.target.value })}
                  />
                )}

                <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={() => removeWidget(selectedWidgetId!)}>
                  Remove Widget
                </Button>
              </Stack>
            )
          }

          <Divider sx={{ my: 2 }} />
          <Typography variant="caption" fontWeight={700} sx={{ mb: 1, display: 'block', color: '#6B7280', textTransform: 'uppercase', letterSpacing: 0.5 }}>
            Report Settings
          </Typography>
          <Stack spacing={1}>
            <TextField
              label="Description"
              size="small"
              fullWidth
              multiline
              rows={2}
              value={builderState.description || ''}
              onChange={e => setBuilderState(prev => ({ ...prev, description: e.target.value }))}
            />
          </Stack>
        </Box>
      </Box>

      {/* ── AI Chat Drawer ── */}
      <Drawer
        anchor="right"
        open={chatOpen}
        onClose={() => setChatOpen(false)}
        variant="persistent"
        PaperProps={{ sx: { width: 380, display: 'flex', flexDirection: 'column', borderLeft: '1px solid #E5E7EB' } }}
        sx={{ zIndex: 1400 }}
      >
        {/* Chat header */}
        <Box sx={{ bgcolor: '#7C3AED', color: '#fff', px: 2, py: 1.2, display: 'flex', alignItems: 'center', gap: 1 }}>
          <SmartToyIcon fontSize="small" />
          <Typography fontWeight={700} sx={{ flex: 1 }}>AI Report Assistant</Typography>
          <IconButton size="small" sx={{ color: '#fff' }} onClick={() => setChatOpen(false)}><CloseIcon /></IconButton>
        </Box>

        {/* Tool status banner */}
        {toolStatus && (
          <Alert severity="info" icon={<SmartToyIcon />} sx={{ borderRadius: 0, py: 0.5 }}>{toolStatus}</Alert>
        )}

        {/* Messages */}
        <Box sx={{ flex: 1, overflow: 'auto', p: 1.5 }}>
          {chatMessages.length === 0 && (
            <Box sx={{ color: '#9CA3AF', textAlign: 'center', mt: 3 }}>
              <SmartToyIcon sx={{ fontSize: 40, mb: 1 }} />
              <Typography variant="body2">Ask me to modify your report:</Typography>
              <Stack spacing={0.5} sx={{ mt: 1.5 }}>
                {[
                  '"Add a Trade Profitability widget"',
                  '"Rename this report to Monthly Review"',
                  '"Show me the latest AI plan reviews"',
                  '"Remove the KPI card"',
                ].map(ex => (
                  <Chip
                    key={ex}
                    label={ex}
                    size="small"
                    onClick={() => { setChatInput(ex.replace(/"/g, '')); }}
                    sx={{ cursor: 'pointer', fontSize: 11 }}
                  />
                ))}
              </Stack>
            </Box>
          )}
          {chatMessages.map((msg, i) => (
            <Box
              key={i}
              sx={{
                mb: 1,
                p: 1,
                borderRadius: 1.5,
                maxWidth: '95%',
                alignSelf: msg.role === 'user' ? 'flex-end' : 'flex-start',
                bgcolor: msg.role === 'user' ? '#191970' : msg.role === 'tool' ? '#ECFDF5' : '#F3F4F6',
                color: msg.role === 'user' ? '#fff' : '#111827',
                ml: msg.role === 'user' ? 'auto' : 0,
                border: msg.role === 'tool' ? '1px solid #6EE7B7' : 'none',
              }}
            >
              {msg.role === 'tool' && (
                <Typography variant="caption" sx={{ color: '#059669', display: 'block', fontWeight: 700, mb: 0.5 }}>
                  🔧 Tool Result
                </Typography>
              )}
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{msg.content}</Typography>
            </Box>
          ))}
          {chatLoading && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, p: 1 }}>
              <CircularProgress size={16} />
              <Typography variant="caption" color="text.secondary">AI is thinking…</Typography>
            </Box>
          )}
        </Box>

        {/* Input */}
        <Box sx={{ p: 1.5, borderTop: '1px solid #E5E7EB', display: 'flex', gap: 1 }}>
          <TextField
            size="small"
            fullWidth
            placeholder="Ask AI to modify the report…"
            value={chatInput}
            onChange={e => setChatInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void sendAIMessage(chatInput); } }}
            multiline
            maxRows={3}
          />
          <Button variant="contained" size="small" disabled={chatLoading || !chatInput.trim()} onClick={() => void sendAIMessage(chatInput)} sx={{ bgcolor: '#7C3AED', '&:hover': { bgcolor: '#6D28D9' }, minWidth: 36, px: 1 }}>
            <ChatIcon fontSize="small" />
          </Button>
        </Box>
      </Drawer>

      {/* Floating AI chat button when drawer closed */}
      {!chatOpen && (
        <Tooltip title="Open AI Report Assistant">
          <IconButton
            onClick={() => setChatOpen(true)}
            sx={{ position: 'fixed', bottom: 24, right: 24, bgcolor: '#7C3AED', color: '#fff', width: 52, height: 52, boxShadow: 4, '&:hover': { bgcolor: '#6D28D9' }, zIndex: 1300 }}
          >
            <SmartToyIcon />
          </IconButton>
        </Tooltip>
      )}

      {/* Snackbar */}
      <Snackbar open={snack.open} autoHideDuration={3000} onClose={() => setSnack(s => ({ ...s, open: false }))} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={snack.sev} onClose={() => setSnack(s => ({ ...s, open: false }))} sx={{ width: '100%' }}>
          {snack.msg}
        </Alert>
      </Snackbar>
    </Dialog>
  );
};

export default ReportBuilder;
