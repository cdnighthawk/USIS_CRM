import React, { useState, useEffect, useMemo } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
// import 'react-pdf/dist/esm/Page/AnnotationLayer.css';
// import 'react-pdf/dist/esm/Page/TextLayer.css';
import {
  Box,
  Paper,
  Typography,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  IconButton,
  Alert,
  CircularProgress,
  Tooltip,
  Stack,
  ToggleButtonGroup,
  ToggleButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow
} from '@mui/material';
import {
  Add as AddIcon,
  PictureAsPdf as PdfIcon,
  Folder as FolderIcon,
  Upload as UploadIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Search as SearchIcon,
  ExpandMore as ExpandMoreIcon,
  Visibility as ViewIcon,
  Save as SaveIcon,
  ContentCut as SplitIcon
} from '@mui/icons-material';

// PDF.js worker setup
pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

// Helper to format file size
function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Types
type Drawing = {
  id: string;
  drawing_name: string;
  drawing_number?: string;
  description?: string;
  file_path: string;
  file_size: number;
  revision?: string;
  discipline?: string;
};
type GroupedDrawings = { [setName: string]: Drawing[] };

// Default state objects to prevent React error #310
const defaultGroupedDrawings: GroupedDrawings = {};
const defaultSplitData: { file: File | null } = { file: null };

