import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { rfpsApi } from '../../services/api';

interface RfpSummary {
  id: number;
  title: string;
  status: string;
  due_date: string | null;
  vendors_count: number;
  responses_count: number;
  created_at: string | null;
}

const STATUS_COLOR: Record<string, 'default' | 'warning' | 'info' | 'success' | 'error'> = {
  DRAFT: 'default',
  SENT: 'info',
  IN_REVIEW: 'warning',
  AWARDED: 'success',
  CLOSED: 'error',
};

function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return iso;
  }
}

interface ProjectRFPTabProps {
  projectId: number;
  /** Pass the context string so the Back button on the edit page returns here */
  context?: string;
}

const ProjectRFPTab: React.FC<ProjectRFPTabProps> = ({ projectId, context = 'active-projects' }) => {
  const navigate = useNavigate();
  const [rfps, setRfps] = useState<RfpSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await rfpsApi.list({ project_id: projectId });
      const data: RfpSummary[] = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setRfps(data);
    } catch (err: any) {
      const msg = err?.response?.data?.message
        || err?.response?.data?.error
        || (err?.code === 'ERR_NETWORK' ? 'Cannot reach server — make sure the backend is running.' : null)
        || err?.message
        || 'Failed to load RFPs';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleNew = () => {
    navigate(`/rfps/new?project_id=${projectId}&context=${context}`);
  };

  const handleOpen = (rfpId: number) => {
    navigate(`/rfps/${rfpId}`);
  };

  if (loading) {
    return (
      <Box sx={{ py: 6, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress size={32} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ fontWeight: 700, color: 'text.primary' }}>
            Requests for Proposal
          </Typography>
          <Typography variant="body2" color="text.secondary">
            RFPs scoped to this project — send to vendors and compare responses.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={handleNew}
          sx={{ bgcolor: 'primary.main', '&:hover': { bgcolor: 'primary.dark' } }}
        >
          New RFP
        </Button>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {rfps.length === 0 ? (
        <Paper variant="outlined" sx={{ p: 4, textAlign: 'center', borderStyle: 'dashed' }}>
          <Typography variant="body1" color="text.secondary" sx={{ mb: 1 }}>
            No RFPs yet for this project.
          </Typography>
          <Button variant="outlined" startIcon={<AddIcon />} onClick={handleNew}>
            Create First RFP
          </Button>
        </Paper>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell sx={{ fontWeight: 700 }}>Title</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                <TableCell sx={{ fontWeight: 700, color: 'primary.main' }}>Due Date</TableCell>
                <TableCell sx={{ fontWeight: 700, textAlign: 'center' }}>Vendors</TableCell>
                <TableCell sx={{ fontWeight: 700, textAlign: 'center' }}>Responses</TableCell>
                <TableCell sx={{ fontWeight: 700 }}>Created</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {rfps.map((rfp) => (
                <TableRow
                  key={rfp.id}
                  hover
                  sx={{ cursor: 'pointer' }}
                  onClick={() => handleOpen(rfp.id)}
                >
                  <TableCell sx={{ fontWeight: 500 }}>{rfp.title}</TableCell>
                  <TableCell>
                    <Chip
                      label={rfp.status}
                      size="small"
                      color={STATUS_COLOR[rfp.status] ?? 'default'}
                    />
                  </TableCell>
                  <TableCell>{fmtDate(rfp.due_date)}</TableCell>
                  <TableCell sx={{ textAlign: 'center' }}>{rfp.vendors_count}</TableCell>
                  <TableCell sx={{ textAlign: 'center' }}>{rfp.responses_count}</TableCell>
                  <TableCell>{fmtDate(rfp.created_at)}</TableCell>
                  <TableCell>
                    <Button
                      size="small"
                      endIcon={<OpenInNewIcon fontSize="small" />}
                      onClick={(e) => { e.stopPropagation(); handleOpen(rfp.id); }}
                    >
                      Open
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
};

export default ProjectRFPTab;
