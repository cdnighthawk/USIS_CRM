import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  TextField,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControlLabel,
  Switch,
  Chip,
  Alert,
  Pagination,
  Tabs,
  Tab,
  Grid,
  Accordion,
  AccordionSummary,
  AccordionDetails,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Upload as UploadIcon,
  Download as DownloadIcon,
  Search as SearchIcon,
  ExpandMore as ExpandMoreIcon,
  Folder as FolderIcon,
  Description as DescriptionIcon,
} from '@mui/icons-material';

interface CSICode {
  id: string;
  code: string;
  title: string;
  description: string;
  level: number;
  parent_id: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

interface CSICodeWithChildren extends CSICode {
  children: CSICodeWithChildren[];
}

interface CSICodeFormData {
  code: string;
  title: string;
  description: string;
  parent_id: string | null;
  is_active: boolean;
}

const CSICodesManager: React.FC = () => {
  const [allCodes, setAllCodes] = useState<CSICode[]>([]);
  const [filteredCodes, setFilteredCodes] = useState<CSICode[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [activeTab, setActiveTab] = useState(0);
  
  // Dialog states
  const [openDialog, setOpenDialog] = useState(false);
  const [dialogMode, setDialogMode] = useState<'add' | 'edit'>('add');
  const [selectedCode, setSelectedCode] = useState<CSICode | null>(null);
  const [formData, setFormData] = useState<CSICodeFormData>({
    code: '',
    title: '',
    description: '',
    parent_id: null,
    is_active: true,
  });

  // Alert states
  const [alert, setAlert] = useState<{ type: 'success' | 'error' | 'info' | 'warning'; message: string } | null>(null);

  useEffect(() => {
    fetchCSICodes();
  }, [currentPage, searchTerm, selectedLevel]);

  const fetchCSICodes = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: currentPage.toString(),
        limit: '50',
      });

      if (searchTerm) params.append('search', searchTerm);
      if (selectedLevel !== null) params.append('level', selectedLevel.toString());

