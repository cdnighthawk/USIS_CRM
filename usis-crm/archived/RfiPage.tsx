import React, { useEffect, useState } from 'react';
import {
  Box,
  Typography,
  Button,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Tooltip,
  CircularProgress,
  Snackbar,
  Alert
} from '@mui/material';
import { Add as AddIcon, Comment as CommentIcon, Visibility as VisibilityIcon, Close as CloseIcon, Help as RfiIcon, Warning as WarningIcon, PriorityHigh as PriorityIcon } from '@mui/icons-material';
import { useCrmStore } from '../store/crmStore';

interface Rfi {
  id: string;
  project_id: string;
  subject: string;
  question: string;
  status: string;
  priority: string;
  assignee_id: string;
  assignee_name?: string;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  due_date: string;
  closed_at?: string;
  last_activity?: string;
}

interface RfiResponse {
  id: string;
  rfi_id: string;
  author_id: string;
  author_name?: string;
  message: string;
  created_at: string;
  attachment_url?: string;
}

const statusColors: Record<string, string> = {
  draft: '#9e9e9e',
  open: '#2196f3',
  'pending response': '#ff9800',
  'under review': '#9c27b0',
  closed: '#4caf50',
};

const priorityColors: Record<string, string> = {
  low: '#4caf50',
  medium: '#ff9800',
  high: '#f44336',
  critical: '#9c27b0',
};

// Default RFI form data to prevent React error #310
const defaultNewRfi = {
  subject: '',
  question: '',
  priority: 'medium',
  assignee_id: '',
  due_date: '',
  description: '',
  category: 'General',
};

// Default notification data to prevent React error #310
const defaultNotification = { open: false, message: '', severity: 'success' as 'success' | 'error' | 'info' };