const DrawingsTab: React.FC<{ projectId: string }> = ({ projectId }) => {
  // State
  const [tab, setTab] = useState<'drawings' | 'pdf-viewer'>('drawings');
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [groupedDrawings, setGroupedDrawings] = useState<GroupedDrawings>(defaultGroupedDrawings);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'original' | 'split'>('original');
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [splitDialogOpen, setSplitDialogOpen] = useState(false);
  const [splitNamingDialogOpen, setSplitNamingDialogOpen] = useState(false);
  const [splitData, setSplitData] = useState<{ file: File | null }>(defaultSplitData);
  const [splitting, setSplitting] = useState(false);
  const [splitPages, setSplitPages] = useState<any[]>([]);
  const [editDrawing, setEditDrawing] = useState<Drawing | null>(null);
  const [pdfToView, setPdfToView] = useState<Drawing | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [numPages, setNumPages] = useState<number | null>(null);

  // Fetch drawings
  const fetchDrawings = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:3001/api/drawings/${projectId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch drawings');
      const data = await res.json();
      // Backend returns an object grouped by revision/set name
      // Flatten all arrays into a single array for setDrawings
      const drawingsArray = Object.values(data).flat() as Drawing[];
      setDrawings(drawingsArray);
      // Keep groupedDrawings as returned for UI grouping
      setGroupedDrawings(data);
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrawings();
    // eslint-disable-next-line
  }, [projectId]);

  // PDF Viewer
  const openPdfViewer = (drawing: Drawing) => {
    setPdfToView(drawing);
    setTab('pdf-viewer');
    setPageNumber(1);
    setNumPages(null);
  };
  const closePdfViewer = () => {
    setTab('drawings');
    setPdfToView(null);
    setPageNumber(1);
    setNumPages(null);
  };

  // Upload
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const file = e.target.files[0];
    const formData = new FormData();
    formData.append('drawing', file);
    const token = localStorage.getItem('token');
    setLoading(true);
    setError(null);
    try {
      debugger;
      console.log('Uploading drawing:', file);
      const res = await fetch(`http://localhost:3001/api/drawings/${projectId}`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      console.log('Upload response status:', res.status);
      let responseData;
      try {
        responseData = await res.json();
      } catch (jsonErr) {
        responseData = null;
      }
      console.log('Upload response data:', responseData);
      if (!res.ok) throw new Error('Failed to upload drawing');
      setUploadDialogOpen(false);
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Unknown error');
      console.error('Upload error:', err);
    } finally {
      setLoading(false);
    }
  };

  // Edit
  const openEditDialog = (drawing: Drawing) => {
    setEditDrawing(drawing);
    setEditDialogOpen(true);
  };
  const handleEditSave = async () => {
    if (!editDrawing) return;
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:3001/api/drawings/${projectId}/${editDrawing.id}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(editDrawing)
      });
      if (!res.ok) throw new Error('Failed to update drawing');
      setEditDialogOpen(false);
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  // Delete
const handleDeleteDrawing = async (id: string) => {
    if (!window.confirm('Delete this drawing?')) return;
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:3001/api/drawings/${projectId}/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to delete drawing');
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  // Split PDF (analyze and upload)
  const getProjectNumber = () => `PRJ${projectId}`;
  const analyzePDFForSplitting = async () => {
    if (!splitData.file) return;
    setSplitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('pdf', splitData.file);
      const token = localStorage.getItem('token');
      const response = await fetch(`http://localhost:3001/api/drawings/${projectId}/analyze-pdf`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      if (!response.ok) throw new Error('Failed to analyze PDF');
      const result = await response.json();
      const projectNumber = getProjectNumber();
      const pages = Array.from({ length: result.pageCount }, (_, index) => ({
        pageNumber: index + 1,
        suggestedName: `${projectNumber}_Drawing_${String(index + 1).padStart(3, '0')}`,
        customName: ''
      }));
      setSplitPages(pages);
      setSplitDialogOpen(false);
      setSplitNamingDialogOpen(true);
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setSplitting(false);
    }
  };
  const updatePageName = (index: number, name: string) => {
    setSplitPages(pages => pages.map((p, i) => i === index ? { ...p, customName: name } : p));
  };
  const handleSplitAndUpload = async () => {
    setSplitting(true);
    setError(null);
    try {
      const formData = new FormData();
      formData.append('pdf', splitData.file!);
      // Send each page name as page_1_name, page_2_name, ...
      splitPages.forEach((p, idx) => {
        formData.append(`page_${idx + 1}_name`, p.customName || p.suggestedName);
      });
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:3001/api/drawings/${projectId}/split`, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${token}` },
        body: formData
      });
      if (!res.ok) throw new Error('Failed to split and upload');
      setSplitNamingDialogOpen(false);
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setSplitting(false);
    }
  };

  // Filtered drawings
  const filteredDrawings = useMemo(() => {
    if (!searchQuery) return groupedDrawings;
    const filtered: GroupedDrawings = {};
    Object.entries(groupedDrawings).forEach(([setName, drawings]) => {
      const matching = drawings.filter(drawing =>
        drawing.drawing_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        setName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        drawing.drawing_number?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        drawing.description?.toLowerCase().includes(searchQuery.toLowerCase())
      );
      if (matching.length > 0) filtered[setName] = matching;
    });
    return filtered;
  }, [groupedDrawings, searchQuery]);


  // Group drawings by discipline
  const drawingsByDiscipline = React.useMemo(() => {
    const groups: { [discipline: string]: Drawing[] } = {};
    drawings.forEach(drawing => {
      const key = drawing.discipline || 'Other';
      if (!groups[key]) groups[key] = [];
      groups[key].push(drawing);
    });
    return groups;
  }, [drawings]);

  // Render
  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box>
      {/* Tab Switcher */}
      <Box display="flex" alignItems="center" mb={2}>
        <Button
          variant={tab === 'drawings' ? 'contained' : 'outlined'}
          sx={{ mr: 2, bgcolor: tab === 'drawings' ? '#D4BF91' : undefined, color: '#1C2526' }}
          onClick={() => setTab('drawings')}
        >
          Drawings
        </Button>
        <Button
          variant={tab === 'pdf-viewer' ? 'contained' : 'outlined'}
          sx={{ bgcolor: tab === 'pdf-viewer' ? '#D4BF91' : undefined, color: '#1C2526' }}
          disabled={!pdfToView}
          onClick={() => pdfToView && setTab('pdf-viewer')}
        >
          PDF Viewer
        </Button>
      </Box>

      {tab === 'drawings' && (
        <>
          {/* Header with Search and Upload */}
          <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
            <Typography variant="h5" fontWeight="600" sx={{ color: '#1C2526' }}>
              Project Drawings
            </Typography>
            <Stack direction="row" spacing={2} alignItems="center">
              {/* View Mode Toggle */}
              <ToggleButtonGroup
                value={viewMode}
                exclusive
                onChange={(e, newMode) => newMode && setViewMode(newMode)}
                size="small"
                sx={{
                  '& .MuiToggleButton-root': {
                    color: '#1C2526',
                    borderColor: '#D4BF91',
                    '&.Mui-selected': {
                      bgcolor: '#D4BF91',
                      color: '#1C2526',
                      '&:hover': { bgcolor: '#c4af81' }
                    }
                  }
                }}
              >
                <ToggleButton value="original">Original PDFs</ToggleButton>
                <ToggleButton value="split">Split Pages</ToggleButton>
              </ToggleButtonGroup>
              <TextField
                size="small"
                placeholder="Search drawings..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                InputProps={{
                  startAdornment: <SearchIcon sx={{ color: 'text.secondary', mr: 1 }} />
                }}
                sx={{ minWidth: 250 }}
              />
              <Button
                variant="outlined"
                startIcon={<SplitIcon />}
                onClick={() => setSplitDialogOpen(true)}
                sx={{
                  borderColor: '#D4BF91',
                  color: '#1C2526',
                  '&:hover': { borderColor: '#1C2526', bgcolor: 'rgba(212,191,145,0.1)' }
                }}
              >
                Upload & Split PDF
              </Button>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={() => setUploadDialogOpen(true)}
                sx={{ bgcolor: '#D4BF91', color: '#1C2526', '&:hover': { bgcolor: '#c4af81' } }}
              >
                Upload Drawing
              </Button>
            </Stack>
          </Box>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
              {error}
            </Alert>
          )}

          {/* Drawings Table Grouped by Discipline */}
          {Object.keys(drawingsByDiscipline).length === 0 ? (
            <Paper sx={{ p: 4, textAlign: 'center' }}>
              <FolderIcon sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
              <Typography variant="h6" color="text.secondary" gutterBottom>
                No drawings found
              </Typography>
              <Typography color="text.secondary" paragraph>
                {searchQuery ? 'No drawings match your search criteria.' : 'Upload your first drawing to get started.'}
              </Typography>
              {!searchQuery && (
                <Button
                  variant="contained"
                  startIcon={<UploadIcon />}
                  onClick={() => setUploadDialogOpen(true)}
                >
                  Upload First Drawing
                </Button>
              )}
            </Paper>
          ) : (
            Object.entries(drawingsByDiscipline).map(([discipline, group]) => (
              <Box key={discipline} sx={{ mb: 4 }}>
                <Typography variant="h6" sx={{ mb: 1, color: '#1C2526' }}>{discipline}</Typography>
                <TableContainer component={Paper} sx={{ mb: 3 }}>
                  <Table>
                    <TableHead>
                      <TableRow>
    <TableCell>Name</TableCell>
    <TableCell>Number</TableCell>
    <TableCell>Description</TableCell>
    <TableCell>Revision</TableCell>
    <TableCell>Discipline</TableCell>
    <TableCell align="center">Actions</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {group
                        .sort((a, b) => a.drawing_name.localeCompare(b.drawing_name))
                        .map((drawing) => (
    <TableRow key={drawing.id} sx={{ height: 20 }}>
      <TableCell>{drawing.drawing_name}</TableCell>
      <TableCell>
        {drawing.drawing_number ? (
          <a
            href="#"
            style={{ color: '#1976d2', textDecoration: 'underline', cursor: 'pointer' }}
            onClick={e => {
              e.preventDefault();
              openPdfViewer(drawing);
            }}
          >
            {drawing.drawing_number}
          </a>
        ) : '-'}
      </TableCell>
      <TableCell>{drawing.description || '-'}</TableCell>
      <TableCell>{drawing.revision || '-'}</TableCell>
      <TableCell>{drawing.discipline || '-'}</TableCell>
      <TableCell align="center">
        <Tooltip title="View PDF">
          <IconButton size="small" color="primary" onClick={() => openPdfViewer(drawing)}>
            <ViewIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Edit drawing details">
          <IconButton size="small" onClick={() => openEditDialog(drawing)}>
            <EditIcon fontSize="small" />
          </IconButton>
        </Tooltip>
        <Tooltip title="Delete drawing">
          <IconButton size="small" color="error" onClick={() => handleDeleteDrawing(drawing.id)}>
            <DeleteIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </TableCell>
    </TableRow>
                        ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Box>
            ))
          )}
        </>
      )}

      {tab === 'pdf-viewer' && pdfToView && (
        <Box>
          <Box display="flex" alignItems="center" mb={2}>
            <Button onClick={closePdfViewer} sx={{ mr: 2 }}>Back to Drawings</Button>
            <Typography variant="h6" fontWeight="600">Viewing: {pdfToView.drawing_name}</Typography>
          </Box>
          <Box display="flex" alignItems="center" mb={2}>
            <Button
              onClick={() => setPageNumber(prev => Math.max(1, prev - 1))}
              disabled={pageNumber <= 1}
              sx={{ mr: 1 }}
            >Previous Page</Button>
            <Typography>Page {pageNumber} {numPages ? `of ${numPages}` : ''}</Typography>
            <Button
              onClick={() => setPageNumber(prev => (numPages ? Math.min(numPages, prev + 1) : prev + 1))}
              disabled={numPages ? pageNumber >= numPages : true}
              sx={{ ml: 1 }}
            >Next Page</Button>
          </Box>
          <Paper sx={{ p: 2, display: 'flex', justifyContent: 'center', minHeight: 600 }}>
            <Document
              file={`http://localhost:3001/uploads/${pdfToView.file_path.replace(/.*[\\/]/, '')}`}
              onLoadSuccess={({ numPages }) => setNumPages(numPages)}
              onLoadError={err => setError('Failed to load PDF: ' + err.message)}
              loading={<CircularProgress />}
            >
              <Page pageNumber={pageNumber} width={900} />
            </Document>
          </Paper>
        </Box>
      )}

      {/* Upload Dialog */}
      <Dialog open={uploadDialogOpen} onClose={() => setUploadDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Upload Drawing</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <input
              type="file"
              accept="application/pdf"
              onChange={handleUpload}
              style={{ display: 'none' }}
              id="upload-drawing-input"
            />
            <label htmlFor="upload-drawing-input">
              <Button component="span" variant="outlined" startIcon={<UploadIcon />} fullWidth>
                Select PDF Drawing
              </Button>
            </label>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUploadDialogOpen(false)}>Cancel</Button>
        </DialogActions>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit Drawing</DialogTitle>
        <DialogContent>
          {editDrawing && (
            <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="Drawing Name"
                value={editDrawing.drawing_name}
                onChange={e => setEditDrawing({ ...editDrawing, drawing_name: e.target.value })}
                fullWidth
              />
              <TextField
                label="Drawing Number"
                value={editDrawing.drawing_number || ''}
                onChange={e => setEditDrawing({ ...editDrawing, drawing_number: e.target.value })}
                fullWidth
              />
              <TextField
                label="Description"
                value={editDrawing.description || ''}
                onChange={e => setEditDrawing({ ...editDrawing, description: e.target.value })}
                fullWidth
                multiline
                minRows={2}
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleEditSave} variant="contained" sx={{ bgcolor: '#D4BF91', color: '#1C2526', '&:hover': { bgcolor: '#c4af81' } }}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* Split PDF Dialog */}
      <Dialog open={splitDialogOpen} onClose={() => setSplitDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Upload & Split Multi-Page PDF</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <input
              type="file"
              accept="application/pdf"
              onChange={e => setSplitData({ file: e.target.files?.[0] || null })}
              style={{ display: 'none' }}
              id="split-pdf-input"
            />
            <label htmlFor="split-pdf-input">
              <Button
                component="span"
                variant="outlined"
                startIcon={<UploadIcon />}
                fullWidth
                sx={{ borderColor: '#D4BF91', color: '#1C2526', '&:hover': { borderColor: '#1C2526' } }}
              >
                {splitData.file ? splitData.file.name : 'Select Multi-Page PDF'}
              </Button>
            </label>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3 }}>
          <Button onClick={() => setSplitDialogOpen(false)}>Cancel</Button>
          <Button
            onClick={analyzePDFForSplitting}
            variant="contained"
            disabled={!splitData.file || splitting}
            sx={{ bgcolor: '#D4BF91', color: '#1C2526', '&:hover': { bgcolor: '#c4af81' } }}
          >
            {splitting ? <CircularProgress size={20} /> : 'Analyze & Split'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Split Naming Dialog */}
      <Dialog open={splitNamingDialogOpen} onClose={() => setSplitNamingDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: '#1C2526', color: '#FFFFFF' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SaveIcon />
            Name Split Pages ({splitPages.length} pages)
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 3 }}>
              Review and customize the names for each page. Default names follow the pattern: {getProjectNumber()}_Drawing_001, {getProjectNumber()}_Drawing_002, etc.
            </Alert>
            <Box sx={{ maxHeight: '400px', overflow: 'auto' }}>
              {splitPages.map((page, index) => (
                <Box key={page.pageNumber} sx={{ mb: 2, p: 2, border: '1px solid #e0e0e0', borderRadius: 1 }}>
                  <Typography variant="subtitle2" sx={{ color: '#1C2526', mb: 1 }}>
                    Page {page.pageNumber}
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    label="Drawing Name"
                    value={page.customName || page.suggestedName}
                    onChange={e => updatePageName(index, e.target.value)}
                    placeholder={page.suggestedName}
                    helperText={`Default: ${page.suggestedName}`}
                  />
                </Box>
              ))}
            </Box>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3 }}>
          <Button onClick={() => setSplitNamingDialogOpen(false)}>Cancel</Button>
          <Button
            onClick={handleSplitAndUpload}
            variant="contained"
            disabled={splitting}
            sx={{ bgcolor: '#D4BF91', color: '#1C2526', '&:hover': { bgcolor: '#c4af81' } }}
          >
            {splitting ? <CircularProgress size={20} /> : `Split & Upload ${splitPages.length} Pages`}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DrawingsTab;
