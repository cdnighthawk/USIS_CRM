import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  IconButton,
  LinearProgress,
  MenuItem,
  Paper,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import Grid from '@mui/material/GridLegacy';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import SaveIcon from '@mui/icons-material/Save';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { hrApi, onboardingApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { getQBEntry } from '../constants/qbFieldMap';

// ── Tab indices ──────────────────────────────────────────────────────────────
const TAB_PERSONAL    = 0;
const TAB_EMPLOYMENT  = 1;
const TAB_PAYROLL     = 2;
const TAB_ONBOARDING  = 3;
const TAB_TAX         = 4;
const TAB_HISTORY     = 5;
const TAB_NOTES       = 6;

// ── Helpers ───────────────────────────────────────────────────────────────────
const toDateInput = (value?: string) => (value ? String(value).slice(0, 10) : '');

const formatDateTime = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString();
};

const MASKED = '••••••••';

// ── QuickBooks badge tooltip ──────────────────────────────────────────────────
const QBBadge: React.FC<{ section: string; field: string }> = ({ section, field }) => {
  const entry = getQBEntry(section, field);
  if (!entry) return null;
  return (
    <Tooltip
      title={
        <Box>
          <Typography variant="caption" sx={{ fontWeight: 700 }}>QB: {entry.qbLabel}</Typography>
          {entry.qbNote && (
            <Typography variant="caption" display="block" color="inherit" sx={{ opacity: 0.85 }}>
              {entry.qbNote}
            </Typography>
          )}
          {entry.qbApiKey && (
            <Typography variant="caption" display="block" sx={{ opacity: 0.65 }}>
              API key: {entry.qbApiKey}
            </Typography>
          )}
        </Box>
      }
      arrow
    >
      <InfoOutlinedIcon
        sx={{ fontSize: 14, color: 'text.secondary', ml: 0.5, verticalAlign: 'middle', cursor: 'help' }}
      />
    </Tooltip>
  );
};

// ── QBField wrapper ───────────────────────────────────────────────────────────
interface QBFieldProps {
  label: string;
  section: string;
  field: string;
  masked?: boolean;
  [key: string]: any;
}
const QBField: React.FC<QBFieldProps> = ({ label, section, field, masked, children, ...rest }) => {
  const labelNode = (
    <span>
      {label} <QBBadge section={section} field={field} />
    </span>
  );
  if (masked) {
    return (
      <TextField
        label={labelNode}
        value={MASKED}
        disabled
        fullWidth
        helperText="Visible to HR / Admin only"
        {...rest}
        onChange={undefined}
        select={false}
      />
    );
  }
  return (
    <TextField label={labelNode} fullWidth {...rest}>
      {children}
    </TextField>
  );
};

// ── CA helpers ────────────────────────────────────────────────────────────────
const CA_FILING_STATUSES = [
  'Single or Married (with two or more incomes)',
  'Married (one income)',
  'Head of Household',
];

function isCAWorkState(profile: any): boolean {
  const loc   = (profile?.employment_details?.work_location || '').toUpperCase();
  const addr  = (profile?.personal_info?.home_address       || '').toUpperCase();
  const state = (profile?.tax_withholding?.state            || '').toUpperCase();
  return (
    loc.includes(', CA') || loc.includes(' CA ') || loc.endsWith(' CA') ||
    loc.includes('CALIFORNIA') ||
    addr.includes(', CA') || addr.includes(' CA ') || addr.includes('CALIFORNIA') ||
    state === 'CA' || state === 'CALIFORNIA'
  );
}

function validateCA(tw: any): string[] {
  const errors: string[] = [];
  if (!tw?.ca_filing_status) {
    errors.push('CA DE 4: Filing status is required for California employees.');
  }
  const allowances = tw?.ca_allowances;
  if (allowances !== undefined && allowances !== null && allowances !== '') {
    const n = Number(allowances);
    if (!Number.isInteger(n) || n < 0) {
      errors.push('CA DE 4: Allowances must be a non-negative whole number.');
    }
  }
  const addl = tw?.ca_additional_withholding;
  if (addl !== undefined && addl !== null && addl !== '') {
    const n = Number(addl);
    if (Number.isNaN(n) || n < 0) {
      errors.push('CA DE 4: Additional withholding must be a non-negative dollar amount.');
    }
  }
  return errors;
}

