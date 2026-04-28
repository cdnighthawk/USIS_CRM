import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import VisibilityIcon from '@mui/icons-material/Visibility';
import apiService from '../../services/api';

interface SubcontractsTabProps {
  projectId: string | number;
}

interface ScheduleOfValuesItem {
  cost_code: string;
  description: string;
  amount: string;
}

interface SubcontractRow {
  id: number;
  subcontract_number: string;
  vendor_name: string;
  description: string;
  status: string;
  amount: number;
  contract_type: string;
  co_adjustment: number;
  retainage_percent: number;
  retainage_amount: number;
  gmp_amount: number;
  compliance_status: string;
  insurance_expiry_date?: string | null;
  bond_amount: number;
  lien_waiver_required: boolean;
  payment_terms?: string | null;
  schedule_of_values: ScheduleOfValuesItem[];
  scope_of_work?: string | null;
  inclusions?: string | null;
  exclusions?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  revised_amount: number;
  invoiced_amount: number;
  remaining_amount: number;
}

interface SubcontractFormState {
  subcontract_number: string;
  vendor_name: string;
  description: string;
  status: string;
  amount: string;
  contract_type: string;
  gmp_amount: string;
  co_adjustment: string;
  retainage_percent: string;
  compliance_status: string;
  insurance_expiry_date: string;
  bond_amount: string;
  lien_waiver_required: boolean;
  payment_terms: string;
  scope_of_work: string;
  inclusions: string;
  exclusions: string;
  start_date: string;
  end_date: string;
  schedule_of_values: ScheduleOfValuesItem[];
}

const CONTRACT_TYPES = ['Lump Sum', 'Cost Plus', 'Unit Price', 'Cost Plus GMP'];
const STATUS_OPTIONS = ['draft', 'pending', 'active', 'closed'];
const COMPLIANCE_OPTIONS = ['pending', 'compliant', 'at_risk', 'expired'];

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const toNumber = (value: any): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const formatPercent = (value: number) => `${toNumber(value).toFixed(2)}%`;

const shouldUseFallback = (error: any): boolean => {
  const status = error?.response?.status;
  return !status || status === 404 || status === 405;
};

const normalizeSov = (value: any): ScheduleOfValuesItem[] => {
  const rows = Array.isArray(value) ? value : [];
  return rows.map((row: any) => ({
    cost_code: row?.cost_code || '',
    description: row?.description || '',
    amount: String(row?.amount ?? ''),
  }));
};

const normalizeRows = (payload: any): SubcontractRow[] => {
  const rows = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload)
      ? payload
      : [];

  return rows.map((row: any) => {
    const originalAmount = toNumber(row?.amount);
    const coAdjustment = toNumber(row?.co_adjustment);
    const revisedAmount = toNumber(row?.revised_amount) || originalAmount + coAdjustment;
    const invoicedAmount = toNumber(row?.invoiced_amount);
    return {
      id: row?.id,
      subcontract_number: row?.subcontract_number || `SC-${row?.id ?? 'NEW'}`,
      vendor_name: row?.vendor_name || '—',
      description: row?.description || row?.scope_of_work || 'Subcontract scope not provided',
      status: row?.status || 'draft',
      amount: originalAmount,
      contract_type: row?.contract_type || 'Lump Sum',
      co_adjustment: coAdjustment,
      retainage_percent: toNumber(row?.retainage_percent),
      retainage_amount: toNumber(row?.retainage_amount),
      gmp_amount: toNumber(row?.gmp_amount),
      compliance_status: row?.compliance_status || 'pending',
      insurance_expiry_date: row?.insurance_expiry_date || null,
      bond_amount: toNumber(row?.bond_amount),
      lien_waiver_required: row?.lien_waiver_required !== false,
      payment_terms: row?.payment_terms || '',
      schedule_of_values: normalizeSov(row?.schedule_of_values),
      scope_of_work: row?.scope_of_work || '',
      inclusions: row?.inclusions || '',
      exclusions: row?.exclusions || '',
      start_date: row?.start_date || null,
      end_date: row?.end_date || null,
      revised_amount: revisedAmount,
      invoiced_amount: invoicedAmount,
      remaining_amount: toNumber(row?.remaining_amount) || revisedAmount - invoicedAmount,
    };
  });
};