const RfiPage: React.FC<{ projectId: string }> = ({ projectId }) => {
  const { users } = useCrmStore();
  const [rfis, setRfis] = useState<Rfi[]>([]);
  const [loading, setLoading] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectedRfi, setSelectedRfi] = useState<Rfi | null>(null);
  const [responses, setResponses] = useState<RfiResponse[]>([]);
  const [newRfi, setNewRfi] = useState(defaultNewRfi);
  const [notification, setNotification] = useState(defaultNotification);

  useEffect(() => {
    fetchRfis();
    // eslint-disable-next-line
  }, [projectId]);

  const fetchRfis = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/rfis?project_id=${projectId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setRfis(await res.json());
      } else {
        throw new Error('Failed to load RFIs');
      }
    } catch (e) {
      setNotification({ open: true, message: 'Error loading RFIs', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const handleCreateRfi = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/rfis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...newRfi, project_id: projectId }),
      });
      if (res.ok) {
        setDialogOpen(false);
        setNewRfi({ subject: '', question: '', priority: 'medium', assignee_id: '', due_date: '', description: '', category: 'General' });
        setNotification({ open: true, message: 'RFI created', severity: 'success' });
        fetchRfis();
      } else {
        throw new Error('Failed to create RFI');
      }
    } catch (e) {
      setNotification({ open: true, message: 'Error creating RFI', severity: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const openDetail = async (rfi: Rfi) => {
    setSelectedRfi(rfi);
    setDetailOpen(true);
    setLoading(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/rfis/${rfi.id}`);
      if (res.ok) {
        const data = await res.json();
        setResponses(data.responses || []);
      } else {
        setResponses([]);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ p: 2 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h5" sx={{ fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: 1 }}>
          <RfiIcon /> RFIs
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
          Create RFI
        </Button>
      </Box>
      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>RFI #</TableCell>
                <TableCell>Subject</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Priority</TableCell>
                <TableCell>Assignee</TableCell>
                <TableCell>Created By</TableCell>
                <TableCell>Created</TableCell>
                <TableCell>Due Date</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center">
                    <CircularProgress size={24} />
                  </TableCell>
                </TableRow>
              ) : rfis.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center">
                    No RFIs found.
                  </TableCell>
                </TableRow>
              ) : (
                rfis.map((rfi) => (
                  <TableRow key={rfi.id} hover>
                    <TableCell>{rfi.id}</TableCell>
                    <TableCell>{rfi.subject}</TableCell>
                    <TableCell>
                      <Chip label={rfi.status} sx={{ bgcolor: statusColors[rfi.status?.toLowerCase()] || '#bdbdbd', color: 'white' }} size="small" />
                    </TableCell>
                    <TableCell>
                      <Chip label={rfi.priority} sx={{ bgcolor: priorityColors[rfi.priority?.toLowerCase()] || '#bdbdbd', color: 'white' }} size="small" />
                    </TableCell>
                    <TableCell>{rfi.assignee_name || '-'}</TableCell>
                    <TableCell>{rfi.created_by_name || '-'}</TableCell>
                    <TableCell>{new Date(rfi.created_at).toLocaleDateString()}</TableCell>
                    <TableCell>{rfi.due_date ? new Date(rfi.due_date).toLocaleDateString() : '-'}</TableCell>
                    <TableCell>
                      <Tooltip title="View Details">
                        <IconButton onClick={() => openDetail(rfi)}>
                          <VisibilityIcon />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      {/* Create RFI Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create RFI</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <TextField label="Subject" value={newRfi.subject} onChange={e => setNewRfi({ ...newRfi, subject: e.target.value })} required fullWidth />
            <TextField label="Question" value={newRfi.question} onChange={e => setNewRfi({ ...newRfi, question: e.target.value })} required fullWidth multiline rows={2} />
            <FormControl fullWidth>
              <InputLabel>Priority</InputLabel>
              <Select value={newRfi.priority} label="Priority" onChange={e => setNewRfi({ ...newRfi, priority: e.target.value })}>
                <MenuItem value="low">Low</MenuItem>
                <MenuItem value="medium">Medium</MenuItem>
                <MenuItem value="high">High</MenuItem>
                <MenuItem value="critical">Critical</MenuItem>
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Assignee</InputLabel>
              <Select value={newRfi.assignee_id} label="Assignee" onChange={e => setNewRfi({ ...newRfi, assignee_id: e.target.value })}>
                {users.map(u => <MenuItem key={u.id} value={u.id}>{u.name}</MenuItem>)}
              </Select>
            </FormControl>
            <TextField label="Due Date" type="date" value={newRfi.due_date} onChange={e => setNewRfi({ ...newRfi, due_date: e.target.value })} InputLabelProps={{ shrink: true }} fullWidth />
            <TextField label="Description" value={newRfi.description} onChange={e => setNewRfi({ ...newRfi, description: e.target.value })} fullWidth multiline rows={2} />
            <TextField label="Category" value={newRfi.category} onChange={e => setNewRfi({ ...newRfi, category: e.target.value })} fullWidth />
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleCreateRfi} variant="contained" disabled={!newRfi.subject || !newRfi.question || !newRfi.assignee_id || !newRfi.due_date}>Create</Button>
        </DialogActions>
      </Dialog>
      {/* RFI Detail Dialog */}
      <Dialog open={detailOpen} onClose={() => setDetailOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>RFI Details</DialogTitle>
        <DialogContent>
          {selectedRfi && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 'bold' }}>{selectedRfi.subject}</Typography>
              <Typography variant="body2" sx={{ mb: 1 }}>{selectedRfi.question}</Typography>
              <Chip label={selectedRfi.status} sx={{ bgcolor: statusColors[selectedRfi.status?.toLowerCase()] || '#bdbdbd', color: 'white', mr: 1 }} size="small" />
              <Chip label={selectedRfi.priority} sx={{ bgcolor: priorityColors[selectedRfi.priority?.toLowerCase()] || '#bdbdbd', color: 'white', mr: 1 }} size="small" />
              <Typography variant="caption" color="textSecondary">Due: {selectedRfi.due_date ? new Date(selectedRfi.due_date).toLocaleDateString() : '-'}</Typography>
            </Box>
          )}
          <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>Responses</Typography>
          {loading ? <CircularProgress size={24} /> : responses.length === 0 ? <Typography>No responses yet.</Typography> : responses.map(resp => (
            <Box key={resp.id} sx={{ mb: 2, p: 1, border: '1px solid #eee', borderRadius: 1 }}>
              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>{resp.author_name || resp.author_id}</Typography>
              <Typography variant="body2">{resp.message}</Typography>
              <Typography variant="caption" color="textSecondary">{new Date(resp.created_at).toLocaleString()}</Typography>
            </Box>
          ))}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetailOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
      <Snackbar open={notification.open} autoHideDuration={4000} onClose={() => setNotification({ ...notification, open: false })}>
        <Alert severity={notification.severity}>{notification.message}</Alert>
      </Snackbar>
    </Box>
  );
};

export default RfiPage;
