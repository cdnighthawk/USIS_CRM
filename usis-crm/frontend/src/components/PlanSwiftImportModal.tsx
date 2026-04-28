import React, { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Step,
  StepLabel,
  Stepper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import * as XLSX from 'xlsx';
import api from '../services/api';

interface ParsedRow {
  [key: string]: any;
}

interface PlanSwiftImportModalProps {
  open: boolean;
  estimateId: number | null;
  onClose: () => void;
  onImported: (payload: { warnings?: string[]; importedRows?: number }) => Promise<void> | void;
}

const steps = ['Upload Takeoff', 'Review & Import'];

const mappingCandidates: Record<string, string[]> = {
  item_number: ['item_number', '#', 'line', 'line_no', 'line number'],
  description: ['description', 'desc', 'item_name', 'name'],
  resource_type: ['resource_type', 'type', 'category'],
  planswift_type: ['type'],
  planswift_name: ['name'],
  quantity: ['qty', 'quantity', 'takeoff_qty'],
  hours: ['hours', 'labor_hours', 'hrs'],
  uom: ['uom', 'unit', 'units', 'unit_of_measure'],
  unit_cost: ['unit_cost', 'cost', 'unit price', 'price'],
  markup_percent: ['markup', 'markup_percent', 'markup %'],
  cost_code: ['cost_code', 'cost code', 'code'],
  division: ['division'],
  planswift_location: ['location'],
  drawing_label: ['drawing label', 'drawing_label'],
  source_item: ['item'],
  product_number: ['item', 'product #', 'product_number', 'product no', 'part number', 'name'],
  labor_classification: ['labor_classification', 'classification', 'union_class'],
  notes: ['notes', 'note', 'comments'],
};

const resourceTypeFromValue = (value: any): string => {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return 'material';
  if (raw === 'count') return 'material';
  if (raw.startsWith('lab') || raw === 'l') return 'labor';
  if (raw.startsWith('mat') || raw === 'm') return 'material';
  if (raw.startsWith('eq') || raw === 'e') return 'equipment';
  if (raw.startsWith('sub') || raw === 's') return 'subcontractor';
  return 'other';
};

const normalizeHeader = (h: string) => h.toLowerCase().trim().replace(/[_\-]+/g, ' ');

const PlanSwiftImportModal: React.FC<PlanSwiftImportModalProps> = ({ open, estimateId, onClose, onImported }) => {
  const [step, setStep] = useState(0);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [headers, setHeaders] = useState<string[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [mapping, setMapping] = useState<Record<string, string>>({
    item_number: '',
    description: '',
    resource_type: '',
    planswift_type: '',
    planswift_name: '',
    quantity: '',
    hours: '',
    uom: '',
    unit_cost: '',
    markup_percent: '',
    cost_code: '',
    division: '',
    planswift_location: '',
    drawing_label: '',
    source_item: '',
    product_number: '',
    labor_classification: '',
    notes: '',
  });

  const [options, setOptions] = useState({
    pricing_mode: 'internal',
    sum_duplicates: true,
    replace_existing: false,
    install_location: '',
    install_year: new Date().getFullYear(),
    revision_notes: 'PlanSwift import',
    imported_by: 'planswift-ui',
  });

  const resetState = () => {
    setStep(0);
    setRows([]);
    setHeaders([]);
    setFileName('');
    setError(null);
    setLoading(false);
    setMapping({
      item_number: '',
      description: '',
      resource_type: '',
      planswift_type: '',
      planswift_name: '',
      quantity: '',
      hours: '',
      uom: '',
      unit_cost: '',
      markup_percent: '',
      cost_code: '',
      division: '',
      planswift_location: '',
      drawing_label: '',
      source_item: '',
      product_number: '',
      labor_classification: '',
      notes: '',
    });
    setOptions({
      pricing_mode: 'internal',
      sum_duplicates: true,
      replace_existing: false,
      install_location: '',
      install_year: new Date().getFullYear(),
      revision_notes: 'PlanSwift import',
      imported_by: 'planswift-ui',
    });
  };

  const closeModal = () => {
    onClose();
    resetState();
  };

  const autoMap = (incomingHeaders: string[]) => {
    const next = { ...mapping };
    Object.keys(mappingCandidates).forEach((field) => {
      const match = incomingHeaders.find((h) => mappingCandidates[field].includes(normalizeHeader(h)));
      if (match) {
        next[field] = match;
      }
    });
    if (!next.quantity && incomingHeaders[1]) next.quantity = incomingHeaders[1];
    setMapping(next);
  };

  const onFileChange = async (file?: File) => {
    if (!file) return;
    try {
      setError(null);
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        setError('No worksheet found in file.');
        return;
      }
      const ws = wb.Sheets[firstSheet];
      const parsed = XLSX.utils.sheet_to_json<ParsedRow>(ws, { defval: '' });
      if (!parsed.length) {
        setError('No rows found in selected file.');
        return;
      }
      const detectedHeaders = Object.keys(parsed[0] || {});
      setRows(parsed);
      setHeaders(detectedHeaders);
      setFileName(file.name);
      autoMap(detectedHeaders);
      setStep(1);
    } catch (e: any) {
      setError(e?.message || 'Failed to parse file.');
    }
  };

  const mappedRows = useMemo(() => {
    return rows.map((r, idx) => {
      const get = (field: string) => (mapping[field] ? r[mapping[field]] : '');
      const takeoffType = String(get('planswift_type') || get('resource_type') || '').trim();
      const drawingLabel = String(get('drawing_label') || '').trim();
      const sourceItem = String(get('source_item') || '').trim();
      const productNumber = String(get('product_number') || sourceItem).trim();
      const jobCost = String(get('cost_code') || get('division') || '').trim();
      const description = String(get('description') || '').trim() || sourceItem || productNumber || drawingLabel || `Takeoff ${idx + 1}`;
      return {
        item_number: String(idx + 1),
        description,
        resource_type: resourceTypeFromValue(takeoffType),
        planswift_type: takeoffType,
        planswift_name: String(get('planswift_name') || '').trim(),
        quantity: Number(get('quantity') || 0),
        hours: Number(get('hours') || 0),
        uom: String(get('uom') || '').trim() || 'EA',
        unit_cost: Number(get('unit_cost') || 0),
        markup_percent: Number(get('markup_percent') || 0),
        cost_code: jobCost,
        division: String(get('division') || '').trim(),
        planswift_location: String(get('planswift_location') || '').trim(),
        drawing_label: drawingLabel,
        source_item: sourceItem,
        product_number: productNumber,
        labor_classification: String(get('labor_classification') || '').trim(),
        notes: String(get('notes') || '').trim(),
      };
    }).filter((r) => r.description || r.quantity > 0 || r.unit_cost > 0);
  }, [rows, mapping]);

  const importData = async () => {
    if (!estimateId) {
      setError('Please save/select an estimate first.');
      return;
    }
    if (!mappedRows.length) {
      setError('No mapped rows to import.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const res = await api.post(`/estimates/${estimateId}/planswift-import`, {
        rows: mappedRows,
        options,
      });
      const payload = res?.data || {};
      await onImported({
        warnings: payload?.warnings || [],
        importedRows: payload?.imported_rows || mappedRows.length,
      });
      closeModal();
    } catch (e: any) {
      setError(e?.response?.data?.error || e?.message || 'Import failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={closeModal} fullWidth maxWidth="lg">
      <DialogTitle>Import PlanSwift Takeoff</DialogTitle>
      <DialogContent dividers>
        <Stepper activeStep={step} sx={{ mb: 2 }}>
          {steps.map((label) => (
            <Step key={label}><StepLabel>{label}</StepLabel></Step>
          ))}
        </Stepper>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        {step === 0 && (
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">Upload .xlsx, .xls, or .csv exported from PlanSwift.</Typography>
            <Button variant="outlined" component="label">
              Select File
              <input hidden type="file" accept=".xlsx,.xls,.csv" onChange={(e) => onFileChange(e.target.files?.[0])} />
            </Button>
            {fileName && <Typography variant="body2">Selected: {fileName}</Typography>}
          </Stack>
        )}

        {step === 1 && (
          <Stack spacing={1.5}>
            <Alert severity="info">Columns auto-mapped from new PlanSwift format (Type / Name / Drawing Label / Qty / Units / Division / Location). Rows sharing the same Name are summed across locations. Pricing is looked up from the internal materials database.</Alert>
            <Typography variant="body2" color="text.secondary">
              Previewing {mappedRows.length} rows ({new Set(mappedRows.map((r) => r.description)).size} unique items after merging). Import creates a new estimate revision.
            </Typography>
            <Paper variant="outlined" sx={{ maxHeight: 320, overflow: 'auto' }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>#</TableCell>
                    <TableCell>Name / Description</TableCell>
                    <TableCell>Drawing Label</TableCell>
                    <TableCell align="right">Qty</TableCell>
                    <TableCell>UOM</TableCell>
                    <TableCell>Location</TableCell>
                    <TableCell>Division</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {mappedRows.slice(0, 30).map((r, idx) => (
                    <TableRow key={idx}>
                      <TableCell>{r.item_number}</TableCell>
                      <TableCell sx={{ maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.description || '-'}</TableCell>
                      <TableCell>{r.drawing_label || '-'}</TableCell>
                      <TableCell align="right">{r.quantity}</TableCell>
                      <TableCell>{r.uom || 'EA'}</TableCell>
                      <TableCell>{r.planswift_location || '-'}</TableCell>
                      <TableCell>{r.cost_code || r.division || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Paper>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={closeModal}>Cancel</Button>
        <Button onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || loading}>Back</Button>
        {step < 1 ? (
          <Button onClick={() => setStep(1)} disabled={loading || !rows.length}>Review</Button>
        ) : (
          <Button variant="contained" onClick={importData} disabled={loading || !estimateId}>
            {loading ? 'Importing...' : 'Import Now'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default PlanSwiftImportModal;
