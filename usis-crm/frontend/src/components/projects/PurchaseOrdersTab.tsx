import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  Link,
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
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditIcon from '@mui/icons-material/Edit';
import PersonIcon from '@mui/icons-material/Person';
import DeleteIcon from '@mui/icons-material/Delete';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import apiService, { contactsApi, reportsApi, officesApi } from '../../services/api';
import type { OfficeLocation } from '../../pages/OfficesPage';

interface PurchaseOrdersTabProps {
  projectId: string | number;
}

interface Contact {
  id: number;
  company_id?: number | null;
  contact_type: string;
  company_name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  mobile?: string;
}

interface Company {
  id: number;
  company_type: string;
  company_name: string;
  email?: string;
  phone?: string;
}

interface PurchaseOrderRow {
  id: number;
  po_number: string;
  vendor_company_id?: number | null;
  vendor_contact_id?: number | null;
  vendor_name?: string;
  vendor_company?: string;
  vendor_contact_name?: string;
  vendor_email?: string;
  vendor_phone?: string;
  contact_type?: string;
  po_type: string;
  description?: string;
  original_amount: number;
  tax_amount: number;
  shipping_address?: string;
  payment_terms?: string;
  approval_status?: string;
  approved_by?: number | null;
  approved_at?: string | null;
  line_items: POLineItem[];
  status: string;
  issue_date?: string | null;
  delivery_date?: string | null;
  notes?: string;
  cost_code?: string;
}

interface POLineItem {
  description: string;
  quantity: string;
  unit_price: string;
  cost_code: string;
}

interface PurchaseOrderForm {
  po_number: string;
  vendor_company_id: number | null;
  vendor_contact_id: number | null;
  vendor_name: string;
  po_type: string;
  description: string;
  original_amount: string;
  tax_amount: string;
  payment_terms: string;
  shipping_address: string;
  approval_status: string;
  line_items: POLineItem[];
  status: string;
  issue_date: string;
  delivery_date: string;
  notes: string;
}

const PO_TYPES = ['material', 'equipment', 'service', 'rental', 'other'];
const STATUS_OPTIONS = ['draft', 'issued', 'partially_received', 'closed', 'cancelled'];
const APPROVAL_STATUS_OPTIONS = ['pending', 'approved', 'rejected'];

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const toNumber = (value: any): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const getStatusChipColor = (status: string): 'default' | 'info' | 'success' | 'warning' | 'error' => {
  switch ((status || '').toLowerCase()) {
    case 'closed':
      return 'success';
    case 'issued':
      return 'info';
    case 'partially_received':
      return 'warning';
    case 'cancelled':
      return 'error';
    default:
      return 'default';
  }
};

const normalizeLineItems = (value: any): POLineItem[] => {
  const rows = Array.isArray(value) ? value : [];
  return rows.map((row: any) => ({
    description: row?.description || '',
    quantity: String(row?.quantity ?? ''),
    unit_price: String(row?.unit_price ?? ''),
    cost_code: row?.cost_code || '',
  }));
};

const normalizeRows = (payload: any): PurchaseOrderRow[] => {
  const rows = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.data?.data)
      ? payload.data.data
      : Array.isArray(payload)
        ? payload
        : [];

  return rows.map((row: any) => ({
    id: row?.id,
    po_number: row?.po_number || `PO-${row?.id ?? 'NEW'}`,
    vendor_company_id: row?.vendor_company_id,
    vendor_contact_id: row?.vendor_contact_id,
    vendor_name: row?.vendor_name || '',
    vendor_company: row?.vendor_company || row?.vendor_name || '',
    vendor_contact_name: row?.vendor_contact_name || row?.contact_person || '',
    vendor_email: row?.vendor_email || row?.contact_email || '',
    vendor_phone: row?.vendor_phone || row?.contact_phone || '',
    contact_type: row?.contact_type || '',
    po_type: row?.po_type || 'material',
    description: row?.description || '',
    original_amount: toNumber(row?.original_amount),
    tax_amount: toNumber(row?.tax_amount),
    shipping_address: row?.shipping_address || '',
    payment_terms: row?.payment_terms || '',
    approval_status: row?.approval_status || 'pending',
    approved_by: row?.approved_by ?? null,
    approved_at: row?.approved_at ?? null,
    line_items: normalizeLineItems(row?.line_items),
    status: row?.status || 'draft',
    issue_date: row?.issue_date || null,
    delivery_date: row?.delivery_date || null,
    notes: row?.notes || '',
    cost_code: row?.cost_code || '',
  }));
};

