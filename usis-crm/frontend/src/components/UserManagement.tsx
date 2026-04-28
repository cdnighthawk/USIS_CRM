import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormGroup,
  IconButton,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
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
import LockResetIcon from '@mui/icons-material/LockReset';
import Visibility from '@mui/icons-material/Visibility';
import VisibilityOff from '@mui/icons-material/VisibilityOff';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';
import { usersApi } from '../services/api';

interface ManagedUser {
  id: number;
  email: string;
  full_name: string;
  role: string;
  permissions?: { tabs?: string[] };
  is_active?: boolean;
}

interface UserForm {
  email: string;
  full_name: string;
  password: string;
  role: string;
  is_active: boolean;
  tabs: string[];
}

const TAB_OPTIONS = [
  { key: 'projects', label: 'Projects' },
  { key: 'estimates', label: 'Estimates' },
  { key: 'rfps', label: 'RFPs' },
  { key: 'documents', label: 'Documents' },
  { key: 'rfis', label: 'RFIs' },
  { key: 'submittals', label: 'Submittals' },
  { key: 'procurement', label: 'Procurement' },
  { key: 'financials', label: 'Financials / Budget' },
  { key: 'reports', label: 'Reports' },
  { key: 'materials', label: 'Materials' },
  { key: 'contacts', label: 'Contacts' },
];

const ROLE_OPTIONS = ['standard', 'project_manager', 'estimator', 'field_technician', 'field_crew', 'accounting', 'admin'];

const defaultTabs = TAB_OPTIONS.map((t) => t.key);

const defaultForm = (): UserForm => ({
  email: '',
  full_name: '',
  password: '',
  role: 'standard',
  is_active: true,
  tabs: defaultTabs,
});

