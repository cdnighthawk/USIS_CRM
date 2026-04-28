import React, { useEffect, useState, useCallback } from 'react';
import {
  Alert,
  Autocomplete,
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
  Divider,
  FormControlLabel,
  Checkbox,
  IconButton,
  MenuItem,
  Paper,
  Stack,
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
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/Edit';
import LinkIcon from '@mui/icons-material/Link';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import { contactsApi } from '../../services/api';

interface ProjectContactsTabProps {
  projectId: number;
}

interface ProjectContact {
  link_id: number;
  project_id: number;
  contact_id: number;
  project_role?: string;
  is_primary: boolean;
  link_notes?: string;
  linked_at?: string;
  company_id?: number;
  contact_type: string;
  first_name?: string;
  last_name?: string;
  name: string;
  job_title?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  is_employee?: boolean;
  company_name?: string;
  company_type?: string;
}

interface ContactSearchResult {
  id: number;
  name: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  company_name?: string;
  job_title?: string;
  contact_type: string;
}

interface Company {
  id: number;
  company_name: string;
  company_type: string;
}

type DialogMode = 'link_existing' | 'create_new' | 'edit_role' | null;

const PROJECT_ROLES = [
  'Owner', 'Architect', 'Engineer', 'General Contractor', 'Subcontractor',
  'Project Manager', 'Superintendent', 'Inspector', 'Estimator',
  'Vendor', 'Supplier', 'Legal', 'Accountant', 'Other',
];

const CONTACT_TYPES = [
  'person', 'employee', 'primary_contact', 'vendor',
  'subcontractor', 'client', 'architect', 'engineer', 'owner', 'other',
];

const emptyCreate = () => ({
  contact_type: 'person' as string,
  first_name: '',
  last_name: '',
  job_title: '',
  email: '',
  phone: '',
  mobile: '',
  is_employee: false,
  company_id: '' as number | '',
  project_role: '',
  is_primary: false,
  link_notes: '',
});

const extractRows = (response: any): any[] =>
  Array.isArray(response?.data) ? response.data : Array.isArray(response?.data?.data) ? response.data.data : [];

const ProjectContactsTab: React.FC<ProjectContactsTabProps> = ({ projectId }) => {
  const [contacts, setContacts] = useState<ProjectContact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dialog state
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Link-existing state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ContactSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedContact, setSelectedContact] = useState<ContactSearchResult | null>(null);
  const [linkRole, setLinkRole] = useState('');
  const [linkPrimary, setLinkPrimary] = useState(false);
  const [linkNotes, setLinkNotes] = useState('');

  // Create-new state
  const [createForm, setCreateForm] = useState(emptyCreate());

  // Edit-role state
  const [editTarget, setEditTarget] = useState<ProjectContact | null>(null);
  const [editRole, setEditRole] = useState('');
  const [editPrimary, setEditPrimary] = useState(false);
  const [editNotes, setEditNotes] = useState('');

  const loadContacts = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [projectContactsRes, companiesRes] = await Promise.all([
        contactsApi.listProjectContacts(projectId),
        contactsApi.listCompanies(),
      ]);
      setContacts(extractRows(projectContactsRes));
      setCompanies(extractRows(companiesRes));
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load project contacts');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (projectId) loadContacts();
  }, [projectId, loadContacts]);

  // Live search for the link-existing dialog
  useEffect(() => {
    if (dialogMode !== 'link_existing') return;
    const handler = setTimeout(async () => {
      if (!searchQuery.trim() && searchQuery.length < 1) {
        // Load first 50 unlinked contacts when search is empty
      }
      try {
        setSearching(true);
        const res = await contactsApi.searchContacts(searchQuery, projectId);
        setSearchResults(extractRows(res));
      } catch {
        // ignore search errors
      } finally {
        setSearching(false);
      }
    }, 300);
    return () => clearTimeout(handler);
  }, [searchQuery, dialogMode, projectId]);

  // Trigger initial load when link dialog opens
  useEffect(() => {
    if (dialogMode === 'link_existing') {
      setSearchQuery('');
      setSelectedContact(null);
      setLinkRole('');
      setLinkPrimary(false);
      setLinkNotes('');
      contactsApi.searchContacts('', projectId)
        .then((res) => setSearchResults(extractRows(res)))
        .catch(() => {});
    }
  }, [dialogMode, projectId]);

  const closeDialog = () => {
    if (saving) return;
    setDialogMode(null);
    setFormError(null);
    setEditTarget(null);
    setCreateForm(emptyCreate());
  };

  // --- Link existing contact ---
  const handleLinkExisting = async () => {
    if (!selectedContact) {
      setFormError('Please select a contact to link.');
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      await contactsApi.addContactToProject(projectId, {
        contact_id: selectedContact.id,
        project_role: linkRole || undefined,
        is_primary: linkPrimary,
        link_notes: linkNotes || undefined,
      });
      closeDialog();
      await loadContacts();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to link contact');
    } finally {
      setSaving(false);
    }
  };

  // --- Create new contact and link ---
  const handleCreateAndLink = async () => {
    if (!createForm.first_name && !createForm.last_name && !createForm.email) {
      setFormError('Enter at least a name or email.');
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      await contactsApi.addContactToProject(projectId, {
        ...createForm,
        company_id: createForm.company_id === '' ? undefined : Number(createForm.company_id),
      });
      closeDialog();
      await loadContacts();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to create contact');
    } finally {
      setSaving(false);
    }
  };

  // --- Edit role ---
  const openEditRole = (contact: ProjectContact) => {
    setEditTarget(contact);
    setEditRole(contact.project_role || '');
    setEditPrimary(contact.is_primary);
    setEditNotes(contact.link_notes || '');
    setFormError(null);
    setDialogMode('edit_role');
  };

  const handleSaveRole = async () => {
    if (!editTarget) return;
    try {
      setSaving(true);
      setFormError(null);
      await contactsApi.updateProjectContact(projectId, editTarget.contact_id, {
        project_role: editRole || undefined,
        is_primary: editPrimary,
        link_notes: editNotes || undefined,
      });
      closeDialog();
      await loadContacts();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to update contact');
    } finally {
      setSaving(false);
    }
  };

  // --- Remove contact from project ---
  const handleRemove = async (contact: ProjectContact) => {
    if (!window.confirm(`Remove ${contact.name} from this project? The contact record will not be deleted.`)) return;
    try {
      await contactsApi.removeContactFromProject(projectId, contact.contact_id);
      await loadContacts();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to remove contact');
    }
  };

  if (loading) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>;
  }

  return (
    <Box sx={{ p: 3 }}>
      {/* Header */}
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>Project Contacts</Typography>
          <Typography variant="body2" color="text.secondary">
            Only contacts directly linked to this project are shown here.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button
            variant="outlined"
            startIcon={<LinkIcon />}
            onClick={() => setDialogMode('link_existing')}
            sx={{ bordercolor: 'primary.main', color: 'primary.main', '&:hover': { bordercolor: 'primary.main', backgroundColor: '#fdf8ee' } }}
          >
            Link Existing
          </Button>
          <Button
            variant="contained"
            startIcon={<PersonAddIcon />}
            onClick={() => { setCreateForm(emptyCreate()); setDialogMode('create_new'); }}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            Add New Contact
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

      {contacts.length === 0 ? (
        <Card variant="outlined">
          <CardContent sx={{ textAlign: 'center', py: 5 }}>
            <Typography variant="body1" sx={{ mb: 1, fontWeight: 600 }}>No contacts linked to this project yet</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Use <strong>Link Existing</strong> to attach a contact already in your database, or <strong>Add New Contact</strong> to create one here.
            </Typography>
            <Stack direction="row" spacing={1} justifyContent="center">
              <Button variant="outlined" startIcon={<LinkIcon />} onClick={() => setDialogMode('link_existing')} sx={{ bordercolor: 'primary.main', color: 'primary.main' }}>
                Link Existing
              </Button>
              <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => { setCreateForm(emptyCreate()); setDialogMode('create_new'); }} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
                Add New Contact
              </Button>
            </Stack>
          </CardContent>
        </Card>
      ) : (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell sx={{ width: 24 }} />
                <TableCell><strong>Name</strong></TableCell>
                <TableCell><strong>Project Role</strong></TableCell>
                <TableCell><strong>Company</strong></TableCell>
                <TableCell><strong>Job Title</strong></TableCell>
                <TableCell><strong>Email</strong></TableCell>
                <TableCell><strong>Phone</strong></TableCell>
                <TableCell><strong>Notes</strong></TableCell>
                <TableCell align="right"><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {contacts.map((contact) => (
                <TableRow key={contact.link_id} hover>
                  <TableCell sx={{ pr: 0 }}>
                    <Tooltip title={contact.is_primary ? 'Primary contact' : 'Set as primary'}>
                      <span>
                        {contact.is_primary
                          ? <StarIcon sx={{ fontSize: 16, color: 'primary.main', verticalAlign: 'middle' }} />
                          : <StarBorderIcon sx={{ fontSize: 16, color: '#ccc', verticalAlign: 'middle' }} />}
                      </span>
                    </Tooltip>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" fontWeight={500}>{contact.name}</Typography>
                    <Typography variant="caption" color="text.secondary">{contact.contact_type}</Typography>
                  </TableCell>
                  <TableCell>
                    {contact.project_role
                      ? <Chip label={contact.project_role} size="small" sx={{ backgroundColor: '#f3e8c0', color: '#7A5C00' }} />
                      : <Typography variant="caption" color="text.secondary">—</Typography>}
                  </TableCell>
                  <TableCell>{contact.company_name || '—'}</TableCell>
                  <TableCell>{contact.job_title || '—'}</TableCell>
                  <TableCell>
                    {contact.email
                      ? <a href={`mailto:${contact.email}`} style={{ color: 'primary.main' }}>{contact.email}</a>
                      : '—'}
                  </TableCell>
                  <TableCell>{contact.phone || contact.mobile || '—'}</TableCell>
                  <TableCell sx={{ maxWidth: 140 }}>
                    <Typography variant="caption" noWrap title={contact.link_notes || ''}>
                      {contact.link_notes || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Stack direction="row" spacing={0} justifyContent="flex-end">
                      <Tooltip title="Edit role / notes">
                        <IconButton size="small" onClick={() => openEditRole(contact)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Remove from project">
                        <IconButton size="small" onClick={() => handleRemove(contact)} sx={{ color: '#c62828' }}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* ── Dialog: Link Existing ── */}
      <Dialog open={dialogMode === 'link_existing'} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>Link Existing Contact to Project</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Autocomplete
              options={searchResults}
              getOptionLabel={(o) => `${o.name}${o.company_name ? ` – ${o.company_name}` : ''}${o.email ? ` <${o.email}>` : ''}`}
              filterOptions={(x) => x}
              loading={searching}
              value={selectedContact}
              onChange={(_, value) => setSelectedContact(value)}
              onInputChange={(_, value) => setSearchQuery(value)}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Search contacts"
                  placeholder="Type name, email, or company…"
                  InputProps={{ ...params.InputProps, endAdornment: (<>{searching && <CircularProgress size={18} />}{params.InputProps.endAdornment}</>) }}
                />
              )}
              noOptionsText={searchQuery.length > 0 ? 'No matching contacts found' : 'Type to search…'}
            />
            <TextField
              select label="Project Role" value={linkRole}
              onChange={(e) => setLinkRole(e.target.value)} fullWidth
            >
              <MenuItem value="">None</MenuItem>
              {PROJECT_ROLES.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
            </TextField>
            <TextField
              label="Notes (optional)" value={linkNotes}
              onChange={(e) => setLinkNotes(e.target.value)} fullWidth multiline minRows={2}
            />
            <FormControlLabel
              control={<Checkbox checked={linkPrimary} onChange={(e) => setLinkPrimary(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />}
              label="Mark as primary contact for this project"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleLinkExisting} disabled={saving || !selectedContact} startIcon={<LinkIcon />} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Linking…' : 'Link Contact'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Dialog: Create New + Link ── */}
      <Dialog open={dialogMode === 'create_new'} onClose={closeDialog} maxWidth="md" fullWidth>
        <DialogTitle><Stack direction="row" alignItems="center" spacing={1}><PersonAddIcon /><span>Add New Contact to Project</span></Stack></DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Typography variant="subtitle2" color="text.secondary">Contact Information</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="First Name" value={createForm.first_name} onChange={(e) => setCreateForm((p) => ({ ...p, first_name: e.target.value }))} fullWidth />
              <TextField label="Last Name" value={createForm.last_name} onChange={(e) => setCreateForm((p) => ({ ...p, last_name: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                select label="Contact Type" value={createForm.contact_type}
                onChange={(e) => setCreateForm((p) => ({ ...p, contact_type: e.target.value }))} fullWidth
              >
                {CONTACT_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
              </TextField>
              <TextField label="Job Title" value={createForm.job_title} onChange={(e) => setCreateForm((p) => ({ ...p, job_title: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Email" value={createForm.email} onChange={(e) => setCreateForm((p) => ({ ...p, email: e.target.value }))} fullWidth />
              <TextField label="Phone" value={createForm.phone} onChange={(e) => setCreateForm((p) => ({ ...p, phone: e.target.value }))} fullWidth />
              <TextField label="Mobile" value={createForm.mobile} onChange={(e) => setCreateForm((p) => ({ ...p, mobile: e.target.value }))} fullWidth />
            </Stack>
            <TextField
              select label="Company" value={createForm.company_id}
              onChange={(e) => setCreateForm((p) => ({ ...p, company_id: e.target.value === '' ? '' : Number(e.target.value) }))} fullWidth
            >
              <MenuItem value="">None</MenuItem>
              {companies.map((c) => <MenuItem key={c.id} value={c.id}>{c.company_name}</MenuItem>)}
            </TextField>

            <Divider />
            <Typography variant="subtitle2" color="text.secondary">Project Link</Typography>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                select label="Project Role" value={createForm.project_role}
                onChange={(e) => setCreateForm((p) => ({ ...p, project_role: e.target.value }))} fullWidth
              >
                <MenuItem value="">None</MenuItem>
                {PROJECT_ROLES.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
              </TextField>
              <TextField
                label="Link Notes" value={createForm.link_notes}
                onChange={(e) => setCreateForm((p) => ({ ...p, link_notes: e.target.value }))} fullWidth
              />
            </Stack>
            <FormControlLabel
              control={<Checkbox checked={createForm.is_primary} onChange={(e) => setCreateForm((p) => ({ ...p, is_primary: e.target.checked }))} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />}
              label="Mark as primary contact for this project"
            />
            <FormControlLabel
              control={<Checkbox checked={createForm.is_employee} onChange={(e) => setCreateForm((p) => ({ ...p, is_employee: e.target.checked }))} />}
              label="Is Employee"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleCreateAndLink} disabled={saving} startIcon={<AddIcon />} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving…' : 'Create & Link Contact'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Dialog: Edit Role ── */}
      <Dialog open={dialogMode === 'edit_role'} onClose={closeDialog} maxWidth="sm" fullWidth>
        <DialogTitle>Edit Contact Link — {editTarget?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2.5} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              select label="Project Role" value={editRole}
              onChange={(e) => setEditRole(e.target.value)} fullWidth
            >
              <MenuItem value="">None</MenuItem>
              {PROJECT_ROLES.map((r) => <MenuItem key={r} value={r}>{r}</MenuItem>)}
            </TextField>
            <TextField
              label="Notes" value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)} fullWidth multiline minRows={2}
            />
            <FormControlLabel
              control={<Checkbox checked={editPrimary} onChange={(e) => setEditPrimary(e.target.checked)} sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' } }} />}
              label="Primary contact for this project"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialog} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={handleSaveRole} disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ProjectContactsTab;

