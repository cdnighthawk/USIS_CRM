import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { Add, Delete, Edit, Save, Clear, AutoAwesome } from '@mui/icons-material';
import api from '../services/api';
import NewChangeOrderModal from '../pages/ChangeOrders/NewChangeOrderModal';

interface JobCostCodeOption {
  id: number;
  code: string;
  title: string;
}

interface ChangeOrderItem {
  id?: number;
  item_number?: string;
  description?: string;
  quantity: number;
  uom?: string;
  unit_price: number;
  extended_amount?: number;
  job_cost_code_id?: number | null;
  resource_type?: string;
  tax_code?: string;
  order_index?: number;
}

interface ChangeOrder {
  id?: number;
  project_id?: number;
  co_number: string;
  co_order_number: number;
  description: string;
  status: 'draft' | 'pending' | 'approved' | 'rejected';
  status_date?: string | null;
  date_issued?: string;
  cpr_reference?: string;
  original_amount: number;
  approved_amount: number;
  overhead_percent: number;
  profit_percent: number;
  net_change: number;
  scope_of_work?: string;
  notes?: string;
  attachments?: string[];
  items: ChangeOrderItem[];
}

interface ChangeOrdersTabProps {
  projectId: number;
  jobCostCodes: JobCostCodeOption[];
  onDataChanged?: () => Promise<void> | void;
}

const emptyChangeOrder = (): ChangeOrder => ({
  co_number: '',
  co_order_number: 1,
  description: '',
  status: 'draft',
  status_date: null,
  date_issued: new Date().toISOString().slice(0, 10),
  cpr_reference: '',
  original_amount: 0,
  approved_amount: 0,
  overhead_percent: 0,
  profit_percent: 0,
  net_change: 0,
  scope_of_work: '',
  notes: '',
  attachments: [],
  items: [],
});

