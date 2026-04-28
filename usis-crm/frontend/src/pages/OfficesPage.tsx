import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  IconButton,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
  Paper,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import BusinessIcon from '@mui/icons-material/Business';
import StarIcon from '@mui/icons-material/Star';
import { officesApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';

export interface OfficeLocation {
  id: number;
  name: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone: string;
  is_primary: boolean;
  notes: string;
  formatted_address: string;
}

interface OfficeForm {
  name: string;
  address_line1: string;
  address_line2: string;
  city: string;
  state: string;
  zip: string;
  country: string;
  phone: string;
  is_primary: boolean;
  notes: string;
}

const defaultForm = (): OfficeForm => ({
  name: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  zip: '',
  country: 'USA',
  phone: '',
  is_primary: false,
  notes: '',
});

const OfficesPage: React.FC = () => {
  const { user } = useAuth();
  const [offices, setOffices] = useState<OfficeLocation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<OfficeForm>(defaultForm());
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<number | null>(null);

  if (user?.role !== 'admin') {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  const loadOffices = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await officesApi.list();
      const data = Array.isArray(res?.data?.data) ? res.data.data : [];
      setOffices(data);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load offices');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOffices();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm(defaultForm());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (office: OfficeLocation) => {
    setEditingId(office.id);
    setForm({
      name: office.name,
      address_line1: office.address_line1 || '',
      address_line2: office.address_line2 || '',
      city: office.city || '',
      state: office.state || '',
      zip: office.zip || '',
      country: office.country || 'USA',
      phone: office.phone || '',
      is_primary: office.is_primary,
      notes: office.notes || '',
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      setFormError('Office name is required.');
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      if (editingId) {
        await officesApi.update(editingId, form);
        setSuccess('Office updated successfully.');
      } else {
        await officesApi.create(form);
        setSuccess('Office created successfully.');
      }
      setDialogOpen(false);
      await loadOffices();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save office');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await officesApi.delete(id);
      setSuccess('Office deleted.');
      setDeleteConfirmId(null);
      await loadOffices();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to delete office');
      setDeleteConfirmId(null);
    }
  };

  const f = (field: keyof OfficeForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((prev) => ({ ...prev, [field]: e.target.value }));

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 300 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Company Offices
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Manage company office locations. These appear as delivery address options on Purchase Orders.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openCreate}
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
        >
          Add Office
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>{success}</Alert>}

      {offices.length === 0 ? (
        <Card variant="outlined" sx={{ textAlign: 'center', p: 4 }}>
          <CardContent>
            <BusinessIcon sx={{ fontSize: 48, color: '#ccc', mb: 1 }} />
            <Typography variant="h6" color="text.secondary">No office locations yet</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Add your company offices to use them as PO delivery addresses.
            </Typography>
            <Button variant="outlined" startIcon={<AddIcon />} onClick={openCreate}>
              Add First Office
            </Button>
          </CardContent>
        </Card>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Office Name</strong></TableCell>
                <TableCell><strong>Address</strong></TableCell>
                <TableCell><strong>City / State / ZIP</strong></TableCell>
                <TableCell><strong>Phone</strong></TableCell>
                <TableCell><strong>Primary</strong></TableCell>
                <TableCell align="center"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {offices.map((office) => (
                <TableRow key={office.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      {office.is_primary && (
                        <Tooltip title="Primary Office">
                          <StarIcon fontSize="small" sx={{ color: 'primary.main' }} />
                        </Tooltip>
                      )}
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{office.name}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{office.address_line1 || '—'}</Typography>
                    {office.address_line2 && (
                      <Typography variant="caption" color="text.secondary">{office.address_line2}</Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">
                      {[office.city, office.state, office.zip].filter(Boolean).join(', ') || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>{office.phone || '—'}</TableCell>
                  <TableCell>
                    {office.is_primary ? (
                      <Chip label="Primary" size="small" sx={{ backgroundColor: 'primary.main', color: 'white' }} />
                    ) : (
                      <Typography variant="body2" color="text.secondary">—</Typography>
                    )}
                  </TableCell>
                  <TableCell align="center">
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => openEdit(office)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" color="error" onClick={() => setDeleteConfirmId(office.id)}>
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

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingId ? 'Edit Office' : 'Add Office Location'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField
                label="Office Name"
                value={form.name}
                onChange={f('name')}
                fullWidth
                required
                placeholder="e.g. Main Office, Chicago Branch"
              />
              <TextField
                label="Phone"
                value={form.phone}
                onChange={f('phone')}
                sx={{ minWidth: 180 }}
              />
            </Stack>

            <TextField
              label="Address Line 1"
              value={form.address_line1}
              onChange={f('address_line1')}
              fullWidth
              placeholder="Street address"
            />
            <TextField
              label="Address Line 2"
              value={form.address_line2}
              onChange={f('address_line2')}
              fullWidth
              placeholder="Suite, Floor, etc. (optional)"
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField label="City" value={form.city} onChange={f('city')} fullWidth />
              <TextField label="State" value={form.state} onChange={f('state')} sx={{ minWidth: 100 }} />
              <TextField label="ZIP" value={form.zip} onChange={f('zip')} sx={{ minWidth: 120 }} />
            </Stack>

            <TextField label="Country" value={form.country} onChange={f('country')} sx={{ maxWidth: 200 }} />

            <TextField
              label="Notes"
              value={form.notes}
              onChange={f('notes')}
              fullWidth
              multiline
              minRows={2}
              placeholder="Optional notes about this office"
            />

            <FormControlLabel
              control={
                <Switch
                  checked={form.is_primary}
                  onChange={(e) => setForm((prev) => ({ ...prev, is_primary: e.target.checked }))}
                  sx={{ '& .MuiSwitch-switchBase.Mui-checked': { color: 'primary.main' }, '& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track': { backgroundColor: 'primary.main' } }}
                />
              }
              label="Set as primary office"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            {saving ? 'Saving…' : editingId ? 'Save Changes' : 'Add Office'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={deleteConfirmId !== null} onClose={() => setDeleteConfirmId(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Delete Office?</DialogTitle>
        <DialogContent>
          <Typography>
            This will permanently remove the office location. POs that already used this address will retain their saved address text.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
          <Button
            variant="contained"
            color="error"
            onClick={() => deleteConfirmId !== null && handleDelete(deleteConfirmId)}
          >
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default OfficesPage;

