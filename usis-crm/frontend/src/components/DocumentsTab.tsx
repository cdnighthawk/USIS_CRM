import React, { useState, useEffect } from 'react';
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
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Chip,
  LinearProgress,
  Checkbox,
} from '@mui/material';
import {
  Upload as UploadIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  Folder as FolderIcon,
  CloudUpload as CloudUploadIcon,
  Search as SearchIcon,
  InsertDriveFile as FileIcon,
  PictureAsPdf as PdfIcon,
  TableChart as SheetIcon,
  Description as DocIcon,
  Image as ImageIcon,
} from '@mui/icons-material';

interface DocumentsTabProps {
  projectId: string;
}

type Document = {
  id: number;
  original_filename: string;
  category: string;
  revision?: string;
  source: string;
  version: number;
  uploaded_at: string;
  description?: string;
  file_size?: number;
};

const CATEGORIES = [
  'general',
  'contract',
  'amendment',
  'amendment_drawings',
  'permit',
  'insurance',
  'correspondence',
  'submittal',
  'report',
  'invoice',
  'photo',
  'other',
];

const CATEGORY_LABELS: Record<string, string> = {
  amendment_drawings: 'Amendment Drawings',
};

function fileIcon(name: string) {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'pdf') return <PdfIcon sx={{ color: '#e53935', fontSize: 20 }} />;
  if (['xls', 'xlsx', 'csv'].includes(ext)) return <SheetIcon sx={{ color: '#388e3c', fontSize: 20 }} />;
  if (['doc', 'docx'].includes(ext)) return <DocIcon sx={{ color: '#1565c0', fontSize: 20 }} />;
  if (['png', 'jpg', 'jpeg'].includes(ext)) return <ImageIcon sx={{ color: '#6a1b9a', fontSize: 20 }} />;
  return <FileIcon sx={{ color: '#757575', fontSize: 20 }} />;
}