const parseNumber = (value: any): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const ChangeOrdersTab: React.FC<ChangeOrdersTabProps> = ({ projectId, jobCostCodes, onDataChanged }) => {
  const [rows, setRows] = useState<ChangeOrder[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [form, setForm] = useState<ChangeOrder>(emptyChangeOrder());
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiModalOpen, setAiModalOpen] = useState(false);

  const approvedTotal = useMemo(() => {
    return rows
      .filter((r) => r.status === 'approved')
      .reduce((sum, r) => sum + parseNumber(r.approved_amount), 0);
  }, [rows]);

  const itemsSubtotal = useMemo(() => {
    return form.items.reduce((sum, item) => sum + parseNumber(item.quantity) * parseNumber(item.unit_price), 0);
  }, [form.items]);

  const computedApproved = useMemo(() => {
    const base = form.approved_amount || itemsSubtotal;
    const markup = 1 + parseNumber(form.overhead_percent) / 100 + parseNumber(form.profit_percent) / 100;
    return base * markup;
  }, [form.approved_amount, form.overhead_percent, form.profit_percent, itemsSubtotal]);

  const computedNet = useMemo(() => {
    return computedApproved - parseNumber(form.original_amount);
  }, [computedApproved, form.original_amount]);

  const fetchChangeOrders = async () => {
    try {
      setLoading(true);
      setError(null);
      const query = statusFilter === 'all' ? '' : `?status=${statusFilter}`;
      const res = await api.get(`/change-orders/project/${projectId}${query}`);
      setRows((res.data || []) as ChangeOrder[]);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to load change orders.');
    } finally {
      setLoading(false);
    }
  };

  const loadOne = async (id: number) => {
    try {
      const res = await api.get(`/change-orders/${id}`);
      const data = res.data as ChangeOrder;
      setSelectedId(id);
      setForm({
        ...data,
        attachments: Array.isArray(data.attachments) ? data.attachments : [],
        items: (data.items || []).map((item, index) => ({ ...item, order_index: index })),
      });
      setMessage(null);
      setError(null);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to load change order.');
    }
  };

  useEffect(() => {
    fetchChangeOrders();
  }, [projectId, statusFilter]);

  const handleField = (field: keyof ChangeOrder, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          item_number: `${prev.items.length + 1}`,
          description: '',
          quantity: 0,
          uom: 'EA',
          unit_price: 0,
          extended_amount: 0,
          job_cost_code_id: null,
          resource_type: 'other',
          tax_code: '',
          order_index: prev.items.length,
        },
      ],
    }));
  };

  const updateItem = (index: number, patch: Partial<ChangeOrderItem>) => {
    setForm((prev) => {
      const items = [...prev.items];
      const next = { ...items[index], ...patch };
      const qty = parseNumber(next.quantity);
      const price = parseNumber(next.unit_price);
      next.extended_amount = qty * price;
      items[index] = next;
      return { ...prev, items };
    });
  };

  const removeItem = (index: number) => {
    setForm((prev) => {
      const items = prev.items.filter((_, i) => i !== index).map((it, i) => ({ ...it, order_index: i }));
      return { ...prev, items };
    });
  };

  const resetForm = () => {
    setSelectedId(null);
    setForm(emptyChangeOrder());
    setMessage(null);
    setError(null);
  };

  const save = async () => {
    if (!form.description.trim()) {
      setError('Description is required.');
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const payload = {
        ...form,
        approved_amount: parseNumber(form.approved_amount || itemsSubtotal),
        net_change: parseNumber(computedNet),
        attachments: form.attachments || [],
        items: form.items.map((item, index) => ({
          ...item,
          order_index: index,
          quantity: parseNumber(item.quantity),
          unit_price: parseNumber(item.unit_price),
          extended_amount: parseNumber(item.extended_amount),
        })),
      };

      if (selectedId) {
        await api.put(`/change-orders/${selectedId}`, payload);
      } else {
        await api.post(`/change-orders/project/${projectId}`, payload);
      }

      setMessage('Change Order saved successfully.');
      await fetchChangeOrders();
      if (onDataChanged) await onDataChanged();
      resetForm();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to save change order.');
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (status: 'approved' | 'rejected') => {
    if (!selectedId) return;

    try {
      setSaving(true);
      setError(null);
      const payload = {
        ...form,
        status,
        status_date: new Date().toISOString(),
      };
      await api.put(`/change-orders/${selectedId}`, payload);
      setMessage(`Change Order ${status}.`);
      await fetchChangeOrders();
      if (onDataChanged) await onDataChanged();
      await loadOne(selectedId);
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || `Failed to mark ${status}.`);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!selectedId) return;
    if (!window.confirm('Delete this Change Order?')) return;

    try {
      setSaving(true);
      await api.delete(`/change-orders/${selectedId}`);
      setMessage('Change Order deleted.');
      await fetchChangeOrders();
      if (onDataChanged) await onDataChanged();
      resetForm();
    } catch (e: any) {
      setError(e?.response?.data?.error || e.message || 'Failed to delete change order.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: 1 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>Change Orders</Typography>
          <Typography variant="body2" color="text.secondary">
            Create, update, approve, and track Change Orders with SOV line items.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          <Chip color="success" label={`Approved Total: $${approvedTotal.toLocaleString()}`} />
          <TextField
            size="small"
            select
            label="Filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="all">All</MenuItem>
            <MenuItem value="draft">Draft</MenuItem>
            <MenuItem value="pending">Pending</MenuItem>
            <MenuItem value="approved">Approved</MenuItem>
            <MenuItem value="rejected">Rejected</MenuItem>
          </TextField>
          <Button variant="outlined" startIcon={<Add />} onClick={resetForm}>New CO</Button>
          <Button variant="outlined" startIcon={<AutoAwesome />} onClick={() => setAiModalOpen(true)} sx={{ color: '#7C3AED', borderColor: '#7C3AED' }}>
            Create CO from AI Review
          </Button>
        </Stack>
      </Stack>

      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Paper variant="outlined" sx={{ maxHeight: 520, overflow: 'auto' }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell>CO #</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell align="center">Open</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {!loading && rows.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5}>No change orders found.</TableCell>
                  </TableRow>
                )}
                {rows.map((row) => (
                  <TableRow key={row.id} selected={row.id === selectedId} hover>
                    <TableCell>{row.co_number}</TableCell>
                    <TableCell>{row.description}</TableCell>
                    <TableCell>
                      <Chip size="small" label={row.status} color={row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'error' : 'default'} />
                    </TableCell>
                    <TableCell align="right">${parseNumber(row.approved_amount).toLocaleString()}</TableCell>
                    <TableCell align="center">
                      <IconButton size="small" onClick={() => row.id && loadOne(row.id)}>
                        <Edit fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Paper>
        </Grid>

        <Grid size={{ xs: 12, md: 7 }}>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <Typography variant="subtitle1" sx={{ mb: 2, fontWeight: 600 }}>
              {selectedId ? `Edit CO #${form.co_number || selectedId}` : 'New Change Order'}
            </Typography>

            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 4 }}>
                <TextField fullWidth size="small" label="CO Number" value={form.co_number} onChange={(e) => handleField('co_number', e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField fullWidth size="small" type="number" label="Order #" value={form.co_order_number} onChange={(e) => handleField('co_order_number', parseNumber(e.target.value))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 5 }}>
                <TextField fullWidth size="small" label="Status" select value={form.status} onChange={(e) => handleField('status', e.target.value as ChangeOrder['status'])}>
                  <MenuItem value="draft">Draft</MenuItem>
                  <MenuItem value="pending">Pending</MenuItem>
                  <MenuItem value="approved">Approved</MenuItem>
                  <MenuItem value="rejected">Rejected</MenuItem>
                </TextField>
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" required label="Description" value={form.description} onChange={(e) => handleField('description', e.target.value)} />
              </Grid>

              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" type="date" label="Date Issued" InputLabelProps={{ shrink: true }} value={form.date_issued || ''} onChange={(e) => handleField('date_issued', e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField fullWidth size="small" label="CPR Reference" value={form.cpr_reference || ''} onChange={(e) => handleField('cpr_reference', e.target.value)} />
              </Grid>

              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField fullWidth size="small" type="number" label="Original Amount" value={form.original_amount} onChange={(e) => handleField('original_amount', parseNumber(e.target.value))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField fullWidth size="small" type="number" label="Approved Amount" value={form.approved_amount} onChange={(e) => handleField('approved_amount', parseNumber(e.target.value))} helperText="Defaults to items subtotal" />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField fullWidth size="small" type="number" label="Overhead %" value={form.overhead_percent} onChange={(e) => handleField('overhead_percent', parseNumber(e.target.value))} />
              </Grid>
              <Grid size={{ xs: 12, sm: 3 }}>
                <TextField fullWidth size="small" type="number" label="Profit %" value={form.profit_percent} onChange={(e) => handleField('profit_percent', parseNumber(e.target.value))} />
              </Grid>

              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" multiline minRows={2} label="Scope of Work" value={form.scope_of_work || ''} onChange={(e) => handleField('scope_of_work', e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" multiline minRows={2} label="Notes" value={form.notes || ''} onChange={(e) => handleField('notes', e.target.value)} />
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField
                  fullWidth
                  size="small"
                  multiline
                  minRows={2}
                  label="Attachments (one URL/path per line)"
                  value={(form.attachments || []).join('\n')}
                  onChange={(e) => handleField('attachments', e.target.value.split('\n').map((x) => x.trim()).filter(Boolean))}
                />
              </Grid>
            </Grid>

            <Divider sx={{ my: 2 }} />

            <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>SOV Line Items</Typography>
              <Button size="small" startIcon={<Add />} onClick={addItem}>Add Item</Button>
            </Stack>

            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>#</TableCell>
                  <TableCell>Description</TableCell>
                  <TableCell>Qty</TableCell>
                  <TableCell>Unit</TableCell>
                  <TableCell>Unit Price</TableCell>
                  <TableCell>Extended</TableCell>
                  <TableCell>Cost Code</TableCell>
                  <TableCell></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {form.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8}>No items added.</TableCell>
                  </TableRow>
                )}
                {form.items.map((item, idx) => (
                  <TableRow key={idx}>
                    <TableCell>
                      <TextField size="small" value={item.item_number || ''} onChange={(e) => updateItem(idx, { item_number: e.target.value })} sx={{ width: 70 }} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" value={item.description || ''} onChange={(e) => updateItem(idx, { description: e.target.value })} sx={{ minWidth: 190 }} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" type="number" value={item.quantity} onChange={(e) => updateItem(idx, { quantity: parseNumber(e.target.value) })} sx={{ width: 80 }} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" value={item.uom || ''} onChange={(e) => updateItem(idx, { uom: e.target.value })} sx={{ width: 70 }} />
                    </TableCell>
                    <TableCell>
                      <TextField size="small" type="number" value={item.unit_price} onChange={(e) => updateItem(idx, { unit_price: parseNumber(e.target.value) })} sx={{ width: 100 }} />
                    </TableCell>
                    <TableCell>${parseNumber(item.extended_amount).toLocaleString()}</TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        select
                        value={item.job_cost_code_id || ''}
                        onChange={(e) => updateItem(idx, { job_cost_code_id: e.target.value ? parseNumber(e.target.value) : null })}
                        sx={{ minWidth: 180 }}
                      >
                        <MenuItem value="">None</MenuItem>
                        {jobCostCodes.map((code) => (
                          <MenuItem key={code.id} value={code.id}>{code.code} — {code.title}</MenuItem>
                        ))}
                      </TextField>
                    </TableCell>
                    <TableCell>
                      <IconButton size="small" color="error" onClick={() => removeItem(idx)}>
                        <Delete fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            <Stack direction="row" spacing={2} sx={{ mt: 2 }}>
              <Chip label={`Items Subtotal: $${itemsSubtotal.toLocaleString()}`} />
              <Chip label={`Approved w/ Markup: $${computedApproved.toLocaleString()}`} color="primary" />
              <Chip label={`Net Change: $${computedNet.toLocaleString()}`} color={computedNet >= 0 ? 'success' : 'warning'} />
            </Stack>

            <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
              <Button variant="contained" startIcon={<Save />} onClick={save} disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: '#9F7410' } }}>
                {saving ? 'Saving...' : 'Save CO'}
              </Button>
              <Button variant="outlined" startIcon={<Clear />} onClick={resetForm} disabled={saving}>Clear</Button>
              <Button variant="outlined" color="success" onClick={() => updateStatus('approved')} disabled={!selectedId || saving}>Approve</Button>
              <Button variant="outlined" color="warning" onClick={() => updateStatus('rejected')} disabled={!selectedId || saving}>Reject</Button>
              <Button variant="outlined" color="error" startIcon={<Delete />} onClick={remove} disabled={!selectedId || saving}>Delete</Button>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <NewChangeOrderModal
        open={aiModalOpen}
        projectId={projectId}
        onClose={() => setAiModalOpen(false)}
        onCreated={async () => {
          setMessage('Change Order generated from AI review.');
          await fetchChangeOrders();
          if (onDataChanged) await onDataChanged();
        }}
      />
    </Box>
  );
};

export default ChangeOrdersTab;

