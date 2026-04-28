import React, { useState, useEffect } from 'react';
import {
  Box,
  Paper,
  Typography,
  TextField,
  Button,
  Grid,
  Card,
  CardContent,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Tooltip,
  Alert,
  Chip,
  Autocomplete,
  InputAdornment,
  Tabs,
  Tab,
  Divider,
  TableSortLabel,
  Collapse
} from '@mui/material';
import {
  AttachMoney as BudgetIcon,
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  GetApp as ExportIcon,
  Save as SaveIcon,
  AutorenewRounded as AutoCalculateIcon,
  Build as MaterialIcon,
  People as LaborIcon,
  Construction as EquipmentIcon,
  Business as SubcontractorIcon,
  Category as OtherIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon
} from '@mui/icons-material';

interface EstimateItem {
  id?: number;
  budget_id: number;
  cost_code: string;
  description: string;
  quantity: number;
  unit: string;
  material_cost_rate: number;
  labor_cost_rate: number;
  equipment_cost_rate: number;
  subcontract_cost_rate: number;
  other_cost_rate: number;
  material_total?: number;
  labor_total?: number;
  equipment_total?: number;
  subcontract_total?: number;
  other_total?: number;
  total_cost?: number;
  notes?: string;
  vendor_name?: string;
  specification_reference?: string;
  cost_code_title?: string;
  cost_code_category?: string;
  created_by_name?: string;
  created_at?: string;
}

interface CostCode {
  code: string;
  division: string;
  title: string;
  description: string;
  category: string;
}

interface Budget {
  id?: number;
  estimate_id: number;
  material_cost: number;
  labor_cost: number;
  subcontract_cost: number;
  equipment_cost: number;
  overhead_cost: number;
  profit_margin: number;
  other_costs: number;
  total_cost?: number;
  notes: string;
  item_count?: number;
  items_material_total?: number;
  items_labor_total?: number;
  items_equipment_total?: number;
  items_subcontract_total?: number;
  items_other_total?: number;
  items_total_cost?: number;
}

interface BudgetTabProps {
  estimateId: number;
  budgetId?: number;
}

