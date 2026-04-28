import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import {
  Alert,
  Snackbar,
  Autocomplete,
  Box,
  Button,
  CircularProgress,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TableContainer,
  TextField,
  Typography,
} from '@mui/material';
import MuiAlert from '@mui/material/Alert';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import SendIcon from '@mui/icons-material/Send';
import SaveIcon from '@mui/icons-material/Save';
import apiService, { rfpsApi } from '../services/api';

interface VendorOption {
  id: number;
  company_name: string;
  company_type?: string;
  email?: string;
  contacts?: VendorContact[];
}

interface VendorContact {
  id: number;
  name: string;
  email: string;
  job_title?: string;
  is_employee?: boolean;
}

interface VendorRecipientSelection {
  contact_id?: number;
  email?: string;
  name?: string;
}

interface RfpLineItemForm {
  description: string;
  quantity: number;
  specifications: string;
}

interface JobCostCodeOption {
  id: number;
  code: string;
  title?: string;
  level?: number;
}

interface TakeoffImportOption {
  id: number;
  drawing_id: number;
  drawing_sheet_number?: string | null;
  drawing_title?: string | null;
  estimate_id?: number | null;
  estimate_label?: string | null;
  type: string;
  quantity: number;
  unit?: string | null;
  description?: string | null;
  page_number?: number;
  specifications?: string | null;
  specifications_label?: string | null;
}

const ALLOWED_VENDOR_TYPES = new Set(['vendor', 'subcontractor', 'supplier', 'other']);

const emptyItem = (): RfpLineItemForm => ({ description: '', quantity: 1, specifications: '' });

const RFPEditPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const editingId = id ? Number(id) : null;

  // project_id can be passed as ?project_id=123 when creating from a project page
  const searchParams = new URLSearchParams(location.search);
  const projectIdParam = searchParams.get('project_id');
  const projectId = projectIdParam ? Number(projectIdParam) : null;
  const [boundProjectId, setBoundProjectId] = useState<number | null>(projectId || null);

  const [loading, setLoading] = useState(Boolean(editingId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [status, setStatus] = useState<'DRAFT' | 'SENT' | 'IN_REVIEW' | 'AWARDED' | 'CLOSED'>('DRAFT');
  const [internalNotes, setInternalNotes] = useState('');
  const [lineItems, setLineItems] = useState<RfpLineItemForm[]>([emptyItem()]);

  const [vendorSearch, setVendorSearch] = useState('');
  const [vendorOptions, setVendorOptions] = useState<VendorOption[]>([]);
  const [vendorsLoading, setVendorsLoading] = useState(false);
  const [selectedVendors, setSelectedVendors] = useState<VendorOption[]>([]);
  const [vendorRecipients, setVendorRecipients] = useState<Record<number, VendorRecipientSelection>>({});
  const [jobCostCodeOptions, setJobCostCodeOptions] = useState<JobCostCodeOption[]>([]);
  const [jobCostCodesLoading, setJobCostCodesLoading] = useState(false);
  const [takeoffImportOpen, setTakeoffImportOpen] = useState(false);
  const [takeoffImportLoading, setTakeoffImportLoading] = useState(false);
  const [takeoffImportError, setTakeoffImportError] = useState<string | null>(null);
  const [takeoffOptions, setTakeoffOptions] = useState<TakeoffImportOption[]>([]);
  const [selectedTakeoffIds, setSelectedTakeoffIds] = useState<number[]>([]);
  const [takeoffSearch, setTakeoffSearch] = useState('');
  const [takeoffEstimateFilter, setTakeoffEstimateFilter] = useState<string>('all');

  const selectedVendorIds = useMemo(() => selectedVendors.map((v) => v.id), [selectedVendors]);

  const isAllowedVendorOption = (vendor: VendorOption): boolean => {
    const t = String(vendor.company_type || '').toLowerCase().trim();
    return t.length === 0 || ALLOWED_VENDOR_TYPES.has(t);
  };

  const filteredVendorOptions = useMemo(
    () => vendorOptions.filter((v) => isAllowedVendorOption(v)),
    [vendorOptions]
  );

  const loadVendors = async (q: string) => {
    try {
      setVendorsLoading(true);
      const res = await rfpsApi.searchVendors(q);
      const data = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setVendorOptions(data.filter((v: VendorOption) => isAllowedVendorOption(v)));
    } catch {
      setVendorOptions([]);
    } finally {
      setVendorsLoading(false);
    }
  };

  const loadExisting = async (rfpId: number) => {
    try {
      setLoading(true);
      setError(null);
      const res = await rfpsApi.getById(rfpId);
      const data = res?.data?.data || res?.data;
      if (!data) throw new Error('RFP not found');

      setTitle(data.title || '');
      setDescription(data.description || '');
      setDueDate(data.due_date ? String(data.due_date).slice(0, 10) : '');
      setStatus((data.status || 'DRAFT') as any);
      setInternalNotes(data.internal_notes || '');
      if (data.project_id) {
        setBoundProjectId(Number(data.project_id));
      }
      // Note: project_id comes from data.project_id when editing
      const li = Array.isArray(data.line_items) ? data.line_items : [];
      setLineItems(
        li.length
          ? li.map((x: any) => ({
              description: x.description || '',
              quantity: Number(x.quantity || 0),
              specifications: x.specifications || '',
            }))
          : [emptyItem()]
      );

      const vendors = Array.isArray(data.vendors) ? data.vendors : [];
      setSelectedVendors(
        vendors.map((v: any) => ({
          id: Number(v.vendor_id),
          company_name: v.company_name,
          company_type: v.company_type,
          email: v.contact_email,
        })).filter((v: VendorOption) => isAllowedVendorOption(v))
      );

      const recipients: Record<number, VendorRecipientSelection> = {};
      for (const v of vendors) {
        const vendorId = Number(v.vendor_id);
        if (!vendorId) continue;
        recipients[vendorId] = {
          contact_id: v.contact_id ? Number(v.contact_id) : undefined,
          email: v.contact_email || undefined,
          name: v.contact_name || undefined,
        };
      }
      setVendorRecipients(recipients);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load RFP');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVendors('');
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      loadVendors(vendorSearch);
    }, 250);
    return () => clearTimeout(t);
  }, [vendorSearch]);

  useEffect(() => {
    if (editingId) {
      loadExisting(editingId);
    }
  }, [editingId]);

  useEffect(() => {
    if (projectId) {
      setBoundProjectId(projectId);
    }
  }, [projectId]);

  useEffect(() => {
    const loadProjectJobCostCodes = async () => {
      if (!boundProjectId) {
        setJobCostCodeOptions([]);
        return;
      }

      try {
        setJobCostCodesLoading(true);
        const selectedResp = await apiService.get(`/job-cost-codes/project/${boundProjectId}/selected`);
        let selectedData = Array.isArray(selectedResp?.data?.data) ? selectedResp.data.data : [];

        if (!selectedData.length) {
          const applicableResp = await apiService.get(`/job-cost-codes/applicable/${boundProjectId}`);
          selectedData = Array.isArray(applicableResp?.data?.data) ? applicableResp.data.data : [];
        }

        const normalized: JobCostCodeOption[] = selectedData
          .map((x: any) => ({
            id: Number(x.id),
            code: String(x.code || '').trim(),
            title: x.title || '',
            level: Number(x.level || 0),
          }))
          .filter((x) => x.id > 0 && x.code.length > 0);

        setJobCostCodeOptions(normalized);
      } catch {
        setJobCostCodeOptions([]);
      } finally {
        setJobCostCodesLoading(false);
      }
    };

    loadProjectJobCostCodes();
  }, [boundProjectId]);

  useEffect(() => {
    setVendorRecipients((prev) => {
      const selectedIds = new Set(selectedVendors.map((v) => v.id));
      const next: Record<number, VendorRecipientSelection> = {};

      for (const vendor of selectedVendors) {
        const existing = prev[vendor.id];
        if (existing) {
          next[vendor.id] = existing;
          continue;
        }

        const contacts = vendor.contacts || [];
        const firstContact = contacts.find((c) => !!c.email);
        if (firstContact) {
          next[vendor.id] = {
            contact_id: firstContact.id,
            email: firstContact.email,
            name: firstContact.name,
          };
        } else if (vendor.email) {
          next[vendor.id] = { email: vendor.email, name: vendor.company_name };
        }
      }

      Object.keys(prev).forEach((k) => {
        const vendorId = Number(k);
        if (!selectedIds.has(vendorId) || next[vendorId]) return;
        next[vendorId] = prev[vendorId];
      });

      return next;
    });
  }, [selectedVendors]);

  const getContactsForVendor = (vendor: VendorOption): VendorContact[] => {
    const fromSelected = vendor.contacts || [];
    if (fromSelected.length > 0) return fromSelected;
    const fromOptions = vendorOptions.find((x) => x.id === vendor.id)?.contacts || [];
    return fromOptions;
  };

  const onChangeVendorRecipient = (vendor: VendorOption, value: string) => {
    if (value === '__company__') {
      setVendorRecipients((prev) => ({
        ...prev,
        [vendor.id]: {
          contact_id: undefined,
          email: vendor.email,
          name: vendor.company_name,
        },
      }));
      return;
    }

    const contactId = Number(value);
    if (!contactId) return;
    const contact = getContactsForVendor(vendor).find((c) => c.id === contactId);
    if (!contact) return;

    setVendorRecipients((prev) => ({
      ...prev,
      [vendor.id]: {
        contact_id: contact.id,
        email: contact.email,
        name: contact.name,
      },
    }));
  };

  const setLineItem = (idx: number, patch: Partial<RfpLineItemForm>) => {
    setLineItems((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ...patch };
      return next;
    });
  };

  const addLineItem = () => setLineItems((prev) => [...prev, emptyItem()]);
  const removeLineItem = (idx: number) => setLineItems((prev) => prev.filter((_, i) => i !== idx));

  const loadTakeoffsForImport = async () => {
    if (!boundProjectId) return;
    try {
      setTakeoffImportLoading(true);
      setTakeoffImportError(null);
      const res = await rfpsApi.listProjectTakeoffs(boundProjectId);
      const data: TakeoffImportOption[] = Array.isArray(res?.data?.data)
        ? res.data.data
        : Array.isArray(res?.data)
        ? res.data
        : [];
      setTakeoffOptions(data);
      setSelectedTakeoffIds([]);
    } catch (err: any) {
      setTakeoffImportError(err?.response?.data?.message || err?.message || 'Failed to load takeoff items');
      setTakeoffOptions([]);
    } finally {
      setTakeoffImportLoading(false);
    }
  };

  const openTakeoffImportDialog = async () => {
    setTakeoffImportOpen(true);
    await loadTakeoffsForImport();
  };

  const visibleTakeoffOptions = useMemo(() => {
    const q = takeoffSearch.trim().toLowerCase();
    return takeoffOptions.filter((x) => {
      if (takeoffEstimateFilter !== 'all') {
        const est = x.estimate_id ? String(x.estimate_id) : 'none';
        if (est !== takeoffEstimateFilter) return false;
      }
      if (!q) return true;
      return [
        x.description || '',
        x.type || '',
        x.unit || '',
        x.estimate_label || '',
        x.specifications || '',
        x.drawing_sheet_number || '',
        x.drawing_title || '',
      ].some((val) => String(val).toLowerCase().includes(q));
    });
  }, [takeoffOptions, takeoffSearch, takeoffEstimateFilter]);

  const importSelectedTakeoffs = () => {
    if (selectedTakeoffIds.length === 0) {
      setTakeoffImportOpen(false);
      return;
    }
    const selected = takeoffOptions.filter((x) => selectedTakeoffIds.includes(x.id));
    const mapped: RfpLineItemForm[] = selected.map((x) => ({
      description: (x.description || `${x.type} takeoff`).trim(),
      quantity: Number(x.quantity || 0),
      specifications: (x.specifications || '').trim(),
    }));
    setLineItems((prev) => {
      const hasOnlyEmptyRow = prev.length === 1 && !prev[0].description.trim() && Number(prev[0].quantity || 0) === 1 && !prev[0].specifications.trim();
      if (hasOnlyEmptyRow) return mapped.length ? mapped : prev;
      return [...prev, ...mapped];
    });
    setTakeoffImportOpen(false);
    setToast({ open: true, severity: 'success', text: `Imported ${mapped.length} takeoff item${mapped.length === 1 ? '' : 's'} into line items` });
  };

  const buildPayload = () => {
    const cleanedItems = lineItems
      .map((x) => ({
        description: x.description.trim(),
        quantity: Number(x.quantity || 0),
        specifications: x.specifications.trim() || undefined,
      }))
      .filter((x) => x.description.length > 0);

    return {
      title: title.trim(),
      description: description.trim() || undefined,
      due_date: dueDate,
      status,
      internal_notes: internalNotes.trim() || undefined,
      line_items: cleanedItems,
      vendor_ids: selectedVendorIds,
      vendor_recipients: vendorRecipients,
      ...(boundProjectId ? { project_id: boundProjectId } : {}),
    };
  };

  const save = async (sendAfterSave = false) => {
    if (!title.trim()) {
      setError('Title is required');
      return;
    }
    if (!dueDate) {
      setError('Due date is required');
      return;
    }

    const cleanedItems = lineItems
      .map((x) => ({
        description: x.description.trim(),
        quantity: Number(x.quantity || 0),
        specifications: x.specifications.trim(),
      }))
      .filter((x) => x.description.length > 0);

    if (boundProjectId) {
      if (jobCostCodeOptions.length === 0) {
        setError('No selected project job cost codes found. Select project job cost codes first.');
        return;
      }
      const allowed = new Set(jobCostCodeOptions.map((x) => x.code));
      const invalidIndex = cleanedItems.findIndex((x) => !x.specifications || !allowed.has(x.specifications));
      if (invalidIndex >= 0) {
        setError(`Line item #${invalidIndex + 1} specification must match a project job cost code.`);
        return;
      }
    }

    try {
      setSaving(true);
      setError(null);
      setMessage(null);

      const payload = buildPayload();
      let rfpId = editingId;

      if (editingId) {
        await rfpsApi.update(editingId, payload);
      } else {
        const created = await rfpsApi.create(payload);
        const createdId = created?.data?.data?.id ?? created?.data?.id;
        rfpId = Number(createdId);
      }

      if (!rfpId || Number.isNaN(rfpId)) {
        throw new Error('Unable to resolve RFP id after save');
      }

      if (sendAfterSave) {
        await rfpsApi.send(rfpId);
        setMessage('RFP sent to vendors');
        setToast({ open: true, severity: 'success', text: 'RFP sent to vendors' });
      } else {
        setMessage('RFP saved as draft');
        setToast({ open: true, severity: 'success', text: 'RFP saved as draft' });
      }

      // Navigate back to project page if we came from one, otherwise to RFP detail
      if (boundProjectId) {
        navigate(`/projects/${boundProjectId}?context=active-projects#rfps`);
      } else {
        navigate(`/rfps/${rfpId}`);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Failed to save RFP';
      setError(msg);
      setToast({ open: true, severity: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  const takeoffEstimateOptions = useMemo(() => {
    const seen = new Set<string>();
    const options: Array<{ value: string; label: string }> = [{ value: 'all', label: 'All Estimates' }, { value: 'none', label: 'Unassigned' }];
    for (const item of takeoffOptions) {
      const value = item.estimate_id ? String(item.estimate_id) : 'none';
      if (seen.has(value) || value === 'none') continue;
      seen.add(value);
      options.push({
        value,
        label: item.estimate_label || `Estimate ${value}`,
      });
    }
    return options;
  }, [takeoffOptions]);

  if (loading) {
    return <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h5" sx={{ fontWeight: 700 }}>
            {editingId ? 'Edit RFP' : 'New RFP'}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Create line items, select vendors, and send quote requests.
          </Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" onClick={() => boundProjectId ? navigate(`/projects/${boundProjectId}?context=active-projects`) : navigate('/rfps')}>Back</Button>
          <Button variant="outlined" startIcon={<SaveIcon />} onClick={() => save(false)} disabled={saving}>Save as Draft</Button>
          <Button variant="contained" startIcon={<SendIcon />} onClick={() => save(true)} disabled={saving}>Send RFP</Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack spacing={2}>
          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth required />
          <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} fullWidth multiline minRows={3} />
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              label="Due Date"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              InputLabelProps={{ shrink: true }}
              required
              fullWidth
              sx={{
                '& .MuiInputLabel-root.Mui-focused': { color: 'primary.main' },
                '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': { bordercolor: 'primary.main' },
              }}
            />
            <TextField select label="Status" value={status} onChange={(e) => setStatus(e.target.value as any)} fullWidth>
              <MenuItem value="DRAFT">Draft</MenuItem>
              <MenuItem value="SENT">Sent</MenuItem>
              <MenuItem value="IN_REVIEW">In Review</MenuItem>
              <MenuItem value="AWARDED">Awarded</MenuItem>
              <MenuItem value="CLOSED">Closed</MenuItem>
            </TextField>
          </Stack>
          <TextField
            label="Internal Notes"
            value={internalNotes}
            onChange={(e) => setInternalNotes(e.target.value)}
            fullWidth
            multiline
            minRows={2}
          />
        </Stack>
      </Paper>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Line Items</Typography>
        {boundProjectId && (
          <Alert severity={jobCostCodeOptions.length ? 'info' : 'warning'} sx={{ mb: 1.5 }}>
            {jobCostCodesLoading
              ? 'Loading project job cost codes…'
              : jobCostCodeOptions.length
              ? 'Specifications are restricted to this project’s selected job cost codes.'
              : 'No selected project job cost codes found for this project.'}
          </Alert>
        )}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell><strong>Description</strong></TableCell>
              <TableCell width={120}><strong>Qty</strong></TableCell>
              <TableCell><strong>Specifications</strong></TableCell>
              <TableCell width={48}></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {lineItems.map((item, idx) => (
              <TableRow key={idx}>
                <TableCell>
                  <TextField
                    value={item.description}
                    onChange={(e) => setLineItem(idx, { description: e.target.value })}
                    size="small"
                    fullWidth
                  />
                </TableCell>
                <TableCell>
                  <TextField
                    type="number"
                    value={item.quantity}
                    onChange={(e) => setLineItem(idx, { quantity: Number(e.target.value || 0) })}
                    size="small"
                    inputProps={{ min: 0 }}
                    fullWidth
                  />
                </TableCell>
                <TableCell>
                  {boundProjectId ? (
                    <TextField
                      select
                      value={item.specifications}
                      onChange={(e) => setLineItem(idx, { specifications: e.target.value })}
                      size="small"
                      fullWidth
                      disabled={jobCostCodesLoading || jobCostCodeOptions.length === 0}
                      placeholder="Select job cost code"
                    >
                      {jobCostCodeOptions.map((code) => (
                        <MenuItem key={code.id} value={code.code}>
                          {code.code}{code.title ? ` — ${code.title}` : ''}
                        </MenuItem>
                      ))}
                    </TextField>
                  ) : (
                    <TextField
                      value={item.specifications}
                      onChange={(e) => setLineItem(idx, { specifications: e.target.value })}
                      size="small"
                      fullWidth
                    />
                  )}
                </TableCell>
                <TableCell>
                  <IconButton onClick={() => removeLineItem(idx)} disabled={lineItems.length <= 1}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <Button startIcon={<AddIcon />} onClick={addLineItem}>Add Line Item</Button>
          <Button
            variant="outlined"
            onClick={openTakeoffImportDialog}
            disabled={!boundProjectId}
          >
            Import Takeoffs
          </Button>
        </Stack>
        {!boundProjectId && (
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
            Select or create this RFP under a project to import takeoff items.
          </Typography>
        )}
      </Paper>

      <Paper sx={{ p: 2 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Vendors</Typography>
        <Autocomplete
          multiple
          options={filteredVendorOptions}
          getOptionLabel={(o) => `${o.company_name}${o.email ? ` (${o.email})` : ''}`}
          value={selectedVendors}
          onChange={(_, val) => setSelectedVendors(val.filter((v) => isAllowedVendorOption(v)))}
          onInputChange={(_, val) => setVendorSearch(val)}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          loading={vendorsLoading}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Select Vendors"
              placeholder="Search vendor name or email"
            />
          )}
        />
        {selectedVendors.length > 0 && (
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            <Typography variant="subtitle2">Email Recipient Per Vendor</Typography>
            {selectedVendors.map((vendor) => {
              const contacts = getContactsForVendor(vendor);
              const recipient = vendorRecipients[vendor.id];
              const selectValue = recipient?.contact_id
                ? String(recipient.contact_id)
                : '__company__';

              return (
                <Stack
                  key={vendor.id}
                  direction={{ xs: 'column', md: 'row' }}
                  spacing={1}
                  alignItems={{ xs: 'stretch', md: 'center' }}
                >
                  <Box sx={{ minWidth: 220 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>
                      {vendor.company_name}
                    </Typography>
                  </Box>
                  <TextField
                    select
                    size="small"
                    label="Recipient"
                    value={selectValue}
                    onChange={(e) => onChangeVendorRecipient(vendor, e.target.value)}
                    sx={{ minWidth: 320 }}
                    helperText={!contacts.length ? 'No employee contacts with email found; using company email.' : undefined}
                  >
                    <MenuItem value="__company__">
                      Company Email{vendor.email ? ` (${vendor.email})` : ''}
                    </MenuItem>
                    {contacts.map((c) => (
                      <MenuItem key={c.id} value={String(c.id)}>
                        {c.name} ({c.email}){c.is_employee ? ' • Employee' : ''}
                      </MenuItem>
                    ))}
                  </TextField>
                </Stack>
              );
            })}
          </Stack>
        )}
        <Divider sx={{ my: 1.5 }} />
        <Typography variant="caption" color="text.secondary">
          Selected vendor count: {selectedVendors.length}
        </Typography>
      </Paper>

      <Dialog open={takeoffImportOpen} onClose={() => setTakeoffImportOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle>Import Takeoff Items</DialogTitle>
        <DialogContent dividers>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ mb: 1.5 }}>
            <TextField
              size="small"
              label="Search"
              value={takeoffSearch}
              onChange={(e) => setTakeoffSearch(e.target.value)}
              fullWidth
              placeholder="Description, sheet, estimate, or spec"
            />
            <TextField
              select
              size="small"
              label="Estimate"
              value={takeoffEstimateFilter}
              onChange={(e) => setTakeoffEstimateFilter(e.target.value)}
              sx={{ minWidth: 260 }}
            >
              {takeoffEstimateOptions.map((opt) => (
                <MenuItem key={opt.value} value={opt.value}>{opt.label}</MenuItem>
              ))}
            </TextField>
          </Stack>

          {takeoffImportError && <Alert severity="error" sx={{ mb: 1.5 }}>{takeoffImportError}</Alert>}

          {takeoffImportLoading ? (
            <Box sx={{ py: 4, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress size={28} />
            </Box>
          ) : (
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 420 }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox
                        size="small"
                        indeterminate={selectedTakeoffIds.length > 0 && selectedTakeoffIds.length < visibleTakeoffOptions.length}
                        checked={visibleTakeoffOptions.length > 0 && selectedTakeoffIds.length === visibleTakeoffOptions.length}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedTakeoffIds(visibleTakeoffOptions.map((x) => x.id));
                          } else {
                            setSelectedTakeoffIds([]);
                          }
                        }}
                      />
                    </TableCell>
                    <TableCell><strong>Description</strong></TableCell>
                    <TableCell width={100}><strong>Qty</strong></TableCell>
                    <TableCell width={120}><strong>Unit</strong></TableCell>
                    <TableCell><strong>Specification</strong></TableCell>
                    <TableCell><strong>Estimate</strong></TableCell>
                    <TableCell><strong>Sheet</strong></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visibleTakeoffOptions.map((item) => {
                    const checked = selectedTakeoffIds.includes(item.id);
                    return (
                      <TableRow key={item.id} hover selected={checked}>
                        <TableCell padding="checkbox">
                          <Checkbox
                            size="small"
                            checked={checked}
                            onChange={() => {
                              setSelectedTakeoffIds((prev) => (
                                prev.includes(item.id)
                                  ? prev.filter((id) => id !== item.id)
                                  : [...prev, item.id]
                              ));
                            }}
                          />
                        </TableCell>
                        <TableCell>{item.description || `${item.type} takeoff`}</TableCell>
                        <TableCell>{Number(item.quantity || 0)}</TableCell>
                        <TableCell>{item.unit || '—'}</TableCell>
                        <TableCell>{item.specifications_label || item.specifications || '—'}</TableCell>
                        <TableCell>{item.estimate_label || 'Unassigned'}</TableCell>
                        <TableCell>{item.drawing_sheet_number || '—'}{item.page_number ? ` • p${item.page_number}` : ''}</TableCell>
                      </TableRow>
                    );
                  })}
                  {!visibleTakeoffOptions.length && (
                    <TableRow>
                      <TableCell colSpan={7} sx={{ textAlign: 'center', py: 3, color: 'text.secondary' }}>
                        No takeoff items found for this filter.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTakeoffImportOpen(false)}>Cancel</Button>
          <Button onClick={loadTakeoffsForImport} disabled={takeoffImportLoading}>Refresh</Button>
          <Button variant="contained" onClick={importSelectedTakeoffs} disabled={selectedTakeoffIds.length === 0}>
            Import Selected ({selectedTakeoffIds.length})
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={toast.open}
        autoHideDuration={3000}
        onClose={() => setToast((t) => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <MuiAlert
          elevation={6}
          variant="filled"
          severity={toast.severity}
          onClose={() => setToast((t) => ({ ...t, open: false }))}
        >
          {toast.text}
        </MuiAlert>
      </Snackbar>
    </Box>
  );
};

export default RFPEditPage;
