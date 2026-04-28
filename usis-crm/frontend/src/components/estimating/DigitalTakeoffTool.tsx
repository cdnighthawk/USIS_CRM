import React, { useState, useEffect, useRef } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  Button,
  Grid,
  Paper,
  Toolbar,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  List,
  ListItem,
  ListItemText,
  ListItemSecondaryAction,
  Divider,
  Alert,
  Fab,
  Drawer,
  AppBar,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Chip,
} from '@mui/material';
import {
  Upload as UploadIcon,
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  OpenWith as PanIcon,
  Straighten as RulerIcon,
  CropFree as AreaIcon,
  RadioButtonUnchecked as CircleIcon,
  Delete as DeleteIcon,
  Save as SaveIcon,
  Layers as LayersIcon,
  CenterFocusStrong as CenterIcon,
  Edit as EditIcon,
  Visibility as VisibilityIcon,
  VisibilityOff as VisibilityOffIcon,
} from '@mui/icons-material';

interface TakeoffFile {
  id: string;
  name: string;
  file_path: string;
  file_type: string;
  file_size: number;
  created_at: string;
}

interface Measurement {
  id: string;
  takeoff_id: string;
  layer_name: string;
  measurement_type: 'LINEAR' | 'AREA' | 'COUNT';
  coordinates: number[][];
  length_ft?: number;
  area_sqft?: number;
  count?: number;
  unit_cost?: number;
  total_cost?: number;
  notes?: string;
  csi_code?: string;
  color?: string;
  visible: boolean;
}

interface Layer {
  name: string;
  color: string;
  visible: boolean;
  measurements: Measurement[];
}

