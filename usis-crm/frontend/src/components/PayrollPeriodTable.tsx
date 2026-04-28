/**
 * PayrollPeriodTable
 * Editable weekly certified payroll entry grid with:
 *  - multi-classification employee support
 *  - daily ST/OT entry
 *  - prevailing-wage validation
 *  - automatic payroll math (gross / fringes / deductions / net)
 *  - employee add/edit dialog
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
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
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import EditIcon from '@mui/icons-material/Edit';
import SaveIcon from '@mui/icons-material/Save';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import { PayrollPeriod } from '../pages/CertifiedPayrollPage';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface EmployeeClassification {
  code: string;
  skill_level?: 'apprentice' | 'journeyman';
  rate: number;
  fringe_rate?: number;
}

export interface PayrollEmployee {
  id: number;
  project_id: number;
  name: string;
  ssn_last4: string | null;
  address?: string | null;
  union_affiliation: string | null;
  classifications: EmployeeClassification[];
  is_active: boolean;
  created_at: string;
}

export interface PayrollRate {
  id: number;
  project_id: number | null;
  classification: string;
  skill_level?: 'apprentice' | 'journeyman' | null;
  straight_rate: number;
  ot_rate: number | null;
  fringe_rate: number;
  effective_date: string | null;
  notes: string | null;
}

export interface PayrollEntryRecord {
  id?: number;
  payroll_period_id?: number;
  employee_id: number;
  employee_name?: string;
  ssn_last4?: string | null;
  classification: string;
  skill_level?: 'apprentice' | 'journeyman';
  hours: Record<string, number>;
  hourly_rate: number;
  fringe_rate: number;
  deductions: number;
  gross_pay?: number;
  fringe_amount?: number;
  net_pay?: number;
  straight_hours?: number;
  ot_hours?: number;
  notes?: string;
  withholding_exemptions?: number;
}

interface Props {
  projectId: number;
  period: PayrollPeriod;
  onEntrySaved?: () => void;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const SKILL_LEVELS = ['apprentice', 'journeyman'] as const;

type SkillLevel = typeof SKILL_LEVELS[number];

type DayKey = typeof DAYS[number];

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token')}`,
  'Content-Type': 'application/json',
});

const money = (n?: number | null) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const hrs = (n?: number | null) => Number(n || 0).toFixed(1);

const normalizeSkillLevel = (value?: string | null): SkillLevel =>
  value === 'apprentice' ? 'apprentice' : 'journeyman';

const skillLevelLabel = (level?: string | null): string =>
  normalizeSkillLevel(level) === 'apprentice' ? 'Apprentice' : 'Journeyman';

const classValue = (code: string, level?: string | null) => `${code}|||${normalizeSkillLevel(level)}`;

const parseClassValue = (value: string): { code: string; skill_level: SkillLevel } => {
  const [code, level] = String(value || '').split('|||');
  return {
    code: code || '',
    skill_level: normalizeSkillLevel(level),
  };
};

function calculateEntry(entry: PayrollEntryRecord) {
  let straight = 0;
  let ot = 0;
  for (const d of DAYS) {
    straight += Number(entry.hours[`${d}_st`] || 0);
    ot += Number(entry.hours[`${d}_ot`] || 0);
  }
  const otRate = entry.hourly_rate * 1.5;
  const gross = straight * entry.hourly_rate + ot * otRate;
  const fringe = (straight + ot) * Number(entry.fringe_rate || 0);
  const deductions = Number(entry.deductions || 0);
  return {
    straight_hours: Number(straight.toFixed(2)),
    ot_hours: Number(ot.toFixed(2)),
    ot_rate: Number(otRate.toFixed(2)),
    gross_pay: Number(gross.toFixed(2)),
    fringe_amount: Number(fringe.toFixed(2)),
    net_pay: Number((gross - deductions).toFixed(2)),
  };
}

const emptyHours = () =>
  DAYS.reduce((acc, d) => {
    acc[`${d}_st`] = 0;
    acc[`${d}_ot`] = 0;
    return acc;
  }, {} as Record<string, number>);

// ─── Employee Manage Dialog ───────────────────────────────────────────────────

interface EmployeeDialogProps {
  open: boolean;
  employee: PayrollEmployee | null;
  projectId: number;
  onClose: () => void;
  onSaved: () => void;
}

const EmployeeManageDialog: React.FC<EmployeeDialogProps> = ({ open, employee, projectId, onClose, onSaved }) => {
  const [name, setName] = useState('');
  const [ssnLast4, setSsnLast4] = useState('');
  const [address, setAddress] = useState('');
  const [unionAffiliation, setUnionAffiliation] = useState('');
  const [classifications, setClassifications] = useState<EmployeeClassification[]>([{ code: '', rate: 0, fringe_rate: 0 }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (employee) {
      setName(employee.name || '');
      setSsnLast4(employee.ssn_last4 || '');
      setAddress(employee.address || '');
      setUnionAffiliation(employee.union_affiliation || '');
      setClassifications(
        employee.classifications?.length
          ? employee.classifications.map((c) => ({ ...c, skill_level: normalizeSkillLevel(c.skill_level) }))
          : [{ code: '', skill_level: 'journeyman', rate: 0, fringe_rate: 0 }]
      );
    } else {
      setName('');
      setSsnLast4('');
      setAddress('');
      setUnionAffiliation('');
      setClassifications([{ code: '', skill_level: 'journeyman', rate: 0, fringe_rate: 0 }]);
    }
    setError(null);
  }, [employee, open]);

  const updateClass = (idx: number, field: keyof EmployeeClassification, value: string) => {
    setClassifications((prev) => prev.map((c, i) => (i === idx ? {
      ...c,
      [field]: field === 'code' || field === 'skill_level' ? value : Number(value || 0),
    } : c)));
  };

  const addClass = () => setClassifications((prev) => [...prev, { code: '', skill_level: 'journeyman', rate: 0, fringe_rate: 0 }]);
  const removeClass = (idx: number) => setClassifications((prev) => prev.filter((_, i) => i !== idx));

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    const payload = {
      name,
      ssn_last4: ssnLast4,
      address,
      union_affiliation: unionAffiliation,
      classifications: classifications.filter((c) => c.code.trim()),
    };

    try {
      const url = employee ? `/api/payroll/employees/${employee.id}` : `/api/payroll/projects/${projectId}/employees`;
      const method = employee ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Unable to save employee');
      onSaved();
      onClose();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontWeight: 700 }}>
        {employee ? 'Edit Employee' : 'Add Employee'}
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} mt={1}>
          {error && <Alert severity="error">{error}</Alert>}
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField label="Employee Name" value={name} onChange={(e) => setName(e.target.value)} fullWidth required />
            <TextField label="SSN Last 4" value={ssnLast4} onChange={(e) => setSsnLast4(e.target.value.slice(0, 4))} fullWidth />
          </Stack>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField label="Address" value={address} onChange={(e) => setAddress(e.target.value)} fullWidth />
            <TextField label="Union Affiliation" value={unionAffiliation} onChange={(e) => setUnionAffiliation(e.target.value)} fullWidth />
          </Stack>

          <Divider />
          <Stack direction="row" alignItems="center" justifyContent="space-between">
            <Typography variant="subtitle2" fontWeight={700}>Classifications & Rates</Typography>
            <Button size="small" startIcon={<AddIcon />} onClick={addClass}>Add Classification</Button>
          </Stack>

          {classifications.map((cls, idx) => (
            <Paper key={idx} variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
                <TextField
                  label="Classification"
                  value={cls.code}
                  onChange={(e) => updateClass(idx, 'code', e.target.value)}
                  fullWidth
                />
                <TextField
                  select
                  label="Level"
                  value={normalizeSkillLevel(cls.skill_level)}
                  onChange={(e) => updateClass(idx, 'skill_level', e.target.value)}
                  fullWidth
                >
                  <MenuItem value="journeyman">Journeyman</MenuItem>
                  <MenuItem value="apprentice">Apprentice</MenuItem>
                </TextField>
                <TextField
                  label="Base Rate"
                  type="number"
                  value={cls.rate}
                  onChange={(e) => updateClass(idx, 'rate', e.target.value)}
                  fullWidth
                  inputProps={{ min: 0, step: 0.01 }}
                />
                <TextField
                  label="Fringe Rate"
                  type="number"
                  value={cls.fringe_rate || 0}
                  onChange={(e) => updateClass(idx, 'fringe_rate', e.target.value)}
                  fullWidth
                  inputProps={{ min: 0, step: 0.01 }}
                />
                <Button color="error" onClick={() => removeClass(idx)} disabled={classifications.length === 1}>
                  Remove
                </Button>
              </Stack>
            </Paper>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={saving || !name.trim()}
          sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' } }}
        >
          {saving ? 'Saving…' : 'Save Employee'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// ─── Component ────────────────────────────────────────────────────────────────

const PayrollPeriodTable: React.FC<Props> = ({ projectId, period, onEntrySaved }) => {
  const [employees, setEmployees] = useState<PayrollEmployee[]>([]);
  const [rates, setRates] = useState<PayrollRate[]>([]);
  const [entries, setEntries] = useState<PayrollEntryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [employeeDialogOpen, setEmployeeDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<PayrollEmployee | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [empRes, rateRes, entryRes] = await Promise.all([
        fetch(`/api/payroll/projects/${projectId}/employees`, { headers: authHeaders() }),
        fetch(`/api/payroll/prevailing-rates?projectId=${projectId}`, { headers: authHeaders() }),
        fetch(`/api/payroll/periods/${period.id}/entries`, { headers: authHeaders() }),
      ]);
      const [empJson, rateJson, entryJson] = await Promise.all([empRes.json(), rateRes.json(), entryRes.json()]);

      const empList: PayrollEmployee[] = empJson.employees || [];
      const entryList: PayrollEntryRecord[] = entryJson.entries || [];
      setEmployees(empList);
      setRates(rateJson.rates || []);

      const byEmp = new Map<number, PayrollEntryRecord>(
        entryList.map((e) => [
          e.employee_id,
          { ...e, skill_level: normalizeSkillLevel(e.skill_level) },
        ])
      );

      const hydrated: PayrollEntryRecord[] = empList.map((emp) => {
        const existing = byEmp.get(emp.id);
        const defaultClass = emp.classifications?.[0];
        return existing
          ? {
              ...existing,
              hours: existing.hours || emptyHours(),
              skill_level: normalizeSkillLevel(existing.skill_level || defaultClass?.skill_level),
              hourly_rate: Number(existing.hourly_rate || defaultClass?.rate || 0),
              fringe_rate: Number(existing.fringe_rate || defaultClass?.fringe_rate || 0),
              deductions: Number(existing.deductions || 0),
              employee_name: emp.name,
              ssn_last4: emp.ssn_last4,
            }
          : {
              employee_id: emp.id,
              employee_name: emp.name,
              ssn_last4: emp.ssn_last4,
              classification: defaultClass?.code || '',
              skill_level: normalizeSkillLevel(defaultClass?.skill_level),
              hours: emptyHours(),
              hourly_rate: Number(defaultClass?.rate || 0),
              fringe_rate: Number(defaultClass?.fringe_rate || 0),
              deductions: 0,
              notes: '',
              withholding_exemptions: 0,
            };
      });

      setEntries(hydrated);
    } catch (e: any) {
      setError(e.message || 'Unable to load payroll data');
    } finally {
      setLoading(false);
    }
  }, [period.id, projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const prevailingLookup = useMemo(() => {
    const m = new Map<string, PayrollRate>();
    rates.forEach((r) => {
      const key = classValue(r.classification, r.skill_level);
      if (!m.has(key)) m.set(key, r);
    });
    return m;
  }, [rates]);

  const updateEntry = (empId: number, patch: Partial<PayrollEntryRecord>) => {
    setEntries((prev) =>
      prev.map((e) => {
        if (e.employee_id !== empId) return e;
        const next = { ...e, ...patch };
        if (patch.hours) next.hours = { ...e.hours, ...patch.hours };
        const calc = calculateEntry(next);
        return { ...next, ...calc };
      }),
    );
  };

  const handleClassificationChange = (entry: PayrollEntryRecord, value: string) => {
    const parsed = parseClassValue(value);
    const emp = employees.find((e) => e.id === entry.employee_id);
    const cls = emp?.classifications?.find(
      (c) => c.code === parsed.code && normalizeSkillLevel(c.skill_level) === parsed.skill_level
    );
    updateEntry(entry.employee_id, {
      classification: parsed.code,
      skill_level: parsed.skill_level,
      hourly_rate: Number(cls?.rate || entry.hourly_rate || 0),
      fringe_rate: Number(cls?.fringe_rate || 0),
    });
  };

  const saveAll = async () => {
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload = {
        entries: entries.map((e) => ({
          employee_id: e.employee_id,
          classification: e.classification,
          skill_level: normalizeSkillLevel(e.skill_level),
          hours: e.hours,
          hourly_rate: Number(e.hourly_rate || 0),
          fringe_rate: Number(e.fringe_rate || 0),
          deductions: Number(e.deductions || 0),
          notes: e.notes || '',
          withholding_exemptions: Number(e.withholding_exemptions || 0),
        })),
      };
      const res = await fetch(`/api/payroll/periods/${period.id}/entries`, {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Save failed');
      setSuccess('Payroll entries saved successfully.');
      load();
      onEntrySaved?.();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const totals = useMemo(() => {
    return entries.reduce(
      (acc, e) => {
        const c = calculateEntry(e);
        acc.hours += c.straight_hours + c.ot_hours;
        acc.straight += c.straight_hours;
        acc.ot += c.ot_hours;
        acc.gross += c.gross_pay;
        acc.fringe += c.fringe_amount;
        acc.deductions += Number(e.deductions || 0);
        acc.net += c.net_pay;
        return acc;
      },
      { hours: 0, straight: 0, ot: 0, gross: 0, fringe: 0, deductions: 0, net: 0 },
    );
  }, [entries]);

  if (loading) {
    return <Typography color="text.secondary">Loading payroll entries…</Typography>;
  }

  return (
    <Box>
      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} mb={2}>
        <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #E2E8F0', flex: 1 }}>
          <Stack direction="row" alignItems="center" justifyContent="space-between" mb={1.5}>
            <Typography variant="subtitle1" fontWeight={700}>Weekly Payroll Entries</Typography>
            <Stack direction="row" spacing={1}>
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={() => { setEditingEmployee(null); setEmployeeDialogOpen(true); }}
              >
                Add Employee
              </Button>
              <Button
                variant="contained"
                startIcon={<SaveIcon />}
                onClick={saveAll}
                disabled={saving}
                sx={{ bgcolor: '#2563EB', '&:hover': { bgcolor: '#1D4ED8' } }}
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            </Stack>
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Enter straight-time and overtime hours by day. Prevailing wage mismatches are flagged automatically.
          </Typography>
        </Paper>

        <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #E2E8F0', width: { xs: '100%', lg: 380 } }}>
          <Typography variant="subtitle2" fontWeight={700} mb={1.2}>Period Totals</Typography>
          <Stack spacing={0.7}>
            <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary">Total Hours</Typography><Typography fontWeight={600}>{hrs(totals.hours)}</Typography></Stack>
            <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary">Straight / OT</Typography><Typography fontWeight={600}>{hrs(totals.straight)} / {hrs(totals.ot)}</Typography></Stack>
            <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary">Gross Pay</Typography><Typography fontWeight={600}>{money(totals.gross)}</Typography></Stack>
            <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary">Fringes</Typography><Typography fontWeight={600}>{money(totals.fringe)}</Typography></Stack>
            <Stack direction="row" justifyContent="space-between"><Typography color="text.secondary">Deductions</Typography><Typography fontWeight={600}>{money(totals.deductions)}</Typography></Stack>
            <Divider sx={{ my: 0.5 }} />
            <Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>Net Pay</Typography><Typography fontWeight={700} color="#166534">{money(totals.net)}</Typography></Stack>
          </Stack>
        </Paper>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
      {success && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>{success}</Alert>}

      <Paper elevation={0} sx={{ borderRadius: 2, border: '1px solid #E2E8F0', overflow: 'hidden', bgcolor: '#fff' }}>
        <TableContainer sx={{ maxHeight: '72vh' }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ minWidth: 180, fontWeight: 700, bgcolor: '#F8FAFC' }}>Employee</TableCell>
                <TableCell sx={{ minWidth: 80, fontWeight: 700, bgcolor: '#F8FAFC' }}>SSN</TableCell>
                <TableCell sx={{ minWidth: 170, fontWeight: 700, bgcolor: '#F8FAFC' }}>Classification</TableCell>
                {DAYS.map((d) => (
                  <React.Fragment key={d}>
                    <TableCell align="center" sx={{ minWidth: 72, fontWeight: 700, bgcolor: '#F8FAFC' }}>{d.toUpperCase()} ST</TableCell>
                    <TableCell align="center" sx={{ minWidth: 72, fontWeight: 700, bgcolor: '#F8FAFC' }}>{d.toUpperCase()} OT</TableCell>
                  </React.Fragment>
                ))}
                <TableCell align="right" sx={{ minWidth: 70, fontWeight: 700, bgcolor: '#F8FAFC' }}>Total</TableCell>
                <TableCell align="right" sx={{ minWidth: 70, fontWeight: 700, bgcolor: '#F8FAFC' }}>ST/OT</TableCell>
                <TableCell align="right" sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Rate</TableCell>
                <TableCell align="right" sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Gross</TableCell>
                <TableCell align="right" sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Fringes</TableCell>
                <TableCell align="right" sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Deductions</TableCell>
                <TableCell align="right" sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Net</TableCell>
                <TableCell sx={{ minWidth: 160, fontWeight: 700, bgcolor: '#F8FAFC' }}>Compliance</TableCell>
                <TableCell sx={{ minWidth: 90, fontWeight: 700, bgcolor: '#F8FAFC' }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {entries.map((entry) => {
                const calc = calculateEntry(entry);
                const prevailing =
                  prevailingLookup.get(classValue(entry.classification, entry.skill_level)) ||
                  prevailingLookup.get(classValue(entry.classification, 'journeyman'));
                const belowRequired = prevailing ? Number(entry.hourly_rate || 0) < Number(prevailing.straight_rate || 0) : false;
                const totalHours = calc.straight_hours + calc.ot_hours;
                const employee = employees.find((e) => e.id === entry.employee_id);
                const classOptions = employee?.classifications || [];

                return (
                  <TableRow key={entry.employee_id} hover sx={{ '&:nth-of-type(even)': { bgcolor: '#FAFBFC' } }}>
                    <TableCell>
                      <Stack spacing={0.2}>
                        <Typography variant="body2" fontWeight={600}>{entry.employee_name}</Typography>
                        {employee?.union_affiliation && (
                          <Typography variant="caption" color="text.secondary">{employee.union_affiliation}</Typography>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>***{entry.ssn_last4 || '—'}</TableCell>
                    <TableCell>
                      <TextField
                        select
                        size="small"
                        value={classValue(entry.classification || '', entry.skill_level)}
                        onChange={(e) => handleClassificationChange(entry, e.target.value)}
                        fullWidth
                      >
                        {classOptions.length === 0 && <MenuItem value="">No classifications</MenuItem>}
                        {classOptions.map((c, idx) => (
                          <MenuItem key={`${c.code}-${normalizeSkillLevel(c.skill_level)}-${idx}`} value={classValue(c.code, c.skill_level)}>
                            {c.code} ({skillLevelLabel(c.skill_level)})
                          </MenuItem>
                        ))}
                      </TextField>
                    </TableCell>

                    {DAYS.flatMap((day) => (['st', 'ot'] as const).map((kind) => (
                      <TableCell key={`${entry.employee_id}-${day}-${kind}`} align="center">
                        <TextField
                          size="small"
                          type="number"
                          value={entry.hours[`${day}_${kind}`] ?? 0}
                          onChange={(e) => updateEntry(entry.employee_id, { hours: { [`${day}_${kind}`]: Number(e.target.value || 0) } })}
                          inputProps={{ min: 0, step: 0.5, style: { textAlign: 'center', padding: '8px 6px' } }}
                          sx={{ width: 68 }}
                        />
                      </TableCell>
                    )))}

                    <TableCell align="right" sx={{ fontWeight: 600 }}>{hrs(totalHours)}</TableCell>
                    <TableCell align="right">{hrs(calc.straight_hours)} / {hrs(calc.ot_hours)}</TableCell>
                    <TableCell align="right">
                      <Stack spacing={0.6} alignItems="flex-end">
                        <TextField
                          size="small"
                          type="number"
                          value={entry.hourly_rate}
                          onChange={(e) => updateEntry(entry.employee_id, { hourly_rate: Number(e.target.value || 0) })}
                          inputProps={{ min: 0, step: 0.01, style: { textAlign: 'right', padding: '8px 6px' } }}
                          sx={{ width: 90 }}
                        />
                        {prevailing && <Typography variant="caption" color="text.secondary">Req. {money(prevailing.straight_rate)}</Typography>}
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 600 }}>{money(calc.gross_pay)}</TableCell>
                    <TableCell align="right">
                      <Stack spacing={0.6} alignItems="flex-end">
                        <TextField
                          size="small"
                          type="number"
                          value={entry.fringe_rate}
                          onChange={(e) => updateEntry(entry.employee_id, { fringe_rate: Number(e.target.value || 0) })}
                          inputProps={{ min: 0, step: 0.01, style: { textAlign: 'right', padding: '8px 6px' } }}
                          sx={{ width: 90 }}
                        />
                        <Typography variant="caption" color="text.secondary">{money(calc.fringe_amount)}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <TextField
                        size="small"
                        type="number"
                        value={entry.deductions}
                        onChange={(e) => updateEntry(entry.employee_id, { deductions: Number(e.target.value || 0) })}
                        inputProps={{ min: 0, step: 0.01, style: { textAlign: 'right', padding: '8px 6px' } }}
                        sx={{ width: 90 }}
                      />
                    </TableCell>
                    <TableCell align="right" sx={{ fontWeight: 700, color: '#166534' }}>{money(calc.net_pay)}</TableCell>
                    <TableCell>
                      {belowRequired ? (
                        <Tooltip title={`Hourly rate is below the prevailing requirement of ${money(prevailing?.straight_rate)} for ${entry.classification} (${skillLevelLabel(entry.skill_level)}).`}>
                          <Chip
                            size="small"
                            icon={<WarningAmberIcon sx={{ fontSize: 14 }} /> as any}
                            label="Below Prevailing"
                            sx={{ bgcolor: '#FEF2F2', color: '#B91C1C', fontWeight: 600, '& .MuiChip-icon': { color: '#B91C1C' } }}
                          />
                        </Tooltip>
                      ) : (
                        <Chip
                          size="small"
                          icon={<CheckCircleIcon sx={{ fontSize: 14 }} /> as any}
                          label="Compliant"
                          sx={{ bgcolor: '#DCFCE7', color: '#166534', fontWeight: 600, '& .MuiChip-icon': { color: '#166534' } }}
                        />
                      )}
                    </TableCell>
                    <TableCell>
                      <Button
                        size="small"
                        startIcon={<EditIcon />}
                        onClick={() => {
                          setEditingEmployee(employee || null);
                          setEmployeeDialogOpen(true);
                        }}
                      >
                        Employee
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}

              {entries.length === 0 && (
                <TableRow>
                  <TableCell colSpan={25} align="center" sx={{ py: 6, color: '#94A3B8' }}>
                    No employees on this project yet. Add employees to start weekly certified payroll entry.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <EmployeeManageDialog
        open={employeeDialogOpen}
        employee={editingEmployee}
        projectId={projectId}
        onClose={() => setEmployeeDialogOpen(false)}
        onSaved={load}
      />
    </Box>
  );
};

export default PayrollPeriodTable;
