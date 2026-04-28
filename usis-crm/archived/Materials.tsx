import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Chip,
  IconButton,
  Card,
  CardContent,
  Grid,
  Tabs,
  Tab,
  Divider,
  Alert,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Inventory as InventoryIcon,
  LocalShipping as ShippingIcon,
  Business as SupplierIcon,
  Category as CategoryIcon,
  Warning as WarningIcon,
  CheckCircle as CheckIcon,
} from '@mui/icons-material';
import axios from 'axios';

const defaultFormData = {
  name: '',
  description: '',
  category: '',
  unit: '',
  cost_per_unit: '',
  supplier: '',
  supplier_contact: '',
  quantity_in_stock: '',
  minimum_quantity: '',
  maximum_quantity: '',
  lead_time_days: '',
  status: 'active',
  notes: '',
  specifications: '',
};

const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Material {
  id: number;
  name: string;
  description: string;
  category: string;
  unit: string;
  cost_per_unit: number;
  supplier: string;
  supplier_contact: string;
  quantity_in_stock: number;
  minimum_quantity: number;
  maximum_quantity: number;
  lead_time_days: number;
  status: string;
  notes: string;
  last_updated: string;
  specifications: string;
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel: React.FC<TabPanelProps> = ({ children, value, index }) => {
  return (
    <div hidden={value !== index}>
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  );
};

const Materials: React.FC = () => {
  const [materials, setMaterials] = useState<Material[]>([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [tabValue, setTabValue] = useState(0);
  const [filterCategory, setFilterCategory] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [formData, setFormData] = useState(defaultFormData);

  const materialCategories = [
    'Concrete & Masonry',
    'Steel & Metal',
    'Lumber & Wood',
    'Roofing & Siding',
    'Electrical',
    'Plumbing & HVAC',
    'Insulation',
    'Drywall & Finishes',
    'Flooring',
    'Hardware & Fasteners',
    'Tools & Equipment',
    'Safety Equipment',
    'Other'
  ];

  const units = [
    'EA', 'SF', 'LF', 'CY', 'CF', 'SY', 'LB', 'TON', 'GAL', 'KG', 'M', 'FT', 'BOX', 'ROLL', 'BAG'
  ];

  const materialStatuses = [
    'active',
    'discontinued',
    'out_of_stock',
    'low_stock',
    'back_ordered',
    'seasonal'
  ];

  useEffect(() => {
    fetchMaterials();
  }, []);

  const fetchMaterials = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get('http://localhost:3001/api/materials', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setMaterials(response.data);
    } catch (error) {
      console.error('Error fetching materials:', error);
    }
  };

  const handleSubmit = async () => {
    try {
      const token = localStorage.getItem('token');
      const submitData = {
        ...formData,
        cost_per_unit: parseFloat(formData.cost_per_unit) || 0,
        quantity_in_stock: parseInt(formData.quantity_in_stock) || 0,
        minimum_quantity: parseInt(formData.minimum_quantity) || 0,
        maximum_quantity: parseInt(formData.maximum_quantity) || 0,
        lead_time_days: parseInt(formData.lead_time_days) || 0,
      };

      if (editingMaterial) {
        await axios.put(`http://localhost:3001/api/materials/${editingMaterial.id}`, submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      } else {
        await axios.post('http://localhost:3001/api/materials', submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      
      fetchMaterials();
      handleCloseDialog();
    } catch (error) {
      console.error('Error saving material:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this material?')) {
      try {
        const token = localStorage.getItem('token');
        await axios.delete(`http://localhost:3001/api/materials/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        fetchMaterials();
      } catch (error) {
        console.error('Error deleting material:', error);
      }
    }
  };

  const handleEdit = (material: Material) => {
    setEditingMaterial(material);
    setFormData({
      name: material.name,
      description: material.description,
      category: material.category,
      unit: material.unit,
      cost_per_unit: material.cost_per_unit.toString(),
      supplier: material.supplier,
      supplier_contact: material.supplier_contact,
      quantity_in_stock: material.quantity_in_stock.toString(),
      minimum_quantity: material.minimum_quantity.toString(),
      maximum_quantity: material.maximum_quantity.toString(),
      lead_time_days: material.lead_time_days.toString(),
      status: material.status,
      notes: material.notes,
      specifications: material.specifications,
    });
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingMaterial(null);
    setFormData({
      name: '',
      description: '',
      category: '',
      unit: '',
      cost_per_unit: '',
      supplier: '',
      supplier_contact: '',
      quantity_in_stock: '',
      minimum_quantity: '',
      maximum_quantity: '',
      lead_time_days: '',
      status: 'active',
      notes: '',
      specifications: '',
    });
  };

  const getStatusColor = (status: string) => {
    const colors: { [key: string]: string } = {
      active: '#4caf50',
      discontinued: '#757575',
      out_of_stock: '#f44336',
      low_stock: '#ff9800',
      back_ordered: '#9c27b0',
      seasonal: '#2196f3'
    };
    return colors[status] || '#757575';
  };

  const getStockStatus = (material: Material) => {
    if (material.quantity_in_stock <= 0) return 'out_of_stock';
    if (material.quantity_in_stock <= material.minimum_quantity) return 'low_stock';
    return 'in_stock';
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(amount);
  };

  const filteredMaterials = materials.filter(material => {
    if (filterCategory !== 'all' && material.category !== filterCategory) return false;
    if (filterStatus !== 'all' && material.status !== filterStatus) return false;
    return true;
  });

  const stats = {
    total: materials.length,
    active: materials.filter(m => m.status === 'active').length,
    lowStock: materials.filter(m => getStockStatus(m) === 'low_stock').length,
    outOfStock: materials.filter(m => getStockStatus(m) === 'out_of_stock').length,
    totalValue: materials.reduce((sum, material) => sum + (material.cost_per_unit * material.quantity_in_stock), 0),
    categories: new Set(materials.map(m => m.category)).size,
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
          Materials & Inventory
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setOpenDialog(true)}
          sx={{ 
            backgroundColor: USIS_COLORS.gold,
            color: USIS_COLORS.black,
            '&:hover': { backgroundColor: '#9b7c0b' }
          }}
        >
          Add Material
        </Button>
      </Box>

      {/* Stock Alerts */}
      {stats.lowStock > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          <strong>{stats.lowStock}</strong> materials are running low on stock!
        </Alert>
      )}
      {stats.outOfStock > 0 && (
        <Alert severity="error" sx={{ mb: 2 }}>
          <strong>{stats.outOfStock}</strong> materials are out of stock!
        </Alert>
      )}

      {/* Stats Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total Materials
              </Typography>
              <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
                {stats.total}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Active
              </Typography>
              <Typography variant="h4" sx={{ color: '#4caf50' }}>
                {stats.active}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Low Stock
              </Typography>
              <Typography variant="h4" sx={{ color: '#ff9800' }}>
                {stats.lowStock}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Out of Stock
              </Typography>
              <Typography variant="h4" sx={{ color: '#f44336' }}>
                {stats.outOfStock}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total Value
              </Typography>
              <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                {formatCurrency(stats.totalValue)}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Categories
              </Typography>
              <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
                {stats.categories}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
        <FormControl size="small" sx={{ minWidth: 200 }}>
          <InputLabel>Category</InputLabel>
          <Select value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
            <MenuItem value="all">All Categories</MenuItem>
            {materialCategories.map((category) => (
              <MenuItem key={category} value={category}>{category}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Status</InputLabel>
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <MenuItem value="all">All Status</MenuItem>
            {materialStatuses.map((status) => (
              <MenuItem key={status} value={status}>
                {status.replace('_', ' ').toUpperCase()}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      {/* Materials Table */}
      <Paper sx={{ border: `1px solid ${USIS_COLORS.gold}` }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ backgroundColor: `${USIS_COLORS.gold}20` }}>
              <TableRow>
                <TableCell><strong>Material</strong></TableCell>
                <TableCell><strong>Category</strong></TableCell>
                <TableCell><strong>Stock Level</strong></TableCell>
                <TableCell><strong>Cost/Unit</strong></TableCell>
                <TableCell><strong>Supplier</strong></TableCell>
                <TableCell><strong>Lead Time</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredMaterials.map((material) => {
                const stockStatus = getStockStatus(material);
                return (
                  <TableRow key={material.id} hover>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <InventoryIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                        <Box>
                          <Typography variant="subtitle2">{material.name}</Typography>
                          <Typography variant="caption" color="textSecondary">
                            {material.description}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <CategoryIcon sx={{ mr: 1, fontSize: 16, color: 'gray' }} />
                        {material.category}
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        {stockStatus === 'out_of_stock' && <WarningIcon sx={{ mr: 1, color: '#f44336' }} />}
                        {stockStatus === 'low_stock' && <WarningIcon sx={{ mr: 1, color: '#ff9800' }} />}
                        {stockStatus === 'in_stock' && <CheckIcon sx={{ mr: 1, color: '#4caf50' }} />}
                        <Box>
                          <Typography variant="subtitle2">
                            {material.quantity_in_stock} {material.unit}
                          </Typography>
                          <Typography variant="caption" color="textSecondary">
                            Min: {material.minimum_quantity} | Max: {material.maximum_quantity}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="subtitle2">
                        {formatCurrency(material.cost_per_unit)}
                      </Typography>
                      <Typography variant="caption" color="textSecondary">
                        per {material.unit}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <SupplierIcon sx={{ mr: 1, fontSize: 16, color: 'gray' }} />
                        <Box>
                          <Typography variant="subtitle2">{material.supplier}</Typography>
                          <Typography variant="caption" color="textSecondary">
                            {material.supplier_contact}
                          </Typography>
                        </Box>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center' }}>
                        <ShippingIcon sx={{ mr: 1, fontSize: 16, color: 'gray' }} />
                        {material.lead_time_days} days
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={material.status.replace('_', ' ').toUpperCase()}
                        size="small"
                        sx={{
                          backgroundColor: getStatusColor(material.status),
                          color: 'white',
                          fontWeight: 'bold'
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <IconButton onClick={() => handleEdit(material)} size="small">
                        <EditIcon />
                      </IconButton>
                      <IconButton onClick={() => handleDelete(material.id)} size="small">
                        <DeleteIcon />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add/Edit Material Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="lg" fullWidth>
        <DialogTitle>
          {editingMaterial ? 'Edit Material' : 'Add New Material'}
        </DialogTitle>
        <DialogContent>
          <Tabs value={tabValue} onChange={(_, newValue) => setTabValue(newValue)}>
            <Tab label="Basic Info" />
            <Tab label="Inventory & Pricing" />
            <Tab label="Supplier & Specs" />
          </Tabs>
          
          <TabPanel value={tabValue} index={0}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 1 }}>
              <TextField
                label="Material Name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                fullWidth
                required
              />
              <FormControl fullWidth>
                <InputLabel>Category</InputLabel>
                <Select
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  required
                >
                  {materialCategories.map((category) => (
                    <MenuItem key={category} value={category}>{category}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Unit</InputLabel>
                <Select
                  value={formData.unit}
                  onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
                  required
                >
                  {units.map((unit) => (
                    <MenuItem key={unit} value={unit}>{unit}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Status</InputLabel>
                <Select
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                >
                  {materialStatuses.map((status) => (
                    <MenuItem key={status} value={status}>
                      {status.replace('_', ' ').toUpperCase()}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Box>
            <TextField
              label="Description"
              multiline
              rows={3}
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              fullWidth
              sx={{ mt: 2 }}
            />
          </TabPanel>

          <TabPanel value={tabValue} index={1}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="Cost per Unit"
                type="number"
                value={formData.cost_per_unit}
                onChange={(e) => setFormData({ ...formData, cost_per_unit: e.target.value })}
                fullWidth
                InputProps={{ startAdornment: '$' }}
              />
              <TextField
                label="Lead Time (Days)"
                type="number"
                value={formData.lead_time_days}
                onChange={(e) => setFormData({ ...formData, lead_time_days: e.target.value })}
                fullWidth
              />
              <TextField
                label="Current Stock"
                type="number"
                value={formData.quantity_in_stock}
                onChange={(e) => setFormData({ ...formData, quantity_in_stock: e.target.value })}
                fullWidth
              />
              <TextField
                label="Minimum Quantity"
                type="number"
                value={formData.minimum_quantity}
                onChange={(e) => setFormData({ ...formData, minimum_quantity: e.target.value })}
                fullWidth
              />
              <TextField
                label="Maximum Quantity"
                type="number"
                value={formData.maximum_quantity}
                onChange={(e) => setFormData({ ...formData, maximum_quantity: e.target.value })}
                fullWidth
              />
            </Box>
            
            <Divider sx={{ my: 3 }} />
            
            <Box sx={{ p: 2, bgcolor: '#f5f5f5', borderRadius: 1 }}>
              <Typography variant="h6" sx={{ mb: 2 }}>Inventory Summary</Typography>
              <Typography>
                Total Value: {formatCurrency((parseFloat(formData.cost_per_unit) || 0) * (parseInt(formData.quantity_in_stock) || 0))}
              </Typography>
            </Box>
          </TabPanel>

          <TabPanel value={tabValue} index={2}>
            <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
              <TextField
                label="Supplier Name"
                value={formData.supplier}
                onChange={(e) => setFormData({ ...formData, supplier: e.target.value })}
                fullWidth
              />
              <TextField
                label="Supplier Contact"
                value={formData.supplier_contact}
                onChange={(e) => setFormData({ ...formData, supplier_contact: e.target.value })}
                fullWidth
              />
            </Box>
            <TextField
              label="Specifications"
              multiline
              rows={3}
              value={formData.specifications}
              onChange={(e) => setFormData({ ...formData, specifications: e.target.value })}
              fullWidth
              sx={{ mt: 2 }}
              placeholder="Technical specifications, dimensions, grade, etc."
            />
            <TextField
              label="Notes"
              multiline
              rows={2}
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              fullWidth
              sx={{ mt: 2 }}
            />
          </TabPanel>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog}>Cancel</Button>
          <Button 
            onClick={handleSubmit} 
            variant="contained"
            sx={{ 
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': { backgroundColor: '#9b7c0b' }
            }}
          >
            {editingMaterial ? 'Update' : 'Add'} Material
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Materials;