const defaultForm = (): PurchaseOrderForm => ({
  po_number: `PO-${Date.now().toString().slice(-6)}`,
  vendor_company_id: null,
  vendor_contact_id: null,
  vendor_name: '',
  po_type: 'material',
  description: '',
  original_amount: '',
  tax_amount: '0',
  payment_terms: '',
  shipping_address: '',
  approval_status: 'pending',
  line_items: [{ description: '', quantity: '', unit_price: '', cost_code: '' }],
  status: 'draft',
  issue_date: '',
  delivery_date: '',
  notes: '',
});

const getContactLabel = (contact: Contact) => {
  const name = [contact.first_name, contact.last_name].filter(Boolean).join(' ').trim();
  const company = contact.company_name || '';
  const left = company || name || `Contact #${contact.id}`;
  const right = name && company ? `(${name})` : '';
  return `${left} ${right}`.trim();
};

const PurchaseOrdersTab: React.FC<PurchaseOrdersTabProps> = ({ projectId }) => {
  const [rows, setRows] = useState<PurchaseOrderRow[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [projectJobCostCodes, setProjectJobCostCodes] = useState<{ id: number; code: string; title: string }[]>([]);
  const [offices, setOffices] = useState<OfficeLocation[]>([]);
  const [projectAddress, setProjectAddress] = useState<string>('');
  const [deliveryType, setDeliveryType] = useState<'jobsite' | 'office' | 'other'>('other');
  const [selectedOfficeId, setSelectedOfficeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [selectedContactDetail, setSelectedContactDetail] = useState<Contact | null>(null);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<PurchaseOrderForm>(defaultForm());
  const [saving, setSaving] = useState(false);
  const [downloadingPoId, setDownloadingPoId] = useState<number | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const vendorCompanies = useMemo(
    () => companies.filter((company) => ['vendor', 'subcontractor'].includes((company.company_type || '').toLowerCase())),
    [companies]
  );

  const vendorContacts = useMemo(
    () => contacts.filter((contact) => {
      const typeMatch = ['vendor', 'subcontractor', 'person', 'primary_contact', 'employee'].includes((contact.contact_type || '').toLowerCase());
      const companyMatch = selectedCompany ? contact.company_id === selectedCompany.id : true;
      return typeMatch && companyMatch;
    }),
    [contacts, selectedCompany]
  );

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [poResponse, contactsResponse, companiesResponse, costCodesResponse, officesResponse, projectResponse] = await Promise.all([
        apiService.get(`/purchase-orders/projects/${projectId}`),
        contactsApi.listContacts({ type: ['vendor', 'subcontractor', 'person', 'primary_contact'] }),
        contactsApi.listCompanies({ type: ['vendor', 'subcontractor'] }),
        apiService.get(`/job-cost-codes/project/${projectId}/selected`).catch(() => null),
        officesApi.list().catch(() => null),
        apiService.get(`/projects/${projectId}`).catch(() => null),
      ]);

      setRows(normalizeRows(poResponse));

      const contactRows = Array.isArray(contactsResponse?.data)
        ? contactsResponse.data
        : Array.isArray(contactsResponse?.data?.data)
          ? contactsResponse.data.data
          : [];
      const companyRows = Array.isArray(companiesResponse?.data)
        ? companiesResponse.data
        : Array.isArray(companiesResponse?.data?.data)
          ? companiesResponse.data.data
          : [];
      setContacts(contactRows);
      setCompanies(companyRows);

      const jccRows = Array.isArray(costCodesResponse?.data?.data)
        ? costCodesResponse.data.data
        : Array.isArray(costCodesResponse?.data)
          ? costCodesResponse.data
          : [];
      setProjectJobCostCodes(jccRows);

      const officeRows = Array.isArray(officesResponse?.data?.data)
        ? officesResponse.data.data
        : [];
      setOffices(officeRows);

      // Build jobsite address from project fields
      const proj = projectResponse?.data?.data ?? projectResponse?.data ?? null;
      if (proj) {
        const addrParts = [
          [proj.location_street_number, proj.location_street_name].filter(Boolean).join(' '),
          proj.location_suite,
          [proj.location_city, proj.location_state, proj.location_zip].filter(Boolean).join(', '),
        ];
        const fullAddr = addrParts.filter(Boolean).join(', ').trim();
        setProjectAddress(fullAddr || proj.location_complete || proj.location || '');
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load purchase orders');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (projectId) {
      loadData();
    }
  }, [projectId]);

  const openCreate = () => {
    setEditingId(null);
    setSelectedCompany(null);
    setSelectedContact(null);
    setForm(defaultForm());
    setFormError(null);
    setDeliveryType('jobsite');
    setSelectedOfficeId(null);
    // Pre-fill jobsite address
    if (projectAddress) {
      setForm((prev) => ({ ...prev, shipping_address: projectAddress }));
    }
    setDialogOpen(true);
  };

  const openEdit = (row: PurchaseOrderRow) => {
    setEditingId(row.id);
    const matchedCompany = companies.find((company) => company.id === row.vendor_company_id)
      || companies.find((company) => company.company_name === (row.vendor_company || row.vendor_name))
      || null;
    const matchedContact = contacts.find((contact) => contact.id === row.vendor_contact_id) || null;
    setSelectedCompany(matchedCompany);
    setSelectedContact(matchedContact);
    setForm({
      po_number: row.po_number,
      vendor_company_id: row.vendor_company_id || matchedCompany?.id || null,
      vendor_contact_id: row.vendor_contact_id || null,
      vendor_name: row.vendor_name || row.vendor_company || '',
      po_type: row.po_type,
      description: row.description || '',
      original_amount: String(row.original_amount || ''),
      tax_amount: String(row.tax_amount || '0'),
      payment_terms: row.payment_terms || '',
      shipping_address: row.shipping_address || '',
      approval_status: row.approval_status || 'pending',
      line_items: row.line_items.length ? row.line_items : [{ description: '', quantity: '', unit_price: '', cost_code: '' }],
      status: row.status,
      issue_date: row.issue_date || '',
      delivery_date: row.delivery_date || '',
      notes: row.notes || '',
    });
    setFormError(null);
    // Detect delivery type from saved shipping_address
    const savedAddr = row.shipping_address || '';
    const matchingOffice = offices.find(
      (o) => o.formatted_address && savedAddr === `${o.name} — ${o.formatted_address}`
    );
    if (matchingOffice) {
      setDeliveryType('office');
      setSelectedOfficeId(matchingOffice.id);
    } else if (projectAddress && savedAddr === projectAddress) {
      setDeliveryType('jobsite');
      setSelectedOfficeId(null);
    } else {
      setDeliveryType(savedAddr ? 'other' : 'jobsite');
      setSelectedOfficeId(null);
    }
    setDialogOpen(true);
  };

  const handleSelectCompany = (value: Company | null) => {
    setSelectedCompany(value);
    setSelectedContact(null);
    setForm((prev) => ({
      ...prev,
      vendor_company_id: value?.id || null,
      vendor_contact_id: null,
      vendor_name: value?.company_name || prev.vendor_name,
    }));
  };

  const handleSelectContact = (value: Contact | null) => {
    setSelectedContact(value);
    if (value) {
      const computedVendorName = value.company_name || selectedCompany?.company_name || [value.first_name, value.last_name].filter(Boolean).join(' ').trim();
      setForm((prev) => ({
        ...prev,
        vendor_company_id: value.company_id || prev.vendor_company_id,
        vendor_contact_id: value.id,
        vendor_name: computedVendorName || prev.vendor_name,
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        vendor_contact_id: null,
        vendor_name: selectedCompany?.company_name || prev.vendor_name,
      }));
    }
  };

  const lineSubtotal = useMemo(
    () => form.line_items.reduce((sum, line) => sum + toNumber(line.quantity) * toNumber(line.unit_price), 0),
    [form.line_items]
  );

  const grandTotal = useMemo(() => lineSubtotal + toNumber(form.tax_amount), [lineSubtotal, form.tax_amount]);

  const updateLineItem = (index: number, field: keyof POLineItem, value: string) => {
    setForm((prev) => {
      const next = [...prev.line_items];
      next[index] = { ...next[index], [field]: value };
      return {
        ...prev,
        line_items: next,
        original_amount: String(next.reduce((sum, line) => sum + toNumber(line.quantity) * toNumber(line.unit_price), 0)),
      };
    });
  };

  const addLineItem = () => {
    setForm((prev) => ({
      ...prev,
      line_items: [...prev.line_items, { description: '', quantity: '', unit_price: '', cost_code: '' }],
    }));
  };

  const removeLineItem = (index: number) => {
    setForm((prev) => {
      const next = prev.line_items.filter((_, i) => i !== index);
      const finalItems = next.length ? next : [{ description: '', quantity: '', unit_price: '', cost_code: '' }];
      return {
        ...prev,
        line_items: finalItems,
        original_amount: String(finalItems.reduce((sum, line) => sum + toNumber(line.quantity) * toNumber(line.unit_price), 0)),
      };
    });
  };

  const savePo = async () => {
    if (!form.po_number.trim()) {
      setFormError('PO number is required.');
      return;
    }
    if (!form.vendor_company_id) {
      setFormError('Vendor Company is required.');
      return;
    }

    try {
      setSaving(true);
      setFormError(null);

      const payload = {
        po_number: form.po_number.trim(),
        vendor_company_id: form.vendor_company_id,
        vendor_contact_id: form.vendor_contact_id,
        vendor_name: form.vendor_name,
        po_type: form.po_type,
        description: form.description,
        original_amount: lineSubtotal || toNumber(form.original_amount),
        tax_amount: toNumber(form.tax_amount),
        payment_terms: form.payment_terms,
        shipping_address: form.shipping_address,
        approval_status: form.approval_status,
        line_items: form.line_items
          .filter((line) => line.description.trim() || line.quantity || line.unit_price || line.cost_code.trim())
          .map((line) => ({
            description: line.description,
            quantity: toNumber(line.quantity),
            unit_price: toNumber(line.unit_price),
            cost_code: line.cost_code,
            extended_amount: toNumber(line.quantity) * toNumber(line.unit_price),
          })),
        status: form.status,
        issue_date: form.issue_date || null,
        delivery_date: form.delivery_date || null,
        notes: form.notes,
      };

      if (editingId) {
        await apiService.put(`/purchase-orders/projects/${projectId}/${editingId}`, payload);
      } else {
        await apiService.post(`/purchase-orders/projects/${projectId}`, payload);
      }

      setDialogOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save purchase order');
    } finally {
      setSaving(false);
    }
  };

  const getDownloadFilename = (headers: any, fallbackPoNumber: string) => {
    const disposition = headers?.['content-disposition'] || headers?.['Content-Disposition'] || '';
    const match = disposition.match(/filename\*?=(?:UTF-8''|"?)([^";]+)/i);
    if (match?.[1]) {
      return decodeURIComponent(match[1].replace(/"/g, '').trim());
    }
    return `${fallbackPoNumber || 'purchase-order'}.pdf`;
  };

  const handleDownloadPdf = async (row: PurchaseOrderRow) => {
    try {
      setDownloadingPoId(row.id);
      const response = await reportsApi.downloadPurchaseOrderPDF(row.id);
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = getDownloadFilename(response.headers, row.po_number);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to download purchase order PDF');
    } finally {
      setDownloadingPoId(null);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 240 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>Purchase Orders</Typography>
          <Typography variant="body2" color="text.secondary">Create and manage POs with Sage-style vendor/contact lookup from Contacts management.</Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
          Create New PO
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
              <TableCell><strong>PO #</strong></TableCell>
              <TableCell><strong>Vendor / Company</strong></TableCell>
              <TableCell><strong>Contact Person</strong></TableCell>
              <TableCell><strong>Type</strong></TableCell>
              <TableCell align="right"><strong>Original Amount</strong></TableCell>
              <TableCell align="right"><strong>Tax Amount</strong></TableCell>
              <TableCell><strong>Delivery Date</strong></TableCell>
              <TableCell><strong>Cost Code</strong></TableCell>
              <TableCell><strong>Contact</strong></TableCell>
              <TableCell><strong>Status</strong></TableCell>
              <TableCell align="center"><strong>Actions</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => {
              const contact = contacts.find((c) => c.id === row.vendor_contact_id) || null;
              return (
                <TableRow key={row.id} hover>
                  <TableCell>{row.po_number}</TableCell>
                  <TableCell>{row.vendor_company || row.vendor_name || '—'}</TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="body2">{row.vendor_contact_name || '—'}</Typography>
                      <Link
                        component="button"
                        variant="caption"
                        underline="hover"
                        onClick={() => {
                          if (contact) {
                            setSelectedContactDetail(contact);
                            setContactDialogOpen(true);
                          }
                        }}
                        disabled={!contact}
                      >
                        View Contact
                      </Link>
                    </Stack>
                  </TableCell>
                  <TableCell>{row.po_type}</TableCell>
                  <TableCell align="right">{formatCurrency(row.original_amount)}</TableCell>
                  <TableCell align="right">{formatCurrency(row.tax_amount)}</TableCell>
                  <TableCell>{row.delivery_date ? new Date(row.delivery_date).toLocaleDateString() : '—'}</TableCell>
                  <TableCell>{row.cost_code || row.line_items[0]?.cost_code || '—'}</TableCell>
                  <TableCell>
                    <Stack spacing={0.3}>
                      <Typography variant="body2">{row.vendor_email || '—'}</Typography>
                      <Typography variant="caption" color="text.secondary">{row.vendor_phone || '—'}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell><Chip label={row.status} size="small" color={getStatusChipColor(row.status)} variant="outlined" /></TableCell>
                  <TableCell align="center">
                    <Tooltip title="Edit PO"><IconButton size="small" onClick={() => openEdit(row)}><EditIcon fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="View Contact"><span><IconButton size="small" disabled={!contact} onClick={() => { setSelectedContactDetail(contact); setContactDialogOpen(true); }}><VisibilityIcon fontSize="small" /></IconButton></span></Tooltip>
                    <Tooltip title="Download PDF"><span><IconButton size="small" onClick={() => handleDownloadPdf(row)} disabled={downloadingPoId === row.id}>{downloadingPoId === row.id ? <CircularProgress size={16} /> : <PictureAsPdfIcon fontSize="small" />}</IconButton></span></Tooltip>
                  </TableCell>
                </TableRow>
              );
            })}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={11}>No purchase orders found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingId ? 'Edit Purchase Order' : 'Create Purchase Order'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="PO Number" value={form.po_number} onChange={(e) => setForm((prev) => ({ ...prev, po_number: e.target.value }))} fullWidth required />
              <Autocomplete
                options={vendorCompanies}
                value={selectedCompany}
                onChange={(_, value) => handleSelectCompany(value)}
                getOptionLabel={(option) => option.company_name}
                renderOption={(props, option) => (
                  <li {...props} key={option.id}>
                    <Stack>
                      <Typography variant="body2">{option.company_name}</Typography>
                      <Typography variant="caption" color="text.secondary">{option.company_type} • {option.email || option.phone || 'No contact details'}</Typography>
                    </Stack>
                  </li>
                )}
                renderInput={(params) => <TextField {...params} label="Vendor Company" required />}
                fullWidth
              />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <Autocomplete
                options={vendorContacts}
                value={selectedContact}
                onChange={(_, value) => handleSelectContact(value)}
                getOptionLabel={(option) => getContactLabel(option)}
                renderOption={(props, option) => (
                  <li {...props} key={option.id}>
                    <Stack>
                      <Typography variant="body2">{getContactLabel(option)}</Typography>
                      <Typography variant="caption" color="text.secondary">{option.contact_type} • {option.email || option.phone || option.mobile || 'No contact details'}</Typography>
                    </Stack>
                  </li>
                )}
                renderInput={(params) => <TextField {...params} label="Vendor Contact (Optional)" />}
                fullWidth
              />
              <TextField label="Vendor Name" value={form.vendor_name} InputProps={{ readOnly: true }} fullWidth />
            </Stack>

            {(selectedCompany || selectedContact) && (
              <Paper variant="outlined" sx={{ p: 1.5, backgroundColor: '#fafafa' }}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <PersonIcon fontSize="small" color="action" />
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{selectedCompany?.company_name || selectedContact?.company_name || '—'}</Typography>
                  </Stack>
                  <Typography variant="body2">{selectedContact?.email || selectedCompany?.email || 'No email'}</Typography>
                  <Typography variant="body2">{selectedContact?.phone || selectedContact?.mobile || selectedCompany?.phone || 'No phone'}</Typography>
                </Stack>
              </Paper>
            )}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField select label="Type" value={form.po_type} onChange={(e) => setForm((prev) => ({ ...prev, po_type: e.target.value }))} fullWidth>
                {PO_TYPES.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
              </TextField>
              <TextField label="Original Amount" type="number" value={form.original_amount} onChange={(e) => setForm((prev) => ({ ...prev, original_amount: e.target.value }))} fullWidth />
              <TextField label="Tax Amount" type="number" value={form.tax_amount} onChange={(e) => setForm((prev) => ({ ...prev, tax_amount: e.target.value }))} fullWidth />
              <TextField select label="Status" value={form.status} onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))} fullWidth>
                {STATUS_OPTIONS.map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}
              </TextField>
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Payment Terms" value={form.payment_terms} onChange={(e) => setForm((prev) => ({ ...prev, payment_terms: e.target.value }))} fullWidth />
              <TextField select label="Approval Status" value={form.approval_status} onChange={(e) => setForm((prev) => ({ ...prev, approval_status: e.target.value }))} fullWidth>
                {APPROVAL_STATUS_OPTIONS.map((status) => <MenuItem key={status} value={status}>{status}</MenuItem>)}
              </TextField>
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Issue Date" type="date" value={form.issue_date} onChange={(e) => setForm((prev) => ({ ...prev, issue_date: e.target.value }))} fullWidth InputLabelProps={{ shrink: true }} />
              <TextField label="Delivery Date" type="date" value={form.delivery_date} onChange={(e) => setForm((prev) => ({ ...prev, delivery_date: e.target.value }))} fullWidth InputLabelProps={{ shrink: true }} />
            </Stack>

            {/* Shipping / Delivery Address */}
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 600 }}>Delivery Address</Typography>
              <ToggleButtonGroup
                value={deliveryType}
                exclusive
                onChange={(_, val) => {
                  if (!val) return;
                  setDeliveryType(val);
                  if (val === 'jobsite') {
                    setForm((prev) => ({ ...prev, shipping_address: projectAddress }));
                    setSelectedOfficeId(null);
                  } else if (val === 'office') {
                    const primary = offices.find((o) => o.is_primary) || offices[0];
                    if (primary) {
                      setSelectedOfficeId(primary.id);
                      setForm((prev) => ({ ...prev, shipping_address: `${primary.name} — ${primary.formatted_address}` }));
                    }
                  } else {
                    setSelectedOfficeId(null);
                  }
                }}
                size="small"
                sx={{ mb: 1.5 }}
              >
                <ToggleButton value="jobsite" sx={{ textTransform: 'none', px: 2 }}>Jobsite</ToggleButton>
                <ToggleButton value="office" sx={{ textTransform: 'none', px: 2 }}>Office</ToggleButton>
                <ToggleButton value="other" sx={{ textTransform: 'none', px: 2 }}>Other</ToggleButton>
              </ToggleButtonGroup>

              {deliveryType === 'jobsite' && (
                <TextField
                  label="Jobsite Address"
                  value={projectAddress || 'No jobsite address on file for this project'}
                  InputProps={{ readOnly: true }}
                  fullWidth
                  multiline
                  minRows={2}
                  sx={{ backgroundColor: '#fafafa' }}
                  helperText="Address is pulled from the project record"
                />
              )}

              {deliveryType === 'office' && (
                <Stack spacing={1.5}>
                  <TextField
                    select
                    label="Select Office"
                    value={selectedOfficeId ?? ''}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      setSelectedOfficeId(id);
                      const office = offices.find((o) => o.id === id);
                      if (office) {
                        setForm((prev) => ({ ...prev, shipping_address: `${office.name} — ${office.formatted_address}` }));
                      }
                    }}
                    fullWidth
                  >
                    {offices.length === 0 && (
                      <MenuItem disabled value="">No offices configured — add them in Offices settings</MenuItem>
                    )}
                    {offices.map((o) => (
                      <MenuItem key={o.id} value={o.id}>
                        <Stack>
                          <Typography variant="body2" sx={{ fontWeight: o.is_primary ? 600 : 400 }}>
                            {o.name}{o.is_primary ? ' ★' : ''}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">{o.formatted_address}</Typography>
                        </Stack>
                      </MenuItem>
                    ))}
                  </TextField>
                  {selectedOfficeId && (
                    <TextField
                      label="Shipping Address"
                      value={form.shipping_address}
                      InputProps={{ readOnly: true }}
                      fullWidth
                      multiline
                      minRows={2}
                      sx={{ backgroundColor: '#fafafa' }}
                    />
                  )}
                </Stack>
              )}

              {deliveryType === 'other' && (
                <TextField
                  label="Shipping Address"
                  value={form.shipping_address}
                  onChange={(e) => setForm((prev) => ({ ...prev, shipping_address: e.target.value }))}
                  fullWidth
                  multiline
                  minRows={2}
                  placeholder="Enter custom delivery address"
                />
              )}
            </Box>

            <Paper variant="outlined" sx={{ p: 2 }}>
              <Stack spacing={1.5}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>Line Items</Typography>
                  <Button size="small" startIcon={<AddIcon />} onClick={addLineItem}>Add Line</Button>
                </Stack>
                {form.line_items.map((line, index) => {
                  const extended = toNumber(line.quantity) * toNumber(line.unit_price);
                  return (
                    <Stack key={index} direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'center' }}>
                      <TextField label="Description" value={line.description} onChange={(e) => updateLineItem(index, 'description', e.target.value)} fullWidth />
                      <TextField label="Quantity" type="number" value={line.quantity} onChange={(e) => updateLineItem(index, 'quantity', e.target.value)} sx={{ minWidth: 120 }} />
                      <TextField label="Unit Price" type="number" value={line.unit_price} onChange={(e) => updateLineItem(index, 'unit_price', e.target.value)} sx={{ minWidth: 140 }} />
                      <Autocomplete
                        freeSolo
                        options={projectJobCostCodes}
                        getOptionLabel={(option) =>
                          typeof option === 'string' ? option : `${option.code} — ${option.title}`
                        }
                        value={projectJobCostCodes.find((c) => c.code === line.cost_code) || line.cost_code || null}
                        onChange={(_, newValue) =>
                          updateLineItem(
                            index,
                            'cost_code',
                            typeof newValue === 'string'
                              ? newValue
                              : newValue?.code || ''
                          )
                        }
                        onInputChange={(_, newInputValue, reason) => {
                          if (reason === 'input') updateLineItem(index, 'cost_code', newInputValue);
                        }}
                        renderInput={(params) => (
                          <TextField {...params} label="Cost Code" sx={{ minWidth: 200 }} />
                        )}
                        sx={{ minWidth: 200 }}
                      />
                      <TextField label="Extended" value={formatCurrency(extended)} InputProps={{ readOnly: true }} sx={{ minWidth: 150 }} />
                      <IconButton color="error" onClick={() => removeLineItem(index)}><DeleteIcon /></IconButton>
                    </Stack>
                  );
                })}
                <Paper variant="outlined" sx={{ p: 1.5, backgroundColor: '#fafafa' }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
                    <Typography variant="body2"><strong>Subtotal:</strong> {formatCurrency(lineSubtotal)}</Typography>
                    <Typography variant="body2"><strong>Tax:</strong> {formatCurrency(toNumber(form.tax_amount))}</Typography>
                    <Typography variant="body2"><strong>Running Total:</strong> {formatCurrency(grandTotal)}</Typography>
                  </Stack>
                </Paper>
              </Stack>
            </Paper>

            <TextField label="Description" value={form.description} onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))} fullWidth multiline minRows={2} />
            <TextField label="Notes" value={form.notes} onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))} fullWidth multiline minRows={3} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={savePo} disabled={saving} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Create PO'}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={contactDialogOpen} onClose={() => setContactDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Contact Detail</DialogTitle>
        <DialogContent>
          {selectedContactDetail ? (
            <Stack spacing={1.5} sx={{ mt: 1 }}>
              <Typography variant="body2"><strong>Name:</strong> {[selectedContactDetail.first_name, selectedContactDetail.last_name].filter(Boolean).join(' ') || '—'}</Typography>
              <Typography variant="body2"><strong>Company:</strong> {selectedContactDetail.company_name || '—'}</Typography>
              <Typography variant="body2"><strong>Type:</strong> {selectedContactDetail.contact_type || '—'}</Typography>
              <Typography variant="body2"><strong>Email:</strong> {selectedContactDetail.email || '—'}</Typography>
              <Typography variant="body2"><strong>Phone:</strong> {selectedContactDetail.phone || selectedContactDetail.mobile || '—'}</Typography>
            </Stack>
          ) : (
            <Typography variant="body2">No contact selected.</Typography>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setContactDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default PurchaseOrdersTab;

