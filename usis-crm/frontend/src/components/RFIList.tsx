import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  Paper,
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
import {
  Add as AddIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Visibility as VisibilityIcon,
  Info as InfoIcon,
} from '@mui/icons-material';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

interface RFI {
  id: number;
  rfi_number: string;
  question: string;
  assigned_to: string;
  status: 'open' | 'answered' | 'clarified' | 'closed' | 'draft';
  response_due_date: string;
  response_date?: string;
  created_at: string;
  created_by: string;
  answer?: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  is_private?: boolean;
}

interface RFIListProps {
  projectId: number;
  onAddNew?: () => void;
}

const statusConfig = {
  open: { color: 'info', label: '🔵 Open' },
  answered: { color: 'success', label: '✅ Answered' },
  clarified: { color: 'success', label: '✅ Clarified' },
  closed: { color: 'default', label: '⭕ Closed' },
  draft: { color: 'warning', label: '📝 Draft' },
};

const priorityConfig = {
  low: { color: 'info', icon: '↓' },
  medium: { color: 'warning', icon: '→' },
  high: { color: 'error', icon: '↑' },
  urgent: { color: 'error', icon: '⚠️' },
};

const RFIList: React.FC<RFIListProps> = ({ projectId, onAddNew }) => {
  const navigate = useNavigate();
  const [rfis, setRfis] = useState<RFI[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedRFI, setSelectedRFI] = useState<RFI | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('');

  useEffect(() => {
    fetchRFIs();
  }, [projectId]);

  const getAuthHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('token')}`,
  });

  const extractRfis = (payload: any): RFI[] => {
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload)) return payload;
    return [];
  };

  const shouldTryLegacyRoute = (error: any): boolean => {
    const status = error?.response?.status;
    return !status || status === 404 || status === 405;
  };

  const fetchRFIs = async () => {
    try {
      setLoading(true);
      let response;
      try {
        response = await axios.get(
          `http://localhost:5000/api/rfis/projects/${projectId}`,
          { headers: getAuthHeaders() }
        );
      } catch (primaryError: any) {
        if (!shouldTryLegacyRoute(primaryError)) {
          throw primaryError;
        }
        response = await axios.get(
          `http://localhost:5000/api/projects/${projectId}/rfis`,
          { headers: getAuthHeaders() }
        );
      }

      setRfis(extractRfis(response.data));
      setError(null);
    } catch (err: any) {
      setError(err.response?.data?.message || err.response?.data?.error || 'Failed to load RFIs');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteRFI = async (rfiId: number) => {
    if (window.confirm('Are you sure you want to delete this RFI?')) {
      try {
        try {
          await axios.delete(
            `http://localhost:5000/api/rfis/projects/${projectId}/${rfiId}`,
            { headers: getAuthHeaders() }
          );
        } catch (primaryError: any) {
          if (!shouldTryLegacyRoute(primaryError)) {
            throw primaryError;
          }
          await axios.delete(
            `http://localhost:5000/api/projects/${projectId}/rfis/${rfiId}`,
            { headers: getAuthHeaders() }
          );
        }
        setRfis(rfis.filter(r => r.id !== rfiId));
      } catch (err) {
        alert('Failed to delete RFI');
      }
    }
  };

  const filteredRFIs = rfis.filter(rfi => {
    const matchesSearch = rfi.rfi_number.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         rfi.question.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = !filterStatus || rfi.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ mb: 3, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Typography variant="h5">Requests for Information (RFIs)</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            if (onAddNew) {
              onAddNew();
            } else {
              navigate(`/projects/${projectId}/rfis/create`);
            }
          }}
        >
          Create RFI
        </Button>
      </Box>

      {error && (
        <Card sx={{ mb: 2, backgroundColor: 'error.light' }}>
          <CardContent>
            <Typography color="error">{error}</Typography>
          </CardContent>
        </Card>
      )}

      <Box sx={{ mb: 3, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 200px' }, gap: 2 }}>
        <TextField
          placeholder="Search RFI number or question..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          fullWidth
          size="small"
          variant="outlined"
        />
        <TextField
          select
          label="Filter by Status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          size="small"
          variant="outlined"
          SelectProps={{ native: true }}
        >
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="answered">Answered</option>
          <option value="clarified">Clarified</option>
          <option value="closed">Closed</option>
          <option value="draft">Draft</option>
        </TextField>
      </Box>

      {filteredRFIs.length === 0 ? (
        <Card sx={{ textAlign: 'center', py: 4 }}>
          <Typography color="textSecondary" gutterBottom>
            {rfis.length === 0 ? 'No RFIs created yet' : 'No RFIs match your search'}
          </Typography>
          {rfis.length === 0 && (
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              sx={{ mt: 2 }}
              onClick={() => navigate(`/projects/${projectId}/rfis/create`)}
            >
              Create First RFI
            </Button>
          )}
        </Card>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead sx={{ backgroundColor: '#F8F9FA' }}>
              <TableRow>
                <TableCell><strong>RFI #</strong></TableCell>
                <TableCell><strong>Question/Subject</strong></TableCell>
                <TableCell align="center"><strong>Priority</strong></TableCell>
                <TableCell align="center"><strong>Status</strong></TableCell>
                <TableCell><strong>Assigned To</strong></TableCell>
                <TableCell><strong>Due Date</strong></TableCell>
                <TableCell align="center"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredRFIs.map((rfi) => (
                <TableRow key={rfi.id} hover>
                  <TableCell>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {rfi.rfi_number}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" noWrap sx={{ maxWidth: 300 }}>
                      {rfi.question}
                    </Typography>
                  </TableCell>
                  <TableCell align="center">
                    {rfi.priority && (
                      <Tooltip title={rfi.priority}>
                        <Box sx={{ fontWeight: 600 }}>
                          {priorityConfig[rfi.priority]?.icon || '→'}
                        </Box>
                      </Tooltip>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    <Chip
                      label={statusConfig[rfi.status]?.label || rfi.status}
                      size="small"
                      color={statusConfig[rfi.status]?.color as any}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{rfi.assigned_to}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {new Date(rfi.response_due_date).toLocaleDateString()}
                    </Typography>
                  </TableCell>
                  <TableCell align="center">
                    <Tooltip title="View Details">
                      <IconButton
                        size="small"
                        onClick={() => {
                          setSelectedRFI(rfi);
                          setViewDialogOpen(true);
                        }}
                      >
                        <VisibilityIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => handleDeleteRFI(rfi.id)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* View Details Dialog */}
      <Dialog open={viewDialogOpen} onClose={() => setViewDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <InfoIcon color="info" />
          RFI Details: {selectedRFI?.rfi_number}
        </DialogTitle>
        <DialogContent>
          {selectedRFI && (
            <Box sx={{ display: 'grid', gap: 2, pt: 2 }}>
              <Box>
                <Typography variant="caption" color="textSecondary">Question</Typography>
                <Typography variant="body2">{selectedRFI.question}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="textSecondary">Status</Typography>
                <Chip
                  label={statusConfig[selectedRFI.status]?.label || selectedRFI.status}
                  size="small"
                  color={statusConfig[selectedRFI.status]?.color as any}
                  variant="outlined"
                  sx={{ mt: 0.5 }}
                />
              </Box>
              <Box>
                <Typography variant="caption" color="textSecondary">Assigned To</Typography>
                <Typography variant="body2">{selectedRFI.assigned_to}</Typography>
              </Box>
              <Box>
                <Typography variant="caption" color="textSecondary">Due Date</Typography>
                <Typography variant="body2">
                  {new Date(selectedRFI.response_due_date).toLocaleDateString()}
                </Typography>
              </Box>
              {selectedRFI.answer && (
                <Box>
                  <Typography variant="caption" color="textSecondary">Answer</Typography>
                  <Typography variant="body2">{selectedRFI.answer}</Typography>
                </Box>
              )}
              <Box>
                <Typography variant="caption" color="textSecondary">Created On</Typography>
                <Typography variant="body2">
                  {new Date(selectedRFI.created_at).toLocaleString()}
                </Typography>
              </Box>
            </Box>
          )}
        </DialogContent>
      </Dialog>
    </Box>
  );
};

export default RFIList;

