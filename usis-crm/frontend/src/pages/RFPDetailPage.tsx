import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { alpha, useTheme } from '@mui/material/styles';
import {
  Alert,
  Snackbar,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import EditIcon from '@mui/icons-material/Edit';
import SendIcon from '@mui/icons-material/Send';
import { rfpsApi } from '../services/api';
import MuiAlert from '@mui/material/Alert';

interface RfpLineItem {
  id: number;
  description: string;
  quantity: number;
  specifications?: string;
}

interface RfpVendor {
  rfp_vendor_id: number;
  vendor_id: number;
  company_name: string;
  status: 'not_sent' | 'sent' | 'responded';
  sent_at?: string;
  responded_at?: string;
  total_price?: number;
  lead_time?: string;
  notes?: string;
  attachment_url?: string;
  token?: string;
}

interface RfpDetail {
  id: number;
  title: string;
  description?: string;
  due_date?: string;
  status: string;
  responses_count: number;
  vendors_count: number;
  internal_notes?: string;
  line_items: RfpLineItem[];
  vendors: RfpVendor[];
}

interface ComparisonSummary {
  vendor_id: number;
  vendor_name: string;
  total_price: number;
  status: string;
}

interface ComparisonLineQuote {
  vendor_id: number;
  vendor_name: string;
  unit_price: number;
  total_price: number;
  lead_time?: string;
  notes?: string;
  attachment_url?: string;
  status: string;
}

interface ComparisonLineItem {
  line_item_id: number;
  description: string;
  quantity: number;
  specifications?: string;
  quotes: ComparisonLineQuote[];
}

const formatMoney = (n: number) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const RFPDetailPage: React.FC = () => {
  const { id } = useParams();
  const rfpId = Number(id || 0);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [detail, setDetail] = useState<RfpDetail | null>(null);
  const [comparisonSummary, setComparisonSummary] = useState<ComparisonSummary[]>([]);
  const [comparisonLineItems, setComparisonLineItems] = useState<ComparisonLineItem[]>([]);
  const [sending, setSending] = useState(false);
  const [resendingFailed, setResendingFailed] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });
  const theme = useTheme();

  const load = async () => {
    if (!rfpId) return;
    try {
      setLoading(true);
      setError(null);

      const [detailRes, cmpRes] = await Promise.all([
        rfpsApi.getById(rfpId),
        rfpsApi.comparison(rfpId),
      ]);

      const d = detailRes?.data?.data || detailRes?.data;
      const c = cmpRes?.data?.data || cmpRes?.data;

      setDetail(d || null);
      setComparisonSummary(Array.isArray(c?.summary) ? c.summary : []);
      setComparisonLineItems(Array.isArray(c?.line_items) ? c.line_items : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load RFP detail');
      setDetail(null);
      setComparisonSummary([]);
      setComparisonLineItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [rfpId]);

  const sendNow = async () => {
    try {
      setSending(true);
      setError(null);
      setMessage(null);
      const res = await rfpsApi.send(rfpId);
      const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
      const sentCount = rows.filter((x: any) => x.status === 'sent').length;
      const errCount = rows.filter((x: any) => x.status === 'error').length;
      const skippedCount = rows.filter((x: any) => x.status === 'skipped').length;
      const summary = `Send complete — Sent: ${sentCount}, Errors: ${errCount}, Skipped: ${skippedCount}`;
      setMessage(summary);
      setToast({
        open: true,
        severity: errCount > 0 ? 'info' : 'success',
        text: summary,
      });
      await load();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to send RFP';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    } finally {
      setSending(false);
    }
  };

  const exportCsv = async () => {
    try {
      setExporting(true);
      const res = await rfpsApi.exportCsv(rfpId);
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rfp_${rfpId}_comparison.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setToast({ open: true, severity: 'success', text: 'CSV exported' });
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to export CSV';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    } finally {
      setExporting(false);
    }
  };

  const resendFailedOnly = async () => {
    try {
      setResendingFailed(true);
      setError(null);
      setMessage(null);
      const res = await rfpsApi.resendFailed(rfpId);
      const rows = Array.isArray(res?.data?.data) ? res.data.data : [];
      const sentCount = rows.filter((x: any) => x.status === 'sent').length;
      const errCount = rows.filter((x: any) => x.status === 'error').length;
      const skippedCount = rows.filter((x: any) => x.status === 'skipped').length;
      const summary = `Resend complete — Sent: ${sentCount}, Errors: ${errCount}, Skipped: ${skippedCount}`;
      setMessage(summary);
      setToast({ open: true, severity: sentCount > 0 ? 'success' : 'info', text: summary });
      await load();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to resend failed emails';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    } finally {
      setResendingFailed(false);
    }
  };

  const openAttachment = async (attachmentPath?: string, token?: string) => {
    if (!attachmentPath || !token) return;
    try {
      const res = await rfpsApi.getAttachmentBlob(attachmentPath, token);
      const blob = new Blob([res.data]);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to open attachment';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    }
  };

  const lowestTotal = useMemo(() => {
    const positives = comparisonSummary.filter((x) => Number(x.total_price || 0) > 0);
    if (!positives.length) return null;
    return Math.min(...positives.map((x) => Number(x.total_price || 0)));
  }, [comparisonSummary]);

  const vendorById = useMemo(() => {
    const map = new Map<number, RfpVendor>();
    detail?.vendors?.forEach((v) => map.set(Number(v.vendor_id), v));
    return map;
  }, [detail]);

  if (loading) {
    return <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  }

  if (!detail) {
    return <Alert severity="error">RFP not found</Alert>;
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>{detail.title}</Typography>
          <Stack direction="row" spacing={1} sx={{ mt: 0.5 }}>
            <Chip label={detail.status} size="small" />
            <Chip
              label={`Due ${detail.due_date ? new Date(detail.due_date).toLocaleDateString() : '—'}`}
              size="small"
              sx={{ backgroundColor: 'rgba(255, 140, 0, 0.14)', color: '#9A3412' }}
            />
            <Chip label={`${detail.responses_count}/${detail.vendors_count} responded`} size="small" />
          </Stack>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => navigate('/rfps')}>Back</Button>
          <Button variant="outlined" startIcon={<EditIcon />} onClick={() => navigate(`/rfps/${rfpId}/edit`)}>Edit</Button>
          <Button variant="outlined" startIcon={<SendIcon />} onClick={sendNow} disabled={sending}>
            {sending ? 'Sending…' : 'Send RFP'}
          </Button>
          <Button variant="outlined" onClick={resendFailedOnly} disabled={resendingFailed}>
            {resendingFailed ? 'Resending…' : 'Resend Failed Only'}
          </Button>
          <Button variant="contained" startIcon={<FileDownloadIcon />} onClick={exportCsv} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

      <Paper sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab label="Overview" />
          <Tab label="Line Items" />
          <Tab label="Vendors & Status" />
          <Tab label="Responses" />
          <Tab label="Comparison" />
        </Tabs>
      </Paper>

      {tab === 0 && (
        <Paper sx={{ p: 2 }}>
          <Typography variant="subtitle2" color="text.secondary">Description</Typography>
          <Typography sx={{ mb: 2 }}>{detail.description || '—'}</Typography>
          <Typography variant="subtitle2" color="text.secondary">Internal Notes</Typography>
          <Typography>{detail.internal_notes || '—'}</Typography>
        </Paper>
      )}

      {tab === 1 && (
        <Paper sx={{ p: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><strong>Description</strong></TableCell>
                <TableCell><strong>Qty</strong></TableCell>
                <TableCell><strong>Specifications</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {detail.line_items.map((li) => (
                <TableRow key={li.id}>
                  <TableCell>{li.description}</TableCell>
                  <TableCell>{li.quantity}</TableCell>
                  <TableCell>{li.specifications || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      {tab === 2 && (
        <Paper sx={{ p: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><strong>Vendor</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong>Sent</strong></TableCell>
                <TableCell><strong>Responded</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {detail.vendors.map((v) => (
                <TableRow key={v.rfp_vendor_id}>
                  <TableCell>{v.company_name}</TableCell>
                  <TableCell>{v.status}</TableCell>
                  <TableCell>{v.sent_at ? new Date(v.sent_at).toLocaleString() : '—'}</TableCell>
                  <TableCell>{v.responded_at ? new Date(v.responded_at).toLocaleString() : '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      {tab === 3 && (
        <Paper sx={{ p: 1 }}>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><strong>Vendor Name</strong></TableCell>
                <TableCell><strong>Total Price</strong></TableCell>
                <TableCell><strong>Lead Time</strong></TableCell>
                <TableCell><strong>Notes</strong></TableCell>
                <TableCell><strong>Attachment</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {detail.vendors.map((v) => (
                <TableRow key={v.rfp_vendor_id}>
                  <TableCell>{v.company_name}</TableCell>
                  <TableCell>{formatMoney(Number(v.total_price || 0))}</TableCell>
                  <TableCell>{v.lead_time || '—'}</TableCell>
                  <TableCell>{v.notes || '—'}</TableCell>
                  <TableCell>
                    {v.attachment_url && v.token ? (
                      <Button size="small" onClick={() => openAttachment(v.attachment_url, v.token)}>
                        Open
                      </Button>
                    ) : '—'}
                  </TableCell>
                  <TableCell>{v.status}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Paper>
      )}

      {tab === 4 && (
        <Stack spacing={2}>
          <Paper sx={{ p: 2 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Total Price Comparison</Typography>
            <Stack spacing={1}>
              {comparisonSummary.map((row) => {
                const pct = lowestTotal && row.total_price > 0 ? Math.max((lowestTotal / row.total_price) * 100, 5) : 0;
                const isLowest = lowestTotal !== null && Number(row.total_price) === lowestTotal;
                return (
                  <Box key={row.vendor_id}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.4 }}>
                      <Typography variant="body2">{row.vendor_name}</Typography>
                      <Typography variant="body2" sx={{ fontWeight: isLowest ? 700 : 500, color: isLowest ? 'success.main' : 'inherit' }}>
                        {formatMoney(row.total_price)}
                      </Typography>
                    </Stack>
                    <Box sx={{ height: 10, bgcolor: theme.palette.divider, borderRadius: 1, overflow: 'hidden' }}>
                      <Box sx={{ width: `${pct}%`, height: '100%', bgcolor: isLowest ? 'success.main' : 'primary.main' }} />
                    </Box>
                  </Box>
                );
              })}
            </Stack>
          </Paper>

          <Paper sx={{ p: 1 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell><strong>Line Item</strong></TableCell>
                  <TableCell><strong>Qty</strong></TableCell>
                  {comparisonSummary.map((v) => (
                    <TableCell key={`head-${v.vendor_id}`} align="right"><strong>{v.vendor_name}</strong></TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {comparisonLineItems.map((line) => {
                  const rowPrices = line.quotes.map((q) => Number(q.total_price || 0)).filter((p) => p > 0);
                  const rowLowest = rowPrices.length ? Math.min(...rowPrices) : null;
                  return (
                    <TableRow key={line.line_item_id}>
                      <TableCell>{line.description}</TableCell>
                      <TableCell>{line.quantity}</TableCell>
                      {comparisonSummary.map((v) => {
                        const quote = line.quotes.find((q) => Number(q.vendor_id) === Number(v.vendor_id));
                        const amount = Number(quote?.total_price || 0);
                        const isLowest = rowLowest !== null && amount > 0 && amount === rowLowest;
                        const unitPrice = Number(quote?.unit_price || 0);
                        const vendorStatus = vendorById.get(Number(v.vendor_id))?.status || quote?.status || 'not_sent';
                        return (
                          <TableCell
                            key={`line-${line.line_item_id}-${v.vendor_id}`}
                            align="right"
                            sx={isLowest ? { backgroundColor: alpha(theme.palette.success.main, 0.12), fontWeight: 700 } : undefined}
                          >
                            {amount > 0 ? (
                              <Stack spacing={0.15} alignItems="flex-end">
                                <Typography variant="caption" color="text.secondary">
                                  Unit {formatMoney(unitPrice)}
                                </Typography>
                                <Typography variant="body2" sx={{ fontWeight: isLowest ? 700 : 500 }}>
                                  Total {formatMoney(amount)}
                                </Typography>
                              </Stack>
                            ) : vendorStatus === 'responded' ? 'No bid' : '—'}
                          </TableCell>
                        );
                      })}
                    </TableRow>
                  );
                })}
                <TableRow sx={{ '& td': { fontWeight: 700 }, backgroundColor: '#f8fafc' }}>
                  <TableCell>Grand Total</TableCell>
                  <TableCell>—</TableCell>
                  {comparisonSummary.map((row) => {
                    const isLowest = lowestTotal !== null && Number(row.total_price) === lowestTotal;
                    return (
                      <TableCell
                        key={`grand-${row.vendor_id}`}
                        align="right"
                        sx={isLowest ? { backgroundColor: alpha(theme.palette.success.main, 0.16), color: theme.palette.success.dark } : undefined}
                      >
                        {formatMoney(row.total_price)}
                      </TableCell>
                    );
                  })}
                </TableRow>
              </TableBody>
            </Table>
          </Paper>
        </Stack>
      )}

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
    </Box>
  );
};

export default RFPDetailPage;