const DigitalTakeoffTool: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [context, setContext] = useState<CanvasRenderingContext2D | null>(null);
  const [currentFile, setCurrentFile] = useState<TakeoffFile | null>(null);
  const [currentImage, setCurrentImage] = useState<HTMLImageElement | null>(null);
  const [measurements, setMeasurements] = useState<Measurement[]>([]);
  const [layers, setLayers] = useState<Layer[]>([
    { name: 'Foundation', color: '#FF0000', visible: true, measurements: [] },
    { name: 'Walls', color: '#00FF00', visible: true, measurements: [] },
    { name: 'Roof', color: '#0000FF', visible: true, measurements: [] },
    { name: 'Electrical', color: '#FFFF00', visible: true, measurements: [] },
    { name: 'Plumbing', color: '#FF00FF', visible: true, measurements: [] },
  ]);
  
  // Tool states
  const [currentTool, setCurrentTool] = useState<'pan' | 'linear' | 'area' | 'count'>('pan');
  const [currentLayer, setCurrentLayer] = useState('Foundation');
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPath, setCurrentPath] = useState<number[][]>([]);
  const [scaleRatio, setScaleRatio] = useState(1); // pixels per foot
  
  // UI states
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [measurementDialogOpen, setMeasurementDialogOpen] = useState(false);
  const [selectedMeasurement, setSelectedMeasurement] = useState<Measurement | null>(null);
  const [alert, setAlert] = useState<{ type: 'success' | 'error' | 'info' | 'warning'; message: string } | null>(null);

  // Form data for new measurements
  const [measurementForm, setMeasurementForm] = useState({
    notes: '',
    unit_cost: 0,
    csi_code: '',
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    setContext(ctx);

    // Set canvas size
    canvas.width = 800;
    canvas.height = 600;

    // Add event listeners
    canvas.addEventListener('mousedown', handleMouseDown);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseup', handleMouseUp);
    canvas.addEventListener('wheel', handleWheel);

    return () => {
      canvas.removeEventListener('mousedown', handleMouseDown);
      canvas.removeEventListener('mousemove', handleMouseMove);
      canvas.removeEventListener('mouseup', handleMouseUp);
      canvas.removeEventListener('wheel', handleWheel);
    };
  }, [currentTool, isDrawing, currentPath]);

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/takeoffs/upload', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) throw new Error('Failed to upload file');
      
      const data = await response.json();
      setCurrentFile(data.file);
      
      // Load image
      const img = new Image();
      img.onload = () => {
        setCurrentImage(img);
        redrawCanvas(img);
      };
      img.src = data.file.file_path;
      
      setAlert({ type: 'success', message: 'File uploaded successfully' });
    } catch (error) {
      console.error('Error uploading file:', error);
      setAlert({ type: 'error', message: 'Failed to upload file' });
    }
  };

  const redrawCanvas = (image?: HTMLImageElement) => {
    if (!context || !canvasRef.current) return;
    
    const canvas = canvasRef.current;
    const ctx = context;
    
    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // Draw image if available
    const img = image || currentImage;
    if (img) {
      ctx.save();
      ctx.translate(offset.x, offset.y);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    }
    
    // Draw measurements
    measurements.forEach(measurement => {
      const layer = layers.find(l => l.name === measurement.layer_name);
      if (!layer?.visible) return;
      
      ctx.strokeStyle = measurement.color || layer.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      if (measurement.coordinates.length > 0) {
        const [startX, startY] = measurement.coordinates[0];
        ctx.moveTo(startX * scale + offset.x, startY * scale + offset.y);
        
        measurement.coordinates.slice(1).forEach(([x, y]) => {
          ctx.lineTo(x * scale + offset.x, y * scale + offset.y);
        });
        
        if (measurement.measurement_type === 'AREA') {
          ctx.closePath();
          ctx.fillStyle = measurement.color || layer.color + '20';
          ctx.fill();
        }
        
        ctx.stroke();
      }
    });
    
    // Draw current path while drawing
    if (isDrawing && currentPath.length > 0) {
      const layer = layers.find(l => l.name === currentLayer);
      ctx.strokeStyle = layer?.color || '#000000';
      ctx.lineWidth = 2;
      ctx.beginPath();
      
      const [startX, startY] = currentPath[0];
      ctx.moveTo(startX, startY);
      
      currentPath.slice(1).forEach(([x, y]) => {
        ctx.lineTo(x, y);
      });
      
      ctx.stroke();
    }
  };

  const handleMouseDown = (event: MouseEvent) => {
    if (currentTool === 'pan') return;
    
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - offset.x) / scale;
    const y = (event.clientY - rect.top - offset.y) / scale;
    
    setIsDrawing(true);
    setCurrentPath([[x, y]]);
  };

  const handleMouseMove = (event: MouseEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left - offset.x) / scale;
    const y = (event.clientY - rect.top - offset.y) / scale;
    
    if (currentTool === 'pan' && isDrawing) {
      const deltaX = event.movementX;
      const deltaY = event.movementY;
      setOffset(prev => ({ x: prev.x + deltaX, y: prev.y + deltaY }));
      redrawCanvas();
      return;
    }
    
    if (isDrawing && currentTool !== 'pan') {
      if (currentTool === 'linear' || currentTool === 'area') {
        setCurrentPath(prev => [...prev, [x, y]]);
      }
      redrawCanvas();
    }
  };

  const handleMouseUp = () => {
    if (!isDrawing) return;
    
    if (currentPath.length > 1) {
      const measurement = createMeasurement(currentPath);
      setSelectedMeasurement(measurement);
      setMeasurementDialogOpen(true);
    }
    
    setIsDrawing(false);
    setCurrentPath([]);
  };

  const handleWheel = (event: WheelEvent) => {
    event.preventDefault();
    const delta = event.deltaY > 0 ? 0.9 : 1.1;
    setScale(prev => Math.max(0.1, Math.min(5, prev * delta)));
    redrawCanvas();
  };

  const createMeasurement = (coordinates: number[][]): Measurement => {
    const layer = layers.find(l => l.name === currentLayer);
    let length_ft, area_sqft, count;
    
    if (currentTool === 'linear') {
      length_ft = calculateLength(coordinates) / scaleRatio;
    } else if (currentTool === 'area') {
      area_sqft = calculateArea(coordinates) / (scaleRatio * scaleRatio);
    } else if (currentTool === 'count') {
      count = 1;
    }
    
    return {
      id: Date.now().toString(),
      takeoff_id: currentFile?.id || '',
      layer_name: currentLayer,
      measurement_type: currentTool.toUpperCase() as 'LINEAR' | 'AREA' | 'COUNT',
      coordinates,
      length_ft,
      area_sqft,
      count,
      unit_cost: 0,
      total_cost: 0,
      notes: '',
      csi_code: '',
      color: layer?.color,
      visible: true,
    };
  };

  const calculateLength = (coordinates: number[][]): number => {
    let length = 0;
    for (let i = 1; i < coordinates.length; i++) {
      const [x1, y1] = coordinates[i - 1];
      const [x2, y2] = coordinates[i];
      length += Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
    }
    return length;
  };

  const calculateArea = (coordinates: number[][]): number => {
    if (coordinates.length < 3) return 0;
    
    let area = 0;
    for (let i = 0; i < coordinates.length; i++) {
      const j = (i + 1) % coordinates.length;
      area += coordinates[i][0] * coordinates[j][1];
      area -= coordinates[j][0] * coordinates[i][1];
    }
    return Math.abs(area) / 2;
  };

  const saveMeasurement = async () => {
    if (!selectedMeasurement) return;
    
    const measurementData = {
      ...selectedMeasurement,
      ...measurementForm,
      total_cost: selectedMeasurement.length_ft 
        ? selectedMeasurement.length_ft * measurementForm.unit_cost
        : selectedMeasurement.area_sqft 
          ? selectedMeasurement.area_sqft * measurementForm.unit_cost
          : measurementForm.unit_cost,
    };
    
    try {
      const response = await fetch('/api/takeoffs/measurements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(measurementData),
      });
      
      if (!response.ok) throw new Error('Failed to save measurement');
      
      const savedMeasurement = await response.json();
      setMeasurements(prev => [...prev, savedMeasurement]);
      
      setAlert({ type: 'success', message: 'Measurement saved successfully' });
      setMeasurementDialogOpen(false);
      setSelectedMeasurement(null);
      setMeasurementForm({ notes: '', unit_cost: 0, csi_code: '' });
      
      redrawCanvas();
    } catch (error) {
      console.error('Error saving measurement:', error);
      setAlert({ type: 'error', message: 'Failed to save measurement' });
    }
  };

  const toggleLayerVisibility = (layerName: string) => {
    setLayers(prev => prev.map(layer => 
      layer.name === layerName 
        ? { ...layer, visible: !layer.visible }
        : layer
    ));
    redrawCanvas();
  };

  const renderToolbar = () => (
    <Paper sx={{ p: 1, mb: 2 }}>
      <Toolbar variant="dense">
        <input
          accept="image/*,.pdf,.dwg,.dxf"
          style={{ display: 'none' }}
          id="file-upload"
          type="file"
          onChange={handleFileUpload}
        />
        <label htmlFor="file-upload">
          <Button variant="outlined" startIcon={<UploadIcon />} component="span" sx={{ mr: 2 }}>
            Upload Plan
          </Button>
        </label>
        
        <Divider orientation="vertical" sx={{ mx: 2 }} />
        
        <Tooltip title="Pan">
          <IconButton 
            color={currentTool === 'pan' ? 'primary' : 'default'}
            onClick={() => setCurrentTool('pan')}
          >
            <PanIcon />
          </IconButton>
        </Tooltip>
        
        <Tooltip title="Linear Measurement">
          <IconButton 
            color={currentTool === 'linear' ? 'primary' : 'default'}
            onClick={() => setCurrentTool('linear')}
          >
            <RulerIcon />
          </IconButton>
        </Tooltip>
        
        <Tooltip title="Area Measurement">
          <IconButton 
            color={currentTool === 'area' ? 'primary' : 'default'}
            onClick={() => setCurrentTool('area')}
          >
            <AreaIcon />
          </IconButton>
        </Tooltip>
        
        <Tooltip title="Count">
          <IconButton 
            color={currentTool === 'count' ? 'primary' : 'default'}
            onClick={() => setCurrentTool('count')}
          >
            <CircleIcon />
          </IconButton>
        </Tooltip>
        
        <Divider orientation="vertical" sx={{ mx: 2 }} />
        
        <Tooltip title="Zoom In">
          <IconButton onClick={() => { setScale(prev => Math.min(5, prev * 1.2)); redrawCanvas(); }}>
            <ZoomInIcon />
          </IconButton>
        </Tooltip>
        
        <Tooltip title="Zoom Out">
          <IconButton onClick={() => { setScale(prev => Math.max(0.1, prev * 0.8)); redrawCanvas(); }}>
            <ZoomOutIcon />
          </IconButton>
        </Tooltip>
        
        <Tooltip title="Center View">
          <IconButton onClick={() => { setOffset({ x: 0, y: 0 }); setScale(1); redrawCanvas(); }}>
            <CenterIcon />
          </IconButton>
        </Tooltip>
        
        <Divider orientation="vertical" sx={{ mx: 2 }} />
        
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Layer</InputLabel>
          <Select
            value={currentLayer}
            onChange={(e) => setCurrentLayer(e.target.value)}
            label="Layer"
          >
            {layers.map(layer => (
              <MenuItem key={layer.name} value={layer.name}>
                <Box sx={{ display: 'flex', alignItems: 'center' }}>
                  <Box
                    sx={{
                      width: 16,
                      height: 16,
                      backgroundColor: layer.color,
                      borderRadius: '50%',
                      mr: 1,
                    }}
                  />
                  {layer.name}
                </Box>
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        
        <Box sx={{ flexGrow: 1 }} />
        
        <Button startIcon={<SaveIcon />} onClick={() => console.log('Save takeoff')}>
          Save
        </Button>
      </Toolbar>
    </Paper>
  );

  const renderLayersPanel = () => (
    <Card>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Layers
        </Typography>
        <List dense>
          {layers.map((layer) => (
            <ListItem key={layer.name}>
              <Box
                sx={{
                  width: 16,
                  height: 16,
                  backgroundColor: layer.color,
                  borderRadius: '50%',
                  mr: 2,
                }}
              />
              <ListItemText primary={layer.name} />
              <ListItemSecondaryAction>
                <IconButton 
                  size="small" 
                  onClick={() => toggleLayerVisibility(layer.name)}
                >
                  {layer.visible ? <VisibilityIcon /> : <VisibilityOffIcon />}
                </IconButton>
              </ListItemSecondaryAction>
            </ListItem>
          ))}
        </List>
      </CardContent>
    </Card>
  );

  const renderMeasurementsPanel = () => (
    <Card sx={{ mt: 2 }}>
      <CardContent>
        <Typography variant="h6" gutterBottom>
          Measurements
        </Typography>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Layer</TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Value</TableCell>
                <TableCell>Cost</TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {measurements.map((measurement) => (
                <TableRow key={measurement.id}>
                  <TableCell>
                    <Chip 
                      size="small" 
                      label={measurement.layer_name}
                      sx={{ backgroundColor: measurement.color }}
                    />
                  </TableCell>
                  <TableCell>{measurement.measurement_type}</TableCell>
                  <TableCell>
                    {measurement.length_ft && `${measurement.length_ft.toFixed(2)} ft`}
                    {measurement.area_sqft && `${measurement.area_sqft.toFixed(2)} sq ft`}
                    {measurement.count && `${measurement.count} ea`}
                  </TableCell>
                  <TableCell>
                    ${measurement.total_cost?.toFixed(2) || '0.00'}
                  </TableCell>
                  <TableCell>
                    <IconButton size="small">
                      <EditIcon />
                    </IconButton>
                    <IconButton size="small">
                      <DeleteIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </CardContent>
    </Card>
  );

  return (
    <Box sx={{ display: 'flex', height: '100vh' }}>
      {alert && (
        <Alert 
          severity={alert.type} 
          onClose={() => setAlert(null)} 
          sx={{ position: 'absolute', top: 16, right: 16, zIndex: 1000 }}
        >
          {alert.message}
        </Alert>
      )}
      
      {/* Side Panel */}
      <Drawer
        variant="persistent"
        anchor="right"
        open={drawerOpen}
        sx={{
          width: 300,
          flexShrink: 0,
          '& .MuiDrawer-paper': {
            width: 300,
            boxSizing: 'border-box',
          },
        }}
      >
        <Box sx={{ p: 2 }}>
          {renderLayersPanel()}
          {renderMeasurementsPanel()}
        </Box>
      </Drawer>

      {/* Main Canvas Area */}
      <Box sx={{ flexGrow: 1, p: 2 }}>
        <AppBar position="static" color="transparent" elevation={0}>
          <Typography variant="h4" component="h1" gutterBottom>
            Digital Takeoff Tool
          </Typography>
        </AppBar>
        
        {renderToolbar()}
        
        <Paper sx={{ p: 2, display: 'flex', justifyContent: 'center' }}>
          <canvas
            ref={canvasRef}
            style={{
              border: '1px solid #ccc',
              cursor: currentTool === 'pan' ? 'grab' : 'crosshair',
            }}
          />
        </Paper>
      </Box>

      {/* Measurement Dialog */}
      <Dialog 
        open={measurementDialogOpen} 
        onClose={() => setMeasurementDialogOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Add Measurement Details</DialogTitle>
        <DialogContent>
          <Grid container spacing={2} sx={{ mt: 1 }}>
            {selectedMeasurement && (
              <>
                <Grid item xs={12}>
                  <Typography variant="body2" color="text.secondary">
                    Layer: {selectedMeasurement.layer_name} | 
                    Type: {selectedMeasurement.measurement_type}
                    {selectedMeasurement.length_ft && ` | Length: ${selectedMeasurement.length_ft.toFixed(2)} ft`}
                    {selectedMeasurement.area_sqft && ` | Area: ${selectedMeasurement.area_sqft.toFixed(2)} sq ft`}
                    {selectedMeasurement.count && ` | Count: ${selectedMeasurement.count}`}
                  </Typography>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Unit Cost ($)"
                    type="number"
                    value={measurementForm.unit_cost}
                    onChange={(e) => setMeasurementForm({ ...measurementForm, unit_cost: parseFloat(e.target.value) })}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="CSI Code"
                    value={measurementForm.csi_code}
                    onChange={(e) => setMeasurementForm({ ...measurementForm, csi_code: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    rows={3}
                    label="Notes"
                    value={measurementForm.notes}
                    onChange={(e) => setMeasurementForm({ ...measurementForm, notes: e.target.value })}
                  />
                </Grid>
                <Grid item xs={12}>
                  <Typography variant="body2">
                    Total Cost: ${((selectedMeasurement.length_ft || selectedMeasurement.area_sqft || 1) * measurementForm.unit_cost).toFixed(2)}
                  </Typography>
                </Grid>
              </>
            )}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setMeasurementDialogOpen(false)}>Cancel</Button>
          <Button onClick={saveMeasurement} variant="contained">
            Save Measurement
          </Button>
        </DialogActions>
      </Dialog>

      {/* Toggle Panel Fab */}
      <Fab
        size="small"
        color="primary"
        sx={{ position: 'fixed', bottom: 16, right: drawerOpen ? 316 : 16 }}
        onClick={() => setDrawerOpen(!drawerOpen)}
      >
        <LayersIcon />
      </Fab>
    </Box>
  );
};

export default DigitalTakeoffTool;
