import React, { useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import HighPerformancePdfViewer from './HighPerformancePdfViewer';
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
  TableRow,
  TableSortLabel,
  LinearProgress,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Chip,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  InputAdornment,
  OutlinedInput,
  Checkbox,
  Collapse,
  Snackbar,
  Menu,
  ListItemButton,
  Divider,
} from '@mui/material';
import {
  Add as AddIcon,
  Folder as FolderIcon,
  Upload as UploadIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Search as SearchIcon,
  Visibility as ViewIcon,
  Save as SaveIcon,
  ContentCut as SplitIcon,
  CloudUpload as CloudUploadIcon,
  CheckCircle as CheckCircleIcon,
  Error as ErrorIcon,
  AutoFixHigh as SmartImportIcon,
  TableChart as SpreadsheetIcon,
  Download as DownloadIcon,
  CheckCircleOutline as ParsedIcon,
  FilterList as FilterListIcon,
  Close as CloseIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
} from '@mui/icons-material';

// Component Interface
interface DrawingsTabProps {
  projectId: string;
  projectName?: string;
  projectLocation?: string;
  bidDueDate?: string;
}

// Helper functions removed - not used in current implementation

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
  takeoff_count?: number;
};
type GroupedDrawings = { [setName: string]: Drawing[] };

// Default state objects to prevent React error #310
const defaultSplitData: { file: File | null } = { file: null };

