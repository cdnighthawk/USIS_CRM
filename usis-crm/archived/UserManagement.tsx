import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Button,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  IconButton,
  Checkbox,
  FormControlLabel,
  Alert
} from '@mui/material';
import { Add as AddIcon, Edit as EditIcon, Delete as DeleteIcon } from '@mui/icons-material';
import axios from 'axios';

type Employee = {
  username: string;
  rolname: string;
  rolsuper: boolean;
  rolcanlogin: boolean;
  roleType: 'admin' | 'manager' | 'estimator';
  projectAccess: number[];
};

type Project = { project_id: number; name: string };

const UserManagement: React.FC = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState<{ username: string; password: string; roleType: Employee['roleType']; projectAccess: number[] }>({
    username: '',
    password: '',
    roleType: 'estimator',
    projectAccess: []
  });

  // Load current user, employees, and projects
  useEffect(() => {
    const load = async () => {
      try {
        setError(null);
        const [{ data: me }, { data: emps }, projectsResp] = await Promise.all([
          axios.get('/api/current-user'),
          axios.get('/api/employees'),
          axios.get('/api/projects', { params: { page: 1, columns: 'project_id,name' } })
        ]);
        const role = (me?.role || me?.rolname || '').toString().toLowerCase();
        setIsAdmin(role === 'admin');
        setEmployees(Array.isArray(emps) ? emps : []);
        const rows = Array.isArray(projectsResp.data)
          ? projectsResp.data
          : (projectsResp.data?.rows ?? []);
        setProjects(rows.map((r: any) => ({ project_id: r.project_id, name: r.name })));
      } catch (e: any) {
        setError(e?.response?.data?.error || 'Failed to load data');
      }
    };
    load();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({ username: '', password: '', roleType: 'estimator', projectAccess: [] });
    setDialogOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({ username: emp.username, password: '', roleType: emp.roleType, projectAccess: emp.projectAccess || [] });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditing(null);
  };

  const toggleProject = (pid: number) => {
    setForm(prev => {
      const exists = prev.projectAccess.includes(pid);
      return {
        ...prev,
        projectAccess: exists ? prev.projectAccess.filter(id => id !== pid) : [...prev.projectAccess, pid]
      };
    });
  };

  const save = async () => {
    try {
      setError(null);
      setSuccess(null);
      if (editing) {
        await axios.patch(`/api/employees/${encodeURIComponent(editing.username)}`, {
          password: form.password || undefined,
          roleType: form.roleType,
          projectAccess: form.projectAccess
        });
        setSuccess('Employee updated');
      } else {
        if (!form.username || !form.password) {
          setError('Username and password are required');
          return;
        }
        await axios.post('/api/employees', {
          username: form.username,
          password: form.password,
          roleType: form.roleType,
          projectAccess: form.projectAccess
        });
        setSuccess('Employee created');
      }
      // refresh
      const { data } = await axios.get('/api/employees');
      setEmployees(Array.isArray(data) ? data : []);
      setDialogOpen(false);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Save failed');
    }
  };

  const remove = async (username: string) => {
    if (!window.confirm(`Delete ${username}?`)) return;
    try {
      await axios.delete(`/api/employees/${encodeURIComponent(username)}`);
      setEmployees(prev => prev.filter(e => e.username !== username));
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Delete failed');
    }
  };

  if (!isAdmin) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access denied. Admins only.</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h4">User Management</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openAdd}>Add Employee</Button>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }}>{success}</Alert>}
      <Paper>
        <TableContainer>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Username</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Superuser</TableCell>
                <TableCell>Can Login</TableCell>
                <TableCell>Project Access</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {employees.map(emp => (
                <TableRow key={emp.username} hover>
                  <TableCell>{emp.username}</TableCell>
                  <TableCell>{emp.roleType}</TableCell>
                  <TableCell>{emp.rolsuper ? 'Yes' : 'No'}</TableCell>
                  <TableCell>{emp.rolcanlogin ? 'Yes' : 'No'}</TableCell>
                  <TableCell>
                    {emp.projectAccess?.length ? (
                      emp.projectAccess
                        .map(id => projects.find(p => p.project_id === id)?.name)
                        .filter(Boolean)
                        .join(', ')
                    ) : (
                      <Typography variant="body2" color="text.secondary">None</Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <IconButton size="small" onClick={() => openEdit(emp)}><EditIcon /></IconButton>
                    <IconButton size="small" color="error" onClick={() => remove(emp.username)}><DeleteIcon /></IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={dialogOpen} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>{editing ? 'Edit Employee' : 'Add Employee'}</DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, pt: 1 }}>
            <TextField
              label="Username"
              value={form.username}
              onChange={e => setForm(prev => ({ ...prev, username: e.target.value }))}
              disabled={!!editing}
              fullWidth
            />
            {!editing && (
              <TextField
                label="Password"
                type="password"
                value={form.password}
                onChange={e => setForm(prev => ({ ...prev, password: e.target.value }))}
                fullWidth
              />
            )}
            {editing && (
              <TextField
                label="New Password (optional)"
                type="password"
                value={form.password}
                onChange={e => setForm(prev => ({ ...prev, password: e.target.value }))}
                fullWidth
              />
            )}
            <FormControl fullWidth>
              <InputLabel id="role-label">Role</InputLabel>
              <Select
                labelId="role-label"
                label="Role"
                value={form.roleType}
                onChange={e => setForm(prev => ({ ...prev, roleType: e.target.value as Employee['roleType'] }))}
              >
                <MenuItem value="estimator">Estimator</MenuItem>
                <MenuItem value="manager">Manager</MenuItem>
                <MenuItem value="admin">Admin</MenuItem>
              </Select>
            </FormControl>
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>Project Access</Typography>
              <Box sx={{ maxHeight: 240, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1, p: 1 }}>
                {projects.map(p => (
                  <FormControlLabel
                    key={p.project_id}
                    control={<Checkbox checked={form.projectAccess.includes(p.project_id)} onChange={() => toggleProject(p.project_id)} />}
                    label={`${p.project_id} – ${p.name}`}
                  />
                ))}
              </Box>
            </Box>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog}>Cancel</Button>
          <Button variant="contained" onClick={save} disabled={!editing && (!form.username || !form.password)}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default UserManagement;