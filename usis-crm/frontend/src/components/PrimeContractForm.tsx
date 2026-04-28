import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  LinearProgress,
  MenuItem,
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
  Tooltip,
  Typography,
} from '@mui/material';
import {
  Add,
  AutoFixHigh,
  DeleteOutline,
  FileUploadOutlined,
  InfoOutlined,
  SaveOutlined,
  SendOutlined,
} from '@mui/icons-material';

interface JobCostCode {
  id: number;
  code: string;
  title: string;
  level: number;
  created_at: string;
}

interface ProjectSummary {
  id: number;
  projectNumber: string;
  projectName: string;
  clientName: string;
  dueDate: string;
  location: string;
  locationCity: string;
  locationState: string;
  locationZip?: string;
  trade: string;
  marketSector: string;
  propertyOwner: string;
}

interface PrimeContractFormProps {
  project: ProjectSummary;
  jobCostCodes: JobCostCode[];
}

type ContractStatus =
  | 'Draft'
  | 'Pending Submission'
  | 'Pending'
  | 'Not Approved'
  | 'Approved'
  | 'Approved and Closed';

type ContractType =
  | 'Fixed Lump Sum'
  | 'Cost Plus without GMP'
  | 'Cost Plus with GMP'
  | 'Unit Price';

interface AddressFields {
  street: string;
  city: string;
  state: string;
  zip: string;
}

interface BudgetResource {
  id: string;
  type: 'Materials' | 'Labor' | 'Equipment' | 'Subcontract' | 'Other';
  amount: number;
}

interface CostBudgetRow {
  id: string;
  costCode: string;
  description: string;
  costBudget: number;
  laborHoursBudget: number;
  equipmentHoursBudget: number;
}

interface ScheduleRow {
  id: string;
  itemNumber: string;
  description: string;
  quantity: number;
  uom: string;
  unitPrice: number;
  costCode: string;
  taxCode: string;
  location: string;
}

interface ChangeRow {
  id: string;
  type: 'CPR' | 'CO';
  reference: string;
  title: string;
  status: 'Draft' | 'Pending' | 'Approved';
  amount: number;
}

interface CustomFieldValue {
  key: string;
  label: string;
  type: 'text' | 'date' | 'dropdown';
  options?: string[];
  value: string;
}

interface AttachmentItem {
  id: string;
  name: string;
  size: number;
  type: string;
}

interface PrimeContractState {
  contractNumber: string;
  manualNumberOverride: boolean;
  numberDigits: 3 | 5 | 6;
  includeProjectPrefix: boolean;
  clientCustomer: string;
  contractDate: string;
  issueDate: string;
  status: ContractStatus;
  statusDate: string;
  contractType: ContractType;
  subject: string;
  ownerPoReference: string;
  scopeOfWork: string;
  estimatedStartDate: string;
  estimatedFinishDate: string;
  useDifferentContractAddress: boolean;
  contractAddress: AddressFields;
  primeRetainagePercent: number;
  subRetainagePercent: number;
  originalContractAmountInput: number;
  gmpAmount: number;
  budgetResources: BudgetResource[];
  costBudgetRows: CostBudgetRow[];
  scheduleRows: ScheduleRow[];
  invoiceTotal: number;
  paymentsReceived: number;
  retainageReleased: number;
  distributionList: string;
  internalNotes: string;
  changeRows: ChangeRow[];
  customFields: CustomFieldValue[];
  attachments: AttachmentItem[];
}

const STATUS_OPTIONS: ContractStatus[] = [
  'Draft',
  'Pending Submission',
  'Pending',
  'Not Approved',
  'Approved',
  'Approved and Closed',
];

const CONTRACT_TYPES: ContractType[] = [
  'Fixed Lump Sum',
  'Cost Plus without GMP',
  'Cost Plus with GMP',
  'Unit Price',
];

const UOM_OPTIONS = ['LS', 'EA', 'SF', 'LF', 'CY', 'HR', 'DAY', 'GAL', 'TON'];
const TAX_CODE_OPTIONS = ['Taxable', 'Non-Taxable', 'Owner Supplied'];
const LOCATION_OPTIONS = ['Base Scope', 'North Wing', 'South Wing', 'Level 1', 'Roof', 'Site'];

const todayIso = () => new Date().toISOString().split('T')[0];

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Number.isFinite(value) ? value : 0);

const formatCompactCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    notation: Math.abs(value) >= 1000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? value : 0);

const createId = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

const buildContractNumber = (
  project: ProjectSummary,
  digits: 3 | 5 | 6,
  includeProjectPrefix: boolean
) => {
  const numericSeed = String(project.id).padStart(digits, '0').slice(-digits);
  const prefix = includeProjectPrefix && project.projectNumber ? `${project.projectNumber}-` : '';
  return `${prefix}PC-${numericSeed}`;
};

