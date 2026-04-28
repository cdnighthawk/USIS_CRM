import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormGroup,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import { useAuth } from '../hooks/useAuth';
import axios from 'axios';

interface ApprovalAuthority {
  id: number;
  user_id: number;
  approval_category: string;
  approval_limit: number;
  is_unlimited: boolean;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

interface ApprovalCategory {
  key: string;
  label: string;
}

interface ManagedUser {
  id: number;
  email: string;
  full_name: string;
}

interface AuthorityForm {
  user_id: number;
  approval_category: string;
  approval_limit: number;
  is_unlimited: boolean;
  notes: string;
}

const ApprovalAuthorityManagement: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [authorities, setAuthorities] = useState<ApprovalAuthority[]>([]);
  const [categories, setCategories] = useState<ApprovalCategory[]>([]);
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [editingAuthority, setEditingAuthority] = useState<ApprovalAuthority | null>(null);
  const [form, setForm] = useState<AuthorityForm>({
    user_id: 0,
    approval_category: '',
    approval_limit: 0,
    is_unlimited: false,
    notes: '',
  });

  const isAdmin = useMemo(() => currentUser?.role === 'admin', [currentUser]);

  // Load all approval authorities
  const loadAuthorities = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await axios.get('/api/approval-authority', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.data.success) {
        setAuthorities(res.data.data || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load authorities');
    } finally {
      setLoading(false);
    }
  };

  // Load approval categories
  const loadCategories = async () => {
    try {
      const res = await axios.get('/api/approval-authority/categories', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.data.success) {
        setCategories(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load categories:', err);
    }
  };

  // Load users
  const loadUsers = async () => {
    try {
      const res = await axios.get('/api/users', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });
      if (res.data.success) {
        setUsers(res.data.data || []);
      }
    } catch (err) {
      console.error('Failed to load users:', err);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      loadAuthorities();
      loadCategories();
      loadUsers();
    }
  }, [isAdmin]);