const createDefaultForm = (): SubcontractFormState => ({
  subcontract_number: `SC-${Date.now().toString().slice(-6)}`,
  vendor_name: '',
  description: '',
  status: 'draft',
  amount: '',
  contract_type: 'Lump Sum',
  gmp_amount: '',
  co_adjustment: '',
  retainage_percent: '',
  compliance_status: 'pending',
  insurance_expiry_date: '',
  bond_amount: '',
  lien_waiver_required: true,
  payment_terms: '',
  scope_of_work: '',
  inclusions: '',
  exclusions: '',
  start_date: '',
  end_date: '',
  schedule_of_values: [{ cost_code: '', description: '', amount: '' }],
});

const getComplianceColor = (status: string): 'success' | 'warning' | 'error' | 'default' => {
  switch (status) {
    case 'compliant':
      return 'success';
    case 'at_risk':
      return 'warning';
    case 'expired':
      return 'error';
    default:
      return 'default';
  }
};

const SubcontractsTab: React.FC<SubcontractsTabProps> = ({ projectId }) => {
  const [rows, setRows] = useState<SubcontractRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [moduleUnavailable, setModuleUnavailable] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [selectedRow, setSelectedRow] = useState<SubcontractRow | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<SubcontractFormState>(createDefaultForm());
  const [projectJobCostCodes, setProjectJobCostCodes] = useState<{ id: number; code: string; title: string }[]>([]);

  const loadSubcontracts = async () => {
    try {
      setLoading(true);
      setError(null);
      setModuleUnavailable(false);

      let response;
      try {
        response = await apiService.get(`/subcontracts/projects/${projectId}`);
      } catch (primaryError: any) {
        if (!shouldUseFallback(primaryError)) {
          throw primaryError;
        }
        response = await apiService.get(`/projects/${projectId}/subcontracts`);
      }

      setRows(normalizeRows(response));
    } catch (err: any) {
      const status = err?.response?.status;
      const isNetworkStyleError = !err?.response || err?.message === 'Network Error';
      setRows([]);
      if (status === 404 || isNetworkStyleError) {
        setModuleUnavailable(true);
        setError(null);
      } else {
        setError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to load subcontracts');
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      loadSubcontracts();
      apiService
        .get(`/job-cost-codes/project/${projectId}/selected`)
        .then((res) => {
          const codes = Array.isArray(res?.data?.data)
            ? res.data.data
            : Array.isArray(res?.data)
              ? res.data
              : [];
          setProjectJobCostCodes(codes);
        })
        .catch(() => {});
    }
  }, [projectId]);

  const retainageAmountPreview = useMemo(() => {
    const base = toNumber(form.amount) + toNumber(form.co_adjustment);
    return (base * toNumber(form.retainage_percent)) / 100;
  }, [form.amount, form.co_adjustment, form.retainage_percent]);

  const revisedAmountPreview = useMemo(
    () => toNumber(form.amount) + toNumber(form.co_adjustment),
    [form.amount, form.co_adjustment]
  );

  const openCreate = () => {
    setEditingId(null);
    setForm(createDefaultForm());
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (row: SubcontractRow) => {
    setEditingId(row.id);
    setForm({
      subcontract_number: row.subcontract_number,
      vendor_name: row.vendor_name,
      description: row.description,
      status: row.status,
      amount: String(row.amount || ''),
      contract_type: row.contract_type,
      gmp_amount: String(row.gmp_amount || ''),
      co_adjustment: String(row.co_adjustment || ''),
      retainage_percent: String(row.retainage_percent || ''),
      compliance_status: row.compliance_status,
      insurance_expiry_date: row.insurance_expiry_date || '',
      bond_amount: String(row.bond_amount || ''),
      lien_waiver_required: row.lien_waiver_required,
      payment_terms: row.payment_terms || '',
      scope_of_work: row.scope_of_work || '',
      inclusions: row.inclusions || '',
      exclusions: row.exclusions || '',
      start_date: row.start_date || '',
      end_date: row.end_date || '',
      schedule_of_values: row.schedule_of_values.length > 0 ? row.schedule_of_values : [{ cost_code: '', description: '', amount: '' }],
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openDetail = async (row: SubcontractRow) => {
    try {
      let detailResponse;
      try {
        detailResponse = await apiService.get(`/subcontracts/projects/${projectId}/${row.id}`);
      } catch (primaryError: any) {
        if (!shouldUseFallback(primaryError)) throw primaryError;
        detailResponse = await apiService.get(`/projects/${projectId}/subcontracts/${row.id}`);
      }

      let sovResponse: any = null;
      try {
        sovResponse = await apiService.get(`/subcontracts/projects/${projectId}/${row.id}/sov`);
      } catch {
        sovResponse = null;
      }

      const detail = normalizeRows({ data: [detailResponse?.data ?? detailResponse] })[0] || row;
      if (sovResponse?.data) {
        detail.schedule_of_values = normalizeSov(sovResponse.data);
      }
      setSelectedRow(detail);
    } catch {
      setSelectedRow(row);
    }
    setDetailOpen(true);
  };

  const handleFormField = (field: keyof SubcontractFormState, value: string | boolean | ScheduleOfValuesItem[]) => {
    setForm((prev) => ({ ...prev, [field]: value as never }));
  };

  const updateSovRow = (index: number, field: keyof ScheduleOfValuesItem, value: string) => {
    const next = [...form.schedule_of_values];
    next[index] = { ...next[index], [field]: value };
    handleFormField('schedule_of_values', next);
  };

  const addSovRow = () => {
    handleFormField('schedule_of_values', [...form.schedule_of_values, { cost_code: '', description: '', amount: '' }]);
  };

  const removeSovRow = (index: number) => {
    const next = form.schedule_of_values.filter((_, i) => i !== index);
    handleFormField('schedule_of_values', next.length ? next : [{ cost_code: '', description: '', amount: '' }]);
  };

  const buildPayload = () => ({
    subcontract_number: form.subcontract_number.trim(),
    vendor_name: form.vendor_name.trim(),
    description: form.description.trim(),
    status: form.status,
    amount: toNumber(form.amount),
    contract_type: form.contract_type,
    gmp_amount: form.contract_type === 'Cost Plus GMP' ? toNumber(form.gmp_amount) : 0,
    co_adjustment: toNumber(form.co_adjustment),
    retainage_percent: toNumber(form.retainage_percent),
    retainage_amount: retainageAmountPreview,
    compliance_status: form.compliance_status,
    insurance_expiry_date: form.insurance_expiry_date || null,
    bond_amount: toNumber(form.bond_amount),
    lien_waiver_required: form.lien_waiver_required,
    payment_terms: form.payment_terms.trim(),
    scope_of_work: form.scope_of_work.trim(),
    inclusions: form.inclusions.trim(),
    exclusions: form.exclusions.trim(),
    start_date: form.start_date || null,
    end_date: form.end_date || null,
    schedule_of_values: form.schedule_of_values
      .filter((item) => item.cost_code.trim() || item.description.trim() || item.amount !== '')
      .map((item) => ({
        cost_code: item.cost_code.trim(),
        description: item.description.trim(),
        amount: toNumber(item.amount),
      })),
  });

  const saveSubcontract = async () => {
    if (!form.subcontract_number.trim() || !form.vendor_name.trim()) {
      setFormError('Subcontract number and vendor name are required.');
      return;
    }

    try {
      setSaving(true);
      setFormError(null);
      const payload = buildPayload();

      if (editingId) {
        await apiService.put(`/subcontracts/projects/${projectId}/${editingId}`, payload);
      } else {
        await apiService.post(`/subcontracts/projects/${projectId}`, payload);
      }

      setFormOpen(false);
      await loadSubcontracts();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to save subcontract');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 240 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2, gap: 2, flexWrap: 'wrap' }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Subcontracts
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage committed subcontract scope, vendor awards, contract amounts, retainage, and compliance for this project.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
          Create New
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {moduleUnavailable && !error && <Alert severity="info" sx={{ mb: 2 }}>The subcontracts service is not connected or reachable in the current backend yet.</Alert>}

      {!error && rows.length === 0 && (
        <Card>
          <CardContent sx={{ textAlign: 'center', py: 5 }}>
            <AssignmentTurnedInIcon sx={{ fontSize: 42, color: 'primary.main', mb: 1 }} />
            <Typography variant="h6" sx={{ mb: 1 }}>No subcontracts found</Typography>
            <Typography variant="body2" color="text.secondary">Awarded subcontract commitments will appear here once they are created for this project.</Typography>
          </CardContent>
        </Card>
      )}

      {!error && rows.length > 0 && (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Subcontract #</strong></TableCell>
                <TableCell><strong>Vendor</strong></TableCell>
                <TableCell><strong>Type</strong></TableCell>
                <TableCell align="right"><strong>Original Amount</strong></TableCell>
                <TableCell align="right"><strong>GMP Amount</strong></TableCell>
                <TableCell align="right"><strong>CO Adjustment</strong></TableCell>
                <TableCell align="right"><strong>Retainage %</strong></TableCell>
                <TableCell align="right"><strong>Retainage Amount</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong>Compliance Status</strong></TableCell>
                <TableCell><strong>Completion Date</strong></TableCell>
                <TableCell align="center"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell>{row.subcontract_number}</TableCell>
                  <TableCell>{row.vendor_name}</TableCell>
                  <TableCell>{row.contract_type}</TableCell>
                  <TableCell align="right">{formatCurrency(row.amount)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.gmp_amount)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.co_adjustment)}</TableCell>
                  <TableCell align="right">{formatPercent(row.retainage_percent)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.retainage_amount)}</TableCell>
                  <TableCell><Chip label={row.status} size="small" variant="outlined" /></TableCell>
                  <TableCell><Chip label={row.compliance_status} size="small" color={getComplianceColor(row.compliance_status)} variant="outlined" /></TableCell>
                  <TableCell>{row.end_date ? new Date(row.end_date).toLocaleDateString() : '—'}</TableCell>
                  <TableCell align="center">
                    <Tooltip title="View Details"><IconButton size="small" onClick={() => openDetail(row)}><VisibilityIcon fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="Edit Subcontract"><IconButton size="small" onClick={() => openEdit(row)}><EditIcon fontSize="small" /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={formOpen} onClose={() => !saving && setFormOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingId ? 'Edit Subcontract' : 'Create Subcontract'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Subcontract Number" value={form.subcontract_number} onChange={(e) => handleFormField('subcontract_number', e.target.value)} fullWidth required />
              <TextField label="Vendor Name" value={form.vendor_name} onChange={(e) => handleFormField('vendor_name', e.target.value)} fullWidth required />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField select label="Subcontract Type" value={form.contract_type} onChange={(e) => handleFormField('contract_type', e.target.value)} fullWidth>
                {CONTRACT_TYPES.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>
              <TextField select label="Status" value={form.status} onChange={(e) => handleFormField('status', e.target.value)} fullWidth>
                {STATUS_OPTIONS.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>
              <TextField select label="Compliance Status" value={form.compliance_status} onChange={(e) => handleFormField('compliance_status', e.target.value)} fullWidth>
                {COMPLIANCE_OPTIONS.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
              </TextField>
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Original Amount" type="number" value={form.amount} onChange={(e) => handleFormField('amount', e.target.value)} fullWidth />
              <TextField label="CO Adjustment" type="number" value={form.co_adjustment} onChange={(e) => handleFormField('co_adjustment', e.target.value)} fullWidth />
              <TextField label="Retainage %" type="number" value={form.retainage_percent} onChange={(e) => handleFormField('retainage_percent', e.target.value)} fullWidth />
            </Stack>

            {form.contract_type === 'Cost Plus GMP' && (
              <TextField label="GMP Amount" type="number" value={form.gmp_amount} onChange={(e) => handleFormField('gmp_amount', e.target.value)} fullWidth />
            )}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Insurance Expiry" type="date" value={form.insurance_expiry_date} onChange={(e) => handleFormField('insurance_expiry_date', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
              <TextField label="Bond Amount" type="number" value={form.bond_amount} onChange={(e) => handleFormField('bond_amount', e.target.value)} fullWidth />
              <TextField label="Payment Terms" value={form.payment_terms} onChange={(e) => handleFormField('payment_terms', e.target.value)} fullWidth />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Start Date" type="date" value={form.start_date} onChange={(e) => handleFormField('start_date', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
              <TextField label="Completion Date" type="date" value={form.end_date} onChange={(e) => handleFormField('end_date', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
              <FormControlLabel control={<Checkbox checked={form.lien_waiver_required} onChange={(e) => handleFormField('lien_waiver_required', e.target.checked)} />} label="Lien Waiver Required" />
            </Stack>

            <TextField label="Description" value={form.description} onChange={(e) => handleFormField('description', e.target.value)} fullWidth multiline minRows={2} />
            <TextField label="Scope of Work" value={form.scope_of_work} onChange={(e) => handleFormField('scope_of_work', e.target.value)} fullWidth multiline minRows={3} />
            <TextField label="Inclusions" value={form.inclusions} onChange={(e) => handleFormField('inclusions', e.target.value)} fullWidth multiline minRows={2} />
            <TextField label="Exclusions" value={form.exclusions} onChange={(e) => handleFormField('exclusions', e.target.value)} fullWidth multiline minRows={2} />

            <Card variant="outlined">
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Schedule of Values</Typography>
                  <Button size="small" startIcon={<AddIcon />} onClick={addSovRow}>Add Line</Button>
                </Box>
                <Stack spacing={1.5}>
                  {form.schedule_of_values.map((item, index) => (
                    <Stack key={index} direction={{ xs: 'column', md: 'row' }} spacing={1.5} alignItems={{ md: 'center' }}>
                      <Autocomplete
                        freeSolo
                        options={projectJobCostCodes}
                        getOptionLabel={(option) =>
                          typeof option === 'string' ? option : `${option.code} — ${option.title}`
                        }
                        value={projectJobCostCodes.find((c) => c.code === item.cost_code) || item.cost_code || null}
                        onChange={(_, newValue) =>
                          updateSovRow(
                            index,
                            'cost_code',
                            typeof newValue === 'string'
                              ? newValue
                              : newValue?.code || ''
                          )
                        }
                        onInputChange={(_, newInputValue, reason) => {
                          if (reason === 'input') updateSovRow(index, 'cost_code', newInputValue);
                        }}
                        renderInput={(params) => (
                          <TextField {...params} label="Cost Code" />
                        )}
                        sx={{ minWidth: 220 }}
                      />
                      <TextField label="Description" value={item.description} onChange={(e) => updateSovRow(index, 'description', e.target.value)} fullWidth />
                      <TextField label="Amount" type="number" value={item.amount} onChange={(e) => updateSovRow(index, 'amount', e.target.value)} sx={{ minWidth: 160 }} />
                      <IconButton color="error" onClick={() => removeSovRow(index)}><DeleteIcon /></IconButton>
                    </Stack>
                  ))}
                </Stack>
              </CardContent>
            </Card>

            <Paper variant="outlined" sx={{ p: 2, backgroundColor: '#fafafa' }}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
                <Typography variant="body2"><strong>Retainage Amount:</strong> {formatCurrency(retainageAmountPreview)}</Typography>
                <Typography variant="body2"><strong>Revised Amount:</strong> {formatCurrency(revisedAmountPreview)}</Typography>
              </Stack>
            </Paper>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFormOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={saveSubcontract} disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create Subcontract'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle>Subcontract Details</DialogTitle>
        <DialogContent>
          {selectedRow && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Card variant="outlined">
                <CardContent>
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} useFlexGap flexWrap="wrap">
                    <Box>
                      <Typography variant="caption" color="text.secondary">Subcontract #</Typography>
                      <Typography variant="body1" sx={{ fontWeight: 600 }}>{selectedRow.subcontract_number}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Vendor</Typography>
                      <Typography variant="body1" sx={{ fontWeight: 600 }}>{selectedRow.vendor_name}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Type</Typography>
                      <Typography variant="body1">{selectedRow.contract_type}</Typography>
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Status</Typography>
                      <Chip label={selectedRow.status} size="small" variant="outlined" sx={{ mt: 0.5 }} />
                    </Box>
                    <Box>
                      <Typography variant="caption" color="text.secondary">Compliance</Typography>
                      <Chip label={selectedRow.compliance_status} size="small" color={getComplianceColor(selectedRow.compliance_status)} variant="outlined" sx={{ mt: 0.5 }} />
                    </Box>
                  </Stack>
                </CardContent>
              </Card>

              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 2 }}>Financial Summary</Typography>
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} useFlexGap flexWrap="wrap">
                    <Typography variant="body2"><strong>Original:</strong> {formatCurrency(selectedRow.amount)}</Typography>
                    <Typography variant="body2"><strong>Revised:</strong> {formatCurrency(selectedRow.revised_amount)}</Typography>
                    <Typography variant="body2"><strong>Invoiced:</strong> {formatCurrency(selectedRow.invoiced_amount)}</Typography>
                    <Typography variant="body2"><strong>Remaining:</strong> {formatCurrency(selectedRow.remaining_amount)}</Typography>
                  </Stack>
                </CardContent>
              </Card>

              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 2 }}>Compliance Indicators</Typography>
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} useFlexGap flexWrap="wrap">
                    <Typography variant="body2"><strong>Insurance Expiry:</strong> {selectedRow.insurance_expiry_date ? new Date(selectedRow.insurance_expiry_date).toLocaleDateString() : '—'}</Typography>
                    <Typography variant="body2"><strong>Bond Amount:</strong> {formatCurrency(selectedRow.bond_amount)}</Typography>
                    <Typography variant="body2"><strong>Lien Waiver Required:</strong> {selectedRow.lien_waiver_required ? 'Yes' : 'No'}</Typography>
                    <Typography variant="body2"><strong>Payment Terms:</strong> {selectedRow.payment_terms || '—'}</Typography>
                  </Stack>
                </CardContent>
              </Card>

              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 2 }}>Schedule of Values</Typography>
                  <TableContainer component={Paper} variant="outlined">
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell><strong>Cost Code</strong></TableCell>
                          <TableCell><strong>Description</strong></TableCell>
                          <TableCell align="right"><strong>Amount</strong></TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {selectedRow.schedule_of_values.map((item, index) => (
                          <TableRow key={`${item.cost_code}-${index}`}>
                            <TableCell>{item.cost_code || '—'}</TableCell>
                            <TableCell>{item.description || '—'}</TableCell>
                            <TableCell align="right">{formatCurrency(toNumber(item.amount))}</TableCell>
                          </TableRow>
                        ))}
                        {selectedRow.schedule_of_values.length === 0 && (
                          <TableRow>
                            <TableCell colSpan={3}>No schedule of values items entered.</TableCell>
                          </TableRow>
                        )}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </CardContent>
              </Card>

              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>Scope & Contract Notes</Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}><strong>Scope of Work:</strong> {selectedRow.scope_of_work || '—'}</Typography>
                  <Typography variant="body2" sx={{ mb: 1 }}><strong>Inclusions:</strong> {selectedRow.inclusions || '—'}</Typography>
                  <Typography variant="body2"><strong>Exclusions:</strong> {selectedRow.exclusions || '—'}</Typography>
                </CardContent>
              </Card>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SubcontractsTab;