const createInitialState = (project: ProjectSummary, jobCostCodes: JobCostCode[]): PrimeContractState => {
  const primaryCode = jobCostCodes[0];
  const secondaryCode = jobCostCodes[1] ?? jobCostCodes[0];

  return {
    contractNumber: buildContractNumber(project, 5, true),
    manualNumberOverride: false,
    numberDigits: 5,
    includeProjectPrefix: true,
    clientCustomer: project.clientName || project.propertyOwner || '',
    contractDate: todayIso(),
    issueDate: todayIso(),
    status: 'Draft',
    statusDate: todayIso(),
    contractType: 'Fixed Lump Sum',
    subject: `${project.projectName} Prime Contract`,
    ownerPoReference: '',
    scopeOfWork: `Provide complete ${project.trade.toLowerCase()} scope for ${project.projectName}, including labor, materials, supervision, temporary facilities, closeout, exclusions, and clarifications aligned with the bid and contract documents.`,
    estimatedStartDate: todayIso(),
    estimatedFinishDate: project.dueDate ? project.dueDate.split('T')[0] : todayIso(),
    useDifferentContractAddress: false,
    contractAddress: {
      street: project.location || '',
      city: project.locationCity || '',
      state: project.locationState || '',
      zip: project.locationZip || '',
    },
    primeRetainagePercent: 10,
    subRetainagePercent: 10,
    originalContractAmountInput: 0,
    gmpAmount: 0,
    budgetResources: [
      { id: createId('resource'), type: 'Materials', amount: 125000 },
      { id: createId('resource'), type: 'Labor', amount: 87500 },
      { id: createId('resource'), type: 'Equipment', amount: 22000 },
      { id: createId('resource'), type: 'Subcontract', amount: 45000 },
      { id: createId('resource'), type: 'Other', amount: 12000 },
    ],
    costBudgetRows: [
      {
        id: createId('budget'),
        costCode: primaryCode?.code || '',
        description: primaryCode?.title || `${project.trade} Base Scope`,
        costBudget: 125000,
        laborHoursBudget: 540,
        equipmentHoursBudget: 80,
      },
      {
        id: createId('budget'),
        costCode: secondaryCode?.code || '',
        description: secondaryCode?.title || 'General Conditions',
        costBudget: 64000,
        laborHoursBudget: 180,
        equipmentHoursBudget: 36,
      },
    ],
    scheduleRows: [
      {
        id: createId('sov'),
        itemNumber: '1',
        description: `${project.trade} mobilization and setup`,
        quantity: 1,
        uom: 'LS',
        unitPrice: 25000,
        costCode: primaryCode?.code || '',
        taxCode: 'Taxable',
        location: 'Base Scope',
      },
      {
        id: createId('sov'),
        itemNumber: '2',
        description: `${project.trade} installation and closeout`,
        quantity: 1,
        uom: 'LS',
        unitPrice: 187500,
        costCode: secondaryCode?.code || primaryCode?.code || '',
        taxCode: 'Taxable',
        location: 'Base Scope',
      },
    ],
    invoiceTotal: 62500,
    paymentsReceived: 43000,
    retainageReleased: 0,
    distributionList: 'project.manager@usis.com; estimator@usis.com; accounting@usis.com',
    internalNotes: 'Pre-fill from estimate when final pricing is approved. Link each contract item to a project job cost code before approval.',
    changeRows: [
      {
        id: createId('change'),
        type: 'CPR',
        reference: 'CPR-001',
        title: 'Owner requested alternates review',
        status: 'Pending',
        amount: 15000,
      },
      {
        id: createId('change'),
        type: 'CO',
        reference: 'CO-001',
        title: 'Additional field coordination scope',
        status: 'Approved',
        amount: 8500,
      },
    ],
    customFields: [
      {
        key: 'funding-source',
        label: 'Funding Source',
        type: 'dropdown',
        options: ['Internal Capital', 'Bond', 'Federal', 'Private'],
        value: project.marketSector === 'Government' ? 'Federal' : 'Private',
      },
      {
        key: 'owner-representative',
        label: 'Owner Representative',
        type: 'text',
        value: project.propertyOwner || project.clientName,
      },
      {
        key: 'execution-deadline',
        label: 'Execution Deadline',
        type: 'date',
        value: todayIso(),
      },
    ],
    attachments: [],
  };
};

