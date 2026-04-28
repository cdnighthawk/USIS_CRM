import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Popover,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import ViewWeekIcon from '@mui/icons-material/ViewWeek';
import CheckBoxIcon from '@mui/icons-material/CheckBox';
import CheckBoxOutlineBlankIcon from '@mui/icons-material/CheckBoxOutlineBlank';
import api from '../services/api';
import WageRateProjector from '../components/wage-rates/WageRateProjector';

// ─── Types ────────────────────────────────────────────────────────────────────

interface WageRateRow {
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
  fringes_subtotal: number;
  subtotal_straight_ot: number;
  fica: number;
  sdi: number;
  workman_comp: number;
  ui: number;
  futa: number;
  total_burden: number;
  total_billable_rate: number;
  comments?: string | null;
}

interface BurdenConfig {
  id: number;
  region: string | null;
  fica_pct: number;
  sdi_pct: number;
  workman_comp_pct: number;
  ui_pct: number;
  futa_pct: number;
  is_active: boolean;
  updated_at: string;
}

const BURDEN_FIELDS: { key: keyof BurdenConfig; label: string; hint: string }[] = [
  { key: 'workman_comp_pct', label: "Workers' Comp",  hint: 'e.g. 0.065 = 6.5%' },
  { key: 'fica_pct',         label: 'FICA',           hint: 'e.g. 0.0765 = 7.65%' },
  { key: 'sdi_pct',          label: 'SDI',            hint: 'e.g. 0.0128 = 1.28%' },
  { key: 'ui_pct',           label: 'UI',             hint: 'e.g. 0.034 = 3.4%' },
  { key: 'futa_pct',         label: 'FUTA',           hint: 'e.g. 0.006 = 0.6%' },
];

const n = (v: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const pct = (v: any) => `${(n(v) * 100).toFixed(4).replace(/\.?0+$/, '')}%`;

// ─── Column definitions ───────────────────────────────────────────────────────

type ColKey =
  | 'region' | 'sub_area' | 'year' | 'trade'
  | 'basic_hourly_rate' | 'health_welfare' | 'pension' | 'vacation_holiday'
  | 'other_payments' | 'training' | 'increase'
  | 'fringes_subtotal' | 'subtotal_straight_ot'
  | 'fica' | 'sdi' | 'workman_comp' | 'ui' | 'futa'
  | 'total_burden' | 'total_billable_rate';

interface ColDef {
  key: ColKey;
  label: string;
  group: 'Identity' | 'Inputs' | 'Calculated' | 'Burdens';
  align?: 'right';
  bold?: boolean;
  format?: (r: WageRateRow) => string;
}

const ALL_COLS: ColDef[] = [
  // Identity
  { key: 'region',             label: 'State',           group: 'Identity',    format: (r) => r.region },
  { key: 'sub_area',           label: 'Sub Region',      group: 'Identity',    format: (r) => r.sub_area || '-' },
  { key: 'year',               label: 'Year',             group: 'Identity',    format: (r) => String(r.year) },
  { key: 'trade',              label: 'Trade',            group: 'Identity',    format: (r) => r.trade },
  // Inputs
  { key: 'basic_hourly_rate',  label: 'Basic',            group: 'Inputs',      align: 'right', format: (r) => `$${n(r.basic_hourly_rate).toFixed(2)}` },
  { key: 'health_welfare',     label: 'Health & Welfare', group: 'Inputs',      align: 'right', format: (r) => `$${n(r.health_welfare).toFixed(2)}` },
  { key: 'pension',            label: 'Pension',          group: 'Inputs',      align: 'right', format: (r) => `$${n(r.pension).toFixed(2)}` },
  { key: 'vacation_holiday',   label: 'Vacation/Holiday', group: 'Inputs',      align: 'right', format: (r) => `$${n(r.vacation_holiday).toFixed(2)}` },
  { key: 'other_payments',     label: 'Other Payments',   group: 'Inputs',      align: 'right', format: (r) => `$${n(r.other_payments).toFixed(2)}` },
  { key: 'training',           label: 'Training',         group: 'Inputs',      align: 'right', format: (r) => `$${n(r.training).toFixed(2)}` },
  { key: 'increase',           label: 'Increase',         group: 'Inputs',      align: 'right', format: (r) => `$${n(r.increase).toFixed(2)}` },
  // Calculated subtotals
  { key: 'fringes_subtotal',   label: 'Fringes Subtotal', group: 'Calculated',  align: 'right', format: (r) => `$${n(r.fringes_subtotal).toFixed(2)}` },
  { key: 'subtotal_straight_ot', label: 'Subtotal S/OT',  group: 'Calculated',  align: 'right', format: (r) => `$${n(r.subtotal_straight_ot).toFixed(2)}` },
  { key: 'total_burden',       label: 'Total Burden',     group: 'Calculated',  align: 'right', format: (r) => `$${n(r.total_burden).toFixed(2)}` },
  { key: 'total_billable_rate', label: 'Total Billable',  group: 'Calculated',  align: 'right', bold: true, format: (r) => `$${n(r.total_billable_rate).toFixed(2)}` },
  // Burden breakdown
  { key: 'fica',               label: 'FICA',             group: 'Burdens',     align: 'right', format: (r) => `$${n(r.fica).toFixed(2)}` },
  { key: 'sdi',                label: 'SDI',              group: 'Burdens',     align: 'right', format: (r) => `$${n(r.sdi).toFixed(2)}` },
  { key: 'workman_comp',       label: "Work Comp",        group: 'Burdens',     align: 'right', format: (r) => `$${n(r.workman_comp).toFixed(2)}` },
  { key: 'ui',                 label: 'UI',               group: 'Burdens',     align: 'right', format: (r) => `$${n(r.ui).toFixed(2)}` },
  { key: 'futa',               label: 'FUTA',             group: 'Burdens',     align: 'right', format: (r) => `$${n(r.futa).toFixed(2)}` },
];

const DEFAULT_VISIBLE: ColKey[] = [
  'region', 'sub_area', 'year', 'trade',
  'basic_hourly_rate', 'fringes_subtotal', 'subtotal_straight_ot',
  'total_burden', 'total_billable_rate',
];

const LS_KEY = 'wagerate_visible_cols';

function loadVisibleCols(): Set<ColKey> {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed: ColKey[] = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return new Set(parsed);
    }
  } catch { /* ignore */ }
  return new Set(DEFAULT_VISIBLE);
}