function formatSize(bytes?: number) {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const DocumentsTab: React.FC<DocumentsTabProps> = ({ projectId }) => {
  const [docs, setDocs] = useState<Document[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

  // Upload dialog
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState('general');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploading, setUploading] = useState(false);

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Bulk import dialog
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkDragOver, setBulkDragOver] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ imported: number; skipped: number; errors: any[] } | null>(null);

  const token = () => localStorage.getItem('token');
  const authHeaders = () => ({ Authorization: `Bearer ${token()}` });

  const fetchDocs = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (categoryFilter) params.set('category', categoryFilter);
      const resp = await fetch(`/api/documents/projects/${projectId}/documents?${params}`, {
        headers: authHeaders(),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      setDocs(Array.isArray(data) ? data : []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchDocs(); }, [projectId, categoryFilter]);

  const handleUpload = async () => {
    if (!uploadFile) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('category', uploadCategory);
      if (uploadDescription) form.append('description', uploadDescription);
      const resp = await fetch(`/api/documents/projects/${projectId}/documents`, {
        method: 'POST',
        headers: authHeaders(),
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Upload failed');
      setUploadOpen(false);
      setUploadFile(null);
      setUploadDescription('');
      fetchDocs();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (docId: number) => {
    if (!window.confirm('Delete this document?')) return;
    try {
      const resp = await fetch(`/api/documents/projects/${projectId}/documents/${docId}`, {
        method: 'DELETE',
        headers: authHeaders(),
      });
      if (!resp.ok) throw new Error('Delete failed');
      fetchDocs();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleDownload = (docId: number, filename: string) => {
    const a = document.createElement('a');
    a.href = `/api/documents/${docId}/download?token=${token()}`;
    a.download = filename;
    a.click();
  };

  // Bulk import
  const handleBulkDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setBulkDragOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    setBulkFiles(prev => {
      const names = new Set(prev.map(f => f.name));
      return [...prev, ...dropped.filter(f => !names.has(f.name))];
    });
  };

  const handleBulkSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    setBulkFiles(prev => {
      const names = new Set(prev.map(f => f.name));
      return [...prev, ...selected.filter(f => !names.has(f.name))];
    });
    e.target.value = '';
  };

  const handleBulkUpload = async () => {
    if (bulkFiles.length === 0) return;
    setBulkUploading(true);
    setBulkResult(null);
    try {
      const form = new FormData();
      bulkFiles.forEach(f => form.append('files', f));
      form.append('category', 'general');
      form.append('description', 'Bulk imported');
      const resp = await fetch(`/api/documents/projects/${projectId}/documents/bulk-docs`, {
        method: 'POST',
        headers: authHeaders(),
        body: form,
      });
      const data = await resp.json();
      setBulkResult({ imported: data.imported || 0, skipped: data.skipped || 0, errors: data.errors || [] });
      setBulkFiles([]);
      fetchDocs();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBulkUploading(false);
    }
  };

  const filtered = docs.filter(d =>
    d.original_filename.toLowerCase().includes(search.toLowerCase()) ||
    (d.description || '').toLowerCase().includes(search.toLowerCase())
  );

  const allVisibleSelected = filtered.length > 0 && filtered.every(d => selectedIds.has(d.id));
  const someVisibleSelected = filtered.some(d => selectedIds.has(d.id)) && !allVisibleSelected;

  const toggleSelect = (id: number) =>
    setSelectedIds(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(prev => { const s = new Set(prev); filtered.forEach(d => s.delete(d.id)); return s; });
    } else {
      setSelectedIds(prev => { const s = new Set(prev); filtered.forEach(d => s.add(d.id)); return s; });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} document(s)? This cannot be undone.`)) return;
    setBulkDeleting(true);
    setError(null);
    const ids = Array.from(selectedIds);
    const errors: number[] = [];
    await Promise.all(
      ids.map(async id => {
        try {
          const resp = await fetch(`/api/documents/projects/${projectId}/documents/${id}`, {
            method: 'DELETE',
            headers: authHeaders(),
          });
          if (!resp.ok) { console.error(`Delete failed for doc ${id}:`, resp.status); errors.push(id); }
        } catch (e) { console.error(`Network error deleting doc ${id}:`, e); errors.push(id); }
      })
    );
    if (errors.length) setError(`${errors.length} document(s) could not be deleted.`);
    setSelectedIds(new Set());
    setBulkDeleting(false);
    fetchDocs();
  };

  return (
    <Box>
      {/* Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3} flexWrap="wrap" gap={1}>
        <Typography variant="h5" fontWeight={600} sx={{ color: 'text.primary' }}>
          Documents
        </Typography>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
          <TextField
            size="small"
            placeholder="Search documents…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            InputProps={{ startAdornment: <SearchIcon sx={{ color: 'text.secondary', mr: 1 }} /> }}
            sx={{ minWidth: 220 }}
          />
          <FormControl size="small" sx={{ minWidth: 140 }}>
            <InputLabel>Category</InputLabel>
            <Select value={categoryFilter} label="Category" onChange={e => setCategoryFilter(e.target.value)}>
              <MenuItem value="">All</MenuItem>
              {CATEGORIES.map(c => <MenuItem key={c} value={c}>{CATEGORY_LABELS[c] ?? (c.charAt(0).toUpperCase() + c.slice(1))}</MenuItem>)}
            </Select>
          </FormControl>
          <Button
            variant="outlined"
            startIcon={<CloudUploadIcon />}
            onClick={() => { setBulkResult(null); setBulkFiles([]); setBulkOpen(true); }}
            sx={{ bordercolor: 'text.primary', color: 'text.primary', '&:hover': { bordercolor: 'primary.main', bgcolor: 'rgba(255,140,0,0.08)' } }}
          >
            Bulk Import
          </Button>
          <Button
            variant="contained"
            startIcon={<UploadIcon />}
            onClick={() => setUploadOpen(true)}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            Upload
          </Button>
        </Stack>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}

      {selectedIds.size > 0 && (
        <Box
          sx={{
            display: 'flex', alignItems: 'center', gap: 2, mb: 1.5,
            px: 2, py: 1, bgcolor: '#fff3e0', borderRadius: 1,
            border: '1px solid',
          }}
        >
          <Typography variant="body2" fontWeight={600} sx={{ color: 'text.primary', flexGrow: 1 }}>
            {selectedIds.size} document{selectedIds.size !== 1 ? 's' : ''} selected
          </Typography>
          <Button
            variant="contained"
            color="error"
            size="small"
            startIcon={bulkDeleting ? <CircularProgress size={14} sx={{ color: 'inherit' }} /> : <DeleteIcon />}
            disabled={bulkDeleting}
            onClick={handleBulkDelete}
          >
            {bulkDeleting ? 'Deleting…' : `Delete ${selectedIds.size} Selected`}
          </Button>
          <Button
            variant="outlined"
            size="small"
            onClick={() => setSelectedIds(new Set())}
            sx={{ bordercolor: 'primary.main', color: 'text.primary' }}
          >
            Clear Selection
          </Button>
        </Box>
      )}

      {loading ? (
        <Box display="flex" justifyContent="center" py={6}><CircularProgress /></Box>
      ) : filtered.length === 0 ? (
        <Paper sx={{ p: 5, textAlign: 'center' }}>
          <FolderIcon sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>
            No documents yet
          </Typography>
          <Typography color="text.secondary" paragraph>
            Upload contracts, permits, insurance certificates, correspondence, and other project files here.
          </Typography>
          <Button
            variant="contained"
            startIcon={<UploadIcon />}
            onClick={() => setUploadOpen(true)}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            Upload First Document
          </Button>
        </Paper>
      ) : (
        <TableContainer component={Paper}>
          <Table size="small">
            <TableHead sx={{ bgcolor: 'text.primary' }}>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={allVisibleSelected}
                    indeterminate={someVisibleSelected}
                    onChange={toggleSelectAll}
                    sx={{ color: 'primary.main', '&.Mui-checked, &.MuiCheckbox-indeterminate': { color: 'primary.main' } }}
                  />
                </TableCell>
                <TableCell sx={{ color: 'primary.main', fontWeight: 600 }}>File</TableCell>
                <TableCell sx={{ color: 'primary.main', fontWeight: 600 }}>Category</TableCell>
                <TableCell sx={{ color: 'primary.main', fontWeight: 600 }}>Description</TableCell>
                <TableCell sx={{ color: 'primary.main', fontWeight: 600 }}>Uploaded</TableCell>
                <TableCell sx={{ color: 'primary.main', fontWeight: 600 }}>Source</TableCell>
                <TableCell align="center" sx={{ color: 'primary.main', fontWeight: 600 }}>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map(doc => (
                <TableRow key={doc.id} hover sx={{ bgcolor: selectedIds.has(doc.id) ? 'rgba(255,140,0,0.06) !important' : undefined }}>
                  <TableCell padding="checkbox">
                    <Checkbox
                      size="small"
                      checked={selectedIds.has(doc.id)}
                      onChange={() => toggleSelect(doc.id)}
                      sx={{ '&.Mui-checked': { color: 'primary.main' } }}
                    />
                  </TableCell>
                  <TableCell>
                    <Box display="flex" alignItems="center" gap={1}>
                      {fileIcon(doc.original_filename)}
                      <Typography variant="body2" noWrap sx={{ maxWidth: 280 }}>
                        {doc.original_filename}
                      </Typography>
                      {doc.version > 1 && (
                        <Chip label={`v${doc.version}`} size="small" sx={{ bgcolor: '#e3f2fd', fontSize: 10 }} />
                      )}
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={CATEGORY_LABELS[doc.category] ?? (doc.category ? doc.category.charAt(0).toUpperCase() + doc.category.slice(1) : '')}
                      size="small"
                      sx={{ bgcolor: '#fff3e0', color: '#e65100', fontWeight: 500, fontSize: 11 }}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 200 }}>
                      {doc.description || '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" color="text.secondary">
                      {doc.uploaded_at ? new Date(doc.uploaded_at).toLocaleDateString() : '—'}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={doc.source || 'manual'}
                      size="small"
                      variant="outlined"
                      sx={{ fontSize: 10 }}
                    />
                  </TableCell>
                  <TableCell align="center">
                    <Tooltip title="Download">
                      <IconButton size="small" sx={{ color: 'primary.main' }} onClick={() => handleDownload(doc.id, doc.original_filename)}>
                        <DownloadIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" sx={{ color: '#d32f2f' }} onClick={() => handleDelete(doc.id)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}

      {/* Upload Dialog */}
      <Dialog open={uploadOpen} onClose={() => setUploadOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ bgcolor: 'text.primary', color: '#fff' }}>Upload Document</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <input
              type="file"
              id="doc-upload-input"
              style={{ display: 'none' }}
              onChange={e => setUploadFile(e.target.files?.[0] || null)}
            />
            <label htmlFor="doc-upload-input">
              <Button
                component="span"
                variant="outlined"
                startIcon={<UploadIcon />}
                fullWidth
                sx={{ bordercolor: 'primary.main', color: 'text.primary' }}
              >
                {uploadFile ? uploadFile.name : 'Select File'}
              </Button>
            </label>
            <FormControl fullWidth>
              <InputLabel>Category</InputLabel>
              <Select value={uploadCategory} label="Category" onChange={e => setUploadCategory(e.target.value)}>
                {CATEGORIES.map(c => <MenuItem key={c} value={c}>{CATEGORY_LABELS[c] ?? (c.charAt(0).toUpperCase() + c.slice(1))}</MenuItem>)}
              </Select>
            </FormControl>
            <TextField
              label="Description (optional)"
              value={uploadDescription}
              onChange={e => setUploadDescription(e.target.value)}
              multiline
              rows={2}
              fullWidth
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setUploadOpen(false)} sx={{ color: '#2C3E50' }}>Cancel</Button>
          <Button
            onClick={handleUpload}
            variant="contained"
            disabled={!uploadFile || uploading}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {uploading ? <CircularProgress size={20} /> : 'Upload'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Bulk Import Dialog */}
      <Dialog open={bulkOpen} onClose={() => setBulkOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: 'text.primary', color: '#fff' }}>
          <Box display="flex" alignItems="center" gap={1}><CloudUploadIcon /> Bulk Import Documents</Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              Drop any files here — contracts, permits, insurance docs, photos, spreadsheets, etc.
              ZIP files are automatically extracted.
            </Alert>
            <Box
              onDragOver={e => { e.preventDefault(); setBulkDragOver(true); }}
              onDragLeave={() => setBulkDragOver(false)}
              onDrop={handleBulkDrop}
              sx={{
                border: `2px dashed ${bulkDragOver ? '#191970' : '#ccc'}`,
                borderRadius: 2, p: 4, textAlign: 'center',
                bgcolor: bulkDragOver ? 'rgba(25,25,112,0.06)' : 'grey.50',
                transition: 'all 0.2s', mb: 2,
              }}
            >
              <CloudUploadIcon sx={{ fontSize: 48, color: bulkDragOver ? 'primary.main' : 'text.secondary', mb: 1 }} />
              <Typography variant="h6" color="text.secondary" gutterBottom>Drag &amp; drop files or a ZIP</Typography>
              <input
                type="file"
                multiple
                id="bulk-docs-input"
                style={{ display: 'none' }}
                onChange={handleBulkSelect}
              />
              <label htmlFor="bulk-docs-input">
                <Button component="span" variant="outlined" sx={{ bordercolor: 'primary.main', color: 'text.primary' }}>
                  Select Files
                </Button>
              </label>
            </Box>

            {bulkFiles.length > 0 && (
              <Box sx={{ mb: 2, maxHeight: 180, overflow: 'auto', border: '1px solid #e0e0e0', borderRadius: 1, p: 1 }}>
                {bulkFiles.map((f, i) => (
                  <Box key={i} display="flex" justifyContent="space-between" py={0.5}>
                    <Box display="flex" alignItems="center" gap={1}>
                      {fileIcon(f.name)}
                      <Typography variant="body2" noWrap sx={{ maxWidth: 350 }}>{f.name}</Typography>
                    </Box>
                    <Typography variant="body2" color="text.secondary">{formatSize(f.size)}</Typography>
                  </Box>
                ))}
              </Box>
            )}

            {bulkUploading && <LinearProgress sx={{ mb: 2, '& .MuiLinearProgress-bar': { bgcolor: 'primary.main' } }} />}

            {bulkResult && (
              <Alert severity={bulkResult.errors.length > 0 ? 'warning' : 'success'} sx={{ mt: 1 }}>
                ✅ {bulkResult.imported} file(s) imported
                {bulkResult.skipped > 0 && ` · ${bulkResult.skipped} skipped`}
                {bulkResult.errors.length > 0 && ` · ${bulkResult.errors.length} error(s)`}
              </Alert>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setBulkOpen(false)} sx={{ color: '#2C3E50' }}>Close</Button>
          <Button
            onClick={handleBulkUpload}
            variant="contained"
            disabled={bulkFiles.length === 0 || bulkUploading}
            startIcon={<CloudUploadIcon />}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {bulkUploading ? 'Importing…' : `Import ${bulkFiles.length} File(s)`}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default DocumentsTab;
