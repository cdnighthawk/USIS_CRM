import React, { useEffect, useMemo, useRef, useState } from 'react';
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
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import ArchiveIcon from '@mui/icons-material/Archive';
import { materialsApi } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import { hasTabAccess } from '../utils/permissions';

interface MaterialRecord {
  id: number;
  item_code: string;
  item_name: string;
  description?: string;
  manufacturer?: string;
  manufacturer_part_number?: string;
  unit_of_measure: string;
  unit_cost: number;
  unit_sell_price: number;
  markup_percent: number;
  stock_quantity: number;
  reorder_point: number;
  estimated_install_time_hours: number;
  cost_code?: string;
  category?: string;
  is_active: boolean;
  notes?: string;
}

interface MaterialForm {
  item_code: string;
  item_name: string;
  description: string;
  manufacturer: string;
  manufacturer_part_number: string;
  unit_of_measure: string;
  unit_cost: string;
  unit_sell_price: string;
  markup_percent: string;
  stock_quantity: string;
  reorder_point: string;
  estimated_install_time_hours: string;
  cost_code: string;
  is_active: boolean;
  notes: string;
}

const defaultForm = (): MaterialForm => ({
  item_code: '',
  item_name: '',
  description: '',
  manufacturer: '',
  manufacturer_part_number: '',
  unit_of_measure: 'EA',
  unit_cost: '0.00',
  unit_sell_price: '0.00',
  markup_percent: '0.00',
  stock_quantity: '0.00',
  reorder_point: '0.00',
  estimated_install_time_hours: '0.00',
  cost_code: '',
  is_active: true,
  notes: '',
});

const UOM_OPTIONS = ['EA', 'LF', 'SF', 'SY', 'CY', 'TON', 'LB', 'GAL', 'SET', 'HR'];

const numberFields: Array<keyof Pick<MaterialForm, 'unit_cost' | 'unit_sell_price' | 'markup_percent' | 'stock_quantity' | 'reorder_point' | 'estimated_install_time_hours'>> = [
  'unit_cost',
  'unit_sell_price',
  'markup_percent',
  'stock_quantity',
  'reorder_point',
  'estimated_install_time_hours',
];

