import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import { changeOrdersApi } from '../../services/api';
import type { ChangeOrder } from '../../types/changeOrder';
import NewChangeOrderModal from './NewChangeOrderModal';

interface ChangeOrderListProps {
  projectId: number;
  leadBidId?: number | null;
  annotationId?: number | null;
  title?: string;
  compact?: boolean;
}

const formatCurrency = (value?: number | null) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(value || 0));

const ChangeOrderList: React.FC<ChangeOrderListProps> = ({ projectId, leadBidId = null, annotationId = null, title, compact = false }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState<ChangeOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await changeOrdersApi.listByProject(projectId);
      const payload = (response as any)?.data ?? response;
      setRows(Array.isArray(payload?.data) ? payload.data : []);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to load change orders');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const totals = useMemo(() => ({
    draft: rows.filter((row) => row.status === 'draft').length,
    submitted: rows.filter((row) => row.status === 'submitted').length,
    approved: rows.filter((row) => row.status === 'approved').length,
  }), [rows]);

  return (
    <Paper variant="outlined" sx={{ p: compact ? 2 : 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Box>
          <Typography variant={compact ? 'subtitle1' : 'h6'} fontWeight={700}>
            {title || 'Change Orders'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {rows.length} total • {totals.draft} draft • {totals.submitted} submitted • {totals.approved} approved
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<AutoAwesomeIcon />}
            sx={{ color: '#7C3AED', borderColor: '#7C3AED' }}
            onClick={() => setCreateOpen(true)}
          >
            Generate from AI Review
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>
            New CO
          </Button>
        </Stack>
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress /></Box>
      ) : rows.length === 0 ? (
        <Alert severity="info">No change orders yet.</Alert>
      ) : (
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>CO #</TableCell>
                <TableCell>Title</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Original</TableCell>
                <TableCell>Revised</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id} hover>
                  <TableCell sx={{ fontWeight: 700 }}>{row.coNumber}</TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={700}>{row.title || row.description || 'Untitled Change Order'}</Typography>
                    {row.reason?.summary ? <Typography variant="caption" color="text.secondary">{String(row.reason.summary)}</Typography> : null}
                  </TableCell>
                  <TableCell>
                    <Chip size="small" label={String(row.status).toUpperCase()} color={row.status === 'approved' ? 'success' : row.status === 'submitted' ? 'info' : 'warning'} />
                  </TableCell>
                  <TableCell>{formatCurrency(row.originalAmount)}</TableCell>
                  <TableCell>{formatCurrency(row.revisedAmount ?? row.approvedAmount)}</TableCell>
                  <TableCell align="right">
                    <Button size="small" variant="outlined" onClick={() => navigate(`/projects/${projectId}?changeOrder=${row.id}`)}>
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <NewChangeOrderModal
        open={createOpen}
        projectId={projectId}
        leadBidId={leadBidId}
        defaultAnnotationId={annotationId}
        onClose={() => setCreateOpen(false)}
        onCreated={() => void load()}
      />
    </Paper>
  );
};

export default ChangeOrderList;