const BudgetTab: React.FC<BudgetTabProps> = ({ estimateId, budgetId = 1 }) => {
  const [budget, setBudget] = useState<Budget | null>(null);
  const [estimateItems, setEstimateItems] = useState<EstimateItem[]>([]);
  const [costCodes, setCostCodes] = useState<CostCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  
  // Dialog states
  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<EstimateItem | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<EstimateItem | null>(null);
  const [showBulkAdd, setShowBulkAdd] = useState(false);
  
  // Tab state
  const [tabValue, setTabValue] = useState(0);
  
  // Sort state
  const [sortBy, setSortBy] = useState<keyof EstimateItem>('cost_code');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
  
  // Expanded categories
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(new Set(['Wood & Plastics', 'Finishes', 'Specialties']));

  // Form state for single item new/edit
  const [itemForm, setItemForm] = useState<Partial<EstimateItem>>({
    cost_code: '',
    description: '',
    quantity: 1,
    unit: 'EA',
    material_cost_rate: 0,
    labor_cost_rate: 0,
    equipment_cost_rate: 0,
    subcontract_cost_rate: 0,
    other_cost_rate: 0,
    notes: '',
    vendor_name: '',
    specification_reference: ''
  });

  // Bulk add form state - array of 10 items
  const [bulkItems, setBulkItems] = useState<Partial<EstimateItem>[]>(
    Array(10).fill(null).map(() => ({
      cost_code: '',
      description: '',
      quantity: 1,
      unit: 'EA',
      material_cost_rate: 0,
      labor_cost_rate: 0,
      equipment_cost_rate: 0,
      subcontract_cost_rate: 0,
      other_cost_rate: 0,
      notes: '',
      vendor_name: '',
      specification_reference: ''
    }))
  );

  useEffect(() => {
    loadBudgetData();
    loadEstimateItems();
    loadCostCodes();
  }, [budgetId]);

  const loadBudgetData = async () => {
    try {
      const response = await fetch(`/api/budgets/${budgetId}/summary`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      
      if (response.ok) {
        const budgetData = await response.json();
        setBudget(budgetData);
      } else {
        setError('Failed to load budget data');
      }
    } catch (err) {
      setError('Error loading budget data');
    }
  };

  const loadEstimateItems = async () => {
    try {
      setLoading(true);
      const response = await fetch(`/api/budgets/${budgetId}/items`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      
      if (response.ok) {
        const items = await response.json();
        setEstimateItems(items);
      } else {
        setError('Failed to load estimate items');
      }
    } catch (err) {
      setError('Error loading estimate items');
    } finally {
      setLoading(false);
    }
  };

  const loadCostCodes = async () => {
    try {
      const response = await fetch('/api/cost-codes', {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });
      
      if (response.ok) {
        const codes = await response.json();
        setCostCodes(codes);
      }
    } catch (err) {
      console.error('Error loading cost codes:', err);
    }
  };

  const handleSort = (column: keyof EstimateItem) => {
    if (sortBy === column) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(column);
      setSortDirection('asc');
    }
  };

  const sortedItems = [...estimateItems].sort((a, b) => {
    const aVal = a[sortBy] || '';
    const bVal = b[sortBy] || '';
    
    if (typeof aVal === 'number' && typeof bVal === 'number') {
      return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
    }
    
    return sortDirection === 'asc' 
      ? String(aVal).localeCompare(String(bVal))
      : String(bVal).localeCompare(String(aVal));
  });

  const groupedItems = sortedItems.reduce((groups, item) => {
    const category = item.cost_code_category || 'Other';
    if (!groups[category]) {
      groups[category] = [];
    }
    groups[category].push(item);
    return groups;
  }, {} as Record<string, EstimateItem[]>);

  const handleEditItem = (item: EstimateItem) => {
    setEditingItem(item);
    setItemForm(item);
    setItemDialogOpen(true);
  };

  const handleDeleteItem = (item: EstimateItem) => {
    setItemToDelete(item);
    setDeleteConfirmOpen(true);
  };

  const confirmDelete = async () => {
    if (!itemToDelete) return;

    try {
      const response = await fetch(`/api/budgets/${budgetId}/items/${itemToDelete.id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        }
      });

      if (response.ok) {
        setSuccess('Item deleted successfully');
        loadEstimateItems();
        loadBudgetData();
      } else {
        setError('Failed to delete item');
      }
    } catch (err) {
      setError('Error deleting item');
    }
    
    setDeleteConfirmOpen(false);
    setItemToDelete(null);
  };

  const handleSaveItem = async () => {
    try {
      const url = editingItem 
        ? `/api/budgets/${budgetId}/items/${editingItem.id}`
        : `/api/budgets/${budgetId}/items`;
      
      const method = editingItem ? 'PUT' : 'POST';
      
      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify(itemForm)
      });

      if (response.ok) {
        setSuccess(editingItem ? 'Item updated successfully' : 'Item added successfully');
        setItemDialogOpen(false);
        loadEstimateItems();
        loadBudgetData();
      } else {
        const errorData = await response.json();
        setError(errorData.error || 'Failed to save item');
      }
    } catch (err) {
      setError('Error saving item');
    }
  };

  const calculateTotals = () => {
    return estimateItems.reduce((totals, item) => ({
      material: totals.material + (item.material_total || 0),
      labor: totals.labor + (item.labor_total || 0),
      equipment: totals.equipment + (item.equipment_total || 0),
      subcontract: totals.subcontract + (item.subcontract_total || 0),
      other: totals.other + (item.other_total || 0),
      total: totals.total + (item.total_cost || 0)
    }), { material: 0, labor: 0, equipment: 0, subcontract: 0, other: 0, total: 0 });
  };

  // Bulk add handlers
  const updateBulkItem = (index: number, field: keyof EstimateItem, value: any) => {
    const newBulkItems = [...bulkItems];
    newBulkItems[index] = { ...newBulkItems[index], [field]: value };
    setBulkItems(newBulkItems);
  };

  const clearBulkItems = () => {
    setBulkItems(Array(10).fill(null).map(() => ({
      cost_code: '',
      description: '',
      quantity: 1,
      unit: 'EA',
      material_cost_rate: 0,
      labor_cost_rate: 0,
      equipment_cost_rate: 0,
      subcontract_cost_rate: 0,
      other_cost_rate: 0,
      notes: '',
      vendor_name: '',
      specification_reference: ''
    })));
  };

  const saveBulkItems = async () => {
    try {
      // Filter out empty items (items without description or cost code)
      const validItems = bulkItems.filter(item => 
        item.description && item.description.trim() !== '' && 
        item.cost_code && item.cost_code.trim() !== ''
      );

      if (validItems.length === 0) {
        setError('Please fill in at least one item with description and cost code');
        return;
      }

      setLoading(true);
      const promises = validItems.map(item => 
        fetch(`/api/budgets/${budgetId}/items`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${localStorage.getItem('token')}`
          },
          body: JSON.stringify({
            ...item,
            budget_id: budgetId
          })
        })
      );

      const responses = await Promise.all(promises);
      const failed = responses.filter(r => !r.ok);
      
      if (failed.length === 0) {
        setSuccess(`Successfully added ${validItems.length} items`);
        clearBulkItems();
        setShowBulkAdd(false);
        loadEstimateItems();
        loadBudgetData();
      } else {
        setError(`Failed to add ${failed.length} items`);
      }
    } catch (err) {
      setError('Error saving bulk items');
    } finally {
      setLoading(false);
    }
  };

  const getBulkItemTotal = (item: Partial<EstimateItem>) => {
    return (item.quantity || 0) * (
      (item.material_cost_rate || 0) +
      (item.labor_cost_rate || 0) +
      (item.equipment_cost_rate || 0) +
      (item.subcontract_cost_rate || 0) +
      (item.other_cost_rate || 0)
    );
  };

  const totals = calculateTotals();

  const toggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD'
    }).format(amount);
  };

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="200px">
        <Typography>Loading budget data...</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError('')}>
          {error}
        </Alert>
      )}
      
      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess('')}>
          {success}
        </Alert>
      )}

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs value={tabValue} onChange={(e, newValue) => setTabValue(newValue)}>
          <Tab label="Estimate Items" />
          <Tab label="Budget Summary" />
        </Tabs>
      </Box>

      {tabValue === 0 && (
        <>
          {/* Header with Add Button */}
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
            <Typography variant="h5" sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <BudgetIcon sx={{ color: '#D4BF91' }} />
              Estimate Items ({estimateItems.length})
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddIcon />}
              onClick={() => setShowBulkAdd(!showBulkAdd)}
              sx={{ 
                backgroundColor: '#D4BF91',
                color: '#1C2526',
                '&:hover': { backgroundColor: '#B8A47A' }
              }}
            >
              {showBulkAdd ? 'Hide Bulk Add' : 'Add Items'}
            </Button>
          </Box>

          {/* Summary Cards */}
          <Grid container spacing={2} sx={{ mb: 3 }}>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#F5F5F5' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <MaterialIcon sx={{ fontSize: 30, color: '#8B4513', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.material)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Material
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#F5F5F5' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <LaborIcon sx={{ fontSize: 30, color: '#4682B4', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.labor)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Labor
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#F5F5F5' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <EquipmentIcon sx={{ fontSize: 30, color: '#FF8C00', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.equipment)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Equipment
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#F5F5F5' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <SubcontractorIcon sx={{ fontSize: 30, color: '#32CD32', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.subcontract)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Subcontract
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#F5F5F5' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <OtherIcon sx={{ fontSize: 30, color: '#8A2BE2', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.other)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Other
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={2}>
              <Card sx={{ backgroundColor: '#1C2526', color: 'white' }}>
                <CardContent sx={{ textAlign: 'center', py: 2 }}>
                  <BudgetIcon sx={{ fontSize: 30, color: '#D4BF91', mb: 1 }} />
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {formatCurrency(totals.total)}
                  </Typography>
                  <Typography variant="body2">
                    Total Cost
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          </Grid>

          {/* Bulk Add Items Form */}
          {showBulkAdd && (
            <Paper sx={{ mb: 3, p: 3 }}>
              <Box sx={{ mb: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                  Add Multiple Items
                </Typography>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  <Button
                    variant="outlined"
                    onClick={clearBulkItems}
                    sx={{ 
                      borderColor: '#D4BF91',
                      color: '#1C2526',
                      '&:hover': { borderColor: '#B8A47A' }
                    }}
                  >
                    Clear All
                  </Button>
                  <Button
                    variant="contained"
                    onClick={saveBulkItems}
                    sx={{ 
                      backgroundColor: '#D4BF91',
                      color: '#1C2526',
                      '&:hover': { backgroundColor: '#B8A47A' }
                    }}
                  >
                    Save Items
                  </Button>
                </Box>
              </Box>

              <TableContainer>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ backgroundColor: '#1C2526' }}>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', minWidth: 200 }}>
                        Cost Code
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', minWidth: 250 }}>
                        Description
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 80 }}>
                        Qty
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 60 }}>
                        Unit
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 100 }}>
                        Material
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 100 }}>
                        Labor
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 100 }}>
                        Equipment
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 100 }}>
                        Subcontract
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 100 }}>
                        Other
                      </TableCell>
                      <TableCell sx={{ color: 'white', fontWeight: 'bold', width: 120 }}>
                        Total
                      </TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {bulkItems.map((item, index) => (
                      <TableRow key={index} hover>
                        <TableCell>
                          <Autocomplete
                            size="small"
                            options={costCodes}
                            getOptionLabel={(option) => `${option.code} - ${option.title}`}
                            value={costCodes.find(code => code.code === item.cost_code) || null}
                            onChange={(e, newValue) => {
                              updateBulkItem(index, 'cost_code', newValue?.code || '');
                            }}
                            renderInput={(params) => (
                              <TextField
                                {...params}
                                variant="outlined"
                                size="small"
                                placeholder="Select cost code"
                                sx={{ minWidth: 200 }}
                              />
                            )}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            variant="outlined"
                            placeholder="Enter description"
                            value={item.description || ''}
                            onChange={(e) => updateBulkItem(index, 'description', e.target.value)}
                            sx={{ minWidth: 250 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.quantity || 1}
                            onChange={(e) => updateBulkItem(index, 'quantity', parseFloat(e.target.value) || 1)}
                            sx={{ width: 80 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            variant="outlined"
                            value={item.unit || 'EA'}
                            onChange={(e) => updateBulkItem(index, 'unit', e.target.value)}
                            sx={{ width: 60 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.material_cost_rate || 0}
                            onChange={(e) => updateBulkItem(index, 'material_cost_rate', parseFloat(e.target.value) || 0)}
                            InputProps={{
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            }}
                            sx={{ width: 100 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.labor_cost_rate || 0}
                            onChange={(e) => updateBulkItem(index, 'labor_cost_rate', parseFloat(e.target.value) || 0)}
                            InputProps={{
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            }}
                            sx={{ width: 100 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.equipment_cost_rate || 0}
                            onChange={(e) => updateBulkItem(index, 'equipment_cost_rate', parseFloat(e.target.value) || 0)}
                            InputProps={{
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            }}
                            sx={{ width: 100 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.subcontract_cost_rate || 0}
                            onChange={(e) => updateBulkItem(index, 'subcontract_cost_rate', parseFloat(e.target.value) || 0)}
                            InputProps={{
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            }}
                            sx={{ width: 100 }}
                          />
                        </TableCell>
                        <TableCell>
                          <TextField
                            size="small"
                            type="number"
                            variant="outlined"
                            value={item.other_cost_rate || 0}
                            onChange={(e) => updateBulkItem(index, 'other_cost_rate', parseFloat(e.target.value) || 0)}
                            InputProps={{
                              startAdornment: <InputAdornment position="start">$</InputAdornment>,
                            }}
                            sx={{ width: 100 }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ fontWeight: 'bold', minWidth: 120 }}>
                            {formatCurrency(getBulkItemTotal(item))}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Box sx={{ mt: 2, p: 2, backgroundColor: '#F5F5F5', borderRadius: 1 }}>
                <Typography variant="h6">
                  Bulk Add Total: {formatCurrency(
                    bulkItems.reduce((sum, item) => sum + getBulkItemTotal(item), 0)
                  )}
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  Only items with both Cost Code and Description will be saved
                </Typography>
              </Box>
            </Paper>
          )}

          {/* Items Table by Category */}
          <Paper sx={{ mb: 3 }}>
            {Object.entries(groupedItems).map(([category, items]) => (
              <Box key={category}>
                <Box
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    p: 2,
                    backgroundColor: '#F8F9FA',
                    borderBottom: '1px solid #e0e0e0',
                    cursor: 'pointer'
                  }}
                  onClick={() => toggleCategory(category)}
                >
                  <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                    {category} ({items.length} items)
                  </Typography>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                      {formatCurrency(items.reduce((sum, item) => sum + (item.total_cost || 0), 0))}
                    </Typography>
                    {expandedCategories.has(category) ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                  </Box>
                </Box>
                
                <Collapse in={expandedCategories.has(category)}>
                  <TableContainer>
                    <Table size="small">
                      <TableHead>
                        <TableRow>
                          <TableCell>
                            <TableSortLabel
                              active={sortBy === 'cost_code'}
                              direction={sortBy === 'cost_code' ? sortDirection : 'asc'}
                              onClick={() => handleSort('cost_code')}
                            >
                              Cost Code
                            </TableSortLabel>
                          </TableCell>
                          <TableCell>Description</TableCell>
                          <TableCell>Qty</TableCell>
                          <TableCell>Unit</TableCell>
                          <TableCell align="right">Material</TableCell>
                          <TableCell align="right">Labor</TableCell>
                          <TableCell align="right">Equipment</TableCell>
                          <TableCell align="right">Subcontract</TableCell>
                          <TableCell align="right">Other</TableCell>
                          <TableCell align="right">
                            <TableSortLabel
                              active={sortBy === 'total_cost'}
                              direction={sortBy === 'total_cost' ? sortDirection : 'asc'}
                              onClick={() => handleSort('total_cost')}
                            >
                              Total
                            </TableSortLabel>
                          </TableCell>
                          <TableCell>Actions</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {items.map((item) => (
                          <TableRow key={item.id} hover>
                            <TableCell>
                              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                {item.cost_code}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Typography variant="body2">{item.description}</Typography>
                              {item.vendor_name && (
                                <Typography variant="caption" color="textSecondary">
                                  Vendor: {item.vendor_name}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell>{item.quantity}</TableCell>
                            <TableCell>{item.unit}</TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">
                                {formatCurrency(item.material_total || 0)}
                              </Typography>
                              <Typography variant="caption" color="textSecondary">
                                @{formatCurrency(item.material_cost_rate)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">
                                {formatCurrency(item.labor_total || 0)}
                              </Typography>
                              <Typography variant="caption" color="textSecondary">
                                @{formatCurrency(item.labor_cost_rate)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">
                                {formatCurrency(item.equipment_total || 0)}
                              </Typography>
                              <Typography variant="caption" color="textSecondary">
                                @{formatCurrency(item.equipment_cost_rate)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">
                                {formatCurrency(item.subcontract_total || 0)}
                              </Typography>
                              <Typography variant="caption" color="textSecondary">
                                @{formatCurrency(item.subcontract_cost_rate)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2">
                                {formatCurrency(item.other_total || 0)}
                              </Typography>
                              <Typography variant="caption" color="textSecondary">
                                @{formatCurrency(item.other_cost_rate)}
                              </Typography>
                            </TableCell>
                            <TableCell align="right">
                              <Typography variant="body2" sx={{ fontWeight: 'bold' }}>
                                {formatCurrency(item.total_cost || 0)}
                              </Typography>
                            </TableCell>
                            <TableCell>
                              <Tooltip title="Edit Item">
                                <IconButton size="small" onClick={() => handleEditItem(item)}>
                                  <EditIcon />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Delete Item">
                                <IconButton size="small" onClick={() => handleDeleteItem(item)}>
                                  <DeleteIcon />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </TableContainer>
                </Collapse>
              </Box>
            ))}
          </Paper>
        </>
      )}

      {tabValue === 1 && budget && (
        <Paper sx={{ p: 3 }}>
          <Typography variant="h6" gutterBottom>Budget Summary</Typography>
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Box sx={{ mb: 2 }}>
                <Typography variant="body2" color="textSecondary">Items Total</Typography>
                <Typography variant="h5">{formatCurrency(totals.total)}</Typography>
              </Box>
              <Box sx={{ mb: 2 }}>
                <Typography variant="body2" color="textSecondary">Overhead Cost</Typography>
                <Typography variant="h6">{formatCurrency(budget.overhead_cost)}</Typography>
              </Box>
              <Box sx={{ mb: 2 }}>
                <Typography variant="body2" color="textSecondary">Profit Margin ({budget.profit_margin}%)</Typography>
                <Typography variant="h6">{formatCurrency(totals.total * budget.profit_margin / 100)}</Typography>
              </Box>
              <Divider sx={{ my: 2 }} />
              <Box>
                <Typography variant="body2" color="textSecondary">Grand Total</Typography>
                <Typography variant="h4" sx={{ fontWeight: 'bold', color: '#1C2526' }}>
                  {formatCurrency(totals.total + budget.overhead_cost + (totals.total * budget.profit_margin / 100))}
                </Typography>
              </Box>
            </Grid>
          </Grid>
        </Paper>
      )}

      {/* Edit Item Dialog */}
      <Dialog open={itemDialogOpen} onClose={() => setItemDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>
          Edit Estimate Item
        </DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            <Grid item xs={12} md={6}>
              <Autocomplete
                options={costCodes}
                getOptionLabel={(option) => `${option.code} - ${option.title}`}
                value={costCodes.find(code => code.code === itemForm.cost_code) || null}
                onChange={(e, newValue) => {
                  setItemForm({
                    ...itemForm,
                    cost_code: newValue?.code || ''
                  });
                }}
                renderInput={(params) => (
                  <TextField
                    {...params}
                    label="Cost Code"
                    fullWidth
                    required
                  />
                )}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Description"
                fullWidth
                required
                value={itemForm.description || ''}
                onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField
                label="Quantity"
                type="number"
                fullWidth
                required
                value={itemForm.quantity || 1}
                onChange={(e) => setItemForm({ ...itemForm, quantity: parseFloat(e.target.value) || 1 })}
              />
            </Grid>
            <Grid item xs={6} md={3}>
              <TextField
                label="Unit"
                fullWidth
                value={itemForm.unit || 'EA'}
                onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                label="Vendor Name"
                fullWidth
                value={itemForm.vendor_name || ''}
                onChange={(e) => setItemForm({ ...itemForm, vendor_name: e.target.value })}
              />
            </Grid>
            
            {/* Cost Rate Fields */}
            <Grid item xs={12}>
              <Typography variant="h6" sx={{ mt: 2, mb: 1 }}>Cost Rates (per unit)</Typography>
            </Grid>
            
            <Grid item xs={12} md={2.4}>
              <TextField
                label="Material Rate"
                type="number"
                fullWidth
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
                value={itemForm.material_cost_rate || 0}
                onChange={(e) => setItemForm({ ...itemForm, material_cost_rate: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            <Grid item xs={12} md={2.4}>
              <TextField
                label="Labor Rate"
                type="number"
                fullWidth
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
                value={itemForm.labor_cost_rate || 0}
                onChange={(e) => setItemForm({ ...itemForm, labor_cost_rate: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            <Grid item xs={12} md={2.4}>
              <TextField
                label="Equipment Rate"
                type="number"
                fullWidth
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
                value={itemForm.equipment_cost_rate || 0}
                onChange={(e) => setItemForm({ ...itemForm, equipment_cost_rate: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            <Grid item xs={12} md={2.4}>
              <TextField
                label="Subcontract Rate"
                type="number"
                fullWidth
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
                value={itemForm.subcontract_cost_rate || 0}
                onChange={(e) => setItemForm({ ...itemForm, subcontract_cost_rate: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            <Grid item xs={12} md={2.4}>
              <TextField
                label="Other Rate"
                type="number"
                fullWidth
                InputProps={{
                  startAdornment: <InputAdornment position="start">$</InputAdornment>,
                }}
                value={itemForm.other_cost_rate || 0}
                onChange={(e) => setItemForm({ ...itemForm, other_cost_rate: parseFloat(e.target.value) || 0 })}
              />
            </Grid>
            
            {/* Calculated Total */}
            <Grid item xs={12}>
              <Box sx={{ mt: 2, p: 2, backgroundColor: '#F5F5F5', borderRadius: 1 }}>
                <Typography variant="h6">
                  Calculated Total: {formatCurrency(
                    (itemForm.quantity || 0) * (
                      (itemForm.material_cost_rate || 0) +
                      (itemForm.labor_cost_rate || 0) +
                      (itemForm.equipment_cost_rate || 0) +
                      (itemForm.subcontract_cost_rate || 0) +
                      (itemForm.other_cost_rate || 0)
                    )
                  )}
                </Typography>
              </Box>
            </Grid>
            
            <Grid item xs={12}>
              <TextField
                label="Notes"
                fullWidth
                multiline
                rows={3}
                value={itemForm.notes || ''}
                onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setItemDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={handleSaveItem} 
            variant="contained"
            sx={{ 
              backgroundColor: '#D4BF91',
              color: '#1C2526',
              '&:hover': { backgroundColor: '#B8A47A' }
            }}
          >
            Update Item
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog open={deleteConfirmOpen} onClose={() => setDeleteConfirmOpen(false)}>
        <DialogTitle>Confirm Delete</DialogTitle>
        <DialogContent>
          <Typography>
            Are you sure you want to delete "{itemToDelete?.description}"?
            This action cannot be undone.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmOpen(false)}>Cancel</Button>
          <Button onClick={confirmDelete} color="error" variant="contained">
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BudgetTab;
