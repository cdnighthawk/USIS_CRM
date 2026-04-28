import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Snackbar,
  Box,
  Button,
  CircularProgress,
  Container,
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
import MuiAlert from '@mui/material/Alert';
import { rfpsApi } from '../services/api';

interface PublicLineItem {
  id: number;
  description: string;
  quantity: number;
  specifications?: string;
}

interface PublicQuoteRow {
  rfp_line_item_id: number;
  unit_price: number;
  total_price: number;
  lead_time: string;
  notes: string;
}

interface PublicRfpPayload {
  title: string;
  description?: string;
  due_date?: string;
  vendor_name?: string;
  is_expired?: boolean;
  line_items: PublicLineItem[];
  existing_quote?: {
    notes?: string;
    lead_time?: string;
    items?: Array<Partial<PublicQuoteRow>>;
  };
}

const money = (n: number) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const RFPPublicSubmitPage: React.FC = () => {
  const { token = '' } = useParams();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });

  const [payload, setPayload] = useState<PublicRfpPayload | null>(null);
  const [rows, setRows] = useState<PublicQuoteRow[]>([]);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteLeadTime, setQuoteLeadTime] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);

  const qtyMap = useMemo(() => {
    const map: Record<number, number> = {};
    for (const item of payload?.line_items || []) {
      map[item.id] = Number(item.quantity || 0);
    }
    return map;
  }, [payload]);

  const grandTotal = useMemo(
    () =>
      rows.reduce((s, r) => {
        const qty = Number(qtyMap[r.rfp_line_item_id] || 0);
        return s + Number(r.unit_price || 0) * qty;
      }, 0),
    [rows, qtyMap]
  );

  const load = async () => {
    if (!token) return;
    try {
      setLoading(true);
      setError(null);
      const res = await rfpsApi.getPublicByToken(token);
      const data = res?.data?.data || res?.data;
      setPayload(data || null);

      const existingRows: PublicQuoteRow[] = [];
      const existingItems = Array.isArray(data?.existing_quote?.items) ? data.existing_quote.items : [];
      const existingByLine = new Map<number, Partial<PublicQuoteRow>>();
      existingItems.forEach((x: any) => {
        const key = Number(x.rfp_line_item_id || 0);
        if (key > 0) existingByLine.set(key, x);
      });

      for (const line of Array.isArray(data?.line_items) ? data.line_items : []) {
        const existing = existingByLine.get(Number(line.id));
        const unit = Number(existing?.unit_price || 0);
        const total = unit * Number(line.quantity || 0);
        existingRows.push({
          rfp_line_item_id: Number(line.id),
          unit_price: unit,
          total_price: total,
          lead_time: String(existing?.lead_time || ''),
          notes: String(existing?.notes || ''),
        });
      }
      setRows(existingRows);
      setQuoteNotes(String(data?.existing_quote?.notes || ''));
      setQuoteLeadTime(String(data?.existing_quote?.lead_time || ''));
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load submission link');
      setPayload(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [token]);

  const patchRow = (lineItemId: number, patch: Partial<PublicQuoteRow>) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.rfp_line_item_id !== lineItemId) return row;
        const next = { ...row, ...patch };
        const qty = Number(qtyMap[lineItemId] || 0);
        if ('unit_price' in patch) {
          next.total_price = Number(next.unit_price || 0) * qty;
        }
        return next;
      })
    );
  };

  const submit = async () => {
    if (!token) return;
    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const fd = new FormData();
      fd.append(
        'payload',
        JSON.stringify({
          notes: quoteNotes,
          lead_time: quoteLeadTime,
          items: rows.map((row) => {
            const qty = Number(qtyMap[row.rfp_line_item_id] || 0);
            return {
              ...row,
              total_price: Number(row.unit_price || 0) * qty,
            };
          }),
        })
      );
      if (attachment) fd.append('attachment', attachment);

      await rfpsApi.submitPublicByToken(token, fd);
      setMessage('Your proposal was submitted successfully. Thank you.');
      setToast({ open: true, severity: 'success', text: 'Proposal submitted successfully' });
      await load();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to submit proposal';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  }

  if (!payload) {
    return <Container sx={{ py: 4 }}><Alert severity="error">Invalid or expired submission link.</Alert></Container>;
  }

  const isExpired = Boolean(payload.is_expired);
  const hoursUntilDue = payload.due_date ? (new Date(payload.due_date).getTime() - Date.now()) / (1000 * 60 * 60) : null;
  const isNearExpiry = hoursUntilDue !== null && hoursUntilDue > 0 && hoursUntilDue <= 48;
  const dueWarningText = isExpired
    ? 'This RFP is past due. Submissions are closed.'
    : isNearExpiry
    ? `Deadline approaching: less than ${Math.max(1, Math.round(hoursUntilDue || 0))} hours remaining.`
    : null;

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      <Paper sx={{ p: 3, mb: 2 }}>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5 }}>{payload.title}</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Vendor: {payload.vendor_name || 'Vendor'}
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>{payload.description || 'Please provide your quote for the line items below.'}</Typography>
        <Typography variant="body2" color="text.secondary">
          Due date: {payload.due_date ? new Date(payload.due_date).toLocaleString() : '—'}
        </Typography>
      </Paper>

      {dueWarningText && (
        <Alert
          severity={isExpired ? 'error' : 'warning'}
          sx={
            isExpired
              ? { mb: 2, fontWeight: 600 }
              : {
                  mb: 2,
                  fontWeight: 600,
                  border: '1px solid rgba(255, 140, 0, 0.45)',
                  backgroundColor: 'rgba(255, 140, 0, 0.12)',
                  color: '#9A3412',
                }
          }
        >
          {dueWarningText}
        </Alert>
      )}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

      <Paper sx={{ p: 1, mb: 2 }}>
        <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ minWidth: 980 }}>
          <TableHead>
            <TableRow>
              <TableCell><strong>Item</strong></TableCell>
              <TableCell><strong>Qty</strong></TableCell>
              <TableCell><strong>Specifications</strong></TableCell>
              <TableCell><strong>Unit Price</strong></TableCell>
              <TableCell><strong>Total</strong></TableCell>
              <TableCell><strong>Lead Time</strong></TableCell>
              <TableCell><strong>Notes</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {payload.line_items.map((li) => {
              const row = rows.find((x) => x.rfp_line_item_id === li.id) || {
                rfp_line_item_id: li.id,
                unit_price: 0,
                total_price: 0,
                lead_time: '',
                notes: '',
              };

              return (
                <TableRow key={li.id}>
                  <TableCell>{li.description}</TableCell>
                  <TableCell>{li.quantity}</TableCell>
                  <TableCell>{li.specifications || '—'}</TableCell>
                  <TableCell>
                    <TextField
                      type="number"
                      size="small"
                      value={row.unit_price}
                      onChange={(e) => patchRow(li.id, { unit_price: Number(e.target.value || 0) })}
                      inputProps={{ min: 0, step: '0.0001' }}
                      disabled={isExpired || saving}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {money(Number(row.unit_price || 0) * Number(li.quantity || 0))}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <TextField
                      size="small"
                      value={row.lead_time}
                      onChange={(e) => patchRow(li.id, { lead_time: e.target.value })}
                      disabled={isExpired || saving}
                    />
                  </TableCell>
                  <TableCell>
                    <TextField
                      size="small"
                      value={row.notes}
                      onChange={(e) => patchRow(li.id, { notes: e.target.value })}
                      disabled={isExpired || saving}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        </Box>
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Stack spacing={2}>
          <TextField
            label="Overall Lead Time"
            value={quoteLeadTime}
            onChange={(e) => setQuoteLeadTime(e.target.value)}
            disabled={isExpired || saving}
          />
          <TextField
            label="Overall Notes"
            value={quoteNotes}
            onChange={(e) => setQuoteNotes(e.target.value)}
            multiline
            minRows={2}
            disabled={isExpired || saving}
          />

          <Box>
            <Typography variant="body2" sx={{ mb: 0.6 }}>Attach proposal file (optional)</Typography>
            <input
              type="file"
              onChange={(e) => setAttachment(e.target.files?.[0] || null)}
              disabled={isExpired || saving}
            />
          </Box>

          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Grand Total: {money(grandTotal)}</Typography>
            <Button variant="contained" onClick={submit} disabled={isExpired || saving}>
              {saving ? 'Submitting…' : 'Submit Proposal'}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Snackbar
        open={toast.open}
        autoHideDuration={3000}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MuiAlert
          elevation={6}
          variant="filled"
          severity={toast.severity}
          onClose={() => setToast((t) => ({ ...t, open: false }))}
        >
          {toast.text}
        </MuiAlert>
      </Snackbar>
    </Container>
  );
};

export default RFPPublicSubmitPage;