      const response = await fetch(`/api/csi-codes?${params}`, {
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('authToken')}`,
          'Content-Type': 'application/json',
        },
      });
      
      if (!response.ok) {
        if (response.status === 401) {
          setAlert({ type: 'error', message: 'Please log in to access CSI codes' });
        } else {
          throw new Error('Failed to fetch CSI codes');
        }
        return;
      }
      
      const data = await response.json();
      setAllCodes(data.codes || []);
      setFilteredCodes(data.codes || []);
      setTotalPages(data.totalPages || 1);
    } catch (error) {
      console.error('Error fetching CSI codes:', error);
      setAlert({ type: 'error', message: 'Failed to fetch CSI codes. Please check your connection.' });
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (event: React.ChangeEvent<HTMLInputElement>) => {
    setSearchTerm(event.target.value);
    setCurrentPage(1);
  };

  const handleLevelFilter = (level: number | null) => {
    setSelectedLevel(level);
    setCurrentPage(1);
  };

  const handleAddCode = () => {
    setDialogMode('add');
    setFormData({
      code: '',
      title: '',
      description: '',
      parent_id: null,
      is_active: true,
    });
    setOpenDialog(true);
  };

  const handleEditCode = (code: CSICode) => {
    setDialogMode('edit');
    setSelectedCode(code);
    setFormData({
      code: code.code,
      title: code.title,
      description: code.description,
      parent_id: code.parent_id,
      is_active: code.is_active,
    });
    setOpenDialog(true);
  };

  const handleSubmitCode = async () => {
    try {
      const url = dialogMode === 'add' ? '/api/csi-codes' : `/api/csi-codes/${selectedCode?.id}`;
      const method = dialogMode === 'add' ? 'POST' : 'PUT';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to save CSI code');
      }

      setAlert({ type: 'success', message: `CSI code ${dialogMode === 'add' ? 'added' : 'updated'} successfully` });
      setOpenDialog(false);
      fetchCSICodes();
    } catch (error) {
      console.error('Error saving CSI code:', error);
      setAlert({ type: 'error', message: error instanceof Error ? error.message : 'Failed to save CSI code' });
    }
  };

  const handleDeleteCode = async (id: string) => {
    if (!confirm('Are you sure you want to delete this CSI code?')) return;

    try {
      const response = await fetch(`/api/csi-codes/${id}`, { method: 'DELETE' });
      if (!response.ok) throw new Error('Failed to delete CSI code');
      
      setAlert({ type: 'success', message: 'CSI code deleted successfully' });
      fetchCSICodes();
    } catch (error) {
      console.error('Error deleting CSI code:', error);
      setAlert({ type: 'error', message: 'Failed to delete CSI code' });
    }
  };

  const handleCSVUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('file', file);

    fetch('/api/csi-codes/import', {
      method: 'POST',
      body: formData,
    })
    .then(response => response.json())
    .then(data => {
      setAlert({ type: 'success', message: `Imported ${data.imported} CSI codes successfully` });
      fetchCSICodes();
    })
    .catch(error => {
      console.error('Error importing CSV:', error);
      setAlert({ type: 'error', message: 'Failed to import CSV file' });
    });
  };

  const handleCSVExport = () => {
    window.open('/api/csi-codes/export', '_blank');
  };

  const renderHierarchicalView = () => {
    const organizeHierarchy = (codes: CSICode[]): CSICodeWithChildren[] => {
      const codeMap = new Map<string, CSICodeWithChildren>(
        codes.map(code => [code.id, { ...code, children: [] }])
      );
      const roots: CSICodeWithChildren[] = [];

      codes.forEach(code => {
        const codeWithChildren = codeMap.get(code.id);
        if (code.parent_id && codeMap.has(code.parent_id)) {
          const parent = codeMap.get(code.parent_id);
          if (parent && codeWithChildren) {
            parent.children.push(codeWithChildren);
          }
        } else if (codeWithChildren) {
          roots.push(codeWithChildren);
        }
      });

      return roots;
    };

    const renderCodeNode = (code: CSICodeWithChildren, depth = 0) => (
      <Accordion key={code.id} sx={{ ml: depth * 2 }}>
        <AccordionSummary expandIcon={code.children.length > 0 ? <ExpandMoreIcon /> : null}>
          <Box sx={{ display: 'flex', alignItems: 'center', width: '100%' }}>
            {code.children.length > 0 ? <FolderIcon sx={{ mr: 1 }} /> : <DescriptionIcon sx={{ mr: 1 }} />}
            <Typography sx={{ fontWeight: 'bold', mr: 2 }}>{code.code}</Typography>
            <Typography sx={{ flexGrow: 1 }}>{code.title}</Typography>
            <Chip 
              label={`Level ${code.level}`} 
              size="small" 
              color="primary" 
              sx={{ mr: 1 }}
            />
            {!code.is_active && (
              <Chip label="Inactive" size="small" color="error" sx={{ mr: 1 }} />
            )}
            <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleEditCode(code); }}>
              <EditIcon />
            </IconButton>
            <IconButton size="small" onClick={(e) => { e.stopPropagation(); handleDeleteCode(code.id); }}>
              <DeleteIcon />
            </IconButton>
          </Box>
        </AccordionSummary>
        {code.children.length > 0 && (
          <AccordionDetails>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
              {code.description}
            </Typography>
            {code.children.map((child: any) => renderCodeNode(child, depth + 1))}
          </AccordionDetails>
        )}
      </Accordion>
    );

    const hierarchy = organizeHierarchy(filteredCodes);
    return hierarchy.map(code => renderCodeNode(code));
  };

  const renderTableView = () => (
    <TableContainer component={Paper}>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            <TableCell>Title</TableCell>
            <TableCell>Level</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Created</TableCell>
            <TableCell>Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {filteredCodes.map((code) => (
            <TableRow key={code.id}>
              <TableCell>
                <Typography variant="body2" sx={{ fontFamily: 'monospace', fontWeight: 'bold' }}>
                  {code.code}
                </Typography>
              </TableCell>
              <TableCell>
                <Typography variant="body2">{code.title}</Typography>
                {code.description && (
                  <Typography variant="caption" color="text.secondary" display="block">
                    {code.description.substring(0, 100)}...
                  </Typography>
                )}
              </TableCell>
              <TableCell>
                <Chip label={`Level ${code.level}`} size="small" color="primary" />
              </TableCell>
              <TableCell>
                <Chip 
                  label={code.is_active ? 'Active' : 'Inactive'} 
                  size="small" 
                  color={code.is_active ? 'success' : 'error'} 
                />
              </TableCell>
              <TableCell>
                <Typography variant="caption">
                  {new Date(code.created_at).toLocaleDateString()}
                </Typography>
              </TableCell>
              <TableCell>
                <IconButton size="small" onClick={() => handleEditCode(code)}>
                  <EditIcon />
                </IconButton>
                <IconButton size="small" onClick={() => handleDeleteCode(code.id)}>
                  <DeleteIcon />
                </IconButton>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );

  return (
    <Box sx={{ p: 3 }}>
        {alert && (
          <Alert severity={alert.type} onClose={() => setAlert(null)} sx={{ mb: 2 }}>
            {alert.message}
          </Alert>
        )}

        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="h4" component="h1" gutterBottom>
              CSI MasterFormat Code Management
            </Typography>
            <Typography variant="body1" color="text.secondary" gutterBottom>
              Manage Construction Specifications Institute (CSI) MasterFormat codes for estimating.
            </Typography>

            <Grid container spacing={2} alignItems="center" sx={{ mt: 2 }}>
              <Grid item xs={12} md={4}>
                <TextField
                  fullWidth
                  placeholder="Search codes or titles..."
                  value={searchTerm}
                  onChange={handleSearch}
                  InputProps={{
                    startAdornment: <SearchIcon sx={{ mr: 1, color: 'action.active' }} />,
                  }}
                />
              </Grid>
              <Grid item xs={12} md={2}>
                <Button
                  variant="contained"
                  startIcon={<AddIcon />}
                  onClick={handleAddCode}
                  fullWidth
                >
                  Add Code
                </Button>
              </Grid>
              <Grid item xs={12} md={3}>
                <input
                  accept=".csv"
                  style={{ display: 'none' }}
                  id="csv-upload"
                  type="file"
                  onChange={handleCSVUpload}
                />
                <label htmlFor="csv-upload">
                  <Button variant="outlined" startIcon={<UploadIcon />} component="span" sx={{ mr: 1 }}>
                    Import CSV
                  </Button>
                </label>
                <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleCSVExport}>
                  Export CSV
                </Button>
              </Grid>
              <Grid item xs={12} md={3}>
                <Box sx={{ display: 'flex', gap: 1 }}>
                  {[1, 2, 3, 4, 5].map(level => (
                    <Button
                      key={level}
                      size="small"
                      variant={selectedLevel === level ? 'contained' : 'outlined'}
                      onClick={() => handleLevelFilter(selectedLevel === level ? null : level)}
                    >
                      L{level}
                    </Button>
                  ))}
                  {selectedLevel && (
                    <Button size="small" onClick={() => handleLevelFilter(null)}>
                      Clear
                    </Button>
                  )}
                </Box>
              </Grid>
            </Grid>

            <Box sx={{ mt: 3 }}>
              <Tabs value={activeTab} onChange={(_, newValue) => setActiveTab(newValue)}>
                <Tab label="Hierarchical View" />
                <Tab label="Table View" />
              </Tabs>
            </Box>
          </CardContent>
        </Card>

        {loading ? (
          <Typography>Loading CSI codes...</Typography>
        ) : (
          <>
            {activeTab === 0 ? renderHierarchicalView() : renderTableView()}
            
            <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}>
              <Pagination
                count={totalPages}
                page={currentPage}
                onChange={(_, value) => setCurrentPage(value)}
                color="primary"
              />
            </Box>
          </>
        )}

        {/* Add/Edit Dialog */}
        <Dialog open={openDialog} onClose={() => setOpenDialog(false)} maxWidth="md" fullWidth>
          <DialogTitle>
            {dialogMode === 'add' ? 'Add CSI Code' : 'Edit CSI Code'}
          </DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={12} md={6}>
                <TextField
                  fullWidth
                  label="CSI Code"
                  value={formData.code}
                  onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                  placeholder="e.g., 03 30 00"
                  helperText="Enter CSI MasterFormat code (e.g., 03 30 00)"
                />
              </Grid>
              <Grid item xs={12} md={6}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={formData.is_active}
                      onChange={(e) => setFormData({ ...formData, is_active: e.target.checked })}
                    />
                  }
                  label="Active"
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g., Cast-in-Place Concrete"
                />
              </Grid>
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  multiline
                  rows={4}
                  label="Description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Detailed description of the CSI code..."
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setOpenDialog(false)}>Cancel</Button>
            <Button 
              onClick={handleSubmitCode} 
              variant="contained"
              disabled={!formData.code || !formData.title}
            >
              {dialogMode === 'add' ? 'Add Code' : 'Update Code'}
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
  );
};

export default CSICodesManager;
