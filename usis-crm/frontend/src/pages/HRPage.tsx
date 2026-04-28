import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import AddIcon from '@mui/icons-material/Add';
import DownloadIcon from '@mui/icons-material/Download';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { hrApi, onboardingApi } from '../services/api';
import Approvals from '../components/Approvals';
import ReportsPage from './ReportsPage';
import { useAuth } from '../hooks/useAuth';

interface EmployeeRow {
  id: number;
  name: string;
  first_name?: string;
  last_name?: string;
  job_title?: string;
  department?: string;
  hire_date?: string;
  status?: string;
  pay_type?: string;
  pay_rate?: number;
  supervisor?: string;
  location?: string;
  onboarding_status?: string;
  onboarding_id?: number;
  email?: string;
}

interface OnboardingRow {
  id: number;
  contact_id: number;
  contact_name?: string;
  status: string;
  position_title?: string;
  department?: string;
  start_date?: string;
  updated_at?: string;
  checklist?: {
    completion_percent?: number;
  };
}

const TAB_EMPLOYEES = 0;
const TAB_ONBOARDING = 1;
const TAB_APPROVALS = 2;
const TAB_REPORTS = 3;

const toDateInput = (value?: string) => (value ? String(value).slice(0, 10) : '');

const formatDate = (value?: string) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? String(value).slice(0, 10) : d.toLocaleDateString();
};

const statusColor = (status?: string): 'default' | 'success' | 'warning' | 'error' => {
  const s = (status || '').toLowerCase();
  if (s === 'active' || s === 'completed') return 'success';
  if (s === 'on leave' || s === 'pending_review' || s === 'in_progress') return 'warning';
  if (s === 'terminated' || s === 'rejected') return 'error';
  return 'default';
};

const csvEscape = (value: unknown) => {
  const text = value == null ? '' : String(value);
  if (text.includes(',') || text.includes('"') || text.includes('\n')) {
    return `"${text.split('"').join('""')}"`;
  }
  return text;
};

const HRPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [tab, setTab] = useState(TAB_EMPLOYEES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [employees, setEmployees] = useState<EmployeeRow[]>([]);
  const [onboardings, setOnboardings] = useState<OnboardingRow[]>([]);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [departmentFilter, setDepartmentFilter] = useState('all');
  const [hireDateFrom, setHireDateFrom] = useState('');
  const [hireDateTo, setHireDateTo] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [newEmployee, setNewEmployee] = useState({
    first_name: '',
    last_name: '',
    email: '',
    phone: '',
    employee_id: '',
    department: '',
    job_title: '',
    hire_date: '',
    project_id: '',
    status: 'Active',
    pay_type: 'Hourly',
    pay_rate: '',
    work_location: '',
    start_onboarding: true,
  });

  const isAdmin = user?.role === 'admin';

  const load = async () => {
    try {
      setLoading(true);
      setError(null);
      const [empRes, onboardingRes] = await Promise.all([
        hrApi.listEmployees(),
        onboardingApi.list(),
      ]);
      setEmployees(Array.isArray(empRes?.data) ? empRes.data : Array.isArray(empRes?.data?.data) ? empRes.data.data : []);
      setOnboardings(Array.isArray(onboardingRes?.data) ? onboardingRes.data : Array.isArray(onboardingRes?.data?.data) ? onboardingRes.data.data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load HR workspace data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const term = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== 'all' && (e.status || '').toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (departmentFilter !== 'all' && (e.department || '').toLowerCase() !== departmentFilter.toLowerCase()) return false;

      const hireDate = toDateInput(e.hire_date);
      if (hireDateFrom && (!hireDate || hireDate < hireDateFrom)) return false;
      if (hireDateTo && (!hireDate || hireDate > hireDateTo)) return false;

      if (!term) return true;
      return [
        e.name,
        e.email,
        e.job_title,
        e.department,
        e.location,
        e.supervisor,
        e.onboarding_status,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }, [employees, search, statusFilter, departmentFilter, hireDateFrom, hireDateTo]);

  const exportCsv = () => {
    const headers = [
      'Name',
      'Job Title / Position',
      'Department',
      'Hire Date',
      'Status',
      'Pay Type',
      'Pay Rate',
      'Supervisor',
      'Location / Assignment',
      'Onboarding Status',
    ];

    const rows = filteredEmployees.map((e) => [
      e.name,
      e.job_title || '',
      e.department || '',
      toDateInput(e.hire_date),
      e.status || '',
      e.pay_type || '',
      e.pay_rate ?? '',
      e.supervisor || '',
      e.location || '',
      e.onboarding_status || '',
    ]);

    const csv = [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hr-employees.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const createEmployee = async () => {
    if (!newEmployee.first_name.trim() && !newEmployee.last_name.trim() && !newEmployee.email.trim()) {
      setError('Enter at least first name, last name, or email to create an employee.');
      return;
    }
    try {
      setSaving(true);
      setError(null);
      const response = await hrApi.quickAddEmployee({
        first_name: newEmployee.first_name || '',
        last_name: newEmployee.last_name || '',
        email: newEmployee.email || '',
        phone: newEmployee.phone || '',
        employee_id: newEmployee.employee_id || '',
        position_title: newEmployee.job_title || '',
        department: newEmployee.department || '',
        status: newEmployee.status,
        hire_date: newEmployee.hire_date || undefined,
        project_id: newEmployee.project_id ? Number(newEmployee.project_id) : null,
        start_onboarding: newEmployee.start_onboarding,
        pay_type: newEmployee.pay_type,
        pay_rate: newEmployee.pay_rate === '' ? null : Number(newEmployee.pay_rate),
        work_location: newEmployee.work_location || '',
      });

      const payload = response?.data ?? response;
  const onboardingToken = payload?.data?.onboarding_token || payload?.onboarding_token;
  const onboardingUrl = payload?.data?.onboarding_url || payload?.onboarding_url || (onboardingToken ? `${window.location.origin}/onboard/${onboardingToken}` : '');

      if (onboardingUrl && navigator?.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(onboardingUrl);
        } catch {
          // ignore clipboard failures
        }
      }

      setCreateOpen(false);
      setNewEmployee({
        first_name: '',
        last_name: '',
        email: '',
        phone: '',
        employee_id: '',
        department: '',
        job_title: '',
        hire_date: '',
        project_id: '',
        status: 'Active',
        pay_type: 'Hourly',
        pay_rate: '',
        work_location: '',
        start_onboarding: true,
      });
      await load();
      setTab(newEmployee.start_onboarding ? TAB_ONBOARDING : TAB_EMPLOYEES);
      setSuccess(
        onboardingUrl
          ? 'Employee added and onboarding started. The onboarding link was copied to your clipboard.'
          : 'Employee added successfully.'
      );
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to create employee');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }} spacing={2} sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>HR</Typography>
          <Typography variant="body2" color="text.secondary">Employee directory and profile workspace aligned with payroll and onboarding.</Typography>
        </Box>
      </Stack>

      <Paper sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, value) => setTab(value)}>
          <Tab label="Employees Directory" />
          <Tab label="Onboarding" />
          <Tab label="Approvals" />
          <Tab label="Reports" />
        </Tabs>
      </Paper>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>{success}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
      ) : tab === TAB_EMPLOYEES ? (
        <>
          <Paper sx={{ p: 2, mb: 2 }}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Search by name/email" value={search} onChange={(e) => setSearch(e.target.value)} fullWidth />
              <TextField select label="Status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} sx={{ minWidth: 150 }}>
                <MenuItem value="all">All</MenuItem>
                <MenuItem value="active">Active</MenuItem>
                <MenuItem value="terminated">Terminated</MenuItem>
                <MenuItem value="on leave">On Leave</MenuItem>
              </TextField>
              <TextField select label="Department" value={departmentFilter} onChange={(e) => setDepartmentFilter(e.target.value)} sx={{ minWidth: 170 }}>
                <MenuItem value="all">All</MenuItem>
                {departments.map((dept) => <MenuItem key={dept} value={dept}>{dept}</MenuItem>)}
              </TextField>
              <TextField label="Hire Date From" type="date" value={hireDateFrom} onChange={(e) => setHireDateFrom(e.target.value)} InputLabelProps={{ shrink: true }} />
              <TextField label="Hire Date To" type="date" value={hireDateTo} onChange={(e) => setHireDateTo(e.target.value)} InputLabelProps={{ shrink: true }} />
            </Stack>
          </Paper>

          <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}>
              Quick Add Employee
            </Button>
            <Button variant="outlined" startIcon={<DownloadIcon />} onClick={exportCsv}>Export CSV</Button>
          </Stack>

          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                  <TableCell><strong>Name</strong></TableCell>
                  <TableCell><strong>Job Title / Position</strong></TableCell>
                  <TableCell><strong>Department</strong></TableCell>
                  <TableCell><strong>Hire Date</strong></TableCell>
                  <TableCell><strong>Status</strong></TableCell>
                  <TableCell><strong>Pay Type</strong></TableCell>
                  <TableCell align="right"><strong>Pay Rate</strong></TableCell>
                  <TableCell><strong>Supervisor</strong></TableCell>
                  <TableCell><strong>Location / Project Assignment</strong></TableCell>
                  <TableCell><strong>Onboarding Status</strong></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredEmployees.map((employee) => (
                  <TableRow key={employee.id} hover>
                    <TableCell>
                      <Button variant="text" onClick={() => navigate(`/hr/employees/${employee.id}`)} sx={{ p: 0, minWidth: 0, textTransform: 'none' }}>
                        {employee.name}
                      </Button>
                    </TableCell>
                    <TableCell>{employee.job_title || '—'}</TableCell>
                    <TableCell>{employee.department || '—'}</TableCell>
                    <TableCell>{formatDate(employee.hire_date)}</TableCell>
                    <TableCell><Chip size="small" label={employee.status || 'Unknown'} color={statusColor(employee.status)} variant="outlined" /></TableCell>
                    <TableCell>{employee.pay_type || '—'}</TableCell>
                    <TableCell align="right">{!isAdmin && employee.pay_rate ? '••••' : employee.pay_rate != null ? `$${Number(employee.pay_rate).toFixed(2)}` : '—'}</TableCell>
                    <TableCell>{employee.supervisor || '—'}</TableCell>
                    <TableCell>{employee.location || '—'}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip size="small" label={employee.onboarding_status || 'not_started'} color={statusColor(employee.onboarding_status)} variant="outlined" />
                        {employee.onboarding_id ? (
                          <Button
                            size="small"
                            variant="text"
                            startIcon={<PlayArrowIcon fontSize="small" />}
                            onClick={() => setTab(TAB_ONBOARDING)}
                          >
                            View
                          </Button>
                        ) : null}
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
                {filteredEmployees.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={10} align="center" sx={{ py: 5, color: '#6B7280' }}>
                      No employees match the current filters.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      ) : tab === TAB_ONBOARDING ? (
        <TableContainer component={Paper}>
          <Table>
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Employee</strong></TableCell>
                <TableCell><strong>Position</strong></TableCell>
                <TableCell><strong>Department</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong>Start Date</strong></TableCell>
                <TableCell><strong>Completion</strong></TableCell>
                <TableCell><strong>Last Updated</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {onboardings.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell>
                    <Button variant="text" onClick={() => navigate(`/hr/employees/${item.contact_id}`)} sx={{ p: 0, minWidth: 0, textTransform: 'none' }}>
                      {item.contact_name || `Employee #${item.contact_id}`}
                    </Button>
                  </TableCell>
                  <TableCell>{item.position_title || '—'}</TableCell>
                  <TableCell>{item.department || '—'}</TableCell>
                  <TableCell><Chip size="small" label={item.status} color={statusColor(item.status)} variant="outlined" /></TableCell>
                  <TableCell>{formatDate(item.start_date)}</TableCell>
                  <TableCell>{item.checklist?.completion_percent ?? 0}%</TableCell>
                  <TableCell>{formatDate(item.updated_at)}</TableCell>
                </TableRow>
              ))}
              {onboardings.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 5, color: '#6B7280' }}>
                    No onboarding records yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      ) : tab === TAB_APPROVALS ? (
        <Approvals />
      ) : (
        <ReportsPage />
      )}

      <Dialog open={createOpen} onClose={() => !saving && setCreateOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>Quick Add New Employee</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info">
              This quick-add flow creates the employee and starts onboarding immediately.
            </Alert>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="First Name" value={newEmployee.first_name} onChange={(e) => setNewEmployee((p) => ({ ...p, first_name: e.target.value }))} fullWidth />
              <TextField label="Last Name" value={newEmployee.last_name} onChange={(e) => setNewEmployee((p) => ({ ...p, last_name: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Email" value={newEmployee.email} onChange={(e) => setNewEmployee((p) => ({ ...p, email: e.target.value }))} fullWidth />
              <TextField label="Phone" value={newEmployee.phone} onChange={(e) => setNewEmployee((p) => ({ ...p, phone: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Employee ID" value={newEmployee.employee_id} onChange={(e) => setNewEmployee((p) => ({ ...p, employee_id: e.target.value }))} fullWidth />
              <TextField label="Department" value={newEmployee.department} onChange={(e) => setNewEmployee((p) => ({ ...p, department: e.target.value }))} fullWidth />
              <TextField label="Job Title" value={newEmployee.job_title} onChange={(e) => setNewEmployee((p) => ({ ...p, job_title: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Hire Date" type="date" value={newEmployee.hire_date} onChange={(e) => setNewEmployee((p) => ({ ...p, hire_date: e.target.value }))} InputLabelProps={{ shrink: true }} fullWidth />
              <TextField label="Project ID (Optional)" value={newEmployee.project_id} onChange={(e) => setNewEmployee((p) => ({ ...p, project_id: e.target.value }))} fullWidth />
            </Stack>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField select label="Status" value={newEmployee.status} onChange={(e) => setNewEmployee((p) => ({ ...p, status: e.target.value }))} fullWidth>
                <MenuItem value="Active">Active</MenuItem>
                <MenuItem value="On Leave">On Leave</MenuItem>
                <MenuItem value="Terminated">Terminated</MenuItem>
              </TextField>
              <TextField select label="Pay Type" value={newEmployee.pay_type} onChange={(e) => setNewEmployee((p) => ({ ...p, pay_type: e.target.value }))} fullWidth>
                <MenuItem value="Hourly">Hourly</MenuItem>
                <MenuItem value="Salary">Salary</MenuItem>
                <MenuItem value="Commission">Commission</MenuItem>
              </TextField>
              <TextField label="Base Pay Rate" type="number" value={newEmployee.pay_rate} onChange={(e) => setNewEmployee((p) => ({ ...p, pay_rate: e.target.value }))} fullWidth />
            </Stack>
            <TextField label="Work Location / Site" value={newEmployee.work_location} onChange={(e) => setNewEmployee((p) => ({ ...p, work_location: e.target.value }))} fullWidth />
            <TextField
              select
              label="Start Onboarding"
              value={newEmployee.start_onboarding ? 'yes' : 'no'}
              onChange={(e) => setNewEmployee((p) => ({ ...p, start_onboarding: e.target.value === 'yes' }))}
              fullWidth
            >
              <MenuItem value="yes">Yes — create onboarding now</MenuItem>
              <MenuItem value="no">No — create employee only</MenuItem>
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={saving}>Cancel</Button>
          <Button variant="contained" onClick={createEmployee} disabled={saving}>{saving ? 'Saving…' : 'Add Employee'}</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default HRPage;

