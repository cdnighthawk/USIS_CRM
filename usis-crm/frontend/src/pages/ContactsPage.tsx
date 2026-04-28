import React, { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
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
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import BusinessIcon from '@mui/icons-material/Business';
import { contactsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

interface Company {
  id: number;
  company_type: string;
  company_name: string;
  phone?: string;
  email?: string;
  notes?: string;
  is_active: boolean;
  contacts_count?: number;
}

interface Contact {
  id: number;
  company_id?: number | null;
  company_name?: string;
  contact_type: string;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  is_employee: boolean;
  employee_id?: string;
  department?: string;
  notes?: string;
  is_active: boolean;
}

interface CompanyForm {
  company_type: string;
  company_name: string;
  phone: string;
  email: string;
  notes: string;
  is_active: boolean;
}

interface ContactForm {
  company_id: number | '';
  contact_type: string;
  first_name: string;
  last_name: string;
  job_title: string;
  email: string;
  phone: string;
  mobile: string;
  is_employee: boolean;
  employee_id: string;
  department: string;
  notes: string;
  is_active: boolean;
}

const COMPANY_TYPES = ['vendor', 'subcontractor', 'client', 'architect', 'engineer', 'owner', 'other'];
const CONTACT_TYPES = ['person', 'employee', 'primary_contact', 'vendor', 'subcontractor', 'client', 'other'];

const defaultCompanyForm = (): CompanyForm => ({
  company_type: 'vendor',
  company_name: '',
  phone: '',
  email: '',
  notes: '',
  is_active: true,
});

const defaultContactForm = (): ContactForm => ({
  company_id: '',
  contact_type: 'person',
  first_name: '',
  last_name: '',
  job_title: '',
  email: '',
  phone: '',
  mobile: '',
  is_employee: false,
  employee_id: '',
  department: '',
  notes: '',
  is_active: true,
});

const getName = (contact: Partial<Contact>) => [contact.first_name, contact.last_name].filter(Boolean).join(' ').trim() || '—';

const TAB_COMPANIES = 0;
const TAB_CONTACTS = 1;
const TAB_EMPLOYEES = 2;

const resolveInitialTab = (pathname: string) => (pathname === '/hr' ? TAB_EMPLOYEES : TAB_COMPANIES);

const ContactsPage: React.FC = () => {
  const { user } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState(resolveInitialTab(location.pathname));
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  if (!hasTabAccess(user, 'contacts')) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }
  const [typeFilter, setTypeFilter] = useState('all');
  const [companyDialogOpen, setCompanyDialogOpen] = useState(false);
  const [contactDialogOpen, setContactDialogOpen] = useState(false);
  const [editingCompany, setEditingCompany] = useState<Company | null>(null);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const [companyForm, setCompanyForm] = useState<CompanyForm>(defaultCompanyForm());
  const [contactForm, setContactForm] = useState<ContactForm>(defaultContactForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = async () => {
    try {
      setLoading(true);
      setError(null);
      const [companiesRes, contactsRes] = await Promise.all([
        contactsApi.listCompanies(typeFilter !== 'all' ? { type: typeFilter } : undefined),
        contactsApi.listContacts(),
      ]);
      const companyRows = Array.isArray(companiesRes?.data) ? companiesRes.data : Array.isArray(companiesRes?.data?.data) ? companiesRes.data.data : [];
      const contactRows = Array.isArray(contactsRes?.data) ? contactsRes.data : Array.isArray(contactsRes?.data?.data) ? contactsRes.data.data : [];
      setCompanies(companyRows);
      setContacts(contactRows);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load contacts management data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [typeFilter]);

  useEffect(() => {
    setActiveTab(resolveInitialTab(location.pathname));
  }, [location.pathname]);

  const filteredCompanies = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return companies;
    return companies.filter((company) => [company.company_name, company.company_type, company.email, company.phone].filter(Boolean).join(' ').toLowerCase().includes(term));
  }, [companies, search]);

  const filteredContacts = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return contacts;
    return contacts.filter((contact) => [contact.first_name, contact.last_name, contact.company_name, contact.job_title, contact.email, contact.phone].filter(Boolean).join(' ').toLowerCase().includes(term));
  }, [contacts, search]);

  const filteredEmployees = useMemo(() => {
    const employeeRows = contacts.filter((contact) => contact.is_employee);
    const term = search.trim().toLowerCase();
    if (!term) return employeeRows;
    return employeeRows.filter((contact) =>
      [
        contact.first_name,
        contact.last_name,
        contact.company_name,
        contact.job_title,
        contact.email,
        contact.phone,
        contact.employee_id,
        contact.department,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [contacts, search]);

  const openCreateCompany = () => {
    setEditingCompany(null);
    setCompanyForm(defaultCompanyForm());
    setFormError(null);
    setCompanyDialogOpen(true);
  };

  const openEditCompany = (company: Company) => {
    setEditingCompany(company);
    setCompanyForm({
      company_type: company.company_type || 'vendor',
      company_name: company.company_name || '',
      phone: company.phone || '',
      email: company.email || '',
      notes: company.notes || '',
      is_active: company.is_active,
    });
    setFormError(null);
    setCompanyDialogOpen(true);
  };

  const openCreateContact = () => {
    setEditingContact(null);
    setContactForm(defaultContactForm());
    setFormError(null);
    setContactDialogOpen(true);
  };

  const openEditContact = (contact: Contact) => {
    setEditingContact(contact);
    setContactForm({
      company_id: contact.company_id || '',
      contact_type: contact.contact_type || 'person',
      first_name: contact.first_name || '',
      last_name: contact.last_name || '',
      job_title: contact.job_title || '',
      email: contact.email || '',
      phone: contact.phone || '',
      mobile: contact.mobile || '',
      is_employee: contact.is_employee,
      employee_id: contact.employee_id || '',
      department: contact.department || '',
      notes: contact.notes || '',
      is_active: contact.is_active,
    });
    setFormError(null);
    setContactDialogOpen(true);
  };

  const saveCompany = async () => {
    if (!companyForm.company_name.trim()) {
      setFormError('Company name is required.');
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      if (editingCompany) {
        await contactsApi.updateCompany(editingCompany.id, companyForm);
      } else {
        await contactsApi.createCompany(companyForm);
      }
      setCompanyDialogOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save company');
    } finally {
      setSaving(false);
    }
  };

  const saveContact = async () => {
    if (![contactForm.first_name, contactForm.last_name, contactForm.email].some((value) => value.trim())) {
      setFormError('Enter at least first name, last name, or email.');
      return;
    }
    try {
      setSaving(true);
      setFormError(null);
      const payload = {
        ...contactForm,
        company_id: contactForm.company_id === '' ? null : Number(contactForm.company_id),
      };
      if (editingContact) {
        await contactsApi.updateContact(editingContact.id, payload);
      } else {
        await contactsApi.createContact(payload);
      }
      setContactDialogOpen(false);
      await loadData();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save contact');
    } finally {
      setSaving(false);
    }
  };

  const archiveCompany = async (company: Company) => {
    try {
      await contactsApi.updateCompany(company.id, { is_active: false });
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to archive company');
    }
  };

  const archiveContact = async (contact: Contact) => {
    try {
      await contactsApi.deleteContact(contact.id);
      await loadData();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to archive contact');
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>Contacts Management</Typography>
          <Typography variant="body2" color="text.secondary">Sage-style company and people structure with linked contacts.</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          <Button variant="outlined" startIcon={<BusinessIcon />} onClick={openCreateCompany}>Add Company</Button>
          <Button variant="contained" startIcon={<PersonAddIcon />} onClick={openCreateContact} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
            Add Contact
          </Button>
        </Stack>
      </Stack>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField label="Search" value={search} onChange={(e) => setSearch(e.target.value)} fullWidth />
          <TextField select label="Company Type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} sx={{ minWidth: 220 }}>
            <MenuItem value="all">All Types</MenuItem>
            {COMPANY_TYPES.map((option) => <MenuItem key={option} value={option}>{option}</MenuItem>)}
          </TextField>
        </Stack>
      </Paper>

      <Paper sx={{ mb: 2 }}>
        <Tabs value={activeTab} onChange={(_, v) => setActiveTab(v)}>
          <Tab label="Companies" />
          <Tab label="Contacts / People" />
          <Tab label="Employees" />
        </Tabs>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
      ) : activeTab === TAB_COMPANIES ? (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Company Name</strong></TableCell>
                <TableCell><strong>Type</strong></TableCell>
                <TableCell><strong>Phone</strong></TableCell>
                <TableCell><strong>Email</strong></TableCell>
                <TableCell align="center"><strong># of Contacts</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredCompanies.map((company) => (
                <TableRow key={company.id} hover onClick={() => openEditCompany(company)} sx={{ cursor: 'pointer' }}>
                  <TableCell>{company.company_name}</TableCell>
                  <TableCell><Chip label={company.company_type} size="small" variant="outlined" /></TableCell>
                  <TableCell>{company.phone || '—'}</TableCell>
                  <TableCell>{company.email || '—'}</TableCell>
                  <TableCell align="center">{company.contacts_count ?? 0}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : activeTab === TAB_CONTACTS ? (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Name</strong></TableCell>
                <TableCell><strong>Company</strong></TableCell>
                <TableCell><strong>Job Title</strong></TableCell>
                <TableCell><strong>Email</strong></TableCell>
                <TableCell><strong>Phone</strong></TableCell>
                <TableCell><strong>Employee</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredContacts.map((contact) => (
                <TableRow key={contact.id} hover onClick={() => openEditContact(contact)} sx={{ cursor: 'pointer' }}>
                  <TableCell>{getName(contact)}</TableCell>
                  <TableCell>{contact.company_name || '—'}</TableCell>
                  <TableCell>{contact.job_title || '—'}</TableCell>
                  <TableCell>{contact.email || '—'}</TableCell>
                  <TableCell>{contact.phone || contact.mobile || '—'}</TableCell>
                  <TableCell>
                    <Chip label={contact.is_employee ? 'Yes' : 'No'} size="small" color={contact.is_employee ? 'success' : 'default'} variant="outlined" />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Name</strong></TableCell>
                <TableCell><strong>Employee ID</strong></TableCell>
                <TableCell><strong>Department</strong></TableCell>
                <TableCell><strong>Job Title</strong></TableCell>
                <TableCell><strong>Email</strong></TableCell>
                <TableCell><strong>Phone</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredEmployees.map((contact) => (
                <TableRow key={contact.id} hover onClick={() => openEditContact(contact)} sx={{ cursor: 'pointer' }}>
                  <TableCell>{getName(contact)}</TableCell>
                  <TableCell>{contact.employee_id || '—'}</TableCell>
                  <TableCell>{contact.department || '—'}</TableCell>
                  <TableCell>{contact.job_title || '—'}</TableCell>
                  <TableCell>{contact.email || '—'}</TableCell>
                  <TableCell>{contact.phone || contact.mobile || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={companyDialogOpen} onClose={() => !saving && setCompanyDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editingCompany ? 'Edit Company' : 'Add Company'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField select label="Company Type" value={companyForm.company_type} onChange={(e) => setCompanyForm((p) => ({ ...p, company_type: e.target.value }))} fullWidth>
              {COMPANY_TYPES.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
            </TextField>
            <TextField label="Company Name" value={companyForm.company_name} onChange={(e) => setCompanyForm((p) => ({ ...p, company_name: e.target.value }))} fullWidth required />
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Phone" value={companyForm.phone} onChange={(e) => setCompanyForm((p) => ({ ...p, phone: e.target.value }))} fullWidth />
              <TextField label="Email" value={companyForm.email} onChange={(e) => setCompanyForm((p) => ({ ...p, email: e.target.value }))} fullWidth />
            </Stack>
            <TextField label="Notes" value={companyForm.notes} onChange={(e) => setCompanyForm((p) => ({ ...p, notes: e.target.value }))} fullWidth multiline minRows={3} />
          </Stack>
        </DialogContent>
        <DialogActions>
          {editingCompany && <Button color="error" onClick={() => archiveCompany(editingCompany)} disabled={saving}>Archive</Button>}
          <Button onClick={() => setCompanyDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={saveCompany} disabled={saving}>Save</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={contactDialogOpen} onClose={() => !saving && setContactDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editingContact ? 'Edit Contact' : 'Add Contact'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              select
              label="Company"
              value={contactForm.company_id}
              onChange={(e) => setContactForm((p) => ({ ...p, company_id: e.target.value === '' ? '' : Number(e.target.value) }))}
              fullWidth
            >
              <MenuItem value="">None</MenuItem>
              {companies.map((company) => <MenuItem key={company.id} value={company.id}>{company.company_name}</MenuItem>)}
            </TextField>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField select label="Contact Type" value={contactForm.contact_type} onChange={(e) => setContactForm((p) => ({ ...p, contact_type: e.target.value }))} fullWidth>
                {CONTACT_TYPES.map((type) => <MenuItem key={type} value={type}>{type}</MenuItem>)}
              </TextField>
              <TextField label="Job Title" value={contactForm.job_title} onChange={(e) => setContactForm((p) => ({ ...p, job_title: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="First Name" value={contactForm.first_name} onChange={(e) => setContactForm((p) => ({ ...p, first_name: e.target.value }))} fullWidth />
              <TextField label="Last Name" value={contactForm.last_name} onChange={(e) => setContactForm((p) => ({ ...p, last_name: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Email" value={contactForm.email} onChange={(e) => setContactForm((p) => ({ ...p, email: e.target.value }))} fullWidth />
              <TextField label="Phone" value={contactForm.phone} onChange={(e) => setContactForm((p) => ({ ...p, phone: e.target.value }))} fullWidth />
              <TextField label="Mobile" value={contactForm.mobile} onChange={(e) => setContactForm((p) => ({ ...p, mobile: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Employee ID" value={contactForm.employee_id} onChange={(e) => setContactForm((p) => ({ ...p, employee_id: e.target.value }))} fullWidth />
              <TextField label="Department" value={contactForm.department} onChange={(e) => setContactForm((p) => ({ ...p, department: e.target.value }))} fullWidth />
              <TextField select label="Is Employee" value={contactForm.is_employee ? 'yes' : 'no'} onChange={(e) => setContactForm((p) => ({ ...p, is_employee: e.target.value === 'yes' }))} fullWidth>
                <MenuItem value="no">No</MenuItem>
                <MenuItem value="yes">Yes</MenuItem>
              </TextField>
            </Stack>
            <TextField label="Notes" value={contactForm.notes} onChange={(e) => setContactForm((p) => ({ ...p, notes: e.target.value }))} fullWidth multiline minRows={3} />
          </Stack>
        </DialogContent>
        <DialogActions>
          {editingContact && <Button color="error" onClick={() => archiveContact(editingContact)} disabled={saving}>Archive</Button>}
          <Button onClick={() => setContactDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={saveContact} disabled={saving}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default ContactsPage;

