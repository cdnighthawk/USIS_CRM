import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
  Grid,
  IconButton,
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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add as AddIcon,
  AutoAwesome as AutoAwesomeIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  Print as PrintIcon,
} from '@mui/icons-material';
import apiService, { contactsApi, submittalsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

type SubmittalStatus =
  | 'draft'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'revised'
  | 'closed';

interface ContactOption {
  id: number;
  name?: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
}

interface DocumentOption {
  id: number;
  original_filename: string;
  category?: string;
}

interface JobCostCodeOption {
  id: number;
  code: string;
  title?: string;
  level?: number;
}

interface SubmittalRow {
  id: number;
  project_id: number;
  submittal_number: string;
  spec_section: string;
  description: string;
  submittal_type: string;
  revision: string;
  status: SubmittalStatus;
  responsible_contractor_id: number | null;
  received_from_id: number | null;
  due_from_originator: string | null;
  received_from_originator: string | null;
  required_on_site_date: string | null;
  response_sent_date: string | null;
  final_due_date: string | null;
  cost_code: string;
  location: string;
  notes: string;
  linked_documents: number[];
  responsible_contractor_name?: string | null;
  responsible_contractor_company?: string | null;
  received_from_name?: string | null;
  received_from_company?: string | null;
}

interface FormState {
  submittal_number: string;
  spec_section: string;
  description: string;
  submittal_type: string;
  revision: string;
  status: SubmittalStatus;
  responsible_contractor_id: number | '';
  received_from_id: number | '';
  due_from_originator: string;
  received_from_originator: string;
  required_on_site_date: string;
  response_sent_date: string;
  final_due_date: string;
  cost_code: string;
  location: string;
  notes: string;
  linked_documents: number[];
}

interface SubmittalsTabProps {
  projectId: number;
}

const SUBMITTAL_TYPES = [
  'shop_drawings',
  'product_data',
  'samples',
  'test_reports',
  'operations_manuals',
  'warranties',
  'closeout_docs',
  'as_builts',
  'other',
];

const STATUS_OPTIONS: SubmittalStatus[] = ['draft', 'submitted', 'under_review', 'approved', 'rejected', 'revised', 'closed'];

const emptyForm: FormState = {
  submittal_number: '',
  spec_section: '',
  description: '',
  submittal_type: 'shop_drawings',
  revision: '0',
  status: 'draft',
  responsible_contractor_id: '',
  received_from_id: '',
  due_from_originator: '',
  received_from_originator: '',
  required_on_site_date: '',
  response_sent_date: '',
  final_due_date: '',
  cost_code: '',
  location: '',
  notes: '',
  linked_documents: [],
};

const toInputDate = (iso?: string | null) => (iso ? iso.slice(0, 10) : '');
const statusLabel = (status: string) => status.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());

const statusChipColor = (status: SubmittalStatus): 'default' | 'primary' | 'success' | 'error' | 'warning' => {
  switch (status) {
    case 'under_review':
      return 'primary';
    case 'approved':
      return 'success';
    case 'rejected':
      return 'error';
    case 'revised':
      return 'warning';
    default:
      return 'default';
  }
};