const UserManagement: React.FC = () => {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<UserForm>(defaultForm());
  const [pwResetUser, setPwResetUser] = useState<ManagedUser | null>(null);
  const [pwResetOpen, setPwResetOpen] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [pwResetSaving, setPwResetSaving] = useState(false);
  const [pwResetError, setPwResetError] = useState<string | null>(null);
  const [showNewPassword, setShowNewPassword] = useState(false);

  const canManageUsers = useMemo(() => currentUser?.role === 'admin' || hasTabAccess(currentUser, 'users'), [currentUser]);

  const loadUsers = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await usersApi.list();
      const data = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setUsers(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load users');
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (canManageUsers) {
      loadUsers();
    } else {
      setLoading(false);
    }
  }, [canManageUsers]);

  const setField = <K extends keyof UserForm>(field: K, value: UserForm[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const toggleTab = (tabKey: string) => {
    setForm((prev) => ({
      ...prev,
      tabs: prev.tabs.includes(tabKey)
        ? prev.tabs.filter((t) => t !== tabKey)
        : [...prev.tabs, tabKey],
    }));
  };

  const openCreate = () => {
    setEditingUser(null);
    setForm(defaultForm());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (u: ManagedUser) => {
    setEditingUser(u);
    setFormError(null);
    setForm({
      email: u.email,
      full_name: u.full_name,
      password: '',
      role: u.role || 'standard',
      is_active: u.is_active !== false,
      tabs: Array.isArray(u.permissions?.tabs) ? u.permissions!.tabs! : defaultTabs,
    });
    setDialogOpen(true);
  };

  const saveUser = async () => {
    if (!form.full_name.trim()) {
      setFormError('Full name is required.');
      return;
    }
    if (!form.email.trim()) {
      setFormError('Email is required.');
      return;
    }
    if (!editingUser && form.password.length < 8) {
      setFormError('Password must be at least 8 characters.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editingUser) {
        await usersApi.update(editingUser.id, {
          full_name: form.full_name.trim(),
          role: form.role,
          is_active: form.is_active,
          permissions: { tabs: form.tabs },
        });
        await usersApi.updatePermissions(editingUser.id, { tabs: form.tabs });
      } else {
        await usersApi.create({
          email: form.email.trim().toLowerCase(),
          full_name: form.full_name.trim(),
          password: form.password,
          role: form.role,
          is_active: form.is_active,
          permissions: { tabs: form.tabs },
        });
      }
      setDialogOpen(false);
      await loadUsers();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save user');
    } finally {
      setSaving(false);
    }
  };

  const deleteUser = async () => {
    if (!deleteId) return;
    setSaving(true);
    setError(null);
    try {
      await usersApi.delete(deleteId);
      setDeleteId(null);
      await loadUsers();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to delete user');
    } finally {
      setSaving(false);
    }
  };

  const openPwReset = (u: ManagedUser) => {
    setPwResetUser(u);
    setNewPassword('');
    setPwResetError(null);
    setShowNewPassword(false);
    setPwResetOpen(true);
  };

  const handlePasswordReset = async () => {
    if (!pwResetUser) return;
    if (newPassword.length < 8) {
      setPwResetError('Password must be at least 8 characters.');
      return;
    }
    setPwResetSaving(true);
    setPwResetError(null);
    try {
      await usersApi.resetPassword(pwResetUser.id, newPassword);
      setPwResetOpen(false);
      setPwResetUser(null);
    } catch (err: any) {
      setPwResetError(err?.response?.data?.message || err?.message || 'Failed to reset password');
    } finally {
      setPwResetSaving(false);
    }
  };

  if (!canManageUsers) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  if (loading) {
    return (
      <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>User Management</Typography>
          <Typography variant="body2" color="text.secondary">
            Manage users and tab-level access permissions.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
          Create User
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
              <TableCell><strong>Name</strong></TableCell>
              <TableCell><strong>Email</strong></TableCell>
              <TableCell><strong>Role</strong></TableCell>
              <TableCell><strong>Status</strong></TableCell>
              <TableCell><strong>Tab Access</strong></TableCell>
              <TableCell align="center"><strong>Actions</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id} hover>
                <TableCell>{u.full_name}</TableCell>
                <TableCell>{u.email}</TableCell>
                <TableCell><Chip size="small" label={u.role || 'standard'} /></TableCell>
                <TableCell>
                  <Chip
                    size="small"
                    color={u.is_active === false ? 'default' : 'success'}
                    variant="outlined"
                    label={u.is_active === false ? 'Inactive' : 'Active'}
                  />
                </TableCell>
                <TableCell>{Array.isArray(u.permissions?.tabs) ? u.permissions!.tabs!.length : 0} tabs</TableCell>
                <TableCell align="center">
                  <Button size="small" startIcon={<EditIcon />} onClick={() => openEdit(u)}>Edit</Button>
                  <Button size="small" startIcon={<LockResetIcon />} onClick={() => openPwReset(u)} sx={{ color: '#1976d2' }}>Password</Button>
                  <Button size="small" color="error" startIcon={<DeleteIcon />} onClick={() => setDeleteId(u.id)}>Delete</Button>
                </TableCell>
              </TableRow>
            ))}
            {users.length === 0 && (
              <TableRow>
                <TableCell colSpan={6}>No users found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingUser ? 'Edit User' : 'Create User'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Full Name" value={form.full_name} onChange={(e) => setField('full_name', e.target.value)} fullWidth required />
              <TextField label="Email" value={form.email} onChange={(e) => setField('email', e.target.value)} fullWidth required disabled={!!editingUser} />
            </Stack>

            {!editingUser && (
              <TextField label="Password" type="password" value={form.password} onChange={(e) => setField('password', e.target.value)} fullWidth required helperText="Minimum 8 characters" />
            )}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <FormControl fullWidth>
                <InputLabel>Role</InputLabel>
                <Select value={form.role} label="Role" onChange={(e) => setField('role', e.target.value)}>
                  {ROLE_OPTIONS.map((r) => (
                    <MenuItem key={r} value={r}>{r}</MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select value={form.is_active ? 'active' : 'inactive'} label="Status" onChange={(e) => setField('is_active', e.target.value === 'active')}>
                  <MenuItem value="active">Active</MenuItem>
                  <MenuItem value="inactive">Inactive</MenuItem>
                </Select>
              </FormControl>
            </Stack>

            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>Tab Access Permissions</Typography>
              <FormGroup>
                <Stack direction={{ xs: 'column', md: 'row' }} flexWrap="wrap" useFlexGap spacing={1}>
                  {TAB_OPTIONS.map((tab) => (
                    <FormControlLabel
                      key={tab.key}
                      control={<Checkbox checked={form.tabs.includes(tab.key)} onChange={() => toggleTab(tab.key)} />}
                      label={tab.label}
                    />
                  ))}
                </Stack>
              </FormGroup>
            </Box>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button onClick={saveUser} variant="contained" disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving...' : editingUser ? 'Update User' : 'Create User'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!deleteId} onClose={() => !saving && setDeleteId(null)}>
        <DialogTitle>Delete User</DialogTitle>
        <DialogContent>
          <Typography>Are you sure you want to delete this user?</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteId(null)} disabled={saving}>Cancel</Button>
          <Button color="error" variant="contained" onClick={deleteUser} disabled={saving}>Delete</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={pwResetOpen} onClose={() => !pwResetSaving && setPwResetOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Reset Password — {pwResetUser?.full_name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {pwResetError && <Alert severity="error">{pwResetError}</Alert>}
            <TextField
              label="New Password"
              type={showNewPassword ? 'text' : 'password'}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              fullWidth
              required
              helperText="Minimum 8 characters"
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton onClick={() => setShowNewPassword((s) => !s)} edge="end">
                      {showNewPassword ? <VisibilityOff /> : <Visibility />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setPwResetOpen(false)} disabled={pwResetSaving}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handlePasswordReset}
            disabled={pwResetSaving}
            startIcon={<LockResetIcon />}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            {pwResetSaving ? 'Resetting...' : 'Reset Password'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default UserManagement;

