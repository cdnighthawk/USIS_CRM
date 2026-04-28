import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  AlertTitle,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  Grid,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DownloadIcon from '@mui/icons-material/Download';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import HistoryIcon from '@mui/icons-material/History';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import api from '../../services/api';

type SourceMode = 'select' | 'csv';

interface BaseRow {
  id: number;
  region: string;
  sub_area?: string | null;
  year: number;
  trade: string;
  basic_hourly_rate: number;
  health_welfare: number;
  pension: number;
  vacation_holiday: number;
  other_payments: number;
  training: number;
  increase: number;
}

interface ProjectedRow extends BaseRow {
  fringes_subtotal: number;
  subtotal_straight_ot: number;
  fica: number;
  sdi: number;
  workman_comp: number;
  ui: number;
  futa: number;
  total_burden: number;
  total_billable_rate: number;
  audit_note?: string;
  projected_from?: BaseRow & {
    fringes_subtotal: number;
    subtotal_straight_ot: number;
    total_billable_rate: number;
  };
}

interface WageRateProjectorProps {
  open: boolean;
  onClose: () => void;
  onSaved?: () => Promise<void> | void;
}

interface ProjectionJob {
  id: number;
  triggered_by: string | null;
  instructions: string | null;
  row_count: number;
  status: string;
  llm_used: boolean;
  llm_explanation: string | null;
  projection_config: Record<string, any> | null;
  created_at: string;
}

interface CsvValidationError {
  row: number;
  field: string;
  error: string;
}

const money = (v: any) => `$${(Number(v) || 0).toFixed(2)}`;

/** Resolve the API base URL the same way api.ts does, for direct download links. */
const getApiBase = () => {
  const isDev = !!(import.meta as any)?.env?.DEV;
  return (import.meta as any)?.env?.VITE_API_BASE_URL
    || (isDev ? '/api' : `${window.location.protocol}//${window.location.hostname}:5000/api`);
};

