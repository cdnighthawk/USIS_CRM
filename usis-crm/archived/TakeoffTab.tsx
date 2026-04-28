import React, { useState, useEffect } from 'react';
import {
  Box,
  Paper,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Grid,
  IconButton,
  Tooltip,
  Chip,
  Alert
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  GetApp as ExportIcon,
  Build as TakeoffIcon,
  Save as SaveIcon,
  Cancel as CancelIcon
} from '@mui/icons-material';

interface TakeoffItem {
  id?: number;
  drawing_label: string;
  quantity: number;
  unit: string;
  manufacturer: string;
  product_number: string;
  color: string;
  description: string;
  unit_cost: number;
  total_cost?: number;
}

interface TakeoffTabProps {
  estimateId: string;
}

const TakeoffTab: React.FC<TakeoffTabProps> = ({ estimateId }) => {
  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const [takeoffItems, setTakeoffItems] = useState<TakeoffItem[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<TakeoffItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formData, setFormData] = useState<TakeoffItem>({
    drawing_label: '',
    quantity: 1,
    unit: 'EA',
    manufacturer: '',
    product_number: '',
    color: '',
    description: '',
    unit_cost: 0
  });

  const units = ['EA', 'LF', 'SF', 'CY', 'SY', 'LB', 'TON', 'GAL', 'HR', 'LS'];

  useEffect(() => {
    loadTakeoffItems();
  }, [estimateId]);

  const loadTakeoffItems = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/estimates/${estimateId}/takeoffs`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setTakeoffItems(data);
      } else {
        throw new Error('Failed to load takeoff items');
      }
    } catch (err) {
      console.error('Error loading takeoff items:', err);
      setError('Failed to load takeoff data');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    try {
      const token = localStorage.getItem('token');
      const method = editingItem ? 'PUT' : 'POST';
      const url = editingItem 
        ? `/api/takeoffs/${editingItem.id}`
        : `/api/estimates/${estimateId}/takeoffs`;

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });

      if (response.ok) {
        await loadTakeoffItems();
        handleCloseDialog();
      } else {
        throw new Error('Failed to save takeoff item');
      }
    } catch (err) {
      console.error('Error saving takeoff item:', err);
      setError('Failed to save takeoff item');
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Are you sure you want to delete this takeoff item?')) {
      return;
    }

    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/takeoffs/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        await loadTakeoffItems();
      } else {
        throw new Error('Failed to delete takeoff item');
      }
    } catch (err) {
      console.error('Error deleting takeoff item:', err);
      setError('Failed to delete takeoff item');
    }
  };

  const handleEdit = (item: TakeoffItem) => {
    setEditingItem(item);
    setFormData(item);
    setDialogOpen(true);
  };

  const handleAdd = () => {
    setEditingItem(null);
    setFormData({
      drawing_label: '',
      quantity: 1,
      unit: 'EA',
      manufacturer: '',
      product_number: '',
      color: '',
      description: '',
      unit_cost: 0
    });
    setDialogOpen(true);
  };

  const handleCloseDialog = () => {
    setDialogOpen(false);
    setEditingItem(null);
    setFormData({
      drawing_label: '',
      quantity: 1,
      unit: 'EA',
      manufacturer: '',
      product_number: '',
      color: '',
      description: '',
      unit_cost: 0
    });
  };

  const handleExport = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/estimates/${estimateId}/takeoffs/export`, {
        headers: {
          'Authorization': `Bearer ${token}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `takeoff-${estimateId}-${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      console.error('Error exporting takeoff data:', err);
      setError('Failed to export takeoff data');
    }
  };

  const totalCost = takeoffItems.reduce((sum, item) => sum + (item.total_cost || 0), 0);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', py: 4 }}>
        <Typography>Loading takeoff data...</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <TakeoffIcon sx={{ color: colors.gold, fontSize: 28 }} />
          <Typography variant="h5" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
            Construction Takeoff
          </Typography>
          <Chip
            label={`${takeoffItems.length} items`}
            size="small"
            sx={{
              backgroundColor: colors.gold + '20',
              color: colors.richBlack,
              fontWeight: 'medium'
            }}
          />
        </Box>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Button
            variant="outlined"
            startIcon={<ExportIcon />}
            onClick={handleExport}
            sx={{
              borderColor: colors.gray,
              color: colors.richBlack,
              '&:hover': {
                borderColor: colors.gold,
                backgroundColor: colors.gold + '10'
              }
            }}
          >
            Export
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            sx={{
              backgroundColor: colors.gold,
              color: colors.richBlack,
              fontWeight: 'bold',
              '&:hover': {
                backgroundColor: colors.gold + 'CC'
              }
            }}
          >
            Add Item
          </Button>
        </Box>
      </Box>

      <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ bgcolor: 'rgba(212, 191, 145, 0.1)' }}>
              <TableRow>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Drawing Label
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Quantity
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Manufacturer
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Product Details
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Unit Cost
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Total Cost
                </TableCell>
                <TableCell sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                  Actions
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {takeoffItems.map((item) => (
                <TableRow key={item.id} hover>
                  <TableCell>
                    <Typography variant="body1" sx={{ color: colors.richBlack, fontWeight: 'medium' }}>
                      {item.drawing_label}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body1" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                        {item.quantity} {item.unit}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body1" sx={{ color: colors.richBlack }}>
                      {item.manufacturer}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box>
                      <Typography variant="body2" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                        {item.product_number}
                      </Typography>
                      <Typography variant="caption" sx={{ color: colors.gray }}>
                        {item.color && `${item.color} - `}{item.description}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body1" sx={{ color: colors.richBlack }}>
                      ${item.unit_cost.toFixed(2)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body1" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                      ${(item.total_cost || 0).toFixed(2)}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Box sx={{ display: 'flex', gap: 1 }}>
                      <Tooltip title="Edit">
                        <IconButton
                          size="small"
                          onClick={() => handleEdit(item)}
                          sx={{ color: colors.richBlack, '&:hover': { color: colors.gold } }}
                        >
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton
                          size="small"
                          onClick={() => handleDelete(item.id!)}
                          sx={{ color: '#f44336', '&:hover': { bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Box>
                  </TableCell>
                </TableRow>
              ))}
              {takeoffItems.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} sx={{ textAlign: 'center', py: 4 }}>
                    <Typography variant="body1" sx={{ color: colors.gray }}>
                      No takeoff items yet. Click "Add Item" to get started.
                    </Typography>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {takeoffItems.length > 0 && (
          <Box sx={{ p: 2, bgcolor: 'rgba(212, 191, 145, 0.05)' }}>
            <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold', textAlign: 'right' }}>
              Total Cost: ${totalCost.toFixed(2)}
            </Typography>
          </Box>
        )}
      </Paper>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onClose={handleCloseDialog} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: colors.richBlack, color: colors.white }}>
          {editingItem ? 'Edit Takeoff Item' : 'Add Takeoff Item'}
        </DialogTitle>
        <DialogContent sx={{ mt: 2 }}>
          <Grid container spacing={2}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Drawing Label"
                value={formData.drawing_label}
                onChange={(e) => setFormData({...formData, drawing_label: e.target.value})}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                label="Quantity"
                type="number"
                value={formData.quantity}
                onChange={(e) => setFormData({...formData, quantity: parseFloat(e.target.value) || 0})}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12} md={3}>
              <TextField
                fullWidth
                select
                label="Unit"
                value={formData.unit}
                onChange={(e) => setFormData({...formData, unit: e.target.value})}
                SelectProps={{ native: true }}
                sx={{ mb: 2 }}
              >
                {units.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Manufacturer"
                value={formData.manufacturer}
                onChange={(e) => setFormData({...formData, manufacturer: e.target.value})}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Product Number"
                value={formData.product_number}
                onChange={(e) => setFormData({...formData, product_number: e.target.value})}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Color"
                value={formData.color}
                onChange={(e) => setFormData({...formData, color: e.target.value})}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Unit Cost"
                type="number"
                value={formData.unit_cost}
                onChange={(e) => setFormData({...formData, unit_cost: parseFloat(e.target.value) || 0})}
                InputProps={{
                  startAdornment: <Typography sx={{ mr: 1 }}>$</Typography>
                }}
                sx={{ mb: 2 }}
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Description"
                multiline
                rows={2}
                value={formData.description}
                onChange={(e) => setFormData({...formData, description: e.target.value})}
                sx={{ mb: 2 }}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button 
            onClick={handleCloseDialog}
            startIcon={<CancelIcon />}
          >
            Cancel
          </Button>
          <Button 
            variant="contained" 
            onClick={handleSave}
            startIcon={<SaveIcon />}
            sx={{
              backgroundColor: colors.gold,
              color: colors.richBlack,
              '&:hover': { backgroundColor: colors.gold + 'CC' }
            }}
          >
            {editingItem ? 'Update' : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default TakeoffTab;