const displayContact = (contact?: ContactOption | null) => {
  if (!contact) return '—';
  const fullName = contact.name || `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
  if (contact.company_name && fullName) return `${fullName} (${contact.company_name})`;
  return fullName || contact.company_name || '—';
};

const SubmittalsTab: React.FC<SubmittalsTabProps> = ({ projectId }) => {
  const { user } = useAuth();
  const [rows, setRows] = useState<SubmittalRow[]>([]);
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [documents, setDocuments] = useState<DocumentOption[]>([]);
  const [selectedJobCostCodes, setSelectedJobCostCodes] = useState<JobCostCodeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [autoGenerating, setAutoGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [printingId, setPrintingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);

  if (!hasTabAccess(user, 'submittals')) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  const nextSubmittalNumber = useMemo(() => {
    const max = rows.reduce((acc, row) => {
      const m = row.submittal_number.match(/(\d+)$/);
      const n = m ? parseInt(m[1], 10) : 0;
      return n > acc ? n : acc;
    }, 0);
    return `SUB-${String(max + 1).padStart(4, '0')}`;
  }, [rows]);

  const specCodeMap = useMemo(() => {
    const map = new Map<string, JobCostCodeOption>();
    selectedJobCostCodes.forEach((item) => {
      if (item.code) {
        map.set(item.code, item);
      }
    });
    return map;
  }, [selectedJobCostCodes]);

  const formatSpecSectionLabel = useCallback((specSection?: string | null) => {
    if (!specSection) return '—';
    const item = specCodeMap.get(specSection);
    if (!item) return specSection;
    return `${item.code}${item.title ? ` - ${item.title}` : ''}`;
  }, [specCodeMap]);

  const loadData = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [submittalsRes, contactsRes, docsRes, selectedCodesRes] = await Promise.all([
        submittalsApi.getByProject(projectId),
        contactsApi.listContacts({ active: true }),
        apiService.get(`/documents/projects/${projectId}/documents`),
        apiService.get(`/job-cost-codes/project/${projectId}/selected`),
      ]);

      const submittalsPayload = submittalsRes.data;
      const submittalsData: SubmittalRow[] = Array.isArray(submittalsPayload?.data)
        ? submittalsPayload.data
        : Array.isArray(submittalsPayload)
        ? submittalsPayload
        : [];

      const contactsPayload = contactsRes.data;
      const contactsData: ContactOption[] = Array.isArray(contactsPayload?.data)
        ? contactsPayload.data
        : Array.isArray(contactsPayload)
        ? contactsPayload
        : [];

      const docsPayload = docsRes.data;
      const docsData: DocumentOption[] = Array.isArray(docsPayload) ? docsPayload : [];

      const selectedCodesPayload = selectedCodesRes.data;
      const selectedCodesData: JobCostCodeOption[] = Array.isArray(selectedCodesPayload?.data)
        ? selectedCodesPayload.data
        : Array.isArray(selectedCodesPayload)
        ? selectedCodesPayload
        : [];

      setRows(submittalsData);
      setContacts(contactsData);
      setDocuments(docsData);
      setSelectedJobCostCodes(selectedCodesData);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to load submittals');
      setRows([]);
      setSelectedJobCostCodes([]);
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const setField = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const openCreate = () => {
    setEditingId(null);
    setFormError(null);
    setForm({
      ...emptyForm,
      submittal_number: nextSubmittalNumber,
      spec_section: selectedJobCostCodes[0]?.code || '',
      cost_code: selectedJobCostCodes[0]?.code || '',
    });
    setDialogOpen(true);
  };

  const openEdit = (row: SubmittalRow) => {
    setEditingId(row.id);
    setFormError(null);
    setForm({
      submittal_number: row.submittal_number || '',
      spec_section: row.spec_section || '',
      description: row.description || '',
      submittal_type: row.submittal_type || 'shop_drawings',
      revision: row.revision || '0',
      status: row.status || 'draft',
      responsible_contractor_id: row.responsible_contractor_id || '',
      received_from_id: row.received_from_id || '',
      due_from_originator: toInputDate(row.due_from_originator),
      received_from_originator: toInputDate(row.received_from_originator),
      required_on_site_date: toInputDate(row.required_on_site_date),
      response_sent_date: toInputDate(row.response_sent_date),
      final_due_date: toInputDate(row.final_due_date),
      cost_code: row.cost_code || '',
      location: row.location || '',
      notes: row.notes || '',
      linked_documents: Array.isArray(row.linked_documents) ? row.linked_documents : [],
    });
    setDialogOpen(true);
  };

  const saveSubmittal = async () => {
    if (!form.submittal_number.trim()) {
      setFormError('Submittal Number is required.');
      return;
    }
    if (!form.description.trim()) {
      setFormError('Description is required.');
      return;
    }
    if (selectedJobCostCodes.length > 0 && !form.spec_section.trim()) {
      setFormError('Spec Section must be selected from the project job cost codes.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const cleanedSpecSection = form.spec_section.trim();
      const payload = {
        ...form,
        submittal_number: form.submittal_number.trim(),
        description: form.description.trim(),
        spec_section: cleanedSpecSection,
        revision: form.revision.trim() || '0',
        cost_code: cleanedSpecSection || form.cost_code.trim(),
        location: form.location.trim(),
        notes: form.notes,
        responsible_contractor_id: form.responsible_contractor_id || null,
        received_from_id: form.received_from_id || null,
        due_from_originator: form.due_from_originator || null,
        received_from_originator: form.received_from_originator || null,
        required_on_site_date: form.required_on_site_date || null,
        response_sent_date: form.response_sent_date || null,
        final_due_date: form.final_due_date || null,
      };

      if (editingId) {
        await submittalsApi.update(projectId, editingId, payload);
      } else {
        await submittalsApi.create(projectId, payload);
      }

      setInfoMessage(`Submittal ${editingId ? 'updated' : 'created'} successfully.`);
      setDialogOpen(false);
      setEditingId(null);
      await loadData();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to save submittal');
    } finally {
      setSaving(false);
    }
  };

  const openDelete = (id: number) => {
    setDeleteId(id);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteId) return;
    setSaving(true);
    setError(null);
    try {
      await submittalsApi.delete(projectId, deleteId);
      setDeleteDialogOpen(false);
      setDeleteId(null);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to delete submittal');
    } finally {
      setSaving(false);
    }
  };

  const quickStatusChange = async (row: SubmittalRow, status: SubmittalStatus) => {
    try {
      await submittalsApi.update(projectId, row.id, { status });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, status } : r)));
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to update status');
    }
  };

  const autoGenerateSubmittals = async () => {
    setAutoGenerating(true);
    setError(null);
    setInfoMessage(null);
    try {
      const response = await submittalsApi.autoGenerate(projectId, { preview_only: false, limit_per_code: 2 });
      const payload = response?.data || response;
      const createdCount = payload?.data?.created_count ?? 0;
      const skippedCount = payload?.data?.skipped_existing ?? 0;
      setInfoMessage(`AI review complete: ${createdCount} submittal(s) created${skippedCount ? `, ${skippedCount} already existed` : ''}.`);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.response?.data?.error || err?.message || 'Failed to auto-generate submittals');
    } finally {
      setAutoGenerating(false);
    }
  };

  const printSubmittal = (row: SubmittalRow) => {
    setPrintingId(row.id);
    const win = window.open('', '_blank');
    if (!win) {
      setPrintingId(null);
      return;
    }
    const responsible = `${row.responsible_contractor_name || '—'}${row.responsible_contractor_company ? ` (${row.responsible_contractor_company})` : ''}`;
    const received = `${row.received_from_name || '—'}${row.received_from_company ? ` (${row.received_from_company})` : ''}`;
    win.document.write(`
      <html><head><title>Submittal ${row.submittal_number}</title></head>
      <body style="font-family: Arial, sans-serif; padding: 24px;">
        <h2>Submittal ${row.submittal_number}</h2>
        <p><strong>Description:</strong> ${row.description || '—'}</p>
        <p><strong>Spec Section:</strong> ${row.spec_section || '—'}</p>
        <p><strong>Type:</strong> ${row.submittal_type || '—'}</p>
        <p><strong>Revision:</strong> ${row.revision || '0'}</p>
        <p><strong>Status:</strong> ${statusLabel(row.status)}</p>
        <p><strong>Responsible Contractor:</strong> ${responsible}</p>
        <p><strong>Received From:</strong> ${received}</p>
        <p><strong>Due From Originator:</strong> ${row.due_from_originator || '—'}</p>
        <p><strong>Required On Site:</strong> ${row.required_on_site_date || '—'}</p>
        <p><strong>Final Due Date:</strong> ${row.final_due_date || '—'}</p>
        <p><strong>Cost Code:</strong> ${row.cost_code || '—'}</p>
        <p><strong>Location:</strong> ${row.location || '—'}</p>
        <p><strong>Notes:</strong><br/>${(row.notes || '—').replace(/\n/g, '<br/>')}</p>
      </body></html>
    `);
    win.document.close();
    win.focus();
    win.print();
    setPrintingId(null);
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 260 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Submittals
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Sage + Procore style submittal tracking with revisions, status workflow, dates, contacts, and linked documents.
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={autoGenerating ? <CircularProgress size={16} /> : <AutoAwesomeIcon />}
          onClick={autoGenerateSubmittals}
          disabled={autoGenerating || saving}
        >
          AI Review Specs
        </Button>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openCreate}
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
        >
          Create Submittal
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {infoMessage && <Alert severity="success" sx={{ mb: 2 }}>{infoMessage}</Alert>}
      {selectedJobCostCodes.length === 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          No selected job cost codes found for this project. Select cost codes in Project Details to enable structured spec sections.
        </Alert>
      )}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
              <TableCell><strong>Submittal #</strong></TableCell>
              <TableCell><strong>Spec Section</strong></TableCell>
              <TableCell><strong>Description</strong></TableCell>
              <TableCell><strong>Type</strong></TableCell>
              <TableCell><strong>Revision</strong></TableCell>
              <TableCell><strong>Status</strong></TableCell>
              <TableCell><strong>Due From Originator</strong></TableCell>
              <TableCell><strong>Required On Site</strong></TableCell>
              <TableCell><strong>Responsible / Received From</strong></TableCell>
              <TableCell align="center"><strong>Actions</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id} hover>
                <TableCell>{row.submittal_number}</TableCell>
                <TableCell>{formatSpecSectionLabel(row.spec_section)}</TableCell>
                <TableCell sx={{ maxWidth: 260 }}>
                  <Typography variant="body2" noWrap title={row.description || ''}>{row.description || '—'}</Typography>
                </TableCell>
                <TableCell>{statusLabel(row.submittal_type || 'other')}</TableCell>
                <TableCell>{row.revision || '0'}</TableCell>
                <TableCell>
                  <Chip label={statusLabel(row.status)} color={statusChipColor(row.status)} size="small" variant="outlined" />
                </TableCell>
                <TableCell>{row.due_from_originator ? new Date(row.due_from_originator).toLocaleDateString() : '—'}</TableCell>
                <TableCell>{row.required_on_site_date ? new Date(row.required_on_site_date).toLocaleDateString() : '—'}</TableCell>
                <TableCell>
                  <Stack spacing={0.25}>
                    <Typography variant="caption">Resp: {row.responsible_contractor_name || '—'}</Typography>
                    <Typography variant="caption" color="text.secondary">Recv: {row.received_from_name || '—'}</Typography>
                  </Stack>
                </TableCell>
                <TableCell align="center">
                  <Stack direction="row" spacing={0.5} justifyContent="center" sx={{ mb: 0.5 }}>
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => openEdit(row)}><EditIcon fontSize="small" /></IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" color="error" onClick={() => openDelete(row.id)}><DeleteIcon fontSize="small" /></IconButton>
                    </Tooltip>
                    <Tooltip title={row.status === 'approved' || row.status === 'closed' ? 'Print Submittal' : 'Print enabled when approved/closed'}>
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => printSubmittal(row)}
                          disabled={printingId === row.id || (row.status !== 'approved' && row.status !== 'closed')}
                        >
                          {printingId === row.id ? <CircularProgress size={14} /> : <PrintIcon fontSize="small" />}
                        </IconButton>
                      </span>
                    </Tooltip>
                  </Stack>
                  <FormControl size="small" sx={{ minWidth: 130 }}>
                    <Select
                      value={row.status}
                      onChange={(e) => quickStatusChange(row, e.target.value as SubmittalStatus)}
                    >
                      <MenuItem value="submitted">Submit</MenuItem>
                      <MenuItem value="approved">Approve</MenuItem>
                      <MenuItem value="rejected">Reject</MenuItem>
                      <MenuItem value="revised">Revise</MenuItem>
                      <MenuItem value="under_review">Under Review</MenuItem>
                      <MenuItem value="draft">Draft</MenuItem>
                      <MenuItem value="closed">Closed</MenuItem>
                    </Select>
                  </FormControl>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={10}>No submittals found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingId ? 'Edit Submittal' : 'Create Submittal'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Grid container spacing={2}>
              <Grid item xs={12} md={4}>
                <TextField label="Submittal Number" value={form.submittal_number} onChange={(e) => setField('submittal_number', e.target.value)} fullWidth required />
              </Grid>
              <Grid item xs={12} md={4}>
                <FormControl fullWidth>
                  <InputLabel>Spec Section</InputLabel>
                  <Select
                    value={form.spec_section}
                    label="Spec Section"
                    onChange={(e) => {
                      const code = e.target.value as string;
                      setField('spec_section', code);
                      setField('cost_code', code);
                    }}
                  >
                    <MenuItem value=""><em>None</em></MenuItem>
                    {selectedJobCostCodes.map((item) => (
                      <MenuItem key={item.id} value={item.code}>
                        {item.code}{item.title ? ` - ${item.title}` : ''}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={4}>
                <TextField label="Revision" value={form.revision} onChange={(e) => setField('revision', e.target.value)} fullWidth />
              </Grid>
            </Grid>

            <TextField label="Description" value={form.description} onChange={(e) => setField('description', e.target.value)} fullWidth required multiline minRows={2} />

            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Submittal Type</InputLabel>
                  <Select value={form.submittal_type} label="Submittal Type" onChange={(e) => setField('submittal_type', e.target.value)}>
                    {SUBMITTAL_TYPES.map((type) => (
                      <MenuItem key={type} value={type}>{statusLabel(type)}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Status</InputLabel>
                  <Select value={form.status} label="Status" onChange={(e) => setField('status', e.target.value as SubmittalStatus)}>
                    {STATUS_OPTIONS.map((status) => (
                      <MenuItem key={status} value={status}>{statusLabel(status)}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Responsible Contractor</InputLabel>
                  <Select
                    value={form.responsible_contractor_id}
                    label="Responsible Contractor"
                    onChange={(e) => setField('responsible_contractor_id', e.target.value as number | '')}
                  >
                    <MenuItem value=""><em>None</em></MenuItem>
                    {contacts.map((c) => (
                      <MenuItem key={c.id} value={c.id}>{displayContact(c)}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControl fullWidth>
                  <InputLabel>Received From</InputLabel>
                  <Select
                    value={form.received_from_id}
                    label="Received From"
                    onChange={(e) => setField('received_from_id', e.target.value as number | '')}
                  >
                    <MenuItem value=""><em>None</em></MenuItem>
                    {contacts.map((c) => (
                      <MenuItem key={c.id} value={c.id}>{displayContact(c)}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid item xs={12} md={3}><TextField label="Due From Originator" type="date" value={form.due_from_originator} onChange={(e) => setField('due_from_originator', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} /></Grid>
              <Grid item xs={12} md={3}><TextField label="Received From Originator" type="date" value={form.received_from_originator} onChange={(e) => setField('received_from_originator', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} /></Grid>
              <Grid item xs={12} md={3}><TextField label="Required On Site" type="date" value={form.required_on_site_date} onChange={(e) => setField('required_on_site_date', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} /></Grid>
              <Grid item xs={12} md={3}><TextField label="Final Due Date" type="date" value={form.final_due_date} onChange={(e) => setField('final_due_date', e.target.value)} fullWidth InputLabelProps={{ shrink: true }} /></Grid>
            </Grid>

            <Grid container spacing={2}>
              <Grid item xs={12} md={6}><TextField label="Cost Code" value={form.cost_code} onChange={(e) => setField('cost_code', e.target.value)} fullWidth InputProps={{ readOnly: selectedJobCostCodes.length > 0 }} /></Grid>
              <Grid item xs={12} md={6}><TextField label="Location" value={form.location} onChange={(e) => setField('location', e.target.value)} fullWidth /></Grid>
            </Grid>

            <FormControl fullWidth>
              <InputLabel>Attach Documents</InputLabel>
              <Select
                multiple
                value={form.linked_documents}
                label="Attach Documents"
                onChange={(e) => setField('linked_documents', e.target.value as number[])}
                renderValue={(selected) => `${(selected as number[]).length} document(s)`}
              >
                {documents.map((doc) => (
                  <MenuItem key={doc.id} value={doc.id}>{doc.original_filename}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <TextField label="Notes" value={form.notes} onChange={(e) => setField('notes', e.target.value)} fullWidth multiline minRows={3} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button onClick={saveSubmittal} variant="contained" disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving...' : editingId ? 'Update Submittal' : 'Create Submittal'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={deleteDialogOpen} onClose={() => !saving && setDeleteDialogOpen(false)}>
        <DialogTitle>Delete Submittal</DialogTitle>
        <DialogContent>
          <Typography>Are you sure you want to delete this submittal?</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button onClick={confirmDelete} color="error" variant="contained" disabled={saving}>Delete</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SubmittalsTab;

