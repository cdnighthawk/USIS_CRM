import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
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
  Snackbar,
} from '@mui/material';
import { vendorPortalApi } from '../../services/vendorPortalApi';
import type { VendorPortalRfpDetail, VendorPortalQuoteRow } from '../../types/vendorPortal';

const money = (n: number) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const QuoteSubmissionPage: React.FC = () => {
  const { token = '', rfpVendorId = '' } = useParams<{ token: string; rfpVendorId: string }>();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });

  const [payload, setPayload] = useState<VendorPortalRfpDetail | null>(null);
  const [rows, setRows] = useState<VendorPortalQuoteRow[]>([]);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteLeadTime, setQuoteLeadTime] = useState('');
  const [attachment, setAttachment] = useState<File | null>(null);
  const hydratedDraftRef = React.useRef(false);
  const draftKey = React.useMemo(() => `vendorPortal.quoteDraft.${token}.${rfpVendorId}`, [token, rfpVendorId]);

  const qtyMap = useMemo(() => {
    const map: Record<number, number> = {};
    for (const item of payload?.line_items || []) {
      map[item.id] = Number(item.quantity || 0);
    }
    return map;
  }, [payload]);

  const grandTotal = useMemo(
    () =>
      rows.reduce((sum, row) => {
        const qty = Number(qtyMap[row.rfp_line_item_id] || 0);
        return sum + Number(row.unit_price || 0) * qty;
      }, 0),
    [rows, qtyMap]
  );

  const load = async () => {
    if (!token || !rfpVendorId) return;
    try {
      setLoading(true);
      setError(null);
      const res = await vendorPortalApi.getRfp(token, Number(rfpVendorId));
      const data = res?.data?.data || res?.data;
      setPayload(data || null);

      const existingRows: VendorPortalQuoteRow[] = [];
      const existingItems = Array.isArray(data?.existing_quote?.items) ? data.existing_quote.items : [];
      const existingByLine = new Map<number, Partial<VendorPortalQuoteRow>>();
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

      try {
        const savedDraftRaw = localStorage.getItem(draftKey);
        if (savedDraftRaw) {
          const savedDraft = JSON.parse(savedDraftRaw) as Partial<{
            rows: VendorPortalQuoteRow[];
            quoteNotes: string;
            quoteLeadTime: string;
          }>;
          if (Array.isArray(savedDraft.rows) && savedDraft.rows.length) {
            setRows(savedDraft.rows);
          }
          if (typeof savedDraft.quoteNotes === 'string') setQuoteNotes(savedDraft.quoteNotes);
          if (typeof savedDraft.quoteLeadTime === 'string') setQuoteLeadTime(savedDraft.quoteLeadTime);
        }
      } catch {
        // ignore draft restore errors
      }

      hydratedDraftRef.current = true;
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load submission link');
      setPayload(null);
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Reuses exact public RFP quote submission table + auto-calculation
  }, [token, rfpVendorId]);

  const patchRow = (lineItemId: number, patch: Partial<VendorPortalQuoteRow>) => {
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

  React.useEffect(() => {
    if (!hydratedDraftRef.current) return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({
          rows,
          quoteNotes,
          quoteLeadTime,
          updatedAt: new Date().toISOString(),
        })
      );
    } catch {
      // ignore localStorage write failures
    }
  }, [rows, quoteNotes, quoteLeadTime, draftKey]);

  const submit = async () => {
    if (!token || !rfpVendorId) return;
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

      await vendorPortalApi.submitQuote(token, Number(rfpVendorId), fd);
      setMessage('Your proposal was submitted successfully. Thank you.');
      setToast({ open: true, severity: 'success', text: 'Proposal submitted successfully' });
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // ignore
      }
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
    return (
      <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!payload) {
    return (
      <Container sx={{ py: 4 }}>
        <Alert severity="error">Invalid or expired vendor portal link.</Alert>
      </Container>
    );
  }

  const isExpired = Boolean(payload.is_expired);
  const hoursUntilDue = payload.due_date ? (new Date(payload.due_date).getTime() - Date.now()) / (1000 * 60 * 60) : null;
  const isNearExpiry = hoursUntilDue !== null && hoursUntilDue > 0 && hoursUntilDue <= 48;
  const dueWarningText = isExpired
    ? 'This opportunity is past due. Submissions are closed.'
    : isNearExpiry
      ? `Deadline approaching: less than ${Math.max(1, Math.round(hoursUntilDue || 0))} hours remaining.`
      : null;

  return (
    <Container maxWidth="lg" sx={{ py: 1 }}>
      <Paper sx={{ p: 3, mb: 2, borderRadius: 3 }}>
        <Typography variant="h5" sx={{ fontWeight: 700, mb: 0.5 }}>
          {payload.title}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Vendor: {payload.vendor_company_id ? `Company #${payload.vendor_company_id}` : 'Vendor'}
        </Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>
          {payload.description || 'Please provide your quote for the line items below.'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Due date: {payload.due_date ? new Date(payload.due_date).toLocaleString() : '—'}
        </Typography>
      </Paper>

      {dueWarningText ? (
        <Alert severity={isExpired ? 'error' : 'warning'} sx={{ mb: 2, fontWeight: 600 }}>
          {dueWarningText}
        </Alert>
      ) : null}
      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {message ? <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert> : null}

      <Paper sx={{ p: 1, mb: 2, borderRadius: 3 }}>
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
                const qty = Number(qtyMap[li.id] || 0);
                return (
                  <TableRow key={li.id} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{li.description}</TableCell>
                    <TableCell>{qty}</TableCell>
                    <TableCell>{li.specifications || '—'}</TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        type="number"
                        value={row.unit_price}
                        onChange={(e) => patchRow(li.id, { unit_price: Number(e.target.value || 0) })}
                        inputProps={{ min: 0, step: '0.01' }}
                        sx={{ width: 130 }}
                      />
                    </TableCell>
                    <TableCell>{money(Number(row.unit_price || 0) * qty)}</TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        value={row.lead_time}
                        onChange={(e) => patchRow(li.id, { lead_time: e.target.value })}
                        sx={{ width: 140 }}
                      />
                    </TableCell>
                    <TableCell>
                      <TextField
                        size="small"
                        value={row.notes}
                        onChange={(e) => patchRow(li.id, { notes: e.target.value })}
                        sx={{ minWidth: 180 }}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      </Paper>

      <Paper sx={{ p: 3, mb: 2, borderRadius: 3 }}>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField
              label="Quote lead time"
              value={quoteLeadTime}
              onChange={(e) => setQuoteLeadTime(e.target.value)}
              fullWidth
            />
            <TextField
              label="Attachment"
              type="file"
              onChange={(e) => setAttachment((e.target as HTMLInputElement).files?.[0] || null)}
              InputLabelProps={{ shrink: true }}
              fullWidth
            />
          </Stack>
          <TextField
            label="Notes"
            value={quoteNotes}
            onChange={(e) => setQuoteNotes(e.target.value)}
            multiline
            minRows={4}
            fullWidth
          />
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" alignItems={{ xs: 'stretch', sm: 'center' }} spacing={2}>
            <Typography variant="h6" fontWeight={800}>
              Grand Total: {money(grandTotal)}
            </Typography>
            <Button
              variant="contained"
              size="large"
              onClick={submit}
              disabled={saving || isExpired}
            >
              {saving ? 'Submitting…' : 'Submit quote'}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      <Snackbar
        open={toast.open}
        autoHideDuration={3000}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        message={toast.text}
      />
    </Container>
  );
};

export default QuoteSubmissionPage;