const WageRateProjector: React.FC<WageRateProjectorProps> = ({ open, onClose, onSaved }) => {
  const [sourceMode, setSourceMode] = useState<SourceMode>('select');
  const [rows, setRows] = useState<BaseRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [csvText, setCsvText] = useState('');
  const [instructions, setInstructions] = useState('Suggest next year rates with a 4% overall increase');

  const [percentWage, setPercentWage] = useState(0.04);
  const [percentFringe, setPercentFringe] = useState(0.04);
  const [fixedWage, setFixedWage] = useState(0);
  const [fixedFringe, setFixedFringe] = useState(0);

  const [preview, setPreview] = useState<ProjectedRow[]>([]);
  const [loadingRows, setLoadingRows] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Projection jobs audit history
  const [projectionJobs, setProjectionJobs] = useState<ProjectionJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [jobsExpanded, setJobsExpanded] = useState(false);
  // CSV validation feedback
  const [validationErrors, setValidationErrors] = useState<CsvValidationError[]>([]);
  // LLM status
  const [llmAvailable, setLlmAvailable] = useState(false);
  const [llmProvider, setLlmProvider] = useState('openai');
  const [llmExplanation, setLlmExplanation] = useState<string | null>(null);

  const grouped = useMemo(() => {
    const m = new Map<string, BaseRow[]>();
    rows.forEach((r) => {
      const k = `${r.region} | ${r.trade}`;
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    });
    return Array.from(m.entries());
  }, [rows]);

  const loadProjectionJobs = useCallback(async () => {
    try {
      setLoadingJobs(true);
      const res = await api.get('/estimates/wage-rates/projection-jobs?limit=10');
      setProjectionJobs((res?.data || []) as ProjectionJob[]);
    } catch {
      // Non-critical — ignore
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  const checkLlm = useCallback(async () => {
    try {
      const res = await api.get('/estimates/llm-config');
      const cfg = res?.data;
      setLlmAvailable(cfg?.api_key_set || cfg?.env_key_available || false);
      setLlmProvider(cfg?.provider || 'openai');
    } catch {
      setLlmAvailable(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMessage(null);
    setPreview([]);
    setValidationErrors([]);
    setLlmExplanation(null);

    const load = async () => {
      try {
        setLoadingRows(true);
        const res = await api.get('/estimates/wage-rates');
        setRows((res?.data || []) as BaseRow[]);
      } catch (e: any) {
        setError(e?.response?.data?.error || e?.message || 'Failed to load wage rates');
      } finally {
        setLoadingRows(false);
      }
    };

    load();
    loadProjectionJobs();
    checkLlm();
  }, [open, loadProjectionJobs, checkLlm]);

  const toggleId = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const onCsvFile = async (file?: File | null) => {
    if (!file) return;
    const txt = await file.text();
    setCsvText(txt);
    setSourceMode('csv');
  };

  const buildPayload = () => ({
    source_ids: sourceMode === 'select' ? selectedIds : undefined,
    csv_text: sourceMode === 'csv' ? csvText : undefined,
    instructions,
    projection_config: {
      percent_wage: percentWage,
      percent_fringe: percentFringe,
      fixed_wage: fixedWage,
      fixed_fringe_total: fixedFringe,
      apply_to_increase: true,
    },
  });

  const previewProjection = async () => {
    try {
      setError(null);
      setMessage(null);
      setValidationErrors([]);
      setLlmExplanation(null);
      setPreviewing(true);
      const res = await api.post('/estimates/wage-rates/project-next-year', buildPayload());
      if (res?.validation_errors?.length) {
        setValidationErrors(res.validation_errors as CsvValidationError[]);
      }
      setPreview((res?.data || []) as ProjectedRow[]);
      if (res?.llm_used && res?.llm_explanation) {
        setLlmExplanation(res.llm_explanation);
      }
      const mode = res?.llm_used ? '\u2728 AI (LLM) interpreted your instructions.' : 'Rules-based projection applied.';
      setMessage(`Projected ${res?.count || 0} row(s). ${mode} Review and confirm save.`);
    } catch (e: any) {
      const errData = e?.response?.data;
      if (errData?.validation_errors?.length) {
        setValidationErrors(errData.validation_errors as CsvValidationError[]);
      }
      setError(errData?.error || e?.message || 'Projection failed');
    } finally {
      setPreviewing(false);
    }
  };

  const saveProjection = async () => {
    if (!preview.length) return;
    try {
      setSaving(true);
      setError(null);
      const res = await api.post('/estimates/wage-rates/bulk-upsert-projected', {
        rows: preview,
        instructions,
        triggered_by: 'admin-wage-rates',
        llm_used: llmExplanation !== null,
        llm_explanation: llmExplanation || '',
        source_ids: sourceMode === 'select' ? selectedIds : [],
        projection_config: {
          percent_wage: percentWage,
          percent_fringe: percentFringe,
          fixed_wage: fixedWage,
          fixed_fringe_total: fixedFringe,
        },
      });
      setMessage(`Saved ${res?.count || preview.length} projected rate(s). Job #${res?.projection_job_id ?? '?'} logged.`);
      setPreview([]);
      await loadProjectionJobs();
      if (onSaved) await onSaved();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Save failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xl" fullWidth>
      <DialogTitle>
        <Stack direction="row" spacing={1} alignItems="center">
          <AutoAwesomeIcon color="primary" />
          <span>Create Next Year Rates (AI Assist)</span>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          {message && <Alert severity="success">{message}</Alert>}

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 4 }}>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>Source</Typography>
                <FormControl>
                  <RadioGroup value={sourceMode} onChange={(e) => setSourceMode(e.target.value as SourceMode)}>
                    <FormControlLabel value="select" control={<Radio />} label="Select existing rates" />
                    <FormControlLabel value="csv" control={<Radio />} label="Upload / paste CSV" />
                  </RadioGroup>
                </FormControl>
              </Grid>

              <Grid size={{ xs: 12, md: 8 }}>
                {sourceMode === 'csv' ? (
                  <Stack spacing={1}>
                    <Stack direction="row" spacing={1}>
                      <Button component="label" variant="outlined" startIcon={<UploadFileIcon />} size="small">
                        Upload CSV
                        <input hidden type="file" accept=".csv,text/csv" onChange={(e) => onCsvFile(e.target.files?.[0])} />
                      </Button>
                      <Button
                        variant="outlined"
                        size="small"
                        startIcon={<DownloadIcon />}
                        component="a"
                        href={`${getApiBase()}/estimates/wage-rates/csv-template`}
                        download="wage_rates_template.csv"
                      >
                        Download Template
                      </Button>
                    </Stack>
                    <TextField
                      multiline
                      minRows={6}
                      placeholder="Paste simplified CSV here (region,sub_area,year,trade,basic_hourly_rate,health_welfare,pension,vacation_holiday,other_payments,training,increase)"
                      value={csvText}
                      onChange={(e) => setCsvText(e.target.value)}
                    />
                    {validationErrors.length > 0 && (
                      <Alert severity="warning">
                        <AlertTitle>CSV Issues ({validationErrors.length})</AlertTitle>
                        <Box component="ul" sx={{ m: 0, pl: 2 }}>
                          {validationErrors.slice(0, 8).map((err, i) => (
                            <li key={i}>Row {err.row} — <strong>{err.field}</strong>: {err.error}</li>
                          ))}
                          {validationErrors.length > 8 && <li>…and {validationErrors.length - 8} more</li>}
                        </Box>
                      </Alert>
                    )}
                  </Stack>
                ) : (
                  <Paper variant="outlined" sx={{ maxHeight: 230, overflow: 'auto' }}>
                    {loadingRows ? (
                      <Box sx={{ p: 2, display: 'flex', justifyContent: 'center' }}><CircularProgress size={24} /></Box>
                    ) : (
                      <Table size="small" stickyHeader>
                        <TableHead>
                          <TableRow>
                            <TableCell>Select</TableCell>
                            <TableCell>State</TableCell>
                            <TableCell>Sub Region</TableCell>
                            <TableCell>Year</TableCell>
                            <TableCell>Trade</TableCell>
                            <TableCell align="right">Billable</TableCell>
                          </TableRow>
                        </TableHead>
                        <TableBody>
                          {rows.map((r) => (
                            <TableRow key={r.id} hover>
                              <TableCell>
                                <input type="checkbox" checked={selectedIds.includes(r.id)} onChange={() => toggleId(r.id)} />
                              </TableCell>
                              <TableCell>{r.region}</TableCell>
                              <TableCell>{r.sub_area || '-'}</TableCell>
                              <TableCell>{r.year}</TableCell>
                              <TableCell>{r.trade}</TableCell>
                              <TableCell align="right">{money((r as any).total_billable_rate)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    )}
                  </Paper>
                )}
              </Grid>
            </Grid>
          </Paper>

          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>AI Assist / Projection Guidance</Typography>
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  label="Instruction"
                  placeholder="e.g., add $4 to wages and $1.50 to fringes"
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Wage % Increase"
                  value={percentWage}
                  inputProps={{ step: '0.001' }}
                  onChange={(e) => setPercentWage(Number(e.target.value) || 0)}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Fringe % Increase"
                  value={percentFringe}
                  inputProps={{ step: '0.001' }}
                  onChange={(e) => setPercentFringe(Number(e.target.value) || 0)}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Fixed Wage Delta ($/hr)"
                  value={fixedWage}
                  inputProps={{ step: '0.01' }}
                  onChange={(e) => setFixedWage(Number(e.target.value) || 0)}
                />
              </Grid>
              <Grid size={{ xs: 12, md: 3 }}>
                <TextField
                  fullWidth
                  type="number"
                  label="Fixed Fringe Delta Total ($/hr)"
                  value={fixedFringe}
                  inputProps={{ step: '0.01' }}
                  onChange={(e) => setFixedFringe(Number(e.target.value) || 0)}
                />
              </Grid>
            </Grid>

            <Stack direction="row" spacing={1} sx={{ mt: 1.5 }} alignItems="center">
              <Button variant="contained" startIcon={<AutoAwesomeIcon />} onClick={previewProjection} disabled={previewing}>
                {previewing ? 'Projecting…' : 'Apply AI Suggestion'}
              </Button>
              {llmAvailable
                ? <Chip icon={<CheckCircleIcon />} size="small" color="success" label={`${llmProvider} connected`} />
                : <Chip size="small" label="Rule-based (configure LLM below for AI parsing)" variant="outlined" />
              }
            </Stack>
            {llmExplanation && (
              <Alert severity="info" icon={<AutoAwesomeIcon />} sx={{ mt: 1 }}>
                <strong>AI interpretation:</strong> {llmExplanation}
              </Alert>
            )}
          </Paper>

          {preview.length > 0 && (
            <Paper variant="outlined" sx={{ p: 1.5 }}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>Preview Diff (Current → Next Year)</Typography>
              <Paper variant="outlined" sx={{ maxHeight: 290, overflow: 'auto' }}>
                <Table size="small" stickyHeader>
                  <TableHead>
                    <TableRow>
                      <TableCell>State</TableCell>
                      <TableCell>Sub Region</TableCell>
                      <TableCell>Trade</TableCell>
                      <TableCell>Year</TableCell>
                      <TableCell align="right">Basic (old → new)</TableCell>
                      <TableCell align="right">Fringes (old → new)</TableCell>
                      <TableCell align="right">Billable (old → new)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.map((r, i) => {
                      const old = r.projected_from;
                      return (
                        <TableRow key={`${r.region}-${r.sub_area || 'default'}-${r.year}-${i}`}>
                          <TableCell>{r.region}</TableCell>
                          <TableCell>{r.sub_area || '-'}</TableCell>
                          <TableCell>{r.trade}</TableCell>
                          <TableCell>{r.year}</TableCell>
                          <TableCell align="right">
                            <span style={{ color: '#666' }}>{money(old?.basic_hourly_rate)}</span>
                            <strong style={{ color: '#0a7d2a', marginLeft: 6 }}>{money(r.basic_hourly_rate)}</strong>
                          </TableCell>
                          <TableCell align="right">
                            <span style={{ color: '#666' }}>{money(old?.fringes_subtotal)}</span>
                            <strong style={{ color: '#0a7d2a', marginLeft: 6 }}>{money(r.fringes_subtotal)}</strong>
                          </TableCell>
                          <TableCell align="right">
                            <span style={{ color: '#666' }}>{money(old?.total_billable_rate)}</span>
                            <strong style={{ color: '#0a7d2a', marginLeft: 6 }}>{money(r.total_billable_rate)}</strong>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Paper>
            </Paper>
          )}

          <Accordion
            expanded={jobsExpanded}
            onChange={() => setJobsExpanded((v) => !v)}
            variant="outlined"
            sx={{ '&:before': { display: 'none' } }}
          >
            <AccordionSummary expandIcon={<ExpandMoreIcon />}>
              <Stack direction="row" spacing={1} alignItems="center">
                <HistoryIcon fontSize="small" color="action" />
                <Typography variant="subtitle2">Recent Projection Runs</Typography>
                {projectionJobs.length > 0 && <Chip size="small" label={projectionJobs.length} />}
              </Stack>
            </AccordionSummary>
            <AccordionDetails sx={{ p: 0 }}>
              {loadingJobs ? (
                <Box sx={{ p: 2, display: 'flex', justifyContent: 'center' }}><CircularProgress size={20} /></Box>
              ) : projectionJobs.length === 0 ? (
                <Box sx={{ p: 2 }}>
                  <Typography variant="body2" color="text.secondary">No projection runs yet.</Typography>
                </Box>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Date</TableCell>
                      <TableCell>By</TableCell>
                      <TableCell>Instructions</TableCell>
                      <TableCell align="center">Rows</TableCell>
                      <TableCell align="center">AI Used</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {projectionJobs.map((j) => (
                      <TableRow key={j.id} hover>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{new Date(j.created_at).toLocaleString()}</TableCell>
                        <TableCell>{j.triggered_by || '—'}</TableCell>
                        <TableCell sx={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <Tooltip title={j.instructions || ''} placement="top">
                            <span>{j.instructions || '—'}</span>
                          </Tooltip>
                        </TableCell>
                        <TableCell align="center">{j.row_count}</TableCell>
                        <TableCell align="center">
                          {j.llm_used
                            ? <Chip size="small" color="primary" label="AI" icon={<AutoAwesomeIcon />} />
                            : <span>—</span>}
                        </TableCell>
                        <TableCell>
                          <Chip size="small" label={j.status}
                            color={j.status === 'completed' ? 'success' : 'error'} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </AccordionDetails>
          </Accordion>

          <Divider />
          <Typography variant="caption" color="text.secondary">
            Saving writes wage rates + recalculated burdens immediately. New rows are instantly available to estimates and PlanSwift imports.
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" color="primary" onClick={saveProjection} disabled={saving || !preview.length}>
          {saving ? 'Saving…' : 'Save Projected Rates'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default WageRateProjector;
