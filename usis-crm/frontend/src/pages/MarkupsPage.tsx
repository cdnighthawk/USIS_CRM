import React, { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  FormGroup,
  Grid,
  InputAdornment,
  Paper,
  Slider,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import { Info as InfoIcon, RestartAlt as ResetIcon, Save as SaveIcon } from '@mui/icons-material';
import api from '../services/api';

// ─── types ───────────────────────────────────────────────────────────────────

interface MarkupDefaults {
  overall_markup_percent: number;
  material_markup_percent: number;
  labor_markup_percent: number;
  subcontractor_markup_percent: number;
  equipment_markup_percent: number;
  other_markup_percent: number;
  contingency_percent: number;
  overhead_percent: number;
  profit_percent: number;
  tax_rate_percent: number;
  tax_apply_material: number;
  tax_apply_labor: number;
  tax_apply_subcontractor: number;
  tax_apply_equipment: number;
  tax_apply_other: number;
  tax_area_name: string;
}

type MarkupKey = keyof MarkupDefaults;
type NumericMarkupKey = Exclude<MarkupKey, 'tax_area_name'>;

const SYSTEM_DEFAULT = 30;

const EMPTY: MarkupDefaults = {
  overall_markup_percent: SYSTEM_DEFAULT,
  material_markup_percent: SYSTEM_DEFAULT,
  labor_markup_percent: SYSTEM_DEFAULT,
  subcontractor_markup_percent: SYSTEM_DEFAULT,
  equipment_markup_percent: SYSTEM_DEFAULT,
  other_markup_percent: SYSTEM_DEFAULT,
  contingency_percent: 0,
  overhead_percent: 0,
  profit_percent: 0,
  tax_rate_percent: 0,
  tax_apply_material: 1,
  tax_apply_labor: 0,
  tax_apply_subcontractor: 0,
  tax_apply_equipment: 0,
  tax_apply_other: 0,
  tax_area_name: '',
};

// ─── field definitions ────────────────────────────────────────────────────────

interface FieldDef {
  key: NumericMarkupKey;
  label: string;
  tip: string;
  group: 'markup' | 'additional';
}

const FIELDS: FieldDef[] = [
  {
    key: 'overall_markup_percent',
    label: 'Overall Markup %',
    tip: 'Applied to any item type when no type-specific rate is set. Acts as the catch-all default.',
    group: 'markup',
  },
  {
    key: 'material_markup_percent',
    label: 'Material Markup %',
    tip: 'Applied to all material line items. Overrides the overall rate for materials.',
    group: 'markup',
  },
  {
    key: 'labor_markup_percent',
    label: 'Labor Markup %',
    tip: 'Applied to all labor line items. Overrides the overall rate for labor.',
    group: 'markup',
  },
  {
    key: 'subcontractor_markup_percent',
    label: 'Subcontractor Markup %',
    tip: 'Applied to subcontractor line items.',
    group: 'markup',
  },
  {
    key: 'equipment_markup_percent',
    label: 'Equipment Markup %',
    tip: 'Applied to equipment line items.',
    group: 'markup',
  },
  {
    key: 'other_markup_percent',
    label: 'Other Markup %',
    tip: 'Applied to any line item categorized as "Other".',
    group: 'markup',
  },
  {
    key: 'contingency_percent',
    label: 'Contingency %',
    tip: 'Added on top of the estimate subtotal as a contingency buffer.',
    group: 'additional',
  },
  {
    key: 'overhead_percent',
    label: 'Overhead %',
    tip: 'Company overhead percentage applied to the estimate total.',
    group: 'additional',
  },
  {
    key: 'profit_percent',
    label: 'Profit %',
    tip: 'Target profit margin applied to the estimate total.',
    group: 'additional',
  },
  {
    key: 'tax_rate_percent',
    label: 'Tax Rate % (Area)',
    tip: 'Global tax rate for the selected area. Applied only to enabled item types.',
    group: 'additional',
  },
];

const parseNum = (v: any): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

// ─── component ────────────────────────────────────────────────────────────────

const MarkupsPage: React.FC = () => {
  const [form, setForm] = useState<MarkupDefaults>({ ...EMPTY });
  const [saved, setSaved] = useState<MarkupDefaults>({ ...EMPTY });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isDirty = JSON.stringify(form) !== JSON.stringify(saved);

  // ── load ──
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.get('/estimates/markup-defaults');
      const data: MarkupDefaults = res?.data ?? { ...EMPTY };
      setForm({ ...EMPTY, ...data });
      setSaved({ ...EMPTY, ...data });
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Failed to load markup defaults.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  // ── save ──
  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await api.put('/estimates/markup-defaults', form);
      const data: MarkupDefaults = res?.data ?? form;
      setForm({ ...EMPTY, ...data });
      setSaved({ ...EMPTY, ...data });
      setMessage('Markup defaults saved. New estimates will use these values.');
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  // ── reset ──
  const handleReset = () => {
    setForm({ ...EMPTY });
    setMessage(null);
    setError(null);
  };

  const setVal = (key: NumericMarkupKey, raw: string | number) => {
    setForm((prev) => ({ ...prev, [key]: parseNum(raw) }));
    setMessage(null);
  };

  // ── render a single field ──
  const renderField = (f: FieldDef) => (
    <Grid size={{ xs: 12, sm: 6, md: 4 }} key={f.key}>
      <Paper variant="outlined" sx={{ p: 2 }}>
        <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mb: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>
            {f.label}
          </Typography>
          <Tooltip title={f.tip} placement="top" arrow>
            <InfoIcon sx={{ fontSize: 15, color: 'text.disabled', cursor: 'help' }} />
          </Tooltip>
        </Stack>
        <TextField
          fullWidth
          size="small"
          type="number"
          value={form[f.key]}
          onChange={(e) => setVal(f.key, e.target.value)}
          inputProps={{ min: 0, max: 200, step: 0.5 }}
          InputProps={{
            endAdornment: <InputAdornment position="end">%</InputAdornment>,
          }}
        />
        <Slider
          value={parseNum(form[f.key])}
          onChange={(_, v) => setVal(f.key, v as number)}
          min={0}
          max={f.group === 'markup' ? 100 : 50}
          step={0.5}
          size="small"
          sx={{ mt: 1 }}
          color={parseNum(form[f.key]) !== parseNum(saved[f.key]) ? 'warning' : 'primary'}
        />
        <Stack direction="row" justifyContent="space-between">
          <Typography variant="caption" color="text.disabled">0%</Typography>
          <Typography variant="caption" color="text.disabled">{f.group === 'markup' ? '100%' : '50%'}</Typography>
        </Stack>
      </Paper>
    </Grid>
  );

  const markupFields = FIELDS.filter((f) => f.group === 'markup');
  const additionalFields = FIELDS.filter((f) => f.group === 'additional');

  // ── live preview ──
  const previewBase = 100_000;
  const material = previewBase * 0.6;
  const labor = previewBase * 0.4;
  const matSell = material * (1 + parseNum(form.material_markup_percent) / 100);
  const labSell = labor * (1 + parseNum(form.labor_markup_percent) / 100);
  const subtotal = matSell + labSell;
  const withContingency = subtotal * (1 + parseNum(form.contingency_percent) / 100);
  const withOverhead = withContingency * (1 + parseNum(form.overhead_percent) / 100);
  const preTaxTotal = withOverhead * (1 + parseNum(form.profit_percent) / 100);
  const taxablePreview =
    (parseNum(form.tax_apply_material) > 0 ? matSell : 0) +
    (parseNum(form.tax_apply_labor) > 0 ? labSell : 0);
  const taxPreview = taxablePreview * (parseNum(form.tax_rate_percent) / 100);
  const total = preTaxTotal + taxPreview;
  const margin = subtotal > 0 ? ((total - previewBase) / total) * 100 : 0;

  const fmt = (n: number) =>
    n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  return (
    <Box sx={{ p: 3, maxWidth: 1200 }}>
      {/* Header */}
      <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 1 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            Markup Defaults
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Set company-wide default markups applied to new estimates. Each estimate can still
            override these values individually in its Properties tab.
          </Typography>
        </Box>
        {isDirty && <Chip label="Unsaved changes" color="warning" size="small" />}
        <Button
          variant="outlined"
          startIcon={<ResetIcon />}
          onClick={handleReset}
          disabled={saving}
          size="small"
        >
          Reset to {SYSTEM_DEFAULT}%
        </Button>
        <Button
          variant="contained"
          startIcon={saving ? <CircularProgress size={14} /> : <SaveIcon />}
          onClick={handleSave}
          disabled={saving || loading || !isDirty}
        >
          {saving ? 'Saving…' : 'Save Defaults'}
        </Button>
      </Stack>

      {loading && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      )}

      {!loading && (
        <>
          {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage(null)}>{message}</Alert>}
          {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

          {/* Markup rates */}
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5, mt: 1 }}>
            Markup Rates by Type
          </Typography>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            {markupFields.map(renderField)}
          </Grid>

          <Divider sx={{ my: 2 }} />

          {/* Additional */}
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Additional Adjustments
          </Typography>
          <Grid container spacing={2} sx={{ mb: 3 }}>
            {additionalFields.map(renderField)}
          </Grid>

          <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Tax Area Name
            </Typography>
            <TextField
              fullWidth
              size="small"
              label="Tax Area / Jurisdiction"
              placeholder="e.g., CA - San Bernardino County"
              value={form.tax_area_name || ''}
              onChange={(e) => {
                const value = e.target.value;
                setForm((prev) => ({ ...prev, tax_area_name: value }));
                setMessage(null);
              }}
              helperText="Used as the default tax area label for new estimates."
            />
          </Paper>

          <Paper variant="outlined" sx={{ p: 2, mb: 3 }}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
              Tax Applies To Item Types
            </Typography>
            <FormGroup row>
              <FormControlLabel control={<Checkbox checked={parseNum(form.tax_apply_material) > 0} onChange={(e) => setVal('tax_apply_material', e.target.checked ? 1 : 0)} />} label="Material" />
              <FormControlLabel control={<Checkbox checked={parseNum(form.tax_apply_labor) > 0} onChange={(e) => setVal('tax_apply_labor', e.target.checked ? 1 : 0)} />} label="Labor" />
              <FormControlLabel control={<Checkbox checked={parseNum(form.tax_apply_subcontractor) > 0} onChange={(e) => setVal('tax_apply_subcontractor', e.target.checked ? 1 : 0)} />} label="Subcontractor" />
              <FormControlLabel control={<Checkbox checked={parseNum(form.tax_apply_equipment) > 0} onChange={(e) => setVal('tax_apply_equipment', e.target.checked ? 1 : 0)} />} label="Equipment" />
              <FormControlLabel control={<Checkbox checked={parseNum(form.tax_apply_other) > 0} onChange={(e) => setVal('tax_apply_other', e.target.checked ? 1 : 0)} />} label="Other" />
            </FormGroup>
          </Paper>

          <Divider sx={{ my: 2 }} />

          {/* Live preview */}
          <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>
            Live Preview — Example $100k Estimate (60% material / 40% labor)
          </Typography>
          <Paper variant="outlined" sx={{ p: 2, bgcolor: 'background.default' }}>
            <Grid container spacing={1.5}>
              {[
                { label: 'Material cost', val: fmt(material), note: `× ${(1 + parseNum(form.material_markup_percent) / 100).toFixed(3)} → ${fmt(matSell)}` },
                { label: 'Labor cost', val: fmt(labor), note: `× ${(1 + parseNum(form.labor_markup_percent) / 100).toFixed(3)} → ${fmt(labSell)}` },
                { label: 'Marked-up subtotal', val: fmt(subtotal), note: '' },
                { label: `+ Contingency (${form.contingency_percent}%)`, val: fmt(withContingency), note: '' },
                { label: `+ Overhead (${form.overhead_percent}%)`, val: fmt(withOverhead), note: '' },
                { label: `+ Profit (${form.profit_percent}%)`, val: fmt(preTaxTotal), note: '' },
                { label: `+ Tax (${form.tax_rate_percent}%)`, val: fmt(taxPreview), note: '' },
                { label: 'Final Total', val: fmt(total), bold: true, note: '' },
                { label: 'Gross margin', val: `${margin.toFixed(1)}%`, bold: true, note: '(sell − cost) / sell' },
              ].map(({ label, val, bold, note }) => (
                <Grid size={{ xs: 12, sm: 6, md: 4 }} key={label}>
                  <Stack direction="row" justifyContent="space-between" alignItems="baseline">
                    <Typography variant="body2" color="text.secondary">{label}</Typography>
                    <Box sx={{ textAlign: 'right' }}>
                      <Typography variant="body2" sx={{ fontWeight: bold ? 700 : 400, color: bold ? 'primary.main' : 'inherit' }}>
                        {val}
                      </Typography>
                      {note && <Typography variant="caption" color="text.disabled">{note}</Typography>}
                    </Box>
                  </Stack>
                </Grid>
              ))}
            </Grid>
          </Paper>

          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
            Changes saved here are applied immediately to all <strong>new</strong> estimates created after this point.
            Existing estimates keep their current values unless manually updated.
          </Typography>
        </>
      )}
    </Box>
  );
};

export default MarkupsPage;