  const setField = (field: keyof AuthorityForm, value: any) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const openAdd = () => {
    setEditingAuthority(null);
    setForm({
      user_id: 0,
      approval_category: '',
      approval_limit: 0,
      is_unlimited: false,
      notes: '',
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (authority: ApprovalAuthority) => {
    setEditingAuthority(authority);
    setForm({
      user_id: authority.user_id,
      approval_category: authority.approval_category,
      approval_limit: authority.approval_limit,
      is_unlimited: authority.is_unlimited,
      notes: authority.notes || '',
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const saveAuthority = async () => {
    try {
      setFormError(null);

      if (!form.user_id) {
        setFormError('User is required');
        return;
      }
      if (!form.approval_category) {
        setFormError('Approval category is required');
        return;
      }
      if (!form.is_unlimited && (form.approval_limit <= 0 || isNaN(form.approval_limit))) {
        setFormError('Approval limit must be greater than 0');
        return;
      }

      setSaving(true);

      if (editingAuthority) {
        // Update existing authority
        const res = await axios.put(
          `/api/approval-authority/${editingAuthority.id}`,
          {
            approval_limit: form.is_unlimited ? 999999999 : form.approval_limit,
            is_unlimited: form.is_unlimited,
            notes: form.notes || null,
          },
          { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
        );

        if (res.data.success) {
          setAuthorities((prev) =>
            prev.map((a) => (a.id === editingAuthority.id ? res.data.data : a))
          );
          setDialogOpen(false);
        } else {
          setFormError(res.data.message || 'Failed to update authority');
        }
      } else {
        // Create new authority
        const res = await axios.post(
          '/api/approval-authority',
          form,
          { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }
        );

        if (res.data.success) {
          setAuthorities((prev) => [...prev, res.data.data]);
          setDialogOpen(false);
        } else {
          setFormError(res.data.message || 'Failed to create authority');
        }
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setSaving(false);
    }
  };

  const deleteAuthority = async () => {
    if (!deleteId) return;

    try {
      setSaving(true);
      const res = await axios.delete(`/api/approval-authority/${deleteId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      });

      if (res.data.success) {
        setAuthorities((prev) => prev.filter((a) => a.id !== deleteId));
        setDeleteId(null);
      } else {
        setError(res.data.message || 'Failed to delete authority');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete');
    } finally {
      setSaving(false);
    }
  };

  const getUserEmail = (userId: number) => {
    const user = users.find((u) => u.id === userId);
    return user ? `${user.full_name} (${user.email})` : `User #${userId}`;
  };

  const getCategoryLabel = (categoryKey: string) => {
    const cat = categories.find((c) => c.key === categoryKey);
    return cat ? cat.label : categoryKey;
  };

  const getAuthoritiesForUser = (userId: number) => {
    return authorities.filter((a) => a.user_id === userId);
  };

  if (!isAdmin) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="warning">
          Only administrators can manage approval authorities.
        </Alert>
      </Box>
    );
  }

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5" sx={{ fontWeight: 600, color: 'text.primary' }}>
          Approval Authority Management
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openAdd}
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
        >
          Add Authority
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper elevation={2}>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>User</strong></TableCell>
                <TableCell><strong>Category</strong></TableCell>
                <TableCell align="right"><strong>Limit</strong></TableCell>
                <TableCell><strong>Notes</strong></TableCell>
                <TableCell align="center"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {authorities.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 3 }}>
                    No approval authorities configured yet.
                  </TableCell>
                </TableRow>
              ) : (
                authorities.map((authority) => (
                  <TableRow key={authority.id} hover>
                    <TableCell>{getUserEmail(authority.user_id)}</TableCell>
                    <TableCell>{getCategoryLabel(authority.approval_category)}</TableCell>
                    <TableCell align="right">
                      {authority.is_unlimited ? (
                        <Chip label="Unlimited" variant="outlined" size="small" color="success" />
                      ) : (
                        `$${authority.approval_limit?.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) || '0.00'}`
                      )}
                    </TableCell>
                    <TableCell sx={{ maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {authority.notes || '-'}
                    </TableCell>
                    <TableCell align="center">
                      <Button
                        size="small"
                        startIcon={<EditIcon />}
                        onClick={() => openEdit(authority)}
                      >
                        Edit
                      </Button>
                      <Button
                        size="small"
                        color="error"
                        startIcon={<DeleteIcon />}
                        onClick={() => setDeleteId(authority.id)}
                      >
                        Delete
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>
          {editingAuthority ? 'Edit Approval Authority' : 'Add Approval Authority'}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <FormControl fullWidth disabled={!!editingAuthority}>
              <InputLabel>User</InputLabel>
              <Select
                value={form.user_id || ''}
                label="User"
                onChange={(e) => setField('user_id', e.target.value as number)}
              >
                {users.map((u) => (
                  <MenuItem key={u.id} value={u.id}>
                    {u.full_name} ({u.email})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl fullWidth disabled={!!editingAuthority}>
              <InputLabel>Approval Category</InputLabel>
              <Select
                value={form.approval_category}
                label="Approval Category"
                onChange={(e) => setField('approval_category', e.target.value)}
              >
                {categories.map((cat) => (
                  <MenuItem key={cat.key} value={cat.key}>
                    {cat.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControlLabel
              control={
                <Switch
                  checked={form.is_unlimited}
                  onChange={(e) => setField('is_unlimited', e.target.checked)}
                />
              }
              label="Unlimited Authority"
            />

            {!form.is_unlimited && (
              <TextField
                label="Approval Limit"
                type="number"
                inputProps={{ step: '0.01', min: '0' }}
                value={form.approval_limit}
                onChange={(e) => setField('approval_limit', parseFloat(e.target.value) || 0)}
                fullWidth
                required
              />
            )}

            <TextField
              label="Notes"
              value={form.notes}
              onChange={(e) => setField('notes', e.target.value)}
              fullWidth
              multiline
              rows={3}
              placeholder="Optional notes (e.g., reason for limit, restrictions)"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={saveAuthority}
            variant="contained"
            disabled={saving}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            {saving ? 'Saving...' : editingAuthority ? 'Update' : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteId} onClose={() => !saving && setDeleteId(null)}>
        <DialogTitle>Delete Approval Authority</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete this approval authority? The user will no longer be able to approve estimates in this category.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteId(null)} disabled={saving}>
            Cancel
          </Button>
          <Button color="error" variant="contained" onClick={deleteAuthority} disabled={saving}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ApprovalAuthorityManagement;