// ── US state list for picker ──────────────────────────────────────────────────
const US_STATES = [
  '', 'AL','AK','AZ','AR','CA','CO','CT','DE','FL','GA','HI','ID','IL','IN','IA',
  'KS','KY','LA','ME','MD','MA','MI','MN','MS','MO','MT','NE','NV','NH','NJ','NM',
  'NY','NC','ND','OH','OK','OR','PA','RI','SC','SD','TN','TX','UT','VT','VA','WA',
  'WV','WI','WY',
];

const DOC_CATEGORIES = ['general', 'I-9', 'W-4', 'CA DE 4', 'Offer Letter', 'NDA', 'Benefits', 'Other'];

// ── Main component ────────────────────────────────────────────────────────────
const EmployeeDetailPage: React.FC = () => {
  const navigate = useNavigate();
  const { employeeId } = useParams();
  const employeeIdNum  = Number(employeeId);

  const { user: currentUser } = useAuth();
  const canViewSensitive = currentUser?.role === 'admin' || currentUser?.role === 'manager';

  const [tab,       setTab]       = useState(TAB_PERSONAL);
  const [loading,   setLoading]   = useState(true);
  const [saving,    setSaving]    = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error,     setError]     = useState<string | null>(null);
  const [success,   setSuccess]   = useState<string | null>(null);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const [contact,     setContact]     = useState<any>(null);
  const [profile,     setProfile]     = useState<any>({
    personal_info: {}, employment_details: {}, payroll_info: {},
    tax_withholding: {}, notes: '', attachments: [],
  });
  const [onboardings, setOnboardings] = useState<any[]>([]);
  const [linkCopied, setLinkCopied] = useState(false);
  const [generatingLink, setGeneratingLink] = useState(false);
  const [generatingFormType, setGeneratingFormType] = useState<'i9' | 'w4' | 'ca_de4' | null>(null);
  const [history,     setHistory]     = useState<any[]>([]);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadLabel,    setUploadLabel]    = useState('');
  const [uploadCategory, setUploadCategory] = useState('general');

  const latestOnboarding = useMemo(() => (onboardings.length ? onboardings[0] : null), [onboardings]);

  const generateAndCopyLink = async () => {
    if (!latestOnboarding?.id) return;
    setGeneratingLink(true);
    try {
      const res = await onboardingApi.generateLink(latestOnboarding.id);
      const token = res?.data?.token || res?.token;
      if (!token) throw new Error('No token returned');
      const url = `${window.location.origin}/onboard/${token}`;
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 5000);
      setSuccess('Onboarding link copied to clipboard! Expires in 30 days.');
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to generate link');
    } finally {
      setGeneratingLink(false);
    }
  };

  const generatePrefillPdf = async (formType: 'i9' | 'w4' | 'ca_de4') => {
    if (!latestOnboarding?.id) return;
    setGeneratingFormType(formType);
    try {
      const res = await onboardingApi.generatePrefillPdf(latestOnboarding.id, formType);
      const fileName = res?.data?.file_name || res?.file_name;
      if (!fileName) throw new Error('No file generated');

      const blobRes = await onboardingApi.downloadGeneratedForm(latestOnboarding.id, fileName);
      const blob = blobRes.data;
      const blobUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(blobUrl);

      setSuccess(`${formType.toUpperCase()} prefilled PDF generated and downloaded.`);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || `Failed to generate ${formType.toUpperCase()} PDF`);
    } finally {
      setGeneratingFormType(null);
    }
  };
  const isCA = useMemo(() => isCAWorkState(profile), [profile]);

  // ── Load ──────────────────────────────────────────────────────────────────
  const load = async () => {
    if (!employeeIdNum || Number.isNaN(employeeIdNum)) { setError('Invalid employee id'); return; }
    try {
      setLoading(true);
      setError(null);
      const res    = await hrApi.getEmployee(employeeIdNum);
      const detail = res?.data?.data || res?.data;
      if (!detail) throw new Error('Employee detail not found');
      setContact(detail.contact || null);
      setProfile(
        detail.profile || {
          personal_info: {}, employment_details: {}, payroll_info: {},
          tax_withholding: {}, notes: '', attachments: [],
        }
      );
      setOnboardings(detail.onboardings || []);
      setHistory(detail.history     || []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load employee');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [employeeIdNum]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Field helpers ─────────────────────────────────────────────────────────
  const updateContact = (f: string, v: any) =>
    setContact((prev: any) => ({ ...(prev || {}), [f]: v }));

  const updateSection = (
    section: 'personal_info' | 'employment_details' | 'payroll_info' | 'tax_withholding',
    field: string, value: any,
  ) =>
    setProfile((prev: any) => ({
      ...prev,
      [section]: { ...(prev?.[section] || {}), [field]: value },
    }));

  // ── Save ──────────────────────────────────────────────────────────────────
  const save = async () => {
    if (!employeeIdNum || Number.isNaN(employeeIdNum)) return;
    const caErrors = isCA ? validateCA(profile?.tax_withholding) : [];
    if (caErrors.length) { setValidationErrors(caErrors); setTab(TAB_TAX); return; }
    setValidationErrors([]);
    try {
      setSaving(true); setError(null); setSuccess(null);
      await hrApi.updateEmployee(employeeIdNum, {
        contact: {
          first_name: contact?.first_name || null,
          last_name:  contact?.last_name  || null,
          email:      contact?.email      || null,
          phone:      contact?.phone      || null,
          mobile:     contact?.mobile     || null,
          employee_id: contact?.employee_id || null,
          department:  contact?.department  || null,
          job_title:   contact?.job_title   || null,
          is_active:   contact?.is_active   ?? true,
          notes:       contact?.notes       || null,
          contact_type: 'employee',
        },
        profile,
      });
      if (latestOnboarding?.id) {
        await onboardingApi.update(latestOnboarding.id, {
          hire_date:      profile?.employment_details?.hire_date      || null,
          start_date:     profile?.employment_details?.start_date     || null,
          position_title: profile?.employment_details?.position_title || contact?.job_title || null,
          department:     profile?.employment_details?.department     || contact?.department || null,
        });
      }
      setSuccess('Employee profile saved.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to save employee profile');
    } finally {
      setSaving(false);
    }
  };

  // ── Start onboarding ──────────────────────────────────────────────────────
  const startOnboarding = async () => {
    if (!employeeIdNum || Number.isNaN(employeeIdNum)) return;
    try {
      setSaving(true); setError(null);
      await onboardingApi.create({
        contact_id:     employeeIdNum,
        status:         'in_progress',
        hire_date:      profile?.employment_details?.hire_date      || null,
        start_date:     profile?.employment_details?.start_date     || null,
        position_title: profile?.employment_details?.position_title || contact?.job_title   || null,
        department:     profile?.employment_details?.department     || contact?.department   || null,
      });
      await load();
      setTab(TAB_ONBOARDING);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to start onboarding');
    } finally {
      setSaving(false);
    }
  };

  // ── Document upload / delete ──────────────────────────────────────────────
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const fd = new FormData();
    fd.append('file', file);
    fd.append('label', uploadLabel || file.name);
    fd.append('category', uploadCategory);
    try {
      setUploading(true); setError(null);
      await hrApi.uploadDocument(employeeIdNum, fd);
      setUploadLabel('');
      setSuccess('Document uploaded.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDeleteDocument = async (filename: string) => {
    if (!window.confirm('Delete this document permanently?')) return;
    try {
      setError(null);
      await hrApi.deleteDocument(employeeIdNum, filename);
      setSuccess('Document removed.');
      await load();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Delete failed');
    }
  };

  // ── Upload panel (reused in Tab 3 and Tab 6) ──────────────────────────────
  const UploadPanel = (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems="center">
      <TextField
        label="Label / Description"
        value={uploadLabel}
        onChange={(e) => setUploadLabel(e.target.value)}
        size="small"
        sx={{ flexGrow: 1, minWidth: 180 }}
      />
      <TextField
        select label="Category"
        value={uploadCategory}
        onChange={(e) => setUploadCategory(e.target.value)}
        size="small"
        sx={{ minWidth: 150 }}
      >
        {DOC_CATEGORIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
      </TextField>
      <input ref={fileInputRef} type="file" hidden onChange={(e) => void handleFileUpload(e.target.files)} />
      <Button
        variant="outlined"
        startIcon={uploading ? <CircularProgress size={14} /> : <UploadFileIcon />}
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading}
      >
        {uploading ? 'Uploading…' : 'Choose & Upload'}
      </Button>
    </Stack>
  );

  // ── Loading / not-found states ────────────────────────────────────────────
  if (loading) {
    return <Box sx={{ p: 3, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>;
  }
  if (!contact) {
    return <Box sx={{ p: 3 }}><Alert severity="error">Employee not found.</Alert></Box>;
  }

  const tw = profile?.tax_withholding || {};

  return (
    <Box sx={{ p: 3 }}>
      {/* ── Header ──────────────────────────────────────────────────────── */}
      <Stack
        direction={{ xs: 'column', md: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', md: 'center' }}
        spacing={2}
        sx={{ mb: 2 }}
      >
        <Box>
          <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/hr')} sx={{ mb: 1, pl: 0 }}>
            Back to Employees
          </Button>
          <Typography variant="h4" sx={{ fontWeight: 600 }}>
            {contact.name || `${contact.first_name || ''} ${contact.last_name || ''}`.trim() || `Employee #${contact.id}`}
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" sx={{ mt: 0.5 }}>
            {isCA && <Chip size="small" label="CA Employee · DE 4 Required" color="warning" variant="outlined" />}
            {!canViewSensitive && (
              <Chip size="small" label="Sensitive fields hidden (standard role)" color="default" variant="outlined" />
            )}
          </Stack>
        </Box>
        <Stack direction="row" spacing={1}>
          {!latestOnboarding && (
            <Button variant="outlined" startIcon={<PlayArrowIcon />} onClick={startOnboarding} disabled={saving}>
              Start Onboarding
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={<SaveIcon />}
            onClick={save}
            disabled={saving}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            {saving ? 'Saving…' : 'Save Profile'}
          </Button>
        </Stack>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>{success}</Alert>}
      {validationErrors.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setValidationErrors([])}>
          <Typography variant="body2" fontWeight={700} sx={{ mb: 0.5 }}>Fix before saving:</Typography>
          {validationErrors.map((e, i) => (
            <Typography key={i} variant="body2">• {e}</Typography>
          ))}
        </Alert>
      )}

      {/* ── Tabs ────────────────────────────────────────────────────────── */}
      <Paper sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto">
          <Tab label="Personal Info" />
          <Tab label="Employment Details" />
          <Tab label="Payroll & Compensation" />
          <Tab label="Onboarding & Documents" />
          <Tab label={isCA ? 'Tax & Withholding (CA)' : 'Tax & Withholding'} />
          <Tab label="History" />
          <Tab label="Notes & Attachments" />
        </Tabs>
      </Paper>

      <Paper sx={{ p: 2.5 }}>

        {/* ────────────── TAB 0: Personal Info ───────────────────────────── */}
        {tab === TAB_PERSONAL && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField label="First Name" value={contact.first_name || ''} onChange={(e) => updateContact('first_name', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField label="Last Name" value={contact.last_name || ''} onChange={(e) => updateContact('last_name', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="personal_info" field="preferred_name" label="Preferred Name"
                value={profile.personal_info?.preferred_name || ''}
                onChange={(e: any) => updateSection('personal_info', 'preferred_name', e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="personal_info" field="ssn_last4" label="SSN Last 4"
                masked={!canViewSensitive}
                value={profile.personal_info?.ssn_last4 || ''}
                onChange={(e: any) => updateSection('personal_info', 'ssn_last4', e.target.value)}
                inputProps={{ maxLength: 4 }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="personal_info" field="date_of_birth" label="Date of Birth"
                masked={!canViewSensitive}
                type="date"
                value={toDateInput(profile.personal_info?.date_of_birth)}
                onChange={(e: any) => updateSection('personal_info', 'date_of_birth', e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField label="Email" value={contact.email || ''} onChange={(e) => updateContact('email', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField label="Mobile" value={contact.mobile || ''} onChange={(e) => updateContact('mobile', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField label="Home Phone" value={contact.phone || ''} onChange={(e) => updateContact('phone', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="personal_info" field="home_address" label="Home Address"
                masked={!canViewSensitive}
                value={profile.personal_info?.home_address || ''}
                onChange={(e: any) => updateSection('personal_info', 'home_address', e.target.value)}
              />
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="personal_info" field="emergency_contact" label="Emergency Contact"
                masked={!canViewSensitive}
                value={profile.personal_info?.emergency_contact || ''}
                onChange={(e: any) => updateSection('personal_info', 'emergency_contact', e.target.value)}
              />
            </Grid>
          </Grid>
        )}

        {/* ────────────── TAB 1: Employment Details ──────────────────────── */}
        {tab === TAB_EMPLOYMENT && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField label="Employee ID" value={contact.employee_id || ''} onChange={(e) => updateContact('employee_id', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="position_title" label="Position Title"
                value={profile.employment_details?.position_title || contact.job_title || ''}
                onChange={(e: any) => {
                  updateSection('employment_details', 'position_title', e.target.value);
                  updateContact('job_title', e.target.value);
                }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="department" label="Department"
                value={profile.employment_details?.department || contact.department || ''}
                onChange={(e: any) => {
                  updateSection('employment_details', 'department', e.target.value);
                  updateContact('department', e.target.value);
                }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField label="Supervisor" value={profile.employment_details?.supervisor_name || ''} onChange={(e) => updateSection('employment_details', 'supervisor_name', e.target.value)} fullWidth />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="hire_date" label="Hire Date"
                type="date"
                value={toDateInput(profile.employment_details?.hire_date)}
                onChange={(e: any) => updateSection('employment_details', 'hire_date', e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="start_date" label="Start Date (Effective)"
                type="date"
                value={toDateInput(profile.employment_details?.start_date)}
                onChange={(e: any) => updateSection('employment_details', 'start_date', e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="termination_date" label="Termination Date"
                type="date"
                value={toDateInput(profile.employment_details?.termination_date)}
                onChange={(e: any) => updateSection('employment_details', 'termination_date', e.target.value)}
                InputLabelProps={{ shrink: true }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="employment_details" field="employment_status" label="Employment Status"
                select
                value={profile.employment_details?.employment_status || 'Active'}
                onChange={(e: any) => updateSection('employment_details', 'employment_status', e.target.value)}
              >
                <MenuItem value="Active">Active</MenuItem>
                <MenuItem value="On Leave">On Leave</MenuItem>
                <MenuItem value="Terminated">Terminated</MenuItem>
              </QBField>
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="employment_details" field="work_location" label="Work Location / Site"
                value={profile.employment_details?.work_location || ''}
                onChange={(e: any) => updateSection('employment_details', 'work_location', e.target.value)}
                helperText={isCA ? '⚠ California work location — CA DE 4 required on Tax tab' : undefined}
              />
            </Grid>
          </Grid>
        )}

        {/* ────────────── TAB 2: Payroll & Compensation ──────────────────── */}
        {tab === TAB_PAYROLL && (
          <Grid container spacing={2}>
            <Grid item xs={12} md={4}>
              <QBField
                section="payroll_info" field="pay_type" label="Pay Type"
                select
                value={profile.payroll_info?.pay_type || 'Hourly'}
                onChange={(e: any) => updateSection('payroll_info', 'pay_type', e.target.value)}
              >
                <MenuItem value="Hourly">Hourly</MenuItem>
                <MenuItem value="Salary">Salary</MenuItem>
                <MenuItem value="Commission">Commission</MenuItem>
              </QBField>
            </Grid>
            <Grid item xs={12} md={4}>
              <QBField
                section="payroll_info" field="base_pay_rate" label="Base Pay Rate"
                masked={!canViewSensitive}
                type="number"
                value={profile.payroll_info?.base_pay_rate ?? ''}
                onChange={(e: any) => updateSection('payroll_info', 'base_pay_rate', e.target.value === '' ? null : Number(e.target.value))}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <QBField
                section="payroll_info" field="annual_salary" label="Annual Salary"
                masked={!canViewSensitive}
                type="number"
                value={profile.payroll_info?.annual_salary ?? ''}
                onChange={(e: any) => updateSection('payroll_info', 'annual_salary', e.target.value === '' ? null : Number(e.target.value))}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="payroll_info" field="pay_schedule" label="Pay Schedule"
                value={profile.payroll_info?.pay_schedule || ''}
                onChange={(e: any) => updateSection('payroll_info', 'pay_schedule', e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <QBField
                section="payroll_info" field="default_hours_per_period" label="Default Hours / Period"
                type="number"
                value={profile.payroll_info?.default_hours_per_period ?? ''}
                onChange={(e: any) => updateSection('payroll_info', 'default_hours_per_period', e.target.value === '' ? null : Number(e.target.value))}
              />
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="payroll_info" field="overtime_rules" label="Overtime Rules"
                value={profile.payroll_info?.overtime_rules || ''}
                onChange={(e: any) => updateSection('payroll_info', 'overtime_rules', e.target.value)}
                multiline minRows={2}
              />
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="payroll_info" field="deductions" label="Deductions & Contributions"
                value={profile.payroll_info?.deductions || ''}
                onChange={(e: any) => updateSection('payroll_info', 'deductions', e.target.value)}
                multiline minRows={2}
              />
            </Grid>
            <Grid item xs={12}>
              <QBField
                section="payroll_info" field="direct_deposit" label="Direct Deposit / Bank Info"
                masked={!canViewSensitive}
                value={profile.payroll_info?.direct_deposit || ''}
                onChange={(e: any) => updateSection('payroll_info', 'direct_deposit', e.target.value)}
                multiline minRows={2}
              />
            </Grid>
          </Grid>
        )}

        {/* ────────────── TAB 3: Onboarding & Documents ──────────────────── */}
        {tab === TAB_ONBOARDING && (
          <Stack spacing={1.5}>
            {latestOnboarding ? (
              <>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ xs: 'flex-start', md: 'center' }}>
                  <Typography variant="subtitle1" fontWeight={700}>Latest Onboarding</Typography>
                  <Chip size="small" label={latestOnboarding.status} />
                  <Chip size="small" label={`${latestOnboarding?.checklist?.completion_percent ?? 0}% complete`} color="success" variant="outlined" />
                </Stack>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1}>
                  <Button
                    variant="outlined"
                    size="small"
                    disabled={generatingLink}
                    onClick={generateAndCopyLink}
                    sx={{ color: linkCopied ? '#388E3C' : '#1C2B4A', borderColor: linkCopied ? '#388E3C' : '#1C2B4A' }}
                  >
                    {linkCopied ? '✓ Link Copied!' : generatingLink ? 'Generating…' : '🔗 Generate Onboarding Link'}
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={() => generatePrefillPdf('i9')}
                    disabled={generatingFormType !== null}
                    startIcon={<UploadFileIcon />}
                  >
                    {generatingFormType === 'i9' ? 'Generating I-9…' : 'Generate Pre-filled I-9 PDF'}
                  </Button>
                  <Button
                    variant="outlined"
                    size="small"
                    onClick={() => generatePrefillPdf('w4')}
                    disabled={generatingFormType !== null}
                    startIcon={<UploadFileIcon />}
                  >
                    {generatingFormType === 'w4' ? 'Generating W-4…' : 'Generate Pre-filled W-4 PDF'}
                  </Button>
                  {isCA && (
                    <Button
                      variant="outlined"
                      size="small"
                      onClick={() => generatePrefillPdf('ca_de4')}
                      disabled={generatingFormType !== null}
                      startIcon={<UploadFileIcon />}
                    >
                      {generatingFormType === 'ca_de4' ? 'Generating DE 4…' : 'Generate Pre-filled CA DE 4 PDF'}
                    </Button>
                  )}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  Start: {toDateInput(latestOnboarding.start_date) || '—'} · Hire: {toDateInput(latestOnboarding.hire_date) || '—'} · Updated: {formatDateTime(latestOnboarding.updated_at)}
                </Typography>
                <Divider />
                {onboardings.map((item) => (
                  <Paper key={item.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                      <Box>
                        <Typography variant="body2" fontWeight={700}>Onboarding #{item.id}</Typography>
                        <Typography variant="caption" color="text.secondary">{item.project_name || 'No project'} · {item.position_title || 'No position'}</Typography>
                      </Box>
                      <Stack direction="row" spacing={1}>
                        <Chip size="small" label={item.status} />
                        <Chip size="small" label={`${item?.checklist?.completion_percent ?? 0}%`} variant="outlined" />
                      </Stack>
                    </Stack>
                  </Paper>
                ))}
              </>
            ) : (
              <Alert severity="info">No onboarding record exists yet for this employee.</Alert>
            )}

            <Divider sx={{ my: 1 }} />
            <Typography variant="subtitle2" fontWeight={700}>Upload Document to Onboarding File</Typography>
            {UploadPanel}
            {uploading && <LinearProgress sx={{ mt: 1 }} />}
          </Stack>
        )}

        {/* ────────────── TAB 4: Tax & Withholding ───────────────────────── */}
        {tab === TAB_TAX && (
          <Grid container spacing={2}>
            {/* Federal W-4 */}
            <Grid item xs={12}>
              <Typography variant="subtitle2" fontWeight={700}>Federal W-4</Typography>
            </Grid>
            <Grid item xs={12} md={4}>
              <QBField
                section="tax_withholding" field="federal_filing_status" label="Federal Filing Status"
                value={tw.federal_filing_status || ''}
                onChange={(e: any) => updateSection('tax_withholding', 'federal_filing_status', e.target.value)}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <QBField
                section="tax_withholding" field="dependents" label="Dependents (W-4 Step 3)"
                type="number"
                value={tw.dependents ?? ''}
                onChange={(e: any) => updateSection('tax_withholding', 'dependents', e.target.value === '' ? null : Number(e.target.value))}
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <QBField
                section="tax_withholding" field="extra_withholding" label="Extra Withholding (W-4 Step 4c)"
                type="number"
                value={tw.extra_withholding ?? ''}
                onChange={(e: any) => updateSection('tax_withholding', 'extra_withholding', e.target.value === '' ? null : Number(e.target.value))}
              />
            </Grid>

            {/* State selector */}
            <Grid item xs={12}><Divider sx={{ my: 1 }} /><Typography variant="subtitle2" fontWeight={700}>State Withholding</Typography></Grid>
            <Grid item xs={12} md={3}>
              <TextField
                select label="State"
                value={tw.state || ''}
                onChange={(e) => updateSection('tax_withholding', 'state', e.target.value)}
                fullWidth
                helperText="Determines applicable state form"
              >
                {US_STATES.map((s) => (
                  <MenuItem key={s} value={s}>{s || '— Select state —'}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={9}>
              <QBField
                section="tax_withholding" field="state_withholding" label="State Withholding Notes"
                value={tw.state_withholding || ''}
                onChange={(e: any) => updateSection('tax_withholding', 'state_withholding', e.target.value)}
                multiline minRows={2}
                helperText={isCA ? 'For CA: reference the CA DE 4 section below.' : undefined}
              />
            </Grid>

            {/* CA DE 4 — only when CA is detected */}
            {isCA && (
              <>
                <Grid item xs={12}>
                  <Divider sx={{ my: 1 }} />
                  <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700} color="warning.main">
                      CA DE 4 — California Employee's Withholding Allowance Certificate
                    </Typography>
                    <Chip size="small" label="Required · EDD" color="warning" variant="outlined" />
                  </Stack>
                </Grid>
                <Grid item xs={12} md={4}>
                  <QBField
                    section="tax_withholding" field="ca_filing_status" label="CA Filing Status (DE 4)"
                    select
                    value={tw.ca_filing_status || ''}
                    onChange={(e: any) => updateSection('tax_withholding', 'ca_filing_status', e.target.value)}
                    error={!tw.ca_filing_status}
                    helperText={!tw.ca_filing_status ? 'Required for CA employees' : 'CA DE 4 / EDD requirement'}
                  >
                    <MenuItem value="">— Select —</MenuItem>
                    {CA_FILING_STATUSES.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                  </QBField>
                </Grid>
                <Grid item xs={12} md={4}>
                  <QBField
                    section="tax_withholding" field="ca_allowances" label="CA Allowances (DE 4 Line 1)"
                    type="number"
                    value={tw.ca_allowances ?? ''}
                    onChange={(e: any) => updateSection('tax_withholding', 'ca_allowances', e.target.value === '' ? null : Number(e.target.value))}
                    inputProps={{ min: 0, step: 1 }}
                    helperText="Whole number ≥ 0"
                  />
                </Grid>
                <Grid item xs={12} md={4}>
                  <QBField
                    section="tax_withholding" field="ca_additional_withholding" label="CA Additional Withholding ($)"
                    type="number"
                    value={tw.ca_additional_withholding ?? ''}
                    onChange={(e: any) => updateSection('tax_withholding', 'ca_additional_withholding', e.target.value === '' ? null : Number(e.target.value))}
                    inputProps={{ min: 0, step: 0.01 }}
                    helperText="Extra dollar amount per period"
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    select label="CA Withholding Exemption"
                    value={tw.ca_exempt || 'No'}
                    onChange={(e) => updateSection('tax_withholding', 'ca_exempt', e.target.value)}
                    fullWidth
                    helperText="Employee claims exemption from CA income tax withholding on DE 4"
                  >
                    <MenuItem value="No">No — Do not exempt</MenuItem>
                    <MenuItem value="Yes">Yes — Exempt from CA withholding</MenuItem>
                  </TextField>
                </Grid>
              </>
            )}

            {/* Local taxes */}
            <Grid item xs={12}>
              <Divider sx={{ my: 1 }} />
              <QBField
                section="tax_withholding" field="local_taxes" label="Local Taxes / Exemptions"
                value={tw.local_taxes || ''}
                onChange={(e: any) => updateSection('tax_withholding', 'local_taxes', e.target.value)}
                multiline minRows={2}
              />
            </Grid>
          </Grid>
        )}

        {/* ────────────── TAB 5: History ──────────────────────────────────── */}
        {tab === TAB_HISTORY && (
          <Stack spacing={1.2}>
            {history.map((item) => (
              <Paper key={item.id} variant="outlined" sx={{ p: 1.5 }}>
                <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                  <Typography variant="body2" fontWeight={700}>{item.action}</Typography>
                  <Typography variant="caption" color="text.secondary">{formatDateTime(item.created_at)}</Typography>
                </Stack>
                <Typography variant="caption" color="text.secondary">{item.actor_email || 'system'}</Typography>
              </Paper>
            ))}
            {history.length === 0 && <Alert severity="info">No history records yet.</Alert>}
          </Stack>
        )}

        {/* ────────────── TAB 6: Notes & Attachments ─────────────────────── */}
        {tab === TAB_NOTES && (
          <Stack spacing={2}>
            <TextField
              label="General Notes"
              value={profile.notes || ''}
              onChange={(e) => setProfile((prev: any) => ({ ...prev, notes: e.target.value }))}
              fullWidth
              multiline
              minRows={4}
            />
            <Divider />
            <Typography variant="subtitle2" fontWeight={700}>Documents & Attachments</Typography>
            {UploadPanel}
            {uploading && <LinearProgress />}

            <Stack spacing={1}>
              {(profile.attachments || []).map((item: any, idx: number) => {
                const hasStoredFile = !!item?.file;
                const docUrl = hasStoredFile
                  ? hrApi.getDocumentUrl(employeeIdNum, item.file)
                  : (item?.url || null);
                return (
                  <Paper key={`${item?.file || item?.url || 'att'}-${idx}`} variant="outlined" sx={{ p: 1.2 }}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" fontWeight={600} noWrap>
                          {item?.label || item?.name || `Attachment ${idx + 1}`}
                        </Typography>
                        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ mt: 0.3 }}>
                          {item?.category && (
                            <Chip size="small" label={item.category} variant="outlined" sx={{ fontSize: 11 }} />
                          )}
                          <Typography variant="caption" color="text.secondary">
                            {item?.added_by || ''}
                            {item?.added_at ? ` · ${new Date(item.added_at).toLocaleDateString()}` : ''}
                          </Typography>
                        </Stack>
                      </Box>
                      <Stack direction="row" spacing={0.5} flexShrink={0}>
                        {docUrl && (
                          <Tooltip title="Open / Download">
                            <IconButton size="small" component="a" href={docUrl} target="_blank" rel="noopener noreferrer">
                              <OpenInNewIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        )}
                        {hasStoredFile ? (
                          <Tooltip title="Delete document">
                            <IconButton size="small" color="error" onClick={() => handleDeleteDocument(item.file)}>
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        ) : (
                          <Button
                            size="small"
                            color="error"
                            onClick={() =>
                              setProfile((prev: any) => ({
                                ...prev,
                                attachments: (prev?.attachments || []).filter((_: any, i: number) => i !== idx),
                              }))
                            }
                          >
                            Remove
                          </Button>
                        )}
                      </Stack>
                    </Stack>
                  </Paper>
                );
              })}
              {(profile.attachments || []).length === 0 && (
                <Typography variant="body2" color="text.secondary">No attachments yet. Upload a file above.</Typography>
              )}
            </Stack>
          </Stack>
        )}
      </Paper>
    </Box>
  );
};

export default EmployeeDetailPage;