const PrimeContractForm: React.FC<PrimeContractFormProps> = ({ project, jobCostCodes }) => {
  const storageKey = `prime-contract-${project.id}`;
  const [activeTab, setActiveTab] = useState(0);
  const [alertMessage, setAlertMessage] = useState<{ severity: 'success' | 'warning' | 'error'; text: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<PrimeContractState>(() => createInitialState(project, jobCostCodes));

  useEffect(() => {
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as PrimeContractState;
        setForm(parsed);
        return;
      } catch {
        localStorage.removeItem(storageKey);
      }
    }
    setForm(createInitialState(project, jobCostCodes));
  }, [storageKey, project, jobCostCodes]);

  useEffect(() => {
    if (!form.manualNumberOverride) {
      setForm((prev) => ({
        ...prev,
        contractNumber: buildContractNumber(project, prev.numberDigits, prev.includeProjectPrefix),
      }));
    }
  }, [form.manualNumberOverride, form.numberDigits, form.includeProjectPrefix, project]);

  const companyOptions = useMemo(
    () =>
      Array.from(
        new Set([
          project.clientName,
          project.propertyOwner,
          `${project.clientName} - Main Office`,
          `${project.clientName} - Capital Projects`,
          project.projectName,
        ].filter(Boolean))
      ),
    [project]
  );

  const costCodeOptions = useMemo(
    () =>
      jobCostCodes.map((code) => ({
        label: `${code.code} — ${code.title}`,
        value: code.code,
        title: code.title,
      })),
    [jobCostCodes]
  );

  const scheduleSubtotal = form.scheduleRows.reduce((sum, row) => sum + row.quantity * row.unitPrice, 0);
  const totalBudget = form.budgetResources.reduce((sum, row) => sum + row.amount, 0);
  const approvedChangeOrdersTotal = form.changeRows
    .filter((row) => row.type === 'CO' && row.status === 'Approved')
    .reduce((sum, row) => sum + row.amount, 0);

  const originalContractAmount = useMemo(() => {
    switch (form.contractType) {
      case 'Cost Plus with GMP':
        return form.gmpAmount || form.originalContractAmountInput || totalBudget;
      case 'Cost Plus without GMP':
        return form.originalContractAmountInput || totalBudget;
      case 'Unit Price':
      case 'Fixed Lump Sum':
      default:
        return scheduleSubtotal || form.originalContractAmountInput;
    }
  }, [form.contractType, form.gmpAmount, form.originalContractAmountInput, scheduleSubtotal, totalBudget]);

  const revisedContractAmount = originalContractAmount + approvedChangeOrdersTotal;
  const invoicePercent = revisedContractAmount > 0 ? (form.invoiceTotal / revisedContractAmount) * 100 : 0;
  const remainingBalance = revisedContractAmount - form.invoiceTotal;
  const paymentPercent = revisedContractAmount > 0 ? (form.paymentsReceived / revisedContractAmount) * 100 : 0;
  const totalRetainageHeld = (form.invoiceTotal * form.primeRetainagePercent) / 100;
  const currentRetainage = Math.max(totalRetainageHeld - form.retainageReleased, 0);
  const percentComplete = revisedContractAmount > 0 ? Math.min((form.invoiceTotal / revisedContractAmount) * 100, 100) : 0;
  const typeLocked = form.status === 'Approved' || form.status === 'Approved and Closed';
  const scheduleVisible = form.contractType === 'Fixed Lump Sum' || form.contractType === 'Unit Price' || form.contractType === 'Cost Plus with GMP';

  const updateForm = <K extends keyof PrimeContractState>(key: K, value: PrimeContractState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const persistForm = (nextState: PrimeContractState, message: string, severity: 'success' | 'warning' | 'error' = 'success') => {
    localStorage.setItem(storageKey, JSON.stringify(nextState));
    setForm(nextState);
    setAlertMessage({ severity, text: message });
  };

  const validateForm = (mode: 'draft' | 'submit' | 'approve') => {
    const nextErrors: Record<string, string> = {};

    if (!form.clientCustomer) nextErrors.clientCustomer = 'Client / Customer is required.';
    if (!form.contractType) nextErrors.contractType = 'Contract type is required.';
    if (!form.subject.trim()) nextErrors.subject = 'Subject is required.';
    if (!form.scopeOfWork.trim()) nextErrors.scopeOfWork = 'Scope of work is required.';

    if (form.estimatedStartDate && form.estimatedFinishDate && form.estimatedFinishDate < form.estimatedStartDate) {
      nextErrors.estimatedFinishDate = 'Estimated finish date must be after the start date.';
    }

    if ((mode === 'submit' || mode === 'approve') && scheduleVisible && form.scheduleRows.length === 0) {
      nextErrors.scheduleRows = 'Add at least one schedule of values item before submitting.';
    }

    if ((mode === 'submit' || mode === 'approve') && form.scheduleRows.some((row) => !row.costCode)) {
      nextErrors.scheduleRows = 'Link each contract item to a job cost code before submitting.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSave = (targetStatus: ContractStatus, mode: 'draft' | 'submit' | 'approve') => {
    if (!validateForm(mode)) {
      setAlertMessage({ severity: 'error', text: 'Please resolve the highlighted validation items before continuing.' });
      return;
    }

    const nextState = {
      ...form,
      status: targetStatus,
      statusDate: todayIso(),
    };

    persistForm(
      nextState,
      mode === 'draft'
        ? 'Prime contract draft saved.'
        : mode === 'approve'
          ? 'Prime contract approved. Major edits are now restricted.'
          : 'Prime contract submitted for approval.'
    );
  };

  const handleContractTypeChange = (value: ContractType) => {
    if (typeLocked) {
      setAlertMessage({ severity: 'warning', text: 'Contract type is locked once the contract is approved.' });
      return;
    }

    if (form.scheduleRows.length > 0 && value !== form.contractType) {
      const confirmed = window.confirm(
        'Changing contract type after items are added may affect pricing, SOV behavior, and downstream billing. Continue?'
      );

      if (!confirmed) return;
    }

    updateForm('contractType', value);
  };

  const updateScheduleRow = (id: string, field: keyof ScheduleRow, value: string | number) => {
    updateForm(
      'scheduleRows',
      form.scheduleRows.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const updateBudgetResource = (id: string, amount: number) => {
    updateForm(
      'budgetResources',
      form.budgetResources.map((row) => (row.id === id ? { ...row, amount } : row))
    );
  };

  const updateCostBudgetRow = (id: string, field: keyof CostBudgetRow, value: string | number) => {
    updateForm(
      'costBudgetRows',
      form.costBudgetRows.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const updateChangeRow = (id: string, field: keyof ChangeRow, value: string | number) => {
    updateForm(
      'changeRows',
      form.changeRows.map((row) => (row.id === id ? { ...row, [field]: value } : row))
    );
  };

  const addScheduleRow = () => {
    updateForm('scheduleRows', [
      ...form.scheduleRows,
      {
        id: createId('sov'),
        itemNumber: String(form.scheduleRows.length + 1),
        description: '',
        quantity: 1,
        uom: 'LS',
        unitPrice: 0,
        costCode: '',
        taxCode: 'Taxable',
        location: 'Base Scope',
      },
    ]);
  };

  const addBudgetRow = () => {
    updateForm('costBudgetRows', [
      ...form.costBudgetRows,
      {
        id: createId('budget'),
        costCode: '',
        description: '',
        costBudget: 0,
        laborHoursBudget: 0,
        equipmentHoursBudget: 0,
      },
    ]);
  };

  const addChangeRow = () => {
    updateForm('changeRows', [
      ...form.changeRows,
      {
        id: createId('change'),
        type: 'CO',
        reference: `CO-${String(form.changeRows.length + 1).padStart(3, '0')}`,
        title: '',
        status: 'Draft',
        amount: 0,
      },
    ]);
  };

  const importFromEstimate = () => {
    const imported = jobCostCodes.slice(0, 4).map((code, index) => ({
      id: createId('sov'),
      itemNumber: String(index + 1),
      description: `${code.title} allowance imported from estimate`,
      quantity: form.contractType === 'Unit Price' ? 100 : 1,
      uom: form.contractType === 'Unit Price' ? 'EA' : 'LS',
      unitPrice: form.contractType === 'Unit Price' ? 125 : 32500 + index * 9500,
      costCode: code.code,
      taxCode: 'Taxable',
      location: 'Base Scope',
    }));

    updateForm('scheduleRows', imported);
    setAlertMessage({ severity: 'success', text: 'Schedule of values imported from estimate template.' });
  };

  const importFromTakeoff = () => {
    const imported = [
      {
        id: createId('sov'),
        itemNumber: '1',
        description: 'Takeoff-driven material package',
        quantity: form.contractType === 'Unit Price' ? 180 : 1,
        uom: form.contractType === 'Unit Price' ? 'SF' : 'LS',
        unitPrice: form.contractType === 'Unit Price' ? 48 : 54000,
        costCode: jobCostCodes[0]?.code || '',
        taxCode: 'Taxable',
        location: 'Level 1',
      },
      {
        id: createId('sov'),
        itemNumber: '2',
        description: 'Field labor and startup from takeoff',
        quantity: form.contractType === 'Unit Price' ? 220 : 1,
        uom: form.contractType === 'Unit Price' ? 'HR' : 'LS',
        unitPrice: form.contractType === 'Unit Price' ? 96 : 82000,
        costCode: jobCostCodes[1]?.code || jobCostCodes[0]?.code || '',
        taxCode: 'Non-Taxable',
        location: 'Roof',
      },
    ];

    updateForm('scheduleRows', imported);
    setAlertMessage({ severity: 'success', text: 'SOV pre-filled from takeoff quantities.' });
  };

  const handleAttachmentUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []).map((file) => ({
      id: createId('file'),
      name: file.name,
      size: file.size,
      type: file.type,
    }));

    updateForm('attachments', [...form.attachments, ...files]);
    if (event.target) event.target.value = '';
  };

  return (
    <Box sx={{ p: { xs: 2, md: 3 } }}>
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: '1fr', xl: 'minmax(0, 1.7fr) 360px' },
          gap: 3,
          alignItems: 'start',
        }}
      >
        <Box>
          <Card sx={{ mb: 3, borderRadius: 3, border: '1px solid #E6E2D7' }}>
            <CardContent sx={{ p: { xs: 2.5, md: 3 } }}>
              <Stack
                direction={{ xs: 'column', md: 'row' }}
                justifyContent="space-between"
                alignItems={{ xs: 'flex-start', md: 'center' }}
                spacing={2}
                sx={{ mb: 2.5 }}
              >
                <Box>
                  <Typography variant="overline" sx={{ color: 'primary.main', letterSpacing: 1.1 }}>
                    Contract Management
                  </Typography>
                  <Typography variant="h5" sx={{ color: 'text.primary', fontWeight: 700, mb: 0.5 }}>
                    Prime Contract
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Create and manage the main client / owner contract with Sage-style financial controls, schedule of values, and approval workflow.
                  </Typography>
                </Box>

                <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.25} sx={{ width: { xs: '100%', md: 'auto' } }}>
                  <Button
                    variant="outlined"
                    startIcon={<SaveOutlined />}
                    onClick={() => handleSave('Draft', 'draft')}
                    sx={{ bordercolor: 'primary.main', color: 'primary.main' }}
                  >
                    Save as Draft
                  </Button>
                  <Button
                    variant="contained"
                    startIcon={<SendOutlined />}
                    onClick={() => handleSave('Pending Submission', 'submit')}
                    sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: '#9F7410' } }}
                  >
                    Submit / Approve
                  </Button>
                </Stack>
              </Stack>

              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
                <Chip label={form.status} sx={{ backgroundColor: '#F3E8CF', color: '#5D4307', fontWeight: 600 }} />
                <Chip label={form.contractType} variant="outlined" />
                <Chip label={`Project ${project.projectNumber}`} variant="outlined" />
                <Chip label={project.trade || 'Trade TBD'} variant="outlined" />
              </Stack>

              {alertMessage && <Alert severity={alertMessage.severity} sx={{ mb: 2 }}>{alertMessage.text}</Alert>}

              {typeLocked && (
                <Alert severity="info" sx={{ mb: 2 }}>
                  This contract is approved. Contract type and other major structural edits should remain locked to preserve downstream billing integrity.
                </Alert>
              )}

              <Alert severity="warning" icon={<InfoOutlined />} sx={{ borderRadius: 2 }}>
                Use the contract admin workflow to import cost codes, estimate values, and takeoff quantities before final approval. Real-time totals update as you edit the contract.
              </Alert>
            </CardContent>
          </Card>

          <Card sx={{ borderRadius: 3, overflow: 'hidden' }}>
            <Box sx={{ borderBottom: '1px solid #ECE7DA', px: 2 }}>
              <Tabs
                value={activeTab}
                onChange={(_, value) => setActiveTab(value)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{
                  '& .MuiTab-root': {
                    minHeight: 60,
                    textTransform: 'none',
                    fontWeight: 600,
                  },
                  '& .MuiTabs-indicator': {
                    backgroundColor: 'primary.main',
                  },
                }}
              >
                <Tab label="General Information" />
                <Tab label="Financials & Schedule of Values" />
                <Tab label="Budget Breakdown" />
                <Tab label="Retainage & Terms" />
                <Tab label="Attachments & Notes" />
              </Tabs>
            </Box>

            <Box sx={{ p: { xs: 2, md: 3 } }}>
              {activeTab === 0 && (
                <Stack spacing={3}>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                    <TextField
                      label="Prime Contract Number"
                      value={form.contractNumber}
                      onChange={(event) => updateForm('contractNumber', event.target.value)}
                      disabled={!form.manualNumberOverride}
                      fullWidth
                      helperText="Auto-generated with manual override support."
                    />
                    <TextField label="Project" value={`${project.projectNumber} — ${project.projectName}`} fullWidth InputProps={{ readOnly: true }} />
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.4fr .8fr .8fr' }, gap: 2 }}>
                    <Autocomplete
                      freeSolo
                      options={companyOptions}
                      value={form.clientCustomer}
                      onInputChange={(_, value) => updateForm('clientCustomer', value)}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          label="Client / Customer"
                          required
                          error={Boolean(errors.clientCustomer)}
                          helperText={errors.clientCustomer || 'Search the project directory or type a new client contact record.'}
                        />
                      )}
                    />
                    <TextField
                      label="Contract Date"
                      type="date"
                      value={form.contractDate}
                      onChange={(event) => updateForm('contractDate', event.target.value)}
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                    <TextField
                      label="Issue Date"
                      type="date"
                      value={form.issueDate}
                      onChange={(event) => updateForm('issueDate', event.target.value)}
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr 1fr' }, gap: 2 }}>
                    <TextField
                      select
                      label="Status"
                      value={form.status}
                      onChange={(event) => {
                        const nextStatus = event.target.value as ContractStatus;
                        setForm((prev) => ({ ...prev, status: nextStatus, statusDate: todayIso() }));
                      }}
                      fullWidth
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <MenuItem key={status} value={status}>
                          {status}
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      label="Status Date"
                      type="date"
                      value={form.statusDate}
                      onChange={(event) => updateForm('statusDate', event.target.value)}
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                    <TextField
                      select
                      label="Contract Type"
                      required
                      value={form.contractType}
                      onChange={(event) => handleContractTypeChange(event.target.value as ContractType)}
                      error={Boolean(errors.contractType)}
                      helperText={errors.contractType || 'Changing type after items are added will prompt a warning.'}
                      fullWidth
                    >
                      {CONTRACT_TYPES.map((type) => (
                        <MenuItem key={type} value={type}>
                          {type}
                        </MenuItem>
                      ))}
                    </TextField>
                  </Box>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                    <TextField
                      label="Subject"
                      value={form.subject}
                      onChange={(event) => updateForm('subject', event.target.value)}
                      required
                      error={Boolean(errors.subject)}
                      helperText={errors.subject || 'Use a clear title that appears on client-facing contract records.'}
                      fullWidth
                    />
                    <TextField
                      label="Owner PO Reference"
                      value={form.ownerPoReference}
                      onChange={(event) => updateForm('ownerPoReference', event.target.value)}
                      fullWidth
                    />
                  </Box>

                  <TextField
                    label="Scope of Work"
                    value={form.scopeOfWork}
                    onChange={(event) => updateForm('scopeOfWork', event.target.value)}
                    required
                    multiline
                    minRows={6}
                    error={Boolean(errors.scopeOfWork)}
                    helperText={errors.scopeOfWork || 'Capture inclusions, exclusions, assumptions, and clarifications. Rich text can be added later.'}
                    fullWidth
                  />

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
                    <TextField
                      label="Estimated Start Date"
                      type="date"
                      value={form.estimatedStartDate}
                      onChange={(event) => updateForm('estimatedStartDate', event.target.value)}
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                    <TextField
                      label="Estimated Finish Date"
                      type="date"
                      value={form.estimatedFinishDate}
                      onChange={(event) => updateForm('estimatedFinishDate', event.target.value)}
                      error={Boolean(errors.estimatedFinishDate)}
                      helperText={errors.estimatedFinishDate}
                      InputLabelProps={{ shrink: true }}
                      fullWidth
                    />
                  </Box>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
                        <Box>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Numbering & Address Controls
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Configure prime contract numbering, project prefix behavior, and contract-specific address details.
                          </Typography>
                        </Box>
                        <Tooltip title="Numbering can use 3, 5, or 6 digits and optional project prefixes.">
                          <InfoOutlined color="action" />
                        </Tooltip>
                      </Stack>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2, mb: 2 }}>
                        <TextField
                          select
                          label="Number Digits"
                          value={form.numberDigits}
                          onChange={(event) => updateForm('numberDigits', Number(event.target.value) as 3 | 5 | 6)}
                        >
                          {[3, 5, 6].map((digits) => (
                            <MenuItem key={digits} value={digits}>
                              {digits} digits
                            </MenuItem>
                          ))}
                        </TextField>
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={form.includeProjectPrefix}
                              onChange={(event) => updateForm('includeProjectPrefix', event.target.checked)}
                            />
                          }
                          label="Include project prefix"
                        />
                        <FormControlLabel
                          control={
                            <Checkbox
                              checked={form.manualNumberOverride}
                              onChange={(event) => updateForm('manualNumberOverride', event.target.checked)}
                            />
                          }
                          label="Manual number override"
                        />
                      </Box>

                      <FormControlLabel
                        control={
                          <Checkbox
                            checked={form.useDifferentContractAddress}
                            onChange={(event) => updateForm('useDifferentContractAddress', event.target.checked)}
                          />
                        }
                        label="Prime contract address differs from project address"
                        sx={{ mb: 1.5 }}
                      />

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2fr 1fr 1fr 1fr' }, gap: 2 }}>
                        <TextField
                          label="Street"
                          value={form.contractAddress.street}
                          onChange={(event) => updateForm('contractAddress', { ...form.contractAddress, street: event.target.value })}
                          disabled={!form.useDifferentContractAddress}
                          fullWidth
                        />
                        <TextField
                          label="City"
                          value={form.contractAddress.city}
                          onChange={(event) => updateForm('contractAddress', { ...form.contractAddress, city: event.target.value })}
                          disabled={!form.useDifferentContractAddress}
                          fullWidth
                        />
                        <TextField
                          label="State"
                          value={form.contractAddress.state}
                          onChange={(event) => updateForm('contractAddress', { ...form.contractAddress, state: event.target.value })}
                          disabled={!form.useDifferentContractAddress}
                          fullWidth
                        />
                        <TextField
                          label="ZIP"
                          value={form.contractAddress.zip}
                          onChange={(event) => updateForm('contractAddress', { ...form.contractAddress, zip: event.target.value })}
                          disabled={!form.useDifferentContractAddress}
                          fullWidth
                        />
                      </Box>
                    </CardContent>
                  </Card>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                        Custom Fields
                      </Typography>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
                        {form.customFields.map((field) => {
                          if (field.type === 'dropdown') {
                            return (
                              <TextField
                                key={field.key}
                                select
                                label={field.label}
                                value={field.value}
                                onChange={(event) =>
                                  updateForm(
                                    'customFields',
                                    form.customFields.map((item) =>
                                      item.key === field.key ? { ...item, value: event.target.value } : item
                                    )
                                  )
                                }
                                fullWidth
                              >
                                {field.options?.map((option) => (
                                  <MenuItem key={option} value={option}>
                                    {option}
                                  </MenuItem>
                                ))}
                              </TextField>
                            );
                          }

                          return (
                            <TextField
                              key={field.key}
                              label={field.label}
                              type={field.type === 'date' ? 'date' : 'text'}
                              value={field.value}
                              onChange={(event) =>
                                updateForm(
                                  'customFields',
                                  form.customFields.map((item) =>
                                    item.key === field.key ? { ...item, value: event.target.value } : item
                                  )
                                )
                              }
                              InputLabelProps={field.type === 'date' ? { shrink: true } : undefined}
                              fullWidth
                            />
                          );
                        })}
                      </Box>
                    </CardContent>
                  </Card>
                </Stack>
              )}

              {activeTab === 1 && (
                <Stack spacing={3}>
                  <Alert severity="info" icon={<AutoFixHigh />}>
                    {form.contractType === 'Unit Price'
                      ? 'For Unit Price contracts, quantity represents the estimated total project quantity and extended amount is calculated automatically.'
                      : form.contractType === 'Cost Plus with GMP'
                        ? 'GMP controls the contract ceiling. Keep SOV and budget detail aligned for billing and forecasting.'
                        : 'Link each contract item to a project cost code for accurate billing, forecasting, and downstream job costing.'}
                  </Alert>

                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
                    {(form.contractType === 'Fixed Lump Sum' || form.contractType === 'Cost Plus with GMP') && (
                      <TextField
                        label={form.contractType === 'Cost Plus with GMP' ? 'Guaranteed Maximum Price (GMP)' : 'Original Contract Amount'}
                        type="number"
                        value={form.contractType === 'Cost Plus with GMP' ? form.gmpAmount : form.originalContractAmountInput}
                        onChange={(event) =>
                          form.contractType === 'Cost Plus with GMP'
                            ? updateForm('gmpAmount', Number(event.target.value))
                            : updateForm('originalContractAmountInput', Number(event.target.value))
                        }
                        InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
                        fullWidth
                      />
                    )}
                    {form.contractType === 'Cost Plus without GMP' && (
                      <TextField
                        label="Original Contract Amount"
                        type="number"
                        value={form.originalContractAmountInput}
                        onChange={(event) => updateForm('originalContractAmountInput', Number(event.target.value))}
                        helperText="Optional starting contract value for cost plus without GMP."
                        InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
                        fullWidth
                      />
                    )}
                    <TextField
                      label="Schedule Subtotal"
                      value={formatCurrency(scheduleSubtotal)}
                      fullWidth
                      InputProps={{ readOnly: true }}
                    />
                    <TextField
                      label="Calculated Original Amount"
                      value={formatCurrency(originalContractAmount)}
                      fullWidth
                      InputProps={{ readOnly: true }}
                    />
                  </Box>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5} sx={{ mb: 2 }}>
                        <Box>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Schedule of Values / Contract Items
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Prominent, editable contract item table modeled for billing and cost code alignment.
                          </Typography>
                        </Box>
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                          <Button variant="outlined" onClick={importFromEstimate}>Import from Estimate</Button>
                          <Button variant="outlined" onClick={importFromTakeoff}>Import from Takeoff</Button>
                          <Button variant="contained" startIcon={<Add />} onClick={addScheduleRow} sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: '#9F7410' } }}>
                            Add Row
                          </Button>
                        </Stack>
                      </Stack>

                      {errors.scheduleRows && <Alert severity="error" sx={{ mb: 2 }}>{errors.scheduleRows}</Alert>}

                      <TableContainer sx={{ border: '1px solid #ECE7DA', borderRadius: 2 }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow sx={{ backgroundColor: '#FAF7F0' }}>
                              <TableCell>Item #</TableCell>
                              <TableCell>Description</TableCell>
                              <TableCell>Qty</TableCell>
                              <TableCell>UOM</TableCell>
                              <TableCell>Unit Price</TableCell>
                              <TableCell>Extended Amount</TableCell>
                              <TableCell>Cost Code</TableCell>
                              <TableCell>Tax Code</TableCell>
                              <TableCell>Location</TableCell>
                              <TableCell align="right">Actions</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {form.scheduleRows.map((row) => {
                              const extendedAmount = row.quantity * row.unitPrice;
                              return (
                                <TableRow key={row.id} hover>
                                  <TableCell sx={{ minWidth: 90 }}>
                                    <TextField size="small" value={row.itemNumber} onChange={(event) => updateScheduleRow(row.id, 'itemNumber', event.target.value)} fullWidth />
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 240 }}>
                                    <TextField size="small" value={row.description} onChange={(event) => updateScheduleRow(row.id, 'description', event.target.value)} fullWidth />
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 90 }}>
                                    <TextField size="small" type="number" value={row.quantity} onChange={(event) => updateScheduleRow(row.id, 'quantity', Number(event.target.value))} fullWidth />
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 100 }}>
                                    <TextField select size="small" value={row.uom} onChange={(event) => updateScheduleRow(row.id, 'uom', event.target.value)} fullWidth>
                                      {UOM_OPTIONS.map((option) => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                      ))}
                                    </TextField>
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 130 }}>
                                    <TextField
                                      size="small"
                                      type="number"
                                      value={row.unitPrice}
                                      onChange={(event) => updateScheduleRow(row.id, 'unitPrice', Number(event.target.value))}
                                      InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
                                      fullWidth
                                    />
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 130, fontWeight: 700 }}>{formatCurrency(extendedAmount)}</TableCell>
                                  <TableCell sx={{ minWidth: 180 }}>
                                    <TextField select size="small" value={row.costCode} onChange={(event) => updateScheduleRow(row.id, 'costCode', event.target.value)} fullWidth>
                                      {costCodeOptions.map((option) => (
                                        <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
                                      ))}
                                    </TextField>
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 150 }}>
                                    <TextField select size="small" value={row.taxCode} onChange={(event) => updateScheduleRow(row.id, 'taxCode', event.target.value)} fullWidth>
                                      {TAX_CODE_OPTIONS.map((option) => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                      ))}
                                    </TextField>
                                  </TableCell>
                                  <TableCell sx={{ minWidth: 140 }}>
                                    <TextField select size="small" value={row.location} onChange={(event) => updateScheduleRow(row.id, 'location', event.target.value)} fullWidth>
                                      {LOCATION_OPTIONS.map((option) => (
                                        <MenuItem key={option} value={option}>{option}</MenuItem>
                                      ))}
                                    </TextField>
                                  </TableCell>
                                  <TableCell align="right">
                                    <IconButton color="error" onClick={() => updateForm('scheduleRows', form.scheduleRows.filter((item) => item.id !== row.id))}>
                                      <DeleteOutline />
                                    </IconButton>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </TableContainer>

                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5} sx={{ mt: 2 }}>
                        <Typography variant="body2" color="text.secondary">
                          {form.contractType === 'Unit Price'
                            ? 'Unit Price contracts use estimated project quantities for planning and billing.'
                            : 'Inline editing keeps the schedule of values highly visible for project managers and estimators.'}
                        </Typography>
                        <Typography variant="h6" sx={{ fontWeight: 700 }}>
                          Subtotal: {formatCurrency(scheduleSubtotal)}
                        </Typography>
                      </Stack>
                    </CardContent>
                  </Card>
                </Stack>
              )}

              {activeTab === 2 && (
                <Stack spacing={3}>
                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                        Budget Breakdown by Resource Type
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Use this section to align contract value to internal cost budgets and resource planning.
                      </Typography>
                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(5, minmax(0, 1fr))' }, gap: 2 }}>
                        {form.budgetResources.map((resource) => (
                          <TextField
                            key={resource.id}
                            label={resource.type}
                            type="number"
                            value={resource.amount}
                            onChange={(event) => updateBudgetResource(resource.id, Number(event.target.value))}
                            InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }}
                            fullWidth
                          />
                        ))}
                      </Box>
                      <Typography variant="subtitle1" sx={{ mt: 2, fontWeight: 700 }}>
                        Total Internal Budget: {formatCurrency(totalBudget)}
                      </Typography>
                    </CardContent>
                  </Card>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
                        <Box>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Cost Code Budget Matrix
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Track cost budget, labor hours budget, and equipment hours budget by job cost code.
                          </Typography>
                        </Box>
                        <Button variant="outlined" startIcon={<Add />} onClick={addBudgetRow}>Add Budget Row</Button>
                      </Stack>

                      <TableContainer sx={{ border: '1px solid #ECE7DA', borderRadius: 2 }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow sx={{ backgroundColor: '#FAF7F0' }}>
                              <TableCell>Cost Code</TableCell>
                              <TableCell>Description</TableCell>
                              <TableCell>Cost Budget</TableCell>
                              <TableCell>Labor Hours Budget</TableCell>
                              <TableCell>Equipment Hours Budget</TableCell>
                              <TableCell align="right">Actions</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {form.costBudgetRows.map((row) => (
                              <TableRow key={row.id} hover>
                                <TableCell sx={{ minWidth: 180 }}>
                                  <TextField select size="small" value={row.costCode} onChange={(event) => updateCostBudgetRow(row.id, 'costCode', event.target.value)} fullWidth>
                                    {costCodeOptions.map((option) => (
                                      <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>
                                    ))}
                                  </TextField>
                                </TableCell>
                                <TableCell sx={{ minWidth: 220 }}>
                                  <TextField size="small" value={row.description} onChange={(event) => updateCostBudgetRow(row.id, 'description', event.target.value)} fullWidth />
                                </TableCell>
                                <TableCell sx={{ minWidth: 150 }}>
                                  <TextField size="small" type="number" value={row.costBudget} onChange={(event) => updateCostBudgetRow(row.id, 'costBudget', Number(event.target.value))} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} fullWidth />
                                </TableCell>
                                <TableCell sx={{ minWidth: 160 }}>
                                  <TextField size="small" type="number" value={row.laborHoursBudget} onChange={(event) => updateCostBudgetRow(row.id, 'laborHoursBudget', Number(event.target.value))} fullWidth />
                                </TableCell>
                                <TableCell sx={{ minWidth: 180 }}>
                                  <TextField size="small" type="number" value={row.equipmentHoursBudget} onChange={(event) => updateCostBudgetRow(row.id, 'equipmentHoursBudget', Number(event.target.value))} fullWidth />
                                </TableCell>
                                <TableCell align="right">
                                  <IconButton color="error" onClick={() => updateForm('costBudgetRows', form.costBudgetRows.filter((item) => item.id !== row.id))}>
                                    <DeleteOutline />
                                  </IconButton>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </CardContent>
                  </Card>
                </Stack>
              )}

              {activeTab === 3 && (
                <Stack spacing={3}>
                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
                        <Box>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Retainage / Holdback Settings
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Configure retainage on work completed and stored materials. Values feed the live summary automatically.
                          </Typography>
                        </Box>
                        <Tooltip title="Prime retainage typically applies to completed work and stored materials; sub retainage supports subcontract alignment.">
                          <InfoOutlined color="action" />
                        </Tooltip>
                      </Stack>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(4, minmax(0, 1fr))' }, gap: 2 }}>
                        <TextField label="Prime Retainage %" type="number" value={form.primeRetainagePercent} onChange={(event) => updateForm('primeRetainagePercent', Number(event.target.value))} InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }} fullWidth />
                        <TextField label="Sub Retainage %" type="number" value={form.subRetainagePercent} onChange={(event) => updateForm('subRetainagePercent', Number(event.target.value))} InputProps={{ endAdornment: <InputAdornment position="end">%</InputAdornment> }} fullWidth />
                        <TextField label="Invoice Total" type="number" value={form.invoiceTotal} onChange={(event) => updateForm('invoiceTotal', Number(event.target.value))} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} fullWidth />
                        <TextField label="Payments Received" type="number" value={form.paymentsReceived} onChange={(event) => updateForm('paymentsReceived', Number(event.target.value))} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} fullWidth />
                      </Box>

                      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, minmax(0, 1fr))' }, gap: 2, mt: 2 }}>
                        <TextField label="Retainage Released" type="number" value={form.retainageReleased} onChange={(event) => updateForm('retainageReleased', Number(event.target.value))} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} fullWidth />
                        <TextField label="Calculated Retainage Held" value={formatCurrency(totalRetainageHeld)} InputProps={{ readOnly: true }} fullWidth />
                        <TextField label="Current Retainage" value={formatCurrency(currentRetainage)} InputProps={{ readOnly: true }} fullWidth />
                      </Box>
                    </CardContent>
                  </Card>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2} sx={{ mb: 2 }}>
                        <Box>
                          <Typography variant="h6" sx={{ fontWeight: 700 }}>
                            Change Management
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            Track CPRs and change orders connected to the prime contract. Approved COs roll into the revised contract amount automatically.
                          </Typography>
                        </Box>
                        <Button variant="outlined" startIcon={<Add />} onClick={addChangeRow}>Add CPR / CO</Button>
                      </Stack>

                      <TableContainer sx={{ border: '1px solid #ECE7DA', borderRadius: 2 }}>
                        <Table size="small">
                          <TableHead>
                            <TableRow sx={{ backgroundColor: '#FAF7F0' }}>
                              <TableCell>Type</TableCell>
                              <TableCell>Reference</TableCell>
                              <TableCell>Title</TableCell>
                              <TableCell>Status</TableCell>
                              <TableCell>Amount</TableCell>
                              <TableCell align="right">Actions</TableCell>
                            </TableRow>
                          </TableHead>
                          <TableBody>
                            {form.changeRows.map((row) => (
                              <TableRow key={row.id} hover>
                                <TableCell sx={{ minWidth: 110 }}>
                                  <TextField select size="small" value={row.type} onChange={(event) => updateChangeRow(row.id, 'type', event.target.value)} fullWidth>
                                    <MenuItem value="CPR">CPR</MenuItem>
                                    <MenuItem value="CO">CO</MenuItem>
                                  </TextField>
                                </TableCell>
                                <TableCell sx={{ minWidth: 130 }}>
                                  <TextField size="small" value={row.reference} onChange={(event) => updateChangeRow(row.id, 'reference', event.target.value)} fullWidth />
                                </TableCell>
                                <TableCell sx={{ minWidth: 220 }}>
                                  <TextField size="small" value={row.title} onChange={(event) => updateChangeRow(row.id, 'title', event.target.value)} fullWidth />
                                </TableCell>
                                <TableCell sx={{ minWidth: 140 }}>
                                  <TextField select size="small" value={row.status} onChange={(event) => updateChangeRow(row.id, 'status', event.target.value)} fullWidth>
                                    <MenuItem value="Draft">Draft</MenuItem>
                                    <MenuItem value="Pending">Pending</MenuItem>
                                    <MenuItem value="Approved">Approved</MenuItem>
                                  </TextField>
                                </TableCell>
                                <TableCell sx={{ minWidth: 140 }}>
                                  <TextField size="small" type="number" value={row.amount} onChange={(event) => updateChangeRow(row.id, 'amount', Number(event.target.value))} InputProps={{ startAdornment: <InputAdornment position="start">$</InputAdornment> }} fullWidth />
                                </TableCell>
                                <TableCell align="right">
                                  <IconButton color="error" onClick={() => updateForm('changeRows', form.changeRows.filter((item) => item.id !== row.id))}>
                                    <DeleteOutline />
                                  </IconButton>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </TableContainer>
                    </CardContent>
                  </Card>
                </Stack>
              )}

              {activeTab === 4 && (
                <Stack spacing={3}>
                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                        Attachments
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                        Upload contract documents, signed agreements, backup, and owner correspondence.
                      </Typography>

                      <Button component="label" variant="outlined" startIcon={<FileUploadOutlined />} sx={{ mb: 2 }}>
                        Upload Files
                        <input hidden multiple type="file" onChange={handleAttachmentUpload} />
                      </Button>

                      <Stack spacing={1}>
                        {form.attachments.length === 0 && (
                          <Typography variant="body2" color="text.secondary">
                            No attachments uploaded yet.
                          </Typography>
                        )}
                        {form.attachments.map((file) => (
                          <Box
                            key={file.id}
                            sx={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              p: 1.5,
                              borderRadius: 2,
                              backgroundColor: '#FAF7F0',
                            }}
                          >
                            <Box>
                              <Typography variant="body2" sx={{ fontWeight: 600 }}>{file.name}</Typography>
                              <Typography variant="caption" color="text.secondary">
                                {(file.size / 1024).toFixed(1)} KB
                              </Typography>
                            </Box>
                            <IconButton color="error" onClick={() => updateForm('attachments', form.attachments.filter((item) => item.id !== file.id))}>
                              <DeleteOutline />
                            </IconButton>
                          </Box>
                        ))}
                      </Stack>
                    </CardContent>
                  </Card>

                  <Card variant="outlined" sx={{ borderRadius: 2.5 }}>
                    <CardContent>
                      <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>
                        Distribution / Notes
                      </Typography>
                      <Box sx={{ display: 'grid', gridTemplateColumns: '1fr', gap: 2 }}>
                        <TextField
                          label="Notification List"
                          value={form.distributionList}
                          onChange={(event) => updateForm('distributionList', event.target.value)}
                          helperText="Separate emails with semicolons."
                          fullWidth
                        />
                        <TextField
                          label="Internal Notes"
                          value={form.internalNotes}
                          onChange={(event) => updateForm('internalNotes', event.target.value)}
                          multiline
                          minRows={5}
                          fullWidth
                        />
                      </Box>
                    </CardContent>
                  </Card>
                </Stack>
              )}
            </Box>
          </Card>
        </Box>

        <Box>
          <Card sx={{ borderRadius: 3, position: { xl: 'sticky' }, top: { xl: 24 } }}>
            <CardContent>
              <Typography variant="h6" sx={{ fontWeight: 700, mb: 0.5 }}>
                Summary & Calculated Fields
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Live contract summary for billing, retainage, and profitability visibility.
              </Typography>

              <Stack spacing={2}>
                {[
                  ['Original Contract Amount', formatCurrency(originalContractAmount)],
                  ['Approved Change Orders Total', formatCurrency(approvedChangeOrdersTotal)],
                  ['Revised Contract Amount', formatCurrency(revisedContractAmount)],
                  ['Invoice Total', `${formatCurrency(form.invoiceTotal)} • ${invoicePercent.toFixed(1)}%`],
                  ['Remaining Balance', formatCurrency(remainingBalance)],
                  ['Payment Status', `${formatCurrency(form.paymentsReceived)} • ${paymentPercent.toFixed(1)}% paid`],
                  ['Retainage Summary', `${formatCurrency(currentRetainage)} current`],
                ].map(([label, value]) => (
                  <Box key={label} sx={{ display: 'flex', justifyContent: 'space-between', gap: 2 }}>
                    <Typography variant="body2" color="text.secondary">{label}</Typography>
                    <Typography variant="body2" sx={{ fontWeight: 700, textAlign: 'right' }}>{value}</Typography>
                  </Box>
                ))}
              </Stack>

              <Divider sx={{ my: 2 }} />

              <Box sx={{ mb: 2 }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 0.75 }}>
                  <Typography variant="body2" color="text.secondary">% Complete</Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>{percentComplete.toFixed(1)}%</Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={Math.max(0, Math.min(percentComplete, 100))}
                  sx={{ height: 10, borderRadius: 999, backgroundColor: '#F2EFE7', '& .MuiLinearProgress-bar': { backgroundColor: 'primary.main' } }}
                />
              </Box>

              <Box sx={{ p: 2, borderRadius: 2.5, backgroundColor: '#FAF7F0', mb: 2 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                  Best Practices
                </Typography>
                <Stack spacing={0.75}>
                  <Typography variant="body2" color="text.secondary">• Strongly encourage job cost code linking for every contract item.</Typography>
                  <Typography variant="body2" color="text.secondary">• Import budgets from estimate / takeoff before final approval.</Typography>
                  <Typography variant="body2" color="text.secondary">• Restrict contract type changes after approval and after SOV structure is established.</Typography>
                  <Typography variant="body2" color="text.secondary">• Keep Sage / Procore-ready identifiers and distribution notes in sync.</Typography>
                </Stack>
              </Box>

              <Box sx={{ p: 2, borderRadius: 2.5, border: '1px dashed #D9C9A1' }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.75 }}>
                  Integration Readiness
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Contract numbers, client data, cost code links, and SOV structure are prepared for future Sage and Procore prime contract sync workflows.
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Box>
      </Box>
    </Box>
  );
};

export default PrimeContractForm;