const toDisplayNumber = (value: number, digits = 2) => Number(value || 0).toFixed(digits);

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const MaterialsPage: React.FC = () => {
  const { user } = useAuth();
  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<MaterialRecord | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importFeedback, setImportFeedback] = useState<{ severity: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [search, setSearch] = useState('');
  const [costCodeFilter, setCostCodeFilter] = useState('all');
  const [manufacturerFilter, setManufacturerFilter] = useState('all');
  const [form, setForm] = useState<MaterialForm>(defaultForm());
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  if (!hasTabAccess(user, 'materials')) {
    return (
      <Box sx={{ p: 4 }}>
        <Alert severity="error">Access Denied</Alert>
      </Box>
    );
  }

  const loadMaterials = async () => {
    try {
      setLoading(true);
      setError(null);
      const filters: Record<string, string> = {};
      if (search.trim()) {
        filters.search = search.trim();
      }
      if (costCodeFilter !== 'all') {
        filters.cost_code = costCodeFilter;
      }
      if (manufacturerFilter !== 'all') {
        filters.manufacturer = manufacturerFilter;
      }

      const response = await materialsApi.list(Object.keys(filters).length ? filters : undefined);
      const rows = Array.isArray(response?.data)
        ? response.data
        : Array.isArray(response?.data?.data)
          ? response.data.data
          : [];
      setMaterials(rows);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load materials');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMaterials();
  }, [costCodeFilter, manufacturerFilter]);

  const filteredMaterials = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) {
      return materials;
    }
    return materials.filter((item) =>
      [
        item.item_code,
        item.item_name,
        item.description,
        item.manufacturer,
        item.manufacturer_part_number,
        item.cost_code,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  }, [materials, search]);

  const costCodeOptions = useMemo(
    () => Array.from(new Set(materials.map((item) => item.cost_code).filter(Boolean) as string[])).sort(),
    [materials]
  );

  const manufacturerOptions = useMemo(
    () => Array.from(new Set(materials.map((item) => item.manufacturer).filter(Boolean) as string[])).sort(),
    [materials]
  );

  const lowStockCount = useMemo(
    () => materials.filter((item) => Number(item.stock_quantity) < Number(item.reorder_point)).length,
    [materials]
  );

  const openCreate = () => {
    setEditingMaterial(null);
    setForm(defaultForm());
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (material: MaterialRecord) => {
    setEditingMaterial(material);
    setForm({
      item_code: material.item_code || '',
      item_name: material.item_name || '',
      description: material.description || '',
      manufacturer: material.manufacturer || '',
      manufacturer_part_number: material.manufacturer_part_number || '',
      unit_of_measure: material.unit_of_measure || 'EA',
      unit_cost: toDisplayNumber(material.unit_cost),
      unit_sell_price: toDisplayNumber(material.unit_sell_price),
      markup_percent: toDisplayNumber(material.markup_percent),
      stock_quantity: toDisplayNumber(material.stock_quantity),
      reorder_point: toDisplayNumber(material.reorder_point),
      estimated_install_time_hours: toDisplayNumber(material.estimated_install_time_hours),
      cost_code: material.cost_code || '',
      is_active: material.is_active,
      notes: material.notes || '',
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const handleChange = (field: keyof MaterialForm, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  };

  const handleImportCsv = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }

    const formData = new FormData();
    formData.append('file', file);

    try {
      setImporting(true);
      setImportFeedback(null);
      const response = await materialsApi.importCsv(formData);
      const summary = response?.summary || response?.data?.summary || {};
      const imported = Number(summary.inserted || 0) + Number(summary.updated || 0);
      const skipped = Number(summary.skipped || 0);
      const errors = Number(summary.error_count || 0);
      setImportFeedback({
        severity: 'success',
        message: `Imported ${imported} material row(s) from ${file.name}. Updated ${summary.updated || 0}, added ${summary.inserted || 0}, skipped ${skipped}${errors ? `, ${errors} error(s)` : ''}.`,
      });
      await loadMaterials();
    } catch (err: any) {
      setImportFeedback({
        severity: 'error',
        message: err?.response?.data?.message || err?.message || 'Failed to import CSV',
      });
    } finally {
      setImporting(false);
    }
  };

  const buildPayload = () => {
    const payload: Record<string, any> = {
      item_code: form.item_code.trim(),
      item_name: form.item_name.trim(),
      description: form.description.trim(),
      manufacturer: form.manufacturer.trim(),
      manufacturer_part_number: form.manufacturer_part_number.trim(),
      unit_of_measure: form.unit_of_measure.trim() || 'EA',
      cost_code: form.cost_code.trim(),
      is_active: form.is_active,
      notes: form.notes.trim(),
    };

    numberFields.forEach((field) => {
      payload[field] = Number(form[field] || 0);
    });

    return payload;
  };

  const saveMaterial = async () => {
    if (!form.item_code.trim() || !form.item_name.trim()) {
      setFormError('Item code and item name are required.');
      return;
    }

    try {
      setSaving(true);
      setFormError(null);
      const payload = buildPayload();
      if (editingMaterial) {
        await materialsApi.update(editingMaterial.id, payload);
      } else {
        await materialsApi.create(payload);
      }
      setDialogOpen(false);
      await loadMaterials();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to save material');
    } finally {
      setSaving(false);
    }
  };

  const archiveMaterial = async () => {
    if (!editingMaterial) {
      return;
    }

    try {
      setSaving(true);
      setFormError(null);
      await materialsApi.delete(editingMaterial.id);
      setDialogOpen(false);
      await loadMaterials();
    } catch (err: any) {
      setFormError(err?.response?.data?.message || err?.message || 'Failed to archive material');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Stack
        direction={{ xs: 'column', lg: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', lg: 'center' }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography variant="h4" sx={{ color: 'text.primary', fontWeight: 600 }}>
            Materials Database
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Sage-style company-level material catalog with pricing, stock, manufacturer, and estimated install time.
          </Typography>
        </Box>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <Chip
            icon={<WarningAmberIcon />}
            color={lowStockCount > 0 ? 'error' : 'default'}
            label={lowStockCount > 0 ? `${lowStockCount} low-stock items` : 'No low-stock alerts'}
            variant={lowStockCount > 0 ? 'filled' : 'outlined'}
          />
          <input
            ref={csvInputRef}
            accept=".csv"
            type="file"
            hidden
            onChange={handleImportCsv}
          />
          <Button
            variant="outlined"
            startIcon={<CloudUploadIcon />}
            onClick={() => csvInputRef.current?.click()}
            disabled={importing}
          >
            {importing ? 'Importing CSV…' : 'Import CSV'}
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={openCreate}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            Add New Material
          </Button>
        </Stack>
      </Stack>

      <Paper sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField
            label="Search by name or code"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            fullWidth
          />
          <TextField
            select
            label="Cost Code"
            value={costCodeFilter}
            onChange={(e) => setCostCodeFilter(e.target.value)}
            sx={{ minWidth: 220 }}
          >
            <MenuItem value="all">All Cost Codes</MenuItem>
            {costCodeOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {option}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            label="Manufacturer"
            value={manufacturerFilter}
            onChange={(e) => setManufacturerFilter(e.target.value)}
            sx={{ minWidth: 240 }}
          >
            <MenuItem value="all">All Manufacturers</MenuItem>
            {manufacturerOptions.map((option) => (
              <MenuItem key={option} value={option}>
                {option}
              </MenuItem>
            ))}
          </TextField>
          <Button variant="outlined" onClick={loadMaterials}>
            Refresh
          </Button>
        </Stack>
      </Paper>

      {importFeedback && (
        <Alert severity={importFeedback.severity} sx={{ mb: 2 }} onClose={() => setImportFeedback(null)}>
          {importFeedback.message}
        </Alert>
      )}

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                <TableCell><strong>Item Code</strong></TableCell>
                <TableCell><strong>Item Name</strong></TableCell>
                <TableCell><strong>Manufacturer</strong></TableCell>
                <TableCell><strong>Part #</strong></TableCell>
                <TableCell><strong>Unit</strong></TableCell>
                <TableCell align="right"><strong>Unit Cost</strong></TableCell>
                <TableCell align="right"><strong>Unit Sell</strong></TableCell>
                <TableCell align="right"><strong>Stock Qty</strong></TableCell>
                <TableCell align="right"><strong>Reorder Point</strong></TableCell>
                <TableCell align="right"><strong>Est. Install Time (hrs)</strong></TableCell>
                <TableCell><strong>Cost Code</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredMaterials.map((material) => {
                const isLowStock = Number(material.stock_quantity) < Number(material.reorder_point);
                return (
                  <TableRow
                    key={material.id}
                    hover
                    onClick={() => openEdit(material)}
                    sx={{
                      cursor: 'pointer',
                      backgroundColor: isLowStock ? 'rgba(211, 47, 47, 0.08)' : 'inherit',
                    }}
                  >
                    <TableCell>{material.item_code}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <span>{material.item_name}</span>
                        {isLowStock && <Chip size="small" color="error" label="Low Stock" />}
                      </Stack>
                    </TableCell>
                    <TableCell>{material.manufacturer || '—'}</TableCell>
                    <TableCell>{material.manufacturer_part_number || '—'}</TableCell>
                    <TableCell>{material.unit_of_measure || 'EA'}</TableCell>
                    <TableCell align="right">{formatCurrency(material.unit_cost)}</TableCell>
                    <TableCell align="right">{formatCurrency(material.unit_sell_price)}</TableCell>
                    <TableCell align="right">{toDisplayNumber(material.stock_quantity)}</TableCell>
                    <TableCell align="right">{toDisplayNumber(material.reorder_point)}</TableCell>
                    <TableCell align="right">{toDisplayNumber(material.estimated_install_time_hours)}</TableCell>
                    <TableCell>{material.cost_code || '—'}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{editingMaterial ? 'Edit Material' : 'Add New Material'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Item Code" value={form.item_code} onChange={(e) => handleChange('item_code', e.target.value)} fullWidth required />
              <TextField label="Item Name" value={form.item_name} onChange={(e) => handleChange('item_name', e.target.value)} fullWidth required />
            </Stack>

            <TextField label="Description" value={form.description} onChange={(e) => handleChange('description', e.target.value)} multiline minRows={2} fullWidth />

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Manufacturer" value={form.manufacturer} onChange={(e) => handleChange('manufacturer', e.target.value)} fullWidth />
              <TextField label="Manufacturer Part #" value={form.manufacturer_part_number} onChange={(e) => handleChange('manufacturer_part_number', e.target.value)} fullWidth />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField select label="Unit of Measure" value={form.unit_of_measure} onChange={(e) => handleChange('unit_of_measure', e.target.value)} fullWidth>
                {UOM_OPTIONS.map((option) => (
                  <MenuItem key={option} value={option}>{option}</MenuItem>
                ))}
              </TextField>
              <TextField label="Cost Code" value={form.cost_code} onChange={(e) => handleChange('cost_code', e.target.value)} fullWidth />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Unit Cost" type="number" value={form.unit_cost} onChange={(e) => handleChange('unit_cost', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
              <TextField label="Unit Sell Price" type="number" value={form.unit_sell_price} onChange={(e) => handleChange('unit_sell_price', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
              <TextField label="Markup %" type="number" value={form.markup_percent} onChange={(e) => handleChange('markup_percent', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
            </Stack>

            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField label="Stock Quantity" type="number" value={form.stock_quantity} onChange={(e) => handleChange('stock_quantity', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
              <TextField label="Reorder Point" type="number" value={form.reorder_point} onChange={(e) => handleChange('reorder_point', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
              <TextField label="Estimated Install Time (hrs)" type="number" value={form.estimated_install_time_hours} onChange={(e) => handleChange('estimated_install_time_hours', e.target.value)} fullWidth inputProps={{ step: '0.01' }} />
            </Stack>

            <TextField label="Notes" value={form.notes} onChange={(e) => handleChange('notes', e.target.value)} multiline minRows={3} fullWidth />
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          {editingMaterial && (
            <Button color="error" startIcon={<ArchiveIcon />} onClick={archiveMaterial} disabled={saving}>
              Archive
            </Button>
          )}
          <Box sx={{ flexGrow: 1 }} />
          <Button onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
          <Button
            variant="contained"
            onClick={saveMaterial}
            disabled={saving}
            sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          >
            {editingMaterial ? 'Save Changes' : 'Create Material'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default MaterialsPage;

