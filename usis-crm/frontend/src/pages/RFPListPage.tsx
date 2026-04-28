import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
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
import AddIcon from '@mui/icons-material/Add';
import { rfpsApi } from '../services/api';

interface RfpRow {
  id: number;
  title: string;
  description?: string;
  due_date?: string;
  status: 'DRAFT' | 'SENT' | 'IN_REVIEW' | 'AWARDED' | 'CLOSED';
  responses_count: number;
  vendors_count: number;
}

const statusColor = (status: RfpRow['status']): 'default' | 'info' | 'warning' | 'success' | 'error' => {
  if (status === 'DRAFT') return 'default';
  if (status === 'SENT') return 'info';
  if (status === 'IN_REVIEW') return 'warning';
  if (status === 'AWARDED') return 'success';
  return 'error';
};

const formatDate = (value?: string) => {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
};

const RFPListPage: React.FC = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<RfpRow[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await rfpsApi.list({ q: search || undefined, status: status || undefined });
      const data = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setRows(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load RFPs');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const totals = useMemo(() => {
    const sent = rows.filter((r) => r.status === 'SENT').length;
    const review = rows.filter((r) => r.status === 'IN_REVIEW').length;
    return { total: rows.length, sent, review };
  }, [rows]);

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>RFPs</Typography>
          <Typography variant="body2" color="text.secondary">
            Create, send, and compare vendor proposals in one place.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => navigate('/rfps/new')}>
          New RFP
        </Button>
      </Stack>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2 }}>
        <Chip label={`Total: ${totals.total}`} />
        <Chip color="info" label={`Sent: ${totals.sent}`} />
        <Chip label={`In Review: ${totals.review}`} sx={{ backgroundColor: 'rgba(255, 140, 0, 0.14)', color: '#9A3412' }} />
      </Stack>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            label="Search"
            size="small"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            fullWidth
          />
          <TextField
            select
            label="Status"
            size="small"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="">All</MenuItem>
            <MenuItem value="DRAFT">Draft</MenuItem>
            <MenuItem value="SENT">Sent</MenuItem>
            <MenuItem value="IN_REVIEW">In Review</MenuItem>
            <MenuItem value="AWARDED">Awarded</MenuItem>
            <MenuItem value="CLOSED">Closed</MenuItem>
          </TextField>
          <Button variant="outlined" onClick={load}>Apply</Button>
        </Stack>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper variant="outlined">
        {loading ? (
          <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>
        ) : (
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell><strong>Title</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong style={{ color: 'primary.main' }}>Due Date</strong></TableCell>
                <TableCell><strong>Responses</strong></TableCell>
                <TableCell><strong>Vendors</strong></TableCell>
                <TableCell align="right"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell>{row.title}</TableCell>
                  <TableCell><Chip size="small" color={statusColor(row.status)} label={row.status} /></TableCell>
                  <TableCell>{formatDate(row.due_date)}</TableCell>
                  <TableCell>{row.responses_count}</TableCell>
                  <TableCell>{row.vendors_count}</TableCell>
                  <TableCell align="right">
                    <Button size="small" onClick={() => navigate(`/rfps/${row.id}`)}>Open</Button>
                    <Button size="small" onClick={() => navigate(`/rfps/${row.id}/edit`)}>Edit</Button>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow><TableCell colSpan={6}>No RFPs found.</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Paper>
    </Box>
  );
};

export default RFPListPage;