// ─── Wage Rates Tab ───────────────────────────────────────────────────────────

const GROUPS: ColDef['group'][] = ['Identity', 'Inputs', 'Calculated', 'Burdens'];

const WageRatesTab: React.FC<{ onOpenProjector: () => void; refreshKey: number }> = ({ onOpenProjector, refreshKey }) => {
  const [rows, setRows]       = useState<WageRateRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState<string | null>(null);
  const [regionFilter, setRegionFilter] = useState('all');
  const [yearFilter, setYearFilter]     = useState('all');
  const [tradeFilter, setTradeFilter]   = useState('all');

  // Column visibility
  const [visibleCols, setVisibleCols] = useState<Set<ColKey>>(loadVisibleCols);
  const [colAnchor, setColAnchor]     = useState<HTMLButtonElement | null>(null);

  const toggleCol = (key: ColKey) => {
    setVisibleCols((prev) => {
      const next = new Set(prev);
      if (next.has(key)) { next.delete(key); } else { next.add(key); }
      localStorage.setItem(LS_KEY, JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const toggleGroup = (group: ColDef['group'], checked: boolean) => {
    setVisibleCols((prev) => {
      const next = new Set(prev);
      ALL_COLS.filter((c) => c.group === group).forEach((c) => {
        if (checked) next.add(c.key); else next.delete(c.key);
      });
      localStorage.setItem(LS_KEY, JSON.stringify(Array.from(next)));
      return next;
    });
  };

  const activeCols = ALL_COLS.filter((c) => visibleCols.has(c.key));

  const fetchRows = useCallback(async () => {
    try {
      setLoading(true); setError(null);
      const params = new URLSearchParams();
      if (regionFilter !== 'all') params.append('region', regionFilter);
      if (yearFilter   !== 'all') params.append('year',   yearFilter);
      if (tradeFilter  !== 'all') params.append('trade',  tradeFilter);
      const q = params.toString();
      const res = await api.get(`/estimates/wage-rates${q ? `?${q}` : ''}`);
      setRows((res?.data || []) as WageRateRow[]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Failed to load wage rates.');
    } finally {
      setLoading(false);
    }
  }, [regionFilter, yearFilter, tradeFilter]);

  useEffect(() => { fetchRows(); }, [fetchRows, refreshKey]);

  const regionOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.region))).sort(), [rows]);
  const yearOptions   = useMemo(() => Array.from(new Set(rows.map((r) => String(r.year)))).sort((a, b) => Number(b) - Number(a)), [rows]);
  const tradeOptions  = useMemo(() => Array.from(new Set(rows.map((r) => r.trade))).sort(), [rows]);

  return (
    <Box>
      {/* Filter bar + column picker button */}
      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Grid container spacing={1.5} alignItems="center">
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth size="small" select label="State" value={regionFilter} onChange={(e) => setRegionFilter(e.target.value)}>
              <MenuItem value="all">All</MenuItem>
              {regionOptions.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <TextField fullWidth size="small" select label="Year" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)}>
              <MenuItem value="all">All</MenuItem>
              {yearOptions.map((y) => <MenuItem key={y} value={y}>{y}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <TextField fullWidth size="small" select label="Trade" value={tradeFilter} onChange={(e) => setTradeFilter(e.target.value)}>
              <MenuItem value="all">All</MenuItem>
              {tradeOptions.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, md: 2 }} sx={{ display: 'flex', justifyContent: { xs: 'flex-start', md: 'flex-end' }, gap: 1, flexWrap: 'wrap' }}>
            <Button
              size="small"
              variant="contained"
              color="primary"
              onClick={onOpenProjector}
              sx={{ whiteSpace: 'nowrap' }}
            >
              Create Next Year Rates
            </Button>
            <Tooltip title="Choose columns">
              <Button
                size="small" variant="outlined"
                startIcon={<ViewWeekIcon />}
                onClick={(e) => setColAnchor(e.currentTarget)}
                sx={{ whiteSpace: 'nowrap' }}
              >
                Columns{visibleCols.size !== ALL_COLS.length ? ` (${visibleCols.size})` : ''}
              </Button>
            </Tooltip>
          </Grid>
        </Grid>
      </Paper>

      {/* Column picker popover */}
      <Popover
        open={Boolean(colAnchor)}
        anchorEl={colAnchor}
        onClose={() => setColAnchor(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
      >
        <Box sx={{ p: 2, width: 280, maxHeight: 500, overflowY: 'auto' }}>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="subtitle2">Visible columns</Typography>
            <Stack direction="row" spacing={1}>
              <Button size="small" onClick={() => {
                const all = new Set(ALL_COLS.map((c) => c.key));
                setVisibleCols(all);
                localStorage.setItem(LS_KEY, JSON.stringify(Array.from(all)));
              }}>All</Button>
              <Button size="small" onClick={() => {
                const def = new Set(DEFAULT_VISIBLE);
                setVisibleCols(def);
                localStorage.setItem(LS_KEY, JSON.stringify(Array.from(def)));
              }}>Reset</Button>
            </Stack>
          </Stack>
          {GROUPS.map((group, gi) => {
            const cols = ALL_COLS.filter((c) => c.group === group);
            const allOn = cols.every((c) => visibleCols.has(c.key));
            const someOn = cols.some((c) => visibleCols.has(c.key));
            return (
              <Box key={group}>
                {gi > 0 && <Divider sx={{ my: 1 }} />}
                {/* Group header checkbox */}
                <FormControlLabel
                  sx={{ mb: 0 }}
                  control={
                    <Checkbox
                      size="small"
                      checked={allOn}
                      indeterminate={!allOn && someOn}
                      onChange={(e) => toggleGroup(group, e.target.checked)}
                      icon={<CheckBoxOutlineBlankIcon fontSize="small" />}
                      checkedIcon={<CheckBoxIcon fontSize="small" />}
                    />
                  }
                  label={<Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5 }}>{group}</Typography>}
                />
                {/* Individual column checkboxes */}
                <Box sx={{ pl: 2 }}>
                  {cols.map((col) => (
                    <FormControlLabel
                      key={col.key}
                      sx={{ display: 'flex', mb: 0 }}
                      control={
                        <Checkbox
                          size="small"
                          checked={visibleCols.has(col.key)}
                          onChange={() => toggleCol(col.key)}
                          icon={<CheckBoxOutlineBlankIcon fontSize="small" />}
                          checkedIcon={<CheckBoxIcon fontSize="small" />}
                        />
                      }
                      label={<Typography variant="body2">{col.label}</Typography>}
                    />
                  ))}
                </Box>
              </Box>
            );
          })}
        </Box>
      </Popover>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ overflow: 'auto' }}>
        {loading ? (
          <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}><CircularProgress size={26} /></Box>
        ) : (
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                {activeCols.map((col) => (
                  <TableCell key={col.key} align={col.align}>{col.label}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={activeCols.length} sx={{ color: 'text.secondary' }}>No wage rate data found.</TableCell>
                </TableRow>
              )}
              {rows.map((r) => (
                <TableRow key={r.id} hover>
                  {activeCols.map((col) => (
                    <TableCell key={col.key} align={col.align}>
                      {col.bold ? <strong>{col.format!(r)}</strong> : col.format!(r)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>
    </Box>
  );
};

// ─── Burden Config Tab ────────────────────────────────────────────────────────

const EMPTY_FORM = { region: '', fica_pct: '0.0765', sdi_pct: '0.0128', workman_comp_pct: '0.0650', ui_pct: '0.0340', futa_pct: '0.0060' };

const BurdenConfigTab: React.FC = () => {
  const [rows, setRows]         = useState<BurdenConfig[]>([]);
  const [loading, setLoading]   = useState(false);
  const [saving, setSaving]     = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [toast, setToast]       = useState<string | null>(null);
  const [dialogOpen, setDialog] = useState(false);
  const [editTarget, setEdit]   = useState<BurdenConfig | null>(null);
  const [form, setForm]         = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });

  const fetchRows = useCallback(async () => {
    try {
      setLoading(true); setError(null);
      const res = await api.get('/estimates/burden-config');
      setRows((res?.data || []) as BurdenConfig[]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Failed to load burden config.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openNew = () => {
    setEdit(null);
    setForm({ ...EMPTY_FORM });
    setDialog(true);
  };

  const openEdit = (row: BurdenConfig) => {
    setEdit(row);
    setForm({
      region:           row.region ?? '',
      fica_pct:         String(row.fica_pct),
      sdi_pct:          String(row.sdi_pct),
      workman_comp_pct: String(row.workman_comp_pct),
      ui_pct:           String(row.ui_pct),
      futa_pct:         String(row.futa_pct),
    });
    setDialog(true);
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      const payload = {
        region:           form.region.trim() || null,
        fica_pct:         Number(form.fica_pct),
        sdi_pct:          Number(form.sdi_pct),
        workman_comp_pct: Number(form.workman_comp_pct),
        ui_pct:           Number(form.ui_pct),
        futa_pct:         Number(form.futa_pct),
      };
      if (editTarget) {
        await api.put(`/estimates/burden-config/${editTarget.id}`, payload);
      } else {
        await api.post('/estimates/burden-config', payload);
      }
      setDialog(false);
      setToast(editTarget ? 'Burden config updated.' : 'New burden config created.');
      fetchRows();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const f = (key: keyof typeof EMPTY_FORM) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary">
          Burden rates are applied as a percentage of the subtotal (Basic + Fringes + Increase).
          Region-specific rows override the global default.
        </Typography>
        <Button startIcon={<AddIcon />} variant="contained" size="small" onClick={openNew}>
          Add Region Override
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined" sx={{ overflow: 'auto' }}>
        {loading ? (
          <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}><CircularProgress size={26} /></Box>
        ) : (
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Region</TableCell>
                <TableCell align="right">Workers' Comp</TableCell>
                <TableCell align="right">FICA</TableCell>
                <TableCell align="right">SDI</TableCell>
                <TableCell align="right">UI</TableCell>
                <TableCell align="right">FUTA</TableCell>
                <TableCell align="right">Total Burden %</TableCell>
                <TableCell align="center">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={8} sx={{ color: 'text.secondary' }}>No burden config rows.</TableCell></TableRow>
              )}
              {rows.map((r) => {
                const total = n(r.fica_pct) + n(r.sdi_pct) + n(r.workman_comp_pct) + n(r.ui_pct) + n(r.futa_pct);
                return (
                  <TableRow key={r.id} hover sx={r.region === null ? { bgcolor: 'action.hover' } : {}}>
                    <TableCell>
                      {r.region === null
                        ? <><strong>Global Default</strong> <Chip size="small" label="fallback" /></>
                        : r.region}
                    </TableCell>
                    <TableCell align="right"><strong>{pct(r.workman_comp_pct)}</strong></TableCell>
                    <TableCell align="right">{pct(r.fica_pct)}</TableCell>
                    <TableCell align="right">{pct(r.sdi_pct)}</TableCell>
                    <TableCell align="right">{pct(r.ui_pct)}</TableCell>
                    <TableCell align="right">{pct(r.futa_pct)}</TableCell>
                    <TableCell align="right">{pct(total)}</TableCell>
                    <TableCell align="center">
                      <Tooltip title="Edit rates">
                        <IconButton size="small" onClick={() => openEdit(r)}><EditIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Paper>

      {/* Edit / Create dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialog(false)} maxWidth="xs" fullWidth>
        <DialogTitle>{editTarget ? `Edit — ${editTarget.region ?? 'Global Default'}` : 'Add Region Burden Override'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {!editTarget && (
              <TextField
                fullWidth size="small" label="Region name"
                placeholder="e.g. LARiverside  (leave blank for global default)"
                value={form.region}
                onChange={f('region')}
              />
            )}
            {BURDEN_FIELDS.map(({ key, label, hint }) => (
              <TextField
                key={key} fullWidth size="small"
                label={label} helperText={hint}
                value={form[key as keyof typeof EMPTY_FORM]}
                onChange={f(key as keyof typeof EMPTY_FORM)}
                inputProps={{ step: '0.0001', type: 'number' }}
              />
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleSave} disabled={saving}>
            {saving ? <CircularProgress size={16} /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  );
};

// ─── CA ZIP / County Lookup Tab ──────────────────────────────────────────────

interface ZipMappingRow {
  id: number;
  zip_code: string;
  county_name: string;
  wage_code: string;
  state_abbrev: string;
  effective_year: number;
  updated_at: string;
}

interface CountyMappingRow {
  id: number;
  county_name: string;
  state_abbrev: string;
  region: string;
  sub_area?: string | null;
  determination?: string | null;
  effective_year: number;
  updated_at: string;
}

const CaZipLookupTab: React.FC = () => {
  const [subTab, setSubTab] = useState(0);
  const [zipRows, setZipRows] = useState<ZipMappingRow[]>([]);
  const [countyRows, setCountyRows] = useState<CountyMappingRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const fetchAll = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [zipRes, countyRes] = await Promise.all([
        api.get('/estimates/wage-rates/zip-mapping?state=CA'),
        api.get('/estimates/wage-rates/county-mapping?state=CA'),
      ]);
      setZipRows((zipRes?.data || []) as ZipMappingRow[]);
      setCountyRows((countyRes?.data || []) as CountyMappingRow[]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Failed to load data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const filteredZip = useMemo(() => {
    const q = search.toLowerCase();
    return zipRows.filter((r) =>
      !q || r.zip_code.includes(q) || r.county_name.toLowerCase().includes(q) || r.wage_code.toLowerCase().includes(q)
    );
  }, [zipRows, search]);

  const filteredCounty = useMemo(() => {
    const q = search.toLowerCase();
    return countyRows.filter((r) =>
      !q || r.county_name.toLowerCase().includes(q) || r.region.toLowerCase().includes(q) || (r.sub_area || '').toLowerCase().includes(q) || (r.determination || '').toLowerCase().includes(q)
    );
  }, [countyRows, search]);

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 2 }}>
        <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
          CA ZIP codes and counties mapped to prevailing wage regions. Used to auto-resolve labor rates on project imports.
        </Typography>
        <TextField
          size="small" placeholder="Search…" value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ width: 220 }}
        />
        <Button size="small" variant="outlined" onClick={fetchAll} disabled={loading}>Refresh</Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Tabs value={subTab} onChange={(_, v) => setSubTab(v)} sx={{ mb: 2 }} textColor="secondary" indicatorColor="secondary">
        <Tab label={`ZIP Codes (${zipRows.length})`} />
        <Tab label={`County → Region (${countyRows.length})`} />
      </Tabs>

      <Paper variant="outlined" sx={{ overflow: 'auto' }}>
        {loading ? (
          <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}><CircularProgress size={26} /></Box>
        ) : subTab === 0 ? (
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>ZIP Code</TableCell>
                <TableCell>County</TableCell>
                <TableCell>Wage Code</TableCell>
                <TableCell>State</TableCell>
                <TableCell align="right">Year</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredZip.length === 0 && (
                <TableRow><TableCell colSpan={5} sx={{ color: 'text.secondary' }}>No ZIP mapping data.</TableCell></TableRow>
              )}
              {filteredZip.map((r) => (
                <TableRow key={r.id} hover>
                  <TableCell><strong>{r.zip_code}</strong></TableCell>
                  <TableCell>{r.county_name}</TableCell>
                  <TableCell><Chip size="small" label={r.wage_code} /></TableCell>
                  <TableCell>{r.state_abbrev}</TableCell>
                  <TableCell align="right">{r.effective_year}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>County</TableCell>
                <TableCell>Region</TableCell>
                <TableCell>Sub-Area</TableCell>
                <TableCell>Determination</TableCell>
                <TableCell>State</TableCell>
                <TableCell align="right">Year</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredCounty.length === 0 && (
                <TableRow><TableCell colSpan={6} sx={{ color: 'text.secondary' }}>No county mapping data.</TableCell></TableRow>
              )}
              {filteredCounty.map((r) => (
                <TableRow key={r.id} hover>
                  <TableCell sx={{ textTransform: 'capitalize' }}>{r.county_name}</TableCell>
                  <TableCell>{r.region}</TableCell>
                  <TableCell>{r.sub_area || '-'}</TableCell>
                  <TableCell><Typography variant="caption" sx={{ fontFamily: 'monospace' }}>{r.determination || '-'}</Typography></TableCell>
                  <TableCell>{r.state_abbrev}</TableCell>
                  <TableCell align="right">{r.effective_year}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Paper>
    </Box>
  );
};

// ─── LLM Config Tab ──────────────────────────────────────────────────────────

const LLMConfigTab: React.FC = () => {
  const [provider, setProvider] = useState('openai');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('gpt-4o-mini');
  const [baseUrl, setBaseUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const fetchConfig = useCallback(async () => {
    try {
      setLoading(true);
      const res = await api.get('/estimates/llm-config');
      const d = res?.data;
      if (d) {
        setProvider(d.provider || 'openai');
        setModel(d.model || 'gpt-4o-mini');
        setBaseUrl(d.base_url || '');
        setConfigured(d.api_key_set || d.env_key_available || false);
      }
    } catch (e: any) {
      setError(e?.message || 'Failed to load LLM config');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const handleProviderChange = (p: string) => {
    setProvider(p);
    if (p === 'grok') { setModel('grok-beta'); setBaseUrl('https://api.x.ai/v1'); }
    else if (p === 'openai') { setModel('gpt-4o-mini'); setBaseUrl(''); }
  };

  const handleSave = async () => {
    if (!apiKey && !configured) return;
    try {
      setSaving(true);
      setError(null);
      await api.post('/estimates/llm-config', { provider, api_key: apiKey, model, base_url: baseUrl || null });
      setToast('LLM configuration saved.');
      setApiKey('');
      setConfigured(true);
      fetchConfig();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        Configure an OpenAI-compatible LLM provider to enable natural language instruction parsing in the
        wage rate projector. Complex instructions will be intelligently interpreted.
        Falls back to rule-based parsing if the API call fails or no LLM is configured.
      </Typography>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {configured ? (
        <Alert severity="success" sx={{ mb: 2 }}>
          LLM is currently configured and active. Enter a new API key below to rotate it.
        </Alert>
      ) : (
        <Alert severity="info" sx={{ mb: 2 }}>
          No LLM configured. You can also set&nbsp;<strong>LLM_API_KEY</strong>,&nbsp;
          <strong>LLM_PROVIDER</strong>, and&nbsp;<strong>LLM_MODEL</strong>&nbsp;
          as environment variables on the server.
        </Alert>
      )}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}><CircularProgress /></Box>
      ) : (
        <Paper variant="outlined" sx={{ p: 3, maxWidth: 560 }}>
          <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: 600 }}>Provider Settings</Typography>
          <Stack spacing={2}>
            <TextField
              select fullWidth size="small" label="Provider"
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value)}
            >
              <MenuItem value="openai">OpenAI (gpt-4o-mini, gpt-4o, …)</MenuItem>
              <MenuItem value="grok">Grok / xAI (grok-beta, grok-2)</MenuItem>
              <MenuItem value="custom">Custom (OpenAI-compatible endpoint)</MenuItem>
            </TextField>

            <TextField
              fullWidth size="small" label="Model"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              helperText={
                provider === 'openai' ? 'e.g. gpt-4o-mini (fast & cheap) or gpt-4o' :
                provider === 'grok'   ? 'e.g. grok-beta or grok-2' :
                'Model name as expected by the API'
              }
            />

            <TextField
              fullWidth size="small" label="Base URL override"
              value={baseUrl}
              placeholder={provider === 'grok' ? 'https://api.x.ai/v1' : 'Leave blank for OpenAI default'}
              onChange={(e) => setBaseUrl(e.target.value)}
              helperText="Required for Grok or custom providers; leave blank for OpenAI"
            />

            <TextField
              fullWidth size="small"
              label={configured ? 'New API Key (leave blank to keep existing)' : 'API Key'}
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={configured ? '••••••••••••••• (key already set)' : 'sk-…  or  xai-…'}
              helperText="Stored in the database. Use the LLM_API_KEY env variable for higher security."
            />
          </Stack>

          <Stack direction="row" spacing={1} sx={{ mt: 2.5 }}>
            <Button
              variant="contained"
              onClick={handleSave}
              disabled={saving || (!apiKey && !configured)}
            >
              {saving ? <CircularProgress size={16} /> : (configured ? 'Update Config' : 'Save LLM Config')}
            </Button>
            <Button variant="outlined" onClick={fetchConfig} disabled={loading}>Refresh</Button>
          </Stack>
        </Paper>
      )}

      <Snackbar
        open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)}
        message={toast}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      />
    </Box>
  );
};

// ─── Page shell ──────────────────────────────────────────────────────────────

const WageRatesPage: React.FC = () => {
  const [tab, setTab] = useState(0);
  const [projectorOpen, setProjectorOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <Box sx={{ p: 3 }}>
      <Paper variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack spacing={0.5}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>Wage Rates & Burden Config</Typography>
          <Typography variant="body2" color="text.secondary">
            Union wage rates and employer burden percentages used for automatic labor pricing in PlanSwift imports.
          </Typography>
        </Stack>
      </Paper>

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ mb: 2 }}>
        <Tab label="Wage Rates" />
        <Tab label="Burden Rates by Region" />
        <Tab label="CA ZIP / County Lookup" />
        <Tab label="LLM Config" />
      </Tabs>

      {tab === 0 && <WageRatesTab onOpenProjector={() => setProjectorOpen(true)} refreshKey={refreshKey} />}
      {tab === 1 && <BurdenConfigTab />}
      {tab === 2 && <CaZipLookupTab />}
      {tab === 3 && <LLMConfigTab />}

      <WageRateProjector
        open={projectorOpen}
        onClose={() => setProjectorOpen(false)}
        onSaved={() => setRefreshKey((k) => k + 1)}
      />
    </Box>
  );
};

export default WageRatesPage;