const DrawingsTab: React.FC<DrawingsTabProps> = ({ 
  projectId, 
  projectName, 
  projectLocation, 
  bidDueDate 
}) => {
  const location = useLocation();
  // State
  const [drawings, setDrawings] = useState<Drawing[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'original' | 'split'>('original');
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [importMenuAnchor, setImportMenuAnchor] = useState<null | HTMLElement>(null);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [splitDialogOpen, setSplitDialogOpen] = useState(false);
  const [splitNamingDialogOpen, setSplitNamingDialogOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkDragOver, setBulkDragOver] = useState(false);
  const [bulkUploading, setBulkUploading] = useState(false);
  const [bulkResult, setBulkResult] = useState<{ imported: number; skipped: number; errors: any[] } | null>(null);
  const [splitData, setSplitData] = useState<{ file: File | null }>(defaultSplitData);
  const [splitting, setSplitting] = useState(false);
  const [splitPages, setSplitPages] = useState<any[]>([]);
  const [editDrawing, setEditDrawing] = useState<Drawing | null>(null);
  const [pdfToView, setPdfToView] = useState<Drawing | null>(null);
  const [pdfViewerIndex, setPdfViewerIndex] = useState<number>(0);
  const [pdfViewerOpen, setPdfViewerOpen] = useState(false);
  const deepLinkHandledRef = React.useRef<string>('');

  // Inline edit state
  const [inlineEdit, setInlineEdit] = useState<{ id: string; field: 'drawing_number' | 'drawing_name'; value: string } | null>(null);
  const [inlineSaving, setInlineSaving] = useState(false);

  // Import Drawing Set
  const [importSetOpen, setImportSetOpen] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [importSetFile, setImportSetFile] = useState<File | null>(null);
  const [importSetDragOver, setImportSetDragOver] = useState(false);
  const [importSetLoading, setImportSetLoading] = useState(false);
  const [importSetDrawingSet, setImportSetDrawingSet] = useState('Imported Set');
  const [importSetUseAI, setImportSetUseAI] = useState(true);
  const [importSetIndexCsv, setImportSetIndexCsv] = useState<string>('');
  const [importSetResult, setImportSetResult] = useState<{
    imported: number;
    errors: any[];
    index_csv?: string;
    accuracy?: {
      index_size: number;
      sheets_processed: number;
      exact_match: number;
      snapped: number;
      from_pdf_label: number;
      unmatched: number;
      accuracy_pct: number;
    };
    sheets: Array<{
      id: number;
      sheet_number: string;
      sheet_title: string;
      discipline: string;
      revision: string;
      scale: string | null;
      parse_method: string;
      ocr_raw?: string;
      index_match?: string;
    }>;
  } | null>(null);

  // Background import toast
  const [importToast, setImportToast] = useState<{
    open: boolean;
    severity: 'success' | 'warning' | 'error';
    message: string;
  }>({ open: false, severity: 'success', message: '' });

  // Extract Sheet Index
  const [extractIndexOpen, setExtractIndexOpen] = useState(false);
  const [extractIndexFile, setExtractIndexFile] = useState<File | null>(null);
  const [extractIndexLoading, setExtractIndexLoading] = useState(false);
  const [extractIndexError, setExtractIndexError] = useState<string | null>(null);

  // Apply Index CSV to existing drawings
  const [applyIndexOpen, setApplyIndexOpen] = useState(false);
  const [applyIndexCsv, setApplyIndexCsv] = useState('');
  const [applyIndexLoading, setApplyIndexLoading] = useState(false);
  const [applyIndexResult, setApplyIndexResult] = useState<{ updated: number; unmatched_count: number; unmatched: string[] } | null>(null);

  // AI Extract via Grok vision
  const [aiExtractOpen, setAiExtractOpen] = useState(false);
  const [aiExtractOverwrite, setAiExtractOverwrite] = useState(false);
  const [aiExtractLoading, setAiExtractLoading] = useState(false);
  const [aiExtractResult, setAiExtractResult] = useState<{
    total: number; updated: number; skipped: number;
    errors: { id: string; sheet_number: string; error: string }[];
    results: { id: string; old_sheet_number: string; old_title: string; sheet_number: string; title: string; status: string }[];
  } | null>(null);
  const [aiExtractError, setAiExtractError] = useState<string | null>(null);

  const handleAiExtract = async () => {
    setAiExtractLoading(true);
    setAiExtractResult(null);
    setAiExtractError(null);
    try {
      const token = localStorage.getItem('token');
      const resp = await fetch(`/api/projects/${projectId}/drawings/ai-extract`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ overwrite: aiExtractOverwrite }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'AI extraction failed');
      setAiExtractResult(data);
      fetchDrawings();
    } catch (err: any) {
      setAiExtractError(err.message);
    } finally {
      setAiExtractLoading(false);
    }
  };

  const handleApplyIndex = async () => {
    if (!applyIndexCsv.trim()) return;
    setApplyIndexLoading(true);
    setApplyIndexResult(null);
    try {
      const token = localStorage.getItem('token');
      const form = new FormData();
      form.append('index_csv', applyIndexCsv.trim());
      const resp = await fetch(`/api/projects/${projectId}/drawings/apply-index`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed');
      setApplyIndexResult(data);
      fetchDrawings();
    } catch (err: any) {
      setApplyIndexResult({ updated: 0, unmatched_count: 0, unmatched: [err.message] });
    } finally {
      setApplyIndexLoading(false);
    }
  };

  // Fetch drawings
  const fetchDrawings = async () => {
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const response = await fetch(`/api/projects/${projectId}/drawings`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const payload = await response.json();

      if (response.ok && payload?.success && Array.isArray(payload.data)) {
        // Transform the modern drawings API response to match the Drawing interface
        const drawingsArray: Drawing[] = payload.data.map((drawing: any) => ({
          id: String(drawing.id),
          drawing_name: drawing.title || drawing.sheet_number || 'Drawing',
          drawing_number: drawing.sheet_number || '',
          description: drawing.title || 'Drawing',
          file_path: `/api/drawings/${drawing.id}/viewer`,
          file_size: 0,
          revision: drawing.revision || '0',
          discipline: drawing.discipline || 'General',
          takeoff_count: Number(drawing.takeoff_count || 0),
        }));
        setDrawings(drawingsArray);
      } else {
        setError(payload?.error || 'Failed to fetch drawings');
      }
    } catch (err: any) {
      setError(err.message || 'Unknown error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDrawings();
  }, [projectId]);

  const deepLinkedDrawingId = Number(new URLSearchParams(location.search).get('drawingId') || 0) || null;
  const deepLinkedTakeoffId = Number(new URLSearchParams(location.search).get('takeoffId') || 0) || null;
  const deepLinkedTakeoffPage = Number(new URLSearchParams(location.search).get('page') || 0) || null;

  useEffect(() => {
    if (!deepLinkedDrawingId || drawings.length === 0) return;
    const deepLinkKey = `${deepLinkedDrawingId}:${deepLinkedTakeoffId || ''}:${deepLinkedTakeoffPage || ''}`;
    if (deepLinkHandledRef.current === deepLinkKey) return;

    const match = drawings.find((drawing) => Number(drawing.id) === deepLinkedDrawingId);
    if (!match) return;

    deepLinkHandledRef.current = deepLinkKey;
    openPdfViewer(match);
  }, [deepLinkedDrawingId, deepLinkedTakeoffId, deepLinkedTakeoffPage, drawings]);

  // PDF Viewer
  // Keep a live ref so navigation callbacks always see the current list
  const filteredDrawingsRef = React.useRef<Drawing[]>([]);
  const pdfViewerIndexRef = React.useRef(0);
  pdfViewerIndexRef.current = pdfViewerIndex;

  const openPdfViewer = (drawing: Drawing) => {
    const idx = filteredDrawingsRef.current.findIndex(d => d.id === drawing.id);
    const safeIdx = idx >= 0 ? idx : 0;
    setPdfViewerIndex(safeIdx);
    pdfViewerIndexRef.current = safeIdx;
    setPdfToView(drawing);
    setPdfViewerOpen(true);
  };

  const closePdfViewer = () => {
    setPdfViewerOpen(false);
    setPdfToView(null);
  };

  const goToPrevDrawing = React.useCallback(() => {
    const cur = pdfViewerIndexRef.current;
    const newIdx = cur - 1;
    if (newIdx < 0) return;
    pdfViewerIndexRef.current = newIdx;
    setPdfViewerIndex(newIdx);
    setPdfToView(filteredDrawingsRef.current[newIdx]);
  }, []);

  const goToNextDrawing = React.useCallback(() => {
    const cur = pdfViewerIndexRef.current;
    const newIdx = cur + 1;
    if (newIdx >= filteredDrawingsRef.current.length) return;
    pdfViewerIndexRef.current = newIdx;
    setPdfViewerIndex(newIdx);
    setPdfToView(filteredDrawingsRef.current[newIdx]);
  }, []);

  const handleSaveDrawingInfo = React.useCallback(async (sheetNumber: string, title: string) => {
    if (!pdfToView) return;
    const token = localStorage.getItem('token');
    const resp = await fetch(`/api/drawings/${projectId}/${pdfToView.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ drawing_number: sheetNumber, drawing_name: title }),
    });
    if (resp.ok) {
      // Patch local state so the list updates without a full refetch
      setDrawings(prev => prev.map(d =>
        d.id === pdfToView.id ? { ...d, drawing_number: sheetNumber, drawing_name: title, description: title } : d
      ));
      setPdfToView(prev => prev ? { ...prev, drawing_number: sheetNumber, drawing_name: title } : prev);
    }
  }, [pdfToView, projectId]);

  // Upload
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const selectedFiles = Array.from(e.target.files);
    
    setLoading(true);
    setError(null);
    try {
      const token = localStorage.getItem('token');
      const form = new FormData();
      form.append('project_id', String(projectId));
      selectedFiles.forEach((file) => form.append('files', file));
      form.append('discipline', 'General');
      form.append('drawing_set', 'Current Set');
      form.append('status', 'Published');

      const response = await fetch('/api/drawings', {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const payload = await response.json();

      if (response.ok && payload?.success) {
        setUploadDialogOpen(false);
        e.target.value = '';
        // Refresh the drawings list
        fetchDrawings();
      } else {
        throw new Error(payload?.error || 'Failed to upload drawing(s)');
      }
    } catch (err: any) {
      console.error('Upload error:', err);
      setError(err.message || 'Failed to upload drawing(s)');
    } finally {
      setLoading(false);
    }
  };

  // Bulk Import
  const handleBulkDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setBulkDragOver(false);
    const dropped = Array.from(e.dataTransfer.files);
    setBulkFiles(prev => {
      const names = new Set(prev.map(f => f.name));
      return [...prev, ...dropped.filter(f => !names.has(f.name))];
    });
  };

  const handleBulkFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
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
      const token = localStorage.getItem('token');
      const form = new FormData();
      bulkFiles.forEach(f => form.append('files', f));
      form.append('category', 'general');
      form.append('description', 'Bulk imported from BuildingConnected');
      const resp = await fetch(`/api/documents/projects/${projectId}/bulk`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const data = await resp.json();
      setBulkResult({ imported: data.imported || 0, skipped: data.skipped || 0, errors: data.errors || [] });
      setBulkFiles([]);
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Bulk import failed');
    } finally {
      setBulkUploading(false);
    }
  };

  const handleExtractIndex = async () => {
    if (!extractIndexFile) return;
    setExtractIndexLoading(true);
    setExtractIndexError(null);
    try {
      const token = localStorage.getItem('token');
      const form = new FormData();
      form.append('file', extractIndexFile);
      const resp = await fetch(`/api/projects/${projectId}/drawings/extract-index`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `Server error ${resp.status}`);
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sheet_index_${projectId}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExtractIndexOpen(false);
      setExtractIndexFile(null);
    } catch (err: any) {
      setExtractIndexError(err.message || 'Extraction failed');
    } finally {
      setExtractIndexLoading(false);
    }
  };

  const handleImportSet = () => {
    if (!importSetFile) return;
    const file = importSetFile;
    const drawingSet = importSetDrawingSet;
    const useAI = importSetUseAI;

    // Close dialog immediately
    setImportSetOpen(false);
    setImportSetFile(null);
    setImportSetResult(null);
    setImportSetLoading(true);
    setImportToast({ open: true, severity: 'success', message: `Importing "${file.name}"\u2026` });

    const token = localStorage.getItem('token');
    const form = new FormData();
    form.append('file', file);
    form.append('drawing_set', drawingSet);
    form.append('use_ai', useAI ? '1' : '0');
    if (importSetIndexCsv.trim()) form.append('index_csv', importSetIndexCsv.trim());

    fetch(`/api/projects/${projectId}/drawings/import`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    })
      .then(async (resp) => {
        const data = await resp.json();
        if (!resp.ok && resp.status !== 207) throw new Error(data.error || 'Import failed');
        const result = {
          imported: data.imported || 0,
          errors: data.errors || [],
          sheets: data.sheets || [],
          accuracy: data.accuracy,
          index_csv: data.index_csv,
        };
        setImportSetResult(result);
        fetchDrawings();
        const hasErrors = result.errors.length > 0;
        const accText = data.accuracy ? ` \u00b7 ${data.accuracy.accuracy_pct}% index accuracy` : '';
        setImportToast({
          open: true,
          severity: hasErrors ? 'warning' : 'success',
          message: `\u2705 ${result.imported} sheet(s) imported${accText}${hasErrors ? ` \u00b7 ${result.errors.length} error(s)` : ''}`,
        });
      })
      .catch((err: any) => {
        setImportToast({ open: true, severity: 'error', message: `Import failed: ${err.message || 'Unknown error'}` });
      })
      .finally(() => {
        setImportSetLoading(false);
      });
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
      const res = await fetch(`/api/drawings/${projectId}/${editDrawing.id}`, {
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

  // Inline edit handlers
  const startInlineEdit = (drawing: Drawing, field: 'drawing_number' | 'drawing_name') => {
    setInlineEdit({ id: drawing.id, field, value: (field === 'drawing_number' ? drawing.drawing_number : drawing.drawing_name) || '' });
  };

  const cancelInlineEdit = () => setInlineEdit(null);

  const commitInlineEdit = async () => {
    if (!inlineEdit) return;
    const drawing = drawings.find(d => d.id === inlineEdit.id);
    if (!drawing) return;
    const updated = {
      ...drawing,
      drawing_number: inlineEdit.field === 'drawing_number' ? inlineEdit.value : (drawing.drawing_number || ''),
      drawing_name: inlineEdit.field === 'drawing_name' ? inlineEdit.value : drawing.drawing_name,
    };
    if (!updated.drawing_number.trim() || !updated.drawing_name.trim()) {
      cancelInlineEdit();
      return;
    }
    setInlineSaving(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/drawings/${projectId}/${drawing.id}`, {
        method: 'PUT',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(updated),
      });
      if (!res.ok) throw new Error('Failed to save');
      setInlineEdit(null);
      fetchDrawings();
    } catch (err: any) {
      setError(err.message || 'Failed to update drawing');
    } finally {
      setInlineSaving(false);
    }
  };

  // Delete
  const handleDeleteDrawing = async (id: string) => {
    setLoading(true);
    setError(null);
    setDeleteConfirmId(null);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`/api/drawings/${projectId}/${id}`, {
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
      const response = await fetch(`/api/drawings/${projectId}/analyze-pdf`, {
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
      const res = await fetch(`/api/drawings/${projectId}/split`, {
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

  // Sort + filter state
  const [disciplineFilter, setDisciplineFilter] = useState<string>('All');
  const [sortCol, setSortCol] = useState<'drawing_number' | 'drawing_name' | 'discipline' | 'revision'>('drawing_number');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const handleSort = (col: typeof sortCol) => {
    if (col === sortCol) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortCol(col); setSortDir('asc'); }
  };

  // All unique disciplines for the filter dropdown
  const allDisciplines = useMemo(() => {
    const set = new Set(drawings.map(d => d.discipline || 'General'));
    return ['All', ...Array.from(set).sort()];
  }, [drawings]);

  // Filtered + sorted list
  const filteredDrawings = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return drawings
      .filter(d => {
        const matchSearch = !q ||
          (d.drawing_number || '').toLowerCase().includes(q) ||
          (d.drawing_name || '').toLowerCase().includes(q) ||
          (d.description || '').toLowerCase().includes(q) ||
          (d.discipline || '').toLowerCase().includes(q);
        const matchDiscipline = disciplineFilter === 'All' || (d.discipline || 'General') === disciplineFilter;
        return matchSearch && matchDiscipline;
      })
      .sort((a, b) => {
        const va = (a[sortCol] || '').toLowerCase();
        const vb = (b[sortCol] || '').toLowerCase();
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      });
  }, [drawings, searchQuery, disciplineFilter, sortCol, sortDir]);

  // Keep ref in sync after every render (safe — filteredDrawings is now declared)
  filteredDrawingsRef.current = filteredDrawings;

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDownloading, setBulkDownloading] = useState(false);
  const [bulkDisciplineOpen, setBulkDisciplineOpen] = useState(false);
  const [bulkDisciplineValue, setBulkDisciplineValue] = useState('');
  const [bulkDisciplineSaving, setBulkDisciplineSaving] = useState(false);

  const DISCIPLINES = [
    'Architectural', 'Civil', 'Electrical', 'Fire Protection',
    'General', 'Landscape', 'Mechanical', 'Plumbing', 'Structural', 'Other',
  ];

  const toggleSelect = (id: string) =>
    setSelectedIds(prev => { const s = new Set(prev); s.has(id) ? s.delete(id) : s.add(id); return s; });

  const allVisibleSelected =
    filteredDrawings.length > 0 && filteredDrawings.every(d => selectedIds.has(d.id));
  const someVisibleSelected =
    filteredDrawings.some(d => selectedIds.has(d.id)) && !allVisibleSelected;

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(prev => { const s = new Set(prev); filteredDrawings.forEach(d => s.delete(d.id)); return s; });
    } else {
      setSelectedIds(prev => { const s = new Set(prev); filteredDrawings.forEach(d => s.add(d.id)); return s; });
    }
  };

  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`Delete ${selectedIds.size} drawing(s)? This cannot be undone.`)) return;
    setBulkDeleting(true);
    setError(null);
    const token = localStorage.getItem('token');
    const ids = Array.from(selectedIds);
    const errors: string[] = [];
    await Promise.all(
      ids.map(async id => {
        try {
          const res = await fetch(`/api/drawings/${projectId}/${id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${token}` },
          });
          if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            console.error(`Delete failed for drawing ${id}:`, res.status, body);
            errors.push(id);
          }
        } catch (e) {
          console.error(`Network error deleting drawing ${id}:`, e);
          errors.push(id);
        }
      })
    );
    if (errors.length) setError(`${errors.length} drawing(s) could not be deleted. Check console for details.`);
    setSelectedIds(new Set());
    setBulkDeleting(false);
    fetchDrawings();
  };

  const downloadDrawingFile = async (drawing: Drawing) => {
    const token = localStorage.getItem('token');
    const response = await fetch(drawing.file_path, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });

    if (!response.ok) {
      throw new Error(`Failed to download ${drawing.drawing_number || drawing.id}`);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const baseName = `${drawing.drawing_number || drawing.drawing_name || 'drawing'}`.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').trim() || 'drawing';
    link.href = objectUrl;
    link.download = baseName.toLowerCase().endsWith('.pdf') ? baseName : `${baseName}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  };

  const handleBulkDownload = async () => {
    if (selectedIds.size === 0) return;
    setBulkDownloading(true);
    setError(null);

    const selectedDrawings = filteredDrawings.filter((drawing) => selectedIds.has(drawing.id));
    const failed: string[] = [];

    try {
      for (const drawing of selectedDrawings) {
        try {
          await downloadDrawingFile(drawing);
        } catch (err) {
          console.error('Failed to download drawing:', drawing.id, err);
          failed.push(drawing.drawing_number || drawing.id);
        }
      }

      if (failed.length) {
        setError(`${failed.length} drawing(s) could not be downloaded. Check the console for details.`);
      }
    } finally {
      setBulkDownloading(false);
    }
  };

  const handleBulkDisciplineChange = async () => {
    if (!bulkDisciplineValue || selectedIds.size === 0) return;
    setBulkDisciplineSaving(true);
    const token = localStorage.getItem('token');
    const ids = Array.from(selectedIds);
    const errors: string[] = [];
    await Promise.all(
      ids.map(async id => {
        try {
          const res = await fetch(`/api/drawings/${projectId}/${id}`, {
            method: 'PATCH',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ discipline: bulkDisciplineValue }),
          });
          if (!res.ok) errors.push(id);
        } catch { errors.push(id); }
      })
    );
    setBulkDisciplineSaving(false);
    setBulkDisciplineOpen(false);
    setBulkDisciplineValue('');
    if (errors.length) setError(`${errors.length} drawing(s) could not be updated.`);
    setSelectedIds(new Set());
    fetchDrawings();
  };

  // Discipline collapse state: Set of discipline names that are collapsed
  const [collapsedDisciplines, setCollapsedDisciplines] = useState<Set<string>>(new Set());

  const toggleDisciplineCollapse = (discipline: string) =>
    setCollapsedDisciplines(prev => {
      const s = new Set(prev);
      s.has(discipline) ? s.delete(discipline) : s.add(discipline);
      return s;
    });

  // Group filteredDrawings by discipline in insertion order
  const drawingsByDisciplineOrdered = useMemo(() => {
    const map = new Map<string, typeof filteredDrawings>();
    for (const d of filteredDrawings) {
      const key = d.discipline || 'General';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(d);
    }
    return map;
  }, [filteredDrawings]);

  // Group drawings by discipline (kept for legacy – no longer rendered)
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
      {/* Header */}
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={2} flexWrap="wrap" gap={1}>
        <Typography variant="h5" fontWeight="600" sx={{ color: 'text.primary' }}>
          Project Drawings
        </Typography>
        <Stack direction="row" spacing={1.5} alignItems="center" flexWrap="wrap">
          <Button
            variant="contained"
            startIcon={<CloudUploadIcon />}
            onClick={e => setImportMenuAnchor(e.currentTarget)}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            Import Drawings
          </Button>
          <Menu
            anchorEl={importMenuAnchor}
            open={Boolean(importMenuAnchor)}
            onClose={() => setImportMenuAnchor(null)}
            PaperProps={{ sx: { minWidth: 240, borderRadius: 2, boxShadow: '0 4px 20px rgba(0,0,0,0.12)' } }}
          >
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setUploadDialogOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><AddIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Upload Single Drawing" secondary="Add one PDF or image file" />
            </ListItemButton>
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setBulkResult(null); setBulkFiles([]); setBulkImportOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><CloudUploadIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Bulk Import" secondary="Upload multiple files or a ZIP" />
            </ListItemButton>
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setSplitDialogOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><SplitIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Upload & Split PDF" secondary="Split a multi-page PDF into sheets" />
            </ListItemButton>
            <Divider />
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setExtractIndexError(null); setExtractIndexFile(null); setExtractIndexOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><SpreadsheetIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Extract Sheet Index" secondary="Pull sheet list from a drawing set" />
            </ListItemButton>
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setApplyIndexResult(null); setApplyIndexOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><SpreadsheetIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Apply Index Titles" secondary="Map index titles to existing sheets" />
            </ListItemButton>
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setAiExtractResult(null); setAiExtractError(null); setAiExtractOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><SmartImportIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="AI Extract" secondary="Use AI to read sheet metadata" />
            </ListItemButton>
            <ListItemButton
              onClick={() => { setImportMenuAnchor(null); setImportSetResult(null); setImportSetFile(null); setImportSetOpen(true); }}
              sx={{ px: 2, py: 1.25 }}
            >
              <ListItemIcon sx={{ minWidth: 36 }}><SmartImportIcon fontSize="small" color="primary" /></ListItemIcon>
              <ListItemText primary="Import Drawing Set" secondary="Import a full structured drawing set" />
            </ListItemButton>
          </Menu>
        </Stack>
      </Box>

      {/* Search + filter bar */}
      <Box display="flex" gap={1.5} mb={2} flexWrap="wrap" alignItems="center">
        <TextField
          size="small"
          placeholder="Search sheet #, title, discipline…"
          value={searchQuery}
          onChange={e => setSearchQuery(e.target.value)}
          InputProps={{
            startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: 'text.secondary' }} /></InputAdornment>,
            endAdornment: searchQuery ? (
              <InputAdornment position="end">
                <IconButton size="small" onClick={() => setSearchQuery('')}><CloseIcon fontSize="small" /></IconButton>
              </InputAdornment>
            ) : null,
          }}
          sx={{ minWidth: 280 }}
        />
        <FormControl size="small" sx={{ minWidth: 180 }}>
          <InputLabel>Discipline</InputLabel>
          <Select
            value={disciplineFilter}
            label="Discipline"
            onChange={e => setDisciplineFilter(e.target.value)}
          >
            {allDisciplines.map(d => (
              <MenuItem key={d} value={d}>{d}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <Typography variant="body2" color="text.secondary" sx={{ ml: 'auto' }}>
          {filteredDrawings.length} of {drawings.length} drawing{drawings.length !== 1 ? 's' : ''}
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {/* Bulk-action toolbar – appears when rows are selected */}
      {selectedIds.size > 0 && (
        <Box
          sx={{
            display: 'flex', alignItems: 'center', gap: 2, mb: 1.5,
            px: 2, py: 1, bgcolor: '#fff3e0', borderRadius: 1,
            border: '1px solid',
          }}
        >
          <Typography variant="body2" fontWeight={600} sx={{ color: 'text.primary', flexGrow: 1 }}>
            {selectedIds.size} drawing{selectedIds.size !== 1 ? 's' : ''} selected
          </Typography>
          <Button
            variant="outlined"
            size="small"
            onClick={handleBulkDownload}
            disabled={bulkDownloading}
            startIcon={bulkDownloading ? <CircularProgress size={14} sx={{ color: 'inherit' }} /> : <DownloadIcon />}
            sx={{ color: 'primary.main', borderColor: 'primary.main' }}
          >
            {bulkDownloading ? 'Downloading…' : 'Download Selected'}
          </Button>
          <Button
            variant="outlined"
            size="small"
            onClick={() => { setBulkDisciplineValue(''); setBulkDisciplineOpen(true); }}
            sx={{ color: 'primary.main', borderColor: 'primary.main' }}
          >
            Change Discipline
          </Button>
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

      {/* ── Single unified drawings table ─────────────────────────────── */}
      {drawings.length === 0 ? (
        <Paper sx={{ p: 4, textAlign: 'center' }}>
          <FolderIcon sx={{ fontSize: 64, color: 'text.secondary', mb: 2 }} />
          <Typography variant="h6" color="text.secondary" gutterBottom>No drawings yet</Typography>
          <Typography color="text.secondary" paragraph>
            Upload your first drawing or import a drawing set to get started.
          </Typography>
          <Button
            variant="contained"
            startIcon={<UploadIcon />}
            onClick={() => setUploadDialogOpen(true)}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            Upload First Drawing
          </Button>
        </Paper>
      ) : (
        <>
          {/* Collapse / Expand all disciplines */}
          {drawingsByDisciplineOrdered.size > 1 && (
            <Box sx={{ display: 'flex', gap: 1, mb: 1 }}>
              <Button
                size="small"
                variant="outlined"
                startIcon={<ExpandLessIcon />}
                onClick={() => setCollapsedDisciplines(new Set(drawingsByDisciplineOrdered.keys()))}
                sx={{ bordercolor: 'text.primary', color: 'text.primary', fontSize: 12 }}
              >
                Collapse All
              </Button>
              <Button
                size="small"
                variant="outlined"
                startIcon={<ExpandMoreIcon />}
                onClick={() => setCollapsedDisciplines(new Set())}
                sx={{ bordercolor: 'text.primary', color: 'text.primary', fontSize: 12 }}
              >
                Expand All
              </Button>
            </Box>
          )}

          <TableContainer component={Paper} sx={{ boxShadow: 1 }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox" sx={{ bgcolor: 'text.primary', width: 48 }}>
                    <Checkbox
                      size="small"
                      checked={allVisibleSelected}
                      indeterminate={someVisibleSelected}
                      onChange={toggleSelectAll}
                      sx={{ color: 'primary.main', '&.Mui-checked': { color: 'primary.main' }, '&.MuiCheckbox-indeterminate': { color: 'primary.main' } }}
                    />
                  </TableCell>
                  {/* collapse-toggle placeholder column */}
                  <TableCell sx={{ bgcolor: 'text.primary', width: 40 }} />
                  <TableCell sx={{ bgcolor: 'text.primary', fontWeight: 700, minWidth: 110 }}>
                    <TableSortLabel
                      active={sortCol === 'drawing_number'}
                      direction={sortCol === 'drawing_number' ? sortDir : 'asc'}
                      onClick={() => handleSort('drawing_number')}
                      sx={{ color: 'primary.main !important', '& .MuiTableSortLabel-icon': { color: 'primary.main !important' } }}
                    >
                      Sheet #
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ bgcolor: 'text.primary', fontWeight: 700, minWidth: 220 }}>
                    <TableSortLabel
                      active={sortCol === 'drawing_name'}
                      direction={sortCol === 'drawing_name' ? sortDir : 'asc'}
                      onClick={() => handleSort('drawing_name')}
                      sx={{ color: 'primary.main !important', '& .MuiTableSortLabel-icon': { color: 'primary.main !important' } }}
                    >
                      Title
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ bgcolor: 'text.primary', color: 'primary.main', fontWeight: 700, width: 110 }}>
                    <Tooltip title="Number of takeoffs on this sheet">
                      <span>Takeoffs</span>
                    </Tooltip>
                  </TableCell>
                  <TableCell sx={{ bgcolor: 'text.primary', color: 'primary.main', fontWeight: 700, width: 80 }}>
                    <TableSortLabel
                      active={sortCol === 'revision'}
                      direction={sortCol === 'revision' ? sortDir : 'asc'}
                      onClick={() => handleSort('revision')}
                      sx={{ color: 'primary.main !important', '& .MuiTableSortLabel-icon': { color: 'primary.main !important' } }}
                    >
                      Rev
                    </TableSortLabel>
                  </TableCell>
                  <TableCell align="center" sx={{ bgcolor: 'text.primary', color: 'primary.main', fontWeight: 700, width: 110 }}>
                    Actions
                  </TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filteredDrawings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                      No drawings match your search / filter.
                    </TableCell>
                  </TableRow>
                ) : (
                  Array.from(drawingsByDisciplineOrdered.entries()).map(([discipline, disciplineDrawings]) => {
                    const isCollapsed = collapsedDisciplines.has(discipline);
                    // Are all rows in this discipline selected?
                    const allDiscSelected = disciplineDrawings.every(d => selectedIds.has(d.id));
                    const someDiscSelected = disciplineDrawings.some(d => selectedIds.has(d.id)) && !allDiscSelected;

                    const toggleDisciplineSelect = () => {
                      setSelectedIds(prev => {
                        const s = new Set(prev);
                        if (allDiscSelected) { disciplineDrawings.forEach(d => s.delete(d.id)); }
                        else { disciplineDrawings.forEach(d => s.add(d.id)); }
                        return s;
                      });
                    };

                    return (
                      <React.Fragment key={discipline}>
                        {/* ─ Discipline header row ─ */}
                        <TableRow
                          sx={{
                            bgcolor: '#E8EDF5',
                            cursor: 'pointer',
                            '&:hover': { bgcolor: '#d8e0ef' },
                            borderTop: '2px solid primary.main',
                          }}
                          onClick={() => toggleDisciplineCollapse(discipline)}
                        >
                          <TableCell padding="checkbox" onClick={e => e.stopPropagation()}>
                            <Checkbox
                              size="small"
                              checked={allDiscSelected}
                              indeterminate={someDiscSelected}
                              onChange={toggleDisciplineSelect}
                              sx={{ '&.Mui-checked': { color: 'primary.main' }, '&.MuiCheckbox-indeterminate': { color: 'primary.main' } }}
                            />
                          </TableCell>
                          <TableCell sx={{ width: 40 }}>
                            <IconButton size="small" sx={{ color: 'text.primary', p: 0 }}>
                              {isCollapsed ? <ExpandMoreIcon fontSize="small" /> : <ExpandLessIcon fontSize="small" />}
                            </IconButton>
                          </TableCell>
                          <TableCell colSpan={5}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                              <Typography variant="body2" fontWeight={700} sx={{ color: 'text.primary', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                {discipline}
                              </Typography>
                              <Chip
                                label={disciplineDrawings.length}
                                size="small"
                                sx={{ bgcolor: 'text.primary', color: 'primary.main', fontWeight: 700, height: 18, fontSize: 11 }}
                              />
                            </Box>
                          </TableCell>
                        </TableRow>

                        {/* ─ Drawing rows (collapsible) ─ */}
                        {!isCollapsed && disciplineDrawings.map((drawing, idx) => (
                          <TableRow
                            key={drawing.id}
                            hover
                            selected={selectedIds.has(drawing.id)}
                            sx={{ bgcolor: selectedIds.has(drawing.id) ? 'rgba(255,140,0,0.06) !important' : idx % 2 === 0 ? 'transparent' : 'rgba(15,52,96,0.02)' }}
                          >
                            <TableCell padding="checkbox">
                              <Checkbox
                                size="small"
                                checked={selectedIds.has(drawing.id)}
                                onChange={() => toggleSelect(drawing.id)}
                                sx={{ '&.Mui-checked': { color: 'primary.main' } }}
                              />
                            </TableCell>
                            {/* empty collapse-toggle column */}
                            <TableCell sx={{ width: 40 }} />
                            <TableCell sx={{ fontWeight: 700, minWidth: 110 }}>
                              {inlineEdit?.id === drawing.id && inlineEdit.field === 'drawing_number' ? (
                                <TextField
                                  size="small"
                                  autoFocus
                                  value={inlineEdit.value}
                                  onChange={e => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                  onBlur={commitInlineEdit}
                                  onKeyDown={e => { if (e.key === 'Enter') commitInlineEdit(); if (e.key === 'Escape') cancelInlineEdit(); }}
                                  disabled={inlineSaving}
                                  sx={{ width: 100 }}
                                  inputProps={{ style: { fontSize: 13, padding: '4px 6px' } }}
                                />
                              ) : (
                                <Tooltip title="Double-click to edit" placement="top">
                                  <Box
                                    component="span"
                                    onClick={() => openPdfViewer(drawing)}
                                    onDoubleClick={e => { e.stopPropagation(); startInlineEdit(drawing, 'drawing_number'); }}
                                    sx={{ color: 'primary.main', cursor: 'pointer', textDecoration: 'underline', '&:hover': { color: '#a67600' } }}
                                  >
                                    {drawing.drawing_number || '—'}
                                  </Box>
                                </Tooltip>
                              )}
                            </TableCell>
                            <TableCell sx={{ maxWidth: 340 }}>
                              {inlineEdit?.id === drawing.id && inlineEdit.field === 'drawing_name' ? (
                                <TextField
                                  size="small"
                                  autoFocus
                                  value={inlineEdit.value}
                                  onChange={e => setInlineEdit({ ...inlineEdit, value: e.target.value })}
                                  onBlur={commitInlineEdit}
                                  onKeyDown={e => { if (e.key === 'Enter') commitInlineEdit(); if (e.key === 'Escape') cancelInlineEdit(); }}
                                  disabled={inlineSaving}
                                  fullWidth
                                  inputProps={{ style: { fontSize: 13, padding: '4px 6px' } }}
                                />
                              ) : (
                                <Tooltip title="Double-click to edit" placement="top">
                                  <Typography
                                    variant="body2"
                                    noWrap
                                    title={drawing.drawing_name}
                                    onDoubleClick={() => startInlineEdit(drawing, 'drawing_name')}
                                    sx={{ cursor: 'text', '&:hover': { backgroundColor: 'rgba(0,0,0,0.04)', borderRadius: 1 }, px: 0.5 }}
                                  >
                                    {drawing.drawing_name || '—'}
                                  </Typography>
                                </Tooltip>
                              )}
                            </TableCell>
                            <TableCell sx={{ color: 'text.secondary', fontSize: 13, textAlign: 'center' }}>
                              {Number(drawing.takeoff_count || 0)}
                            </TableCell>
                            <TableCell sx={{ color: 'text.secondary', fontSize: 13 }}>
                              {drawing.revision || '0'}
                            </TableCell>
                            <TableCell align="center" sx={{ whiteSpace: 'nowrap' }}>
                              <Tooltip title="View PDF">
                                <IconButton size="small" sx={{ color: 'primary.main' }} onClick={() => openPdfViewer(drawing)}>
                                  <ViewIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Edit">
                                <IconButton size="small" sx={{ color: '#2C3E50' }} onClick={() => openEditDialog(drawing)}>
                                  <EditIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Delete drawing">
                                <IconButton size="small" color="error" onClick={() => setDeleteConfirmId(drawing.id)}>
                                  <DeleteIcon fontSize="small" />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                          </TableRow>
                        ))}
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {/* Delete confirmation dialog */}
      <Dialog open={Boolean(deleteConfirmId)} onClose={() => setDeleteConfirmId(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Delete Drawing?</DialogTitle>
        <DialogContent>
          <Typography>This will permanently delete the drawing and all its markups and takeoffs. This cannot be undone.</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDeleteConfirmId(null)}>Cancel</Button>
          <Button variant="contained" color="error" onClick={() => deleteConfirmId && void handleDeleteDrawing(deleteConfirmId)}>
            Delete Permanently
          </Button>
        </DialogActions>
      </Dialog>

      {/* High Performance PDF Viewer Modal */}
      <HighPerformancePdfViewer
        open={pdfViewerOpen}
        pdfUrl={pdfToView ? pdfToView.file_path : ''}
        drawingId={pdfToView ? pdfToView.id : undefined}
        projectId={projectId}
        initialPage={deepLinkedTakeoffPage || undefined}
        focusTakeoffId={deepLinkedTakeoffId || undefined}
        focusTakeoffPage={deepLinkedTakeoffPage || undefined}
        fileName={pdfToView ? (pdfToView.drawing_number ? `${pdfToView.drawing_number} – ${pdfToView.drawing_name}` : pdfToView.drawing_name) : ''}
        sheetNumber={pdfToView?.drawing_number}
        sheetTitle={pdfToView?.drawing_name}
        projectName={projectName}
        projectLocation={projectLocation}
        bidDueDate={bidDueDate}
        onClose={closePdfViewer}
        drawingIndex={pdfViewerIndex}
        totalDrawings={filteredDrawings.length}
        onPrevDrawing={goToPrevDrawing}
        onNextDrawing={goToNextDrawing}
        onSaveDrawingInfo={handleSaveDrawingInfo}
      />

      {/* Upload Dialog */}
      <Dialog open={uploadDialogOpen} onClose={() => setUploadDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ color: 'text.primary' }}>Upload Drawing</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <input
              type="file"
              accept="application/pdf"
              multiple
              onChange={handleUpload}
              style={{ display: 'none' }}
              id="upload-drawing-input"
            />
            <label htmlFor="upload-drawing-input">
              <Button 
                component="span" 
                variant="outlined" 
                startIcon={<UploadIcon />} 
                fullWidth
                sx={{
                  bordercolor: 'primary.main',
                  color: 'text.primary',
                  '&:hover': { 
                    bordercolor: 'text.primary', 
                    bgcolor: 'rgba(217, 119, 87, 0.1)' 
                  }
                }}
              >
                Select PDF Drawing(s)
              </Button>
            </label>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUploadDialogOpen(false)} sx={{ color: '#2C3E50' }}>
            Cancel
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onClose={() => setEditDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ color: 'text.primary' }}>Edit Drawing</DialogTitle>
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
              <TextField
                label="Revision"
                value={editDrawing.revision || ''}
                onChange={e => setEditDrawing({ ...editDrawing, revision: e.target.value })}
                fullWidth
              />
              <TextField
                label="Discipline"
                value={editDrawing.discipline || ''}
                onChange={e => setEditDrawing({ ...editDrawing, discipline: e.target.value })}
                fullWidth
              />
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditDialogOpen(false)} sx={{ color: '#2C3E50' }}>
            Cancel
          </Button>
          <Button 
            onClick={handleEditSave} 
            variant="contained" 
            sx={{ 
              bgcolor: 'primary.main', 
              color: 'white', 
              '&:hover': { bgcolor: 'primary.dark' } 
            }}
          >
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {/* Split PDF Dialog */}
      <Dialog open={splitDialogOpen} onClose={() => setSplitDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ color: 'text.primary' }}>Upload & Split Multi-Page PDF</DialogTitle>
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
                sx={{ 
                  bordercolor: 'primary.main', 
                  color: 'text.primary', 
                  '&:hover': { 
                    bordercolor: 'text.primary',
                    bgcolor: 'rgba(217, 119, 87, 0.1)'
                  } 
                }}
              >
                {splitData.file ? splitData.file.name : 'Select Multi-Page PDF'}
              </Button>
            </label>
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 3 }}>
          <Button onClick={() => setSplitDialogOpen(false)} sx={{ color: '#2C3E50' }}>
            Cancel
          </Button>
          <Button
            onClick={analyzePDFForSplitting}
            variant="contained"
            disabled={!splitData.file || splitting}
            sx={{ 
              bgcolor: 'primary.main', 
              color: 'white', 
              '&:hover': { bgcolor: 'primary.dark' } 
            }}
          >
            {splitting ? <CircularProgress size={20} /> : 'Analyze & Split'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Bulk Import Dialog */}
      <Dialog open={bulkImportOpen} onClose={() => setBulkImportOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: 'text.primary', color: '#FFFFFF' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <CloudUploadIcon />
            Bulk Import Files from BuildingConnected
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              Download files from BuildingConnected, then drag &amp; drop them here (or select a folder).
              ZIP files are automatically extracted. Supported: PDF, DWG, DXF, DOC, DOCX, XLS, XLSX, PNG, JPG.
            </Alert>

            {/* Drop Zone */}
            <Box
              onDragOver={e => { e.preventDefault(); setBulkDragOver(true); }}
              onDragLeave={() => setBulkDragOver(false)}
              onDrop={handleBulkDrop}
              sx={{
                border: `2px dashed ${bulkDragOver ? '#191970' : '#ccc'}`,
                borderRadius: 2,
                p: 4,
                textAlign: 'center',
                bgcolor: bulkDragOver ? 'rgba(25,25,112,0.06)' : 'grey.50',
                cursor: 'pointer',
                transition: 'all 0.2s',
                mb: 2,
              }}
            >
              <CloudUploadIcon sx={{ fontSize: 48, color: bulkDragOver ? 'primary.main' : 'text.secondary', mb: 1 }} />
              <Typography variant="h6" color="text.secondary" gutterBottom>
                Drag &amp; drop files or a ZIP here
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                or
              </Typography>
              <input
                type="file"
                multiple
                accept=".pdf,.dwg,.dxf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.zip"
                onChange={handleBulkFileSelect}
                style={{ display: 'none' }}
                id="bulk-import-input"
              />
              <label htmlFor="bulk-import-input">
                <Button component="span" variant="outlined" sx={{ bordercolor: 'primary.main', color: 'text.primary' }}>
                  Select Files
                </Button>
              </label>
            </Box>

            {/* File list */}
            {bulkFiles.length > 0 && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="subtitle2" sx={{ mb: 1, color: 'text.primary' }}>
                  {bulkFiles.length} file(s) ready to import:
                </Typography>
                <Box sx={{ maxHeight: 200, overflow: 'auto', border: '1px solid #e0e0e0', borderRadius: 1, p: 1 }}>
                  {bulkFiles.map((f, i) => (
                    <Box key={i} sx={{ display: 'flex', justifyContent: 'space-between', py: 0.5 }}>
                      <Typography variant="body2" noWrap sx={{ maxWidth: '80%' }}>{f.name}</Typography>
                      <Typography variant="body2" color="text.secondary">{(f.size / 1024).toFixed(0)} KB</Typography>
                    </Box>
                  ))}
                </Box>
              </Box>
            )}

            {bulkUploading && (
              <Box sx={{ mb: 2 }}>
                <Typography variant="body2" sx={{ mb: 1 }}>Uploading...</Typography>
                <LinearProgress sx={{ '& .MuiLinearProgress-bar': { bgcolor: 'primary.main' } }} />
              </Box>
            )}

            {/* Results */}
            {bulkResult && (
              <Box sx={{ mt: 2 }}>
                <Alert severity={bulkResult.errors.length > 0 ? 'warning' : 'success'}>
                  ✅ {bulkResult.imported} file(s) imported
                  {bulkResult.skipped > 0 && ` · ${bulkResult.skipped} skipped (unsupported type)`}
                  {bulkResult.errors.length > 0 && ` · ${bulkResult.errors.length} error(s)`}
                </Alert>
                {bulkResult.errors.length > 0 && (
                  <Box sx={{ mt: 1, maxHeight: 120, overflow: 'auto' }}>
                    {bulkResult.errors.map((e, i) => (
                      <Typography key={i} variant="body2" color="error">{e.filename}: {e.error}</Typography>
                    ))}
                  </Box>
                )}
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setBulkImportOpen(false)} sx={{ color: '#2C3E50' }}>Close</Button>
          <Button
            onClick={handleBulkUpload}
            variant="contained"
            disabled={bulkFiles.length === 0 || bulkUploading}
            startIcon={<CloudUploadIcon />}
            sx={{ bgcolor: 'primary.main', color: 'white', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {bulkUploading ? 'Importing...' : `Import ${bulkFiles.length} File(s)`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ─── Import Drawing Set Dialog ────────────────────────────────── */}
      <Dialog open={importSetOpen} onClose={() => !importSetLoading && setImportSetOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: '#7b1fa2', color: '#fff' }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SmartImportIcon />
            Import Building Drawing Set
          </Box>
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2 }}>
            <Alert severity="info" sx={{ mb: 2 }}>
              Upload a <strong>multi-page PDF drawing set</strong> or a <strong>ZIP</strong> containing PDFs/images.
              Each sheet will be split, labeled automatically (AI title-block parsing + regex fallback),
              and added directly to your Drawings list.
            </Alert>

            {/* Drop zone */}
            {!importSetResult && (
              <>
                <Box
                  onDragOver={e => { e.preventDefault(); setImportSetDragOver(true); }}
                  onDragLeave={() => setImportSetDragOver(false)}
                  onDrop={e => {
                    e.preventDefault();
                    setImportSetDragOver(false);
                    const f = e.dataTransfer.files[0];
                    if (f) setImportSetFile(f);
                  }}
                  sx={{
                    border: `2px dashed ${importSetDragOver ? '#7b1fa2' : '#ccc'}`,
                    borderRadius: 2,
                    p: 4,
                    textAlign: 'center',
                    bgcolor: importSetDragOver ? 'rgba(123,31,162,0.06)' : 'grey.50',
                    cursor: 'pointer',
                    transition: 'all 0.2s',
                    mb: 2,
                  }}
                >
                  <SmartImportIcon sx={{ fontSize: 52, color: importSetDragOver ? '#7b1fa2' : 'text.secondary', mb: 1 }} />
                  <Typography variant="h6" color="text.secondary" gutterBottom>
                    {importSetFile ? importSetFile.name : 'Drop PDF or ZIP drawing set here'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                    {importSetFile
                      ? `${(importSetFile.size / (1024 * 1024)).toFixed(1)} MB — ready to import`
                      : 'Multi-page PDF or ZIP of drawing PDFs/images'}
                  </Typography>
                  <input
                    type="file"
                    accept=".pdf,.zip"
                    id="import-set-file-input"
                    style={{ display: 'none' }}
                    onChange={e => { const f = e.target.files?.[0]; if (f) setImportSetFile(f); e.target.value = ''; }}
                  />
                  <label htmlFor="import-set-file-input">
                    <Button component="span" variant="outlined" sx={{ borderColor: '#7b1fa2', color: '#7b1fa2' }}>
                      Select File
                    </Button>
                  </label>
                </Box>

                {/* Options */}
                <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 1 }}>
                  <TextField
                    label="Drawing Set Name"
                    size="small"
                    value={importSetDrawingSet}
                    onChange={e => setImportSetDrawingSet(e.target.value)}
                    sx={{ minWidth: 220 }}
                  />
                  <Button
                    variant={importSetUseAI ? 'contained' : 'outlined'}
                    size="small"
                    startIcon={<SmartImportIcon />}
                    onClick={() => setImportSetUseAI(v => !v)}
                    sx={{
                      ...(importSetUseAI
                        ? { bgcolor: '#7b1fa2', color: '#fff', '&:hover': { bgcolor: '#4a0072' } }
                        : { borderColor: '#7b1fa2', color: '#7b1fa2' }),
                    }}
                  >
                    {importSetUseAI ? 'AI Parsing: ON' : 'AI Parsing: OFF (regex only)'}
                  </Button>
                </Box>

                {/* Index CSV paste area */}
                <Box sx={{ mb: 1 }}>
                  <Typography variant="caption" sx={{ color: '#6a1b9a', fontWeight: 700 }}>📋 Paste Sheet Index (optional — overrides OCR)</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mb: 0.5 }}>
                    CSV with columns: <code>Sheet ID,Sheet Title</code> (or include Discipline). Pasting the authoritative list guarantees correct names.
                  </Typography>
                  <textarea
                    value={importSetIndexCsv}
                    onChange={e => setImportSetIndexCsv(e.target.value)}
                    placeholder={`Sheet ID,Sheet Title\nA-101,OVERALL FIRST FLOOR PLAN\nA-102,HANGAR BAY CLERESTORY PLAN`}
                    rows={5}
                    style={{
                      width: '100%', fontFamily: 'monospace', fontSize: 12,
                      border: '1px solid #ce93d8', borderRadius: 4, padding: '8px',
                      resize: 'vertical', boxSizing: 'border-box',
                      background: importSetIndexCsv.trim() ? '#fdf6ff' : '#fff',
                    }}
                  />
                  {importSetIndexCsv.trim() && (
                    <Typography variant="caption" sx={{ color: '#2e7d32' }}>
                      ✅ {importSetIndexCsv.trim().split('\n').filter(l => l.trim() && !l.startsWith('Sheet') && !l.startsWith('Discipline')).length} index rows provided — will override OCR for matching sheets
                    </Typography>
                  )}
                </Box>
              </>
            )}

            {importSetLoading && (
              <Box sx={{ mt: 2 }}>
                <Alert severity="info" sx={{ mb: 1 }}>
                  Splitting pages and parsing title blocks… This may take a moment for large sets.
                </Alert>
                <LinearProgress sx={{ '& .MuiLinearProgress-bar': { bgcolor: '#7b1fa2' } }} />
              </Box>
            )}

            {/* Results */}
            {importSetResult && (
              <Box>
                <Alert
                  severity={importSetResult.errors.length > 0 ? 'warning' : 'success'}
                  sx={{ mb: 2 }}
                >
                  ✅ <strong>{importSetResult.imported} sheet(s) imported</strong>
                  {importSetResult.errors.length > 0 && ` · ${importSetResult.errors.length} error(s)`}
                  {importSetResult.accuracy && (
                    <> · Index accuracy: <strong>{importSetResult.accuracy.accuracy_pct}%</strong></>
                  )}
                </Alert>

                {/* Accuracy summary panel */}
                {importSetResult.accuracy && importSetResult.accuracy.index_size > 0 && (() => {
                  const acc = importSetResult.accuracy;
                  return (
                    <Box sx={{
                      mb: 2, p: 1.5,
                      border: '1px solid #ce93d8',
                      borderRadius: 1,
                      background: '#fdf6ff',
                      display: 'flex', gap: 3, flexWrap: 'wrap', alignItems: 'center'
                    }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#6a1b9a' }}>📋 Index vs OCR</Typography>
                      <Typography variant="body2">Index size: <strong>{acc.index_size}</strong></Typography>
                      <Typography variant="body2">Exact match: <strong style={{ color: '#2e7d32' }}>{acc.exact_match}</strong></Typography>
                      <Typography variant="body2">Snapped: <strong style={{ color: '#f57c00' }}>{acc.snapped}</strong></Typography>
                      <Typography variant="body2">PDF label: <strong style={{ color: '#1565c0' }}>{acc.from_pdf_label}</strong></Typography>
                      <Typography variant="body2">Unmatched: <strong style={{ color: acc.unmatched > 0 ? '#c62828' : '#555' }}>{acc.unmatched}</strong></Typography>
                      {importSetResult.index_csv && (
                        <Button
                          size="small"
                          variant="outlined"
                          sx={{ ml: 'auto', borderColor: '#7b1fa2', color: '#7b1fa2', fontSize: 11 }}
                          onClick={() => {
                            const blob = new Blob([importSetResult.index_csv!], { type: 'text/csv' });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url; a.download = 'sheet_index.csv'; a.click();
                            URL.revokeObjectURL(url);
                          }}
                        >
                          ⬇ Sheet Index CSV
                        </Button>
                      )}
                    </Box>
                  );
                })()}

                {importSetResult.sheets.length > 0 && (
                  <Box sx={{ maxHeight: 320, overflow: 'auto', border: '1px solid #e0e0e0', borderRadius: 1 }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ backgroundColor: '#7b1fa2', color: '#fff' }}>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Sheet #</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>OCR Raw</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Title</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Discipline</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Rev</th>
                          <th style={{ padding: '6px 10px', textAlign: 'left' }}>Scale</th>
                          <th style={{ padding: '6px 10px', textAlign: 'center' }}>Parsed By</th>
                          <th style={{ padding: '6px 10px', textAlign: 'center' }}>Index Match</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importSetResult.sheets.map((s, i) => {
                          const matchColor: Record<string, string> = {
                            exact: '#e8f5e9', snapped: '#fff8e1', label: '#e3f2fd', none: '#ffebee'
                          };
                          const matchLabel: Record<string, string> = {
                            exact: '✅ Exact', snapped: '⚡ Snapped', label: '🏷 Label', none: '❌ None'
                          };
                          const matchTextColor: Record<string, string> = {
                            exact: '#2e7d32', snapped: '#f57c00', label: '#1565c0', none: '#c62828'
                          };
                          const im = s.index_match || 'none';
                          const rawDiffers = s.ocr_raw && s.ocr_raw !== s.sheet_number;
                          return (
                            <tr key={s.id} style={{ background: matchColor[im] ?? (i % 2 === 0 ? '#fafafa' : '#fff') }}>
                              <td style={{ padding: '5px 10px', fontWeight: 600, color: '#7b1fa2' }}>{s.sheet_number}</td>
                              <td style={{ padding: '5px 10px', fontSize: 11, color: rawDiffers ? '#b71c1c' : '#555', fontStyle: rawDiffers ? 'italic' : 'normal' }}>
                                {rawDiffers ? s.ocr_raw : '—'}
                              </td>
                              <td style={{ padding: '5px 10px' }}>{s.sheet_title || '—'}</td>
                              <td style={{ padding: '5px 10px' }}>{s.discipline}</td>
                              <td style={{ padding: '5px 10px' }}>{s.revision}</td>
                              <td style={{ padding: '5px 10px', fontSize: 11 }}>{s.scale || '—'}</td>
                              <td style={{ padding: '5px 10px', textAlign: 'center' }}>
                                <span style={{
                                  fontSize: 10,
                                  padding: '2px 6px',
                                  borderRadius: 10,
                                  background: s.parse_method === 'ai' ? '#e8d5f5' : '#e3f2fd',
                                  color: s.parse_method === 'ai' ? '#6a1b9a' : '#1565c0',
                                  fontWeight: 600,
                                }}>
                                  {s.parse_method === 'ai' ? '🤖 AI' : '🔍 Regex'}
                                </span>
                              </td>
                              <td style={{ padding: '5px 10px', textAlign: 'center' }}>
                                <span style={{
                                  fontSize: 10, padding: '2px 6px', borderRadius: 10,
                                  background: matchColor[im] ?? '#f5f5f5',
                                  color: matchTextColor[im] ?? '#555',
                                  fontWeight: 700, border: `1px solid ${matchTextColor[im] ?? '#ccc'}`
                                }}>
                                  {matchLabel[im] ?? im}
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </Box>
                )}
                {importSetResult.errors.length > 0 && (
                  <Box sx={{ mt: 1, maxHeight: 80, overflow: 'auto' }}>
                    {importSetResult.errors.map((e: any, i: number) => (
                      <Typography key={i} variant="body2" color="error">{e.filename}: {e.error}</Typography>
                    ))}
                  </Box>
                )}
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setImportSetOpen(false)} disabled={importSetLoading} sx={{ color: '#2C3E50' }}>
            {importSetResult ? 'Close' : 'Cancel'}
          </Button>
          {!importSetResult && (
            <Button
              onClick={handleImportSet}
              variant="contained"
              disabled={!importSetFile || importSetLoading}
              startIcon={importSetLoading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <SmartImportIcon />}
              sx={{ bgcolor: '#7b1fa2', color: 'white', '&:hover': { bgcolor: '#4a0072' } }}
            >
              {importSetLoading ? 'Importing…' : 'Import & Parse All Sheets'}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* ─── Extract Sheet Index Dialog ─────────────────────────────── */}
      <Dialog open={extractIndexOpen} onClose={() => !extractIndexLoading && setExtractIndexOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ bgcolor: '#2e7d32', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <SpreadsheetIcon />
          Extract Sheet Index as CSV
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Alert severity="info">
              Upload a PDF (or ZIP of PDFs) containing the drawing set. The AI will find the index pages and extract the full sheet list as a downloadable CSV.
            </Alert>
            <Box
              sx={{
                border: '2px dashed #2e7d32',
                borderRadius: 2,
                p: 3,
                textAlign: 'center',
                cursor: 'pointer',
                bgcolor: extractIndexFile ? 'rgba(46,125,50,0.06)' : 'transparent',
              }}
              onClick={() => document.getElementById('extract-index-input')?.click()}
            >
              <input
                id="extract-index-input"
                type="file"
                style={{ display: 'none' }}
                accept=".pdf,.zip"
                onChange={e => setExtractIndexFile(e.target.files?.[0] || null)}
              />
              <SpreadsheetIcon sx={{ fontSize: 44, color: '#2e7d32', mb: 1 }} />
              <Typography variant="body1" sx={{ color: '#2e7d32', fontWeight: 600 }}>
                {extractIndexFile ? extractIndexFile.name : 'Click to select PDF or ZIP'}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                The index pages will be automatically detected
              </Typography>
            </Box>
            {extractIndexError && <Alert severity="error">{extractIndexError}</Alert>}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setExtractIndexOpen(false)} disabled={extractIndexLoading} sx={{ color: '#2C3E50' }}>Cancel</Button>
          <Button
            onClick={handleExtractIndex}
            variant="contained"
            disabled={!extractIndexFile || extractIndexLoading}
            startIcon={extractIndexLoading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <DownloadIcon />}
            sx={{ bgcolor: '#2e7d32', color: 'white', '&:hover': { bgcolor: '#1b5e20' } }}
          >
            {extractIndexLoading ? 'Extracting…' : 'Extract & Download CSV'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ─── Apply Index Titles Dialog ───────────────────────────────── */}
      <Dialog open={applyIndexOpen} onClose={() => !applyIndexLoading && setApplyIndexOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ bgcolor: '#1565c0', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <SpreadsheetIcon />
          Apply Index Titles to Existing Drawings
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Alert severity="info">
              Paste the authoritative sheet index CSV here (with columns <strong>Sheet ID</strong> and <strong>Sheet Title</strong>). This will update the title of every matching drawing in this project.
            </Alert>
            <TextField
              label="Index CSV (paste here)"
              multiline
              minRows={8}
              maxRows={18}
              fullWidth
              placeholder={"Discipline,Sheet ID,Sheet Title,Current Revision\nG,G-001,COVER SHEET,0\nA,A-101,FLOOR PLAN,1\n..."}
              value={applyIndexCsv}
              onChange={e => setApplyIndexCsv(e.target.value)}
              disabled={applyIndexLoading}
              sx={{ fontFamily: 'monospace', fontSize: 12 }}
            />
            {applyIndexResult && (
              <Alert severity={applyIndexResult.updated > 0 ? 'success' : 'warning'}>
                Updated <strong>{applyIndexResult.updated}</strong> drawing(s).
                {applyIndexResult.unmatched_count > 0 && (
                  <> &nbsp;{applyIndexResult.unmatched_count} sheet ID(s) not matched:&nbsp;
                    <em>{applyIndexResult.unmatched.slice(0, 10).join(', ')}{applyIndexResult.unmatched.length > 10 ? '…' : ''}</em>
                  </>
                )}
              </Alert>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setApplyIndexOpen(false)} disabled={applyIndexLoading} sx={{ color: '#2C3E50' }}>Close</Button>
          <Button
            onClick={handleApplyIndex}
            variant="contained"
            disabled={!applyIndexCsv.trim() || applyIndexLoading}
            startIcon={applyIndexLoading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <SpreadsheetIcon />}
            sx={{ bgcolor: '#1565c0', color: 'white', '&:hover': { bgcolor: '#0d47a1' } }}
          >
            {applyIndexLoading ? 'Applying…' : 'Apply Titles'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ─── AI Extract Dialog ───────────────────────────────────────── */}
      <Dialog open={aiExtractOpen} onClose={() => !aiExtractLoading && setAiExtractOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: '#e65100', color: '#fff', display: 'flex', alignItems: 'center', gap: 1 }}>
          <SmartImportIcon />
          AI Extract Sheet Numbers &amp; Titles
        </DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Alert severity="info">
              Sends the title-block corner of each drawing PDF to <strong>Grok vision</strong> to identify the real sheet number and drawing title. Drawings that already have a good title are skipped unless you enable overwrite.
            </Alert>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Checkbox
                checked={aiExtractOverwrite}
                onChange={e => setAiExtractOverwrite(e.target.checked)}
                disabled={aiExtractLoading}
                sx={{ color: '#e65100', '&.Mui-checked': { color: '#e65100' } }}
              />
              <Typography variant="body2">Re-process drawings that already have titles (overwrite mode)</Typography>
            </Box>

            {aiExtractLoading && (
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, p: 2, bgcolor: '#fff3e0', borderRadius: 1 }}>
                <CircularProgress size={24} sx={{ color: '#e65100' }} />
                <Typography variant="body2" color="text.secondary">
                  Sending drawings to Grok AI… this may take a minute.
                </Typography>
              </Box>
            )}

            {aiExtractError && <Alert severity="error">{aiExtractError}</Alert>}

            {aiExtractResult && (
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                <Alert severity={aiExtractResult.updated > 0 ? 'success' : 'info'}>
                  Processed <strong>{aiExtractResult.total}</strong> drawing(s) — <strong>{aiExtractResult.updated}</strong> updated, <strong>{aiExtractResult.skipped}</strong> skipped, <strong>{aiExtractResult.errors.length}</strong> error(s).
                </Alert>
                {aiExtractResult.errors.length > 0 && (
                  <Alert severity="warning">
                    Errors: {aiExtractResult.errors.slice(0, 5).map(e => `${e.sheet_number}: ${e.error}`).join(' | ')}
                    {aiExtractResult.errors.length > 5 && ` … +${aiExtractResult.errors.length - 5} more`}
                  </Alert>
                )}
                {aiExtractResult.results.filter(r => r.status === 'updated').length > 0 && (
                  <Box sx={{ maxHeight: 320, overflow: 'auto', border: '1px solid #e0e0e0', borderRadius: 1 }}>
                    <Table size="small">
                      <TableHead>
                        <TableRow sx={{ bgcolor: '#fafafa' }}>
                          <TableCell sx={{ fontWeight: 700, width: 90 }}>Sheet #</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>Old Title</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>New Title</TableCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {aiExtractResult.results.filter(r => r.status === 'updated').map(r => (
                          <TableRow key={r.id} hover>
                            <TableCell sx={{ fontFamily: 'monospace', fontSize: 12 }}>{r.sheet_number || r.old_sheet_number}</TableCell>
                            <TableCell sx={{ color: 'text.secondary', fontSize: 12 }}>{r.old_title || '—'}</TableCell>
                            <TableCell sx={{ color: '#2e7d32', fontWeight: 600, fontSize: 12 }}>{r.title || '—'}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </Box>
                )}
              </Box>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setAiExtractOpen(false)} disabled={aiExtractLoading} sx={{ color: '#2C3E50' }}>
            {aiExtractResult ? 'Close' : 'Cancel'}
          </Button>
          <Button
            onClick={handleAiExtract}
            variant="contained"
            disabled={aiExtractLoading}
            startIcon={aiExtractLoading ? <CircularProgress size={18} sx={{ color: '#fff' }} /> : <SmartImportIcon />}
            sx={{ bgcolor: '#e65100', color: 'white', '&:hover': { bgcolor: '#bf360c' } }}
          >
            {aiExtractLoading ? 'Extracting…' : 'Run AI Extraction'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Split Naming Dialog */}
      <Dialog open={splitNamingDialogOpen} onClose={() => setSplitNamingDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ bgcolor: 'text.primary', color: '#FFFFFF' }}>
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
                  <Typography variant="subtitle2" sx={{ color: 'text.primary', mb: 1 }}>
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
          <Button onClick={() => setSplitNamingDialogOpen(false)} sx={{ color: '#2C3E50' }}>
            Cancel
          </Button>
          <Button
            onClick={handleSplitAndUpload}
            variant="contained"
            disabled={splitting}
            sx={{ 
              bgcolor: 'primary.main', 
              color: 'white', 
              '&:hover': { bgcolor: 'primary.dark' } 
            }}
          >
            {splitting ? <CircularProgress size={20} /> : `Split & Upload ${splitPages.length} Pages`}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ─── Background Import Toast ─────────────────────────────────── */}
      <Snackbar
        open={importToast.open}
        autoHideDuration={importSetLoading ? null : 8000}
        onClose={() => setImportToast(t => ({ ...t, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          severity={importToast.severity}
          onClose={() => setImportToast(t => ({ ...t, open: false }))}
          sx={{ minWidth: 320, boxShadow: 4 }}
          action={
            !importSetLoading && importSetResult ? (
              <Button
                size="small"
                sx={{ color: 'inherit', fontWeight: 700 }}
                onClick={() => {
                  setImportToast(t => ({ ...t, open: false }));
                  setImportSetOpen(true);
                }}
              >
                View Results
              </Button>
            ) : undefined
          }
        >
          {importSetLoading
            ? <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                <CircularProgress size={14} color="inherit" />
                {importToast.message}
              </Box>
            : importToast.message
          }
        </Alert>
      </Snackbar>

      {/* ── Bulk Change Discipline Dialog ─────────────────────────────── */}
      <Dialog open={bulkDisciplineOpen} onClose={() => setBulkDisciplineOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontWeight: 700 }}>Change Discipline</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Assign a new discipline to {selectedIds.size} selected drawing{selectedIds.size !== 1 ? 's' : ''}.
          </Typography>
          <FormControl fullWidth size="small">
            <InputLabel>Discipline</InputLabel>
            <Select
              value={bulkDisciplineValue}
              label="Discipline"
              onChange={e => setBulkDisciplineValue(e.target.value)}
            >
              {DISCIPLINES.map(d => (
                <MenuItem key={d} value={d}>{d}</MenuItem>
              ))}
            </Select>
          </FormControl>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button onClick={() => setBulkDisciplineOpen(false)} disabled={bulkDisciplineSaving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!bulkDisciplineValue || bulkDisciplineSaving}
            onClick={handleBulkDisciplineChange}
            startIcon={bulkDisciplineSaving ? <CircularProgress size={14} color="inherit" /> : undefined}
            sx={{ bgcolor: 'primary.main', '&:hover': { bgcolor: 'primary.dark' } }}
          >
            {bulkDisciplineSaving ? 'Saving…' : 'Apply'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

// Explicit named export
export { DrawingsTab };

// Default export
export default DrawingsTab;

