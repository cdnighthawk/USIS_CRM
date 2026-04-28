import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  Collapse,
  FormControl,
  IconButton,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import {
  Add as UploadIcon,
  Download as ExportIcon,
  Email as EmailIcon,
  Delete as DeleteIcon,
  Edit as EditIcon,
  ExpandLess as ExpandLessIcon,
  ExpandMore as ExpandMoreIcon,
  FilterList as AddFilterIcon,
  GridView as GridViewIcon,
  List as ListViewIcon,
  PictureAsPdf as PdfIcon,
  Summarize as ReportsIcon,
} from '@mui/icons-material';
import DrawingViewer, { DrawingRecord } from '../components/DrawingViewer';

  type ViewMode = 'list' | 'grid';

  const statusColor = (status: string) => {
    const normalized = (status || '').toLowerCase();
    if (normalized === 'published') return { color: '#166534', bg: '#DCFCE7' };
    return { color: '#92400E', bg: '#FEF3C7' };
  };

  const formatDate = (value?: string | null) => {
    if (!value) return '-';
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString();
  };

  const DrawingsPage: React.FC = () => {
    const { projectId } = useParams<{ projectId: string }>();
    const location = useLocation();
    const resolvedProjectId = Number(projectId || new URLSearchParams(window.location.search).get('projectId') || 1);
    const queryParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
    const deepLinkedDrawingId = Number(queryParams.get('drawingId') || 0) || null;
    const deepLinkedTakeoffId = Number(queryParams.get('takeoffId') || 0) || null;
    const deepLinkedTakeoffPage = Number(queryParams.get('page') || 0) || null;

    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [drawings, setDrawings] = useState<DrawingRecord[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [viewMode, setViewMode] = useState<ViewMode>('list');
    const [subscribed, setSubscribed] = useState(false);
    const [search, setSearch] = useState('');
    const [disciplineFilter, setDisciplineFilter] = useState('all');
    const [setFilter, setSetFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState('all');
    const [selected, setSelected] = useState<Set<number>>(new Set());
    const [collapsedByDiscipline, setCollapsedByDiscipline] = useState<Record<string, boolean>>({});
    const [viewerDrawing, setViewerDrawing] = useState<DrawingRecord | null>(null);

    const authHeaders = useMemo(() => {
      const token = localStorage.getItem('token');
      return token ? { Authorization: `Bearer ${token}` } : {};
    }, []);

    const loadDrawings = async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (disciplineFilter !== 'all') params.set('discipline', disciplineFilter);
        if (setFilter !== 'all') params.set('drawing_set', setFilter);
        if (statusFilter !== 'all') params.set('status', statusFilter);

        const resp = await fetch(`/api/projects/${resolvedProjectId}/drawings?${params.toString()}`, {
          headers: authHeaders,
        });
        const payload = await resp.json();
        if (!resp.ok || !payload?.success) {
          throw new Error(payload?.error || 'Failed to load drawings');
        }
        setDrawings(payload.data || []);
        setSelected(new Set());
      } catch (e: any) {
        setError(e?.message || 'Failed to load drawings');
      } finally {
        setLoading(false);
      }
    };

    useEffect(() => {
      void loadDrawings();
    }, [resolvedProjectId]);

    useEffect(() => {
      if (!deepLinkedDrawingId || drawings.length === 0) return;
      const match = drawings.find((drawing) => Number(drawing.id) === deepLinkedDrawingId);
      if (match) setViewerDrawing(match);
    }, [deepLinkedDrawingId, drawings]);

    const disciplines = useMemo(() => Array.from(new Set(drawings.map((d) => d.discipline || 'General'))).sort(), [drawings]);
    const sets = useMemo(() => Array.from(new Set(drawings.map((d) => d.drawing_set || 'Current Set'))).sort(), [drawings]);

    const filteredDrawings = useMemo(() => {
      let rows = [...drawings];
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        rows = rows.filter((d) => `${d.sheet_number} ${d.title}`.toLowerCase().includes(q));
      }
      if (disciplineFilter !== 'all') rows = rows.filter((d) => (d.discipline || 'General') === disciplineFilter);
      if (setFilter !== 'all') rows = rows.filter((d) => (d.drawing_set || 'Current Set') === setFilter);
      if (statusFilter !== 'all') rows = rows.filter((d) => (d.status || 'Published') === statusFilter);
      return rows;
    }, [drawings, search, disciplineFilter, setFilter, statusFilter]);

    const grouped = useMemo(() => {
      const map: Record<string, DrawingRecord[]> = {};
      for (const row of filteredDrawings) {
        const key = row.discipline || 'General';
        if (!map[key]) map[key] = [];
        map[key].push(row);
      }
      Object.keys(map).forEach((k) => map[k].sort((a, b) => a.sheet_number.localeCompare(b.sheet_number)));
      return map;
    }, [filteredDrawings]);

    const selectedRows = useMemo(() => filteredDrawings.filter((d) => selected.has(d.id)), [filteredDrawings, selected]);

    const toggleSelectAllInDiscipline = (discipline: string, checked: boolean) => {
      const rows = grouped[discipline] || [];
      setSelected((prev) => {
        const next = new Set(prev);
        rows.forEach((r) => (checked ? next.add(r.id) : next.delete(r.id)));
        return next;
      });
    };

    const exportCsv = () => {
      const rows = selectedRows.length > 0 ? selectedRows : filteredDrawings;
      const header = ['Number', 'Title', 'Revision', 'Date Authorized', 'Date Received', 'Set', 'Status'];
      const lines = rows.map((r) => [
        r.sheet_number,
        (r.title || '').split(',').join(' '),
        r.revision || '0',
        formatDate(r.date_authorized),
        formatDate(r.date_received),
        r.drawing_set || 'Current Set',
        r.status || 'Published',
      ].join(','));

      const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `project_${resolvedProjectId}_drawings.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    };

    const handleUpload = async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      const form = new FormData();
      form.append('project_id', String(resolvedProjectId));
      form.append('discipline', disciplineFilter === 'all' ? 'General' : disciplineFilter);
      form.append('drawing_set', setFilter === 'all' ? 'Current Set' : setFilter);
      form.append('status', statusFilter === 'all' ? 'Published' : statusFilter);
      Array.from(files).forEach((f) => form.append('files', f));

      setLoading(true);
      setError(null);
      try {
        const resp = await fetch('/api/drawings', {
          method: 'POST',
          headers: authHeaders,
          body: form,
        });
        const payload = await resp.json();
        if (!resp.ok || !payload?.success) {
          throw new Error(payload?.error || 'Upload failed');
        }
        setMessage(`Uploaded ${payload.count || 0} drawing(s).`);
        await loadDrawings();
      } catch (e: any) {
        setError(e?.message || 'Upload failed');
      } finally {
        setLoading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };

    const bulkActionNotImplemented = (label: string) => {
      setMessage(`${label} action prepared for ${selectedRows.length} drawings.`);
    };

    return (
      <Box sx={{ p: { xs: 1.5, md: 2.5 }, bgcolor: '#F8FAFC' }}>
        <Paper variant="outlined" sx={{ borderRadius: 2.5, p: { xs: 1.5, md: 2.2 }, borderColor: '#E2E8F0' }}>
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', lg: 'row' }} justifyContent="space-between" spacing={1.2}>
              <Box>
                <Typography variant="h4" sx={{ fontWeight: 700, color: '#0F172A', letterSpacing: '-0.01em' }}>Drawings</Typography>
                <Typography color="text.secondary" variant="body2">Project {resolvedProjectId} • Procore-style list and viewer workflow</Typography>
              </Box>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="application/pdf"
                  style={{ display: 'none' }}
                  onChange={(e) => void handleUpload(e.target.files)}
                />
                <Button variant="contained" startIcon={<UploadIcon />} onClick={() => fileInputRef.current?.click()} sx={{ bgcolor: '#2563EB' }}>Upload</Button>
                <Button variant="outlined" startIcon={<ReportsIcon />} onClick={() => bulkActionNotImplemented('Reports')}>Reports</Button>
                <Button variant="outlined" startIcon={<ExportIcon />} onClick={exportCsv}>Export</Button>
                <Button variant={subscribed ? 'contained' : 'outlined'} onClick={() => setSubscribed((s) => !s)}>
                  {subscribed ? 'Subscribed' : 'Subscribe'}
                </Button>
                <ToggleButtonGroup
                  size="small"
                  value={viewMode}
                  exclusive
                  onChange={(_, v) => v && setViewMode(v)}
                >
                  <ToggleButton value="list"><ListViewIcon fontSize="small" /></ToggleButton>
                  <ToggleButton value="grid"><GridViewIcon fontSize="small" /></ToggleButton>
                </ToggleButtonGroup>
              </Stack>
            </Stack>

            <Stack direction={{ xs: 'column', lg: 'row' }} spacing={1.2} sx={{ p: 1.2, border: '1px solid #E2E8F0', borderRadius: 2, bgcolor: '#FFFFFF' }}>
              <TextField size="small" label="Search" placeholder="Search number or title" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 240 }} />
              <FormControl size="small" sx={{ minWidth: 180 }}>
                <InputLabel>Discipline</InputLabel>
                <Select value={disciplineFilter} label="Discipline" onChange={(e) => setDisciplineFilter(e.target.value)}>
                  <MenuItem value="all">All</MenuItem>
                  {disciplines.map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 170 }}>
                <InputLabel>Set</InputLabel>
                <Select value={setFilter} label="Set" onChange={(e) => setSetFilter(e.target.value)}>
                  <MenuItem value="all">All</MenuItem>
                  {sets.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl size="small" sx={{ minWidth: 160 }}>
                <InputLabel>Status</InputLabel>
                <Select value={statusFilter} label="Status" onChange={(e) => setStatusFilter(e.target.value)}>
                  <MenuItem value="all">All</MenuItem>
                  <MenuItem value="Published">Published</MenuItem>
                  <MenuItem value="Unpublished">Unpublished</MenuItem>
                </Select>
              </FormControl>
              <Button variant="outlined" startIcon={<AddFilterIcon />}>Add Filter</Button>
              <Button variant="text" onClick={() => void loadDrawings()}>Refresh</Button>
            </Stack>

            {loading ? <LinearProgress /> : null}
            {error ? <Alert severity="error" onClose={() => setError(null)}>{error}</Alert> : null}
            {message ? <Alert severity="success" onClose={() => setMessage(null)}>{message}</Alert> : null}

            {selectedRows.length > 0 ? (
              <Paper variant="outlined" sx={{ p: 1.2, borderColor: '#93C5FD', bgcolor: '#EFF6FF' }}>
                <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ md: 'center' }} spacing={1}>
                  <Typography sx={{ fontWeight: 600 }}>{selectedRows.length} selected</Typography>
                  <Stack direction="row" spacing={1}>
                    <Button size="small" variant="outlined" startIcon={<EditIcon />} onClick={() => bulkActionNotImplemented('Edit')}>Edit</Button>
                    <Button size="small" variant="outlined" startIcon={<EmailIcon />} onClick={() => bulkActionNotImplemented('Email')}>Email</Button>
                    <Button size="small" variant="outlined" startIcon={<ExportIcon />} onClick={exportCsv}>Download</Button>
                    <Button size="small" color="error" variant="outlined" startIcon={<DeleteIcon />} onClick={() => bulkActionNotImplemented('Delete')}>Delete</Button>
                  </Stack>
                </Stack>
              </Paper>
            ) : null}

            {viewMode === 'list' ? (
              <Stack spacing={1.2}>
                {Object.keys(grouped).length === 0 ? <Alert severity="info">No drawings found.</Alert> : null}
                {Object.entries(grouped).map(([discipline, rows]) => {
                  const disciplineSelected = rows.every((r) => selected.has(r.id)) && rows.length > 0;
                  const collapsed = collapsedByDiscipline[discipline] ?? false;
                  return (
                    <Paper key={discipline} variant="outlined" sx={{ borderColor: '#E2E8F0', overflow: 'hidden' }}>
                      <Stack direction="row" alignItems="center" sx={{ px: 1.2, py: 1, bgcolor: '#F1F5F9', borderBottom: '1px solid #E2E8F0' }}>
                        <Checkbox checked={disciplineSelected} onChange={(e) => toggleSelectAllInDiscipline(discipline, e.target.checked)} />
                        <Typography sx={{ fontWeight: 700, color: '#1E293B', flex: 1 }}>{discipline}</Typography>
                        <Chip size="small" label={`${rows.length} sheet${rows.length === 1 ? '' : 's'}`} />
                        <IconButton size="small" onClick={() => setCollapsedByDiscipline((prev) => ({ ...prev, [discipline]: !collapsed }))}>
                          {collapsed ? <ExpandMoreIcon /> : <ExpandLessIcon />}
                        </IconButton>
                      </Stack>

                      <Collapse in={!collapsed}>
                        <TableContainer>
                          <Table size="small">
                            <TableHead>
                              <TableRow>
                                <TableCell padding="checkbox" />
                                <TableCell>Number</TableCell>
                                <TableCell>Title</TableCell>
                                <TableCell>Revision</TableCell>
                                <TableCell>Date Authorized</TableCell>
                                <TableCell>Date Received</TableCell>
                                <TableCell>Set</TableCell>
                                <TableCell>Status</TableCell>
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {rows.map((r) => {
                                const c = statusColor(r.status || 'Published');
                                return (
                                  <TableRow key={r.id} hover sx={{ cursor: 'pointer' }} onClick={() => setViewerDrawing(r)}>
                                    <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                                      <Checkbox checked={selected.has(r.id)} onChange={(e) => {
                                        setSelected((prev) => {
                                          const next = new Set(prev);
                                          if (e.target.checked) next.add(r.id);
                                          else next.delete(r.id);
                                          return next;
                                        });
                                      }} />
                                    </TableCell>
                                    <TableCell>
                                      <Stack direction="row" spacing={0.6} alignItems="center">
                                        <PdfIcon sx={{ fontSize: 16, color: '#2563EB' }} />
                                        <Typography variant="body2" sx={{ fontWeight: 600 }}>{r.sheet_number}</Typography>
                                      </Stack>
                                    </TableCell>
                                    <TableCell>{r.title || '-'}</TableCell>
                                    <TableCell>{r.revision || '0'}</TableCell>
                                    <TableCell>{formatDate(r.date_authorized)}</TableCell>
                                    <TableCell>{formatDate(r.date_received)}</TableCell>
                                    <TableCell>{r.drawing_set || 'Current Set'}</TableCell>
                                    <TableCell>
                                      <Chip size="small" label={r.status || 'Published'} sx={{ color: c.color, bgcolor: c.bg, fontWeight: 600 }} />
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </TableContainer>
                      </Collapse>
                    </Paper>
                  );
                })}
              </Stack>
            ) : (
              <Box sx={{ display: 'grid', gap: 1.2, gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
                {filteredDrawings.map((r) => (
                  <Paper
                    key={r.id}
                    variant="outlined"
                    sx={{ overflow: 'hidden', cursor: 'pointer', transition: 'all .18s ease', '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 12px 20px rgba(15,23,42,0.08)' } }}
                    onClick={() => setViewerDrawing(r)}
                  >
                    <Box component="img" src={r.thumbnail_url} alt={r.sheet_number} sx={{ width: '100%', height: 160, objectFit: 'cover', bgcolor: '#F1F5F9' }} />
                    <Box sx={{ p: 1.1 }}>
                      <Typography sx={{ fontWeight: 700, color: '#0F172A', fontSize: 13.5 }}>{r.sheet_number}</Typography>
                      <Typography variant="body2" sx={{ color: '#475569', minHeight: 40 }}>{r.title || '-'}</Typography>
                    </Box>
                  </Paper>
                ))}
              </Box>
            )}
          </Stack>
        </Paper>

        <DrawingViewer
          open={Boolean(viewerDrawing)}
          drawing={viewerDrawing}
          onClose={() => setViewerDrawing(null)}
          focusTakeoffId={deepLinkedTakeoffId}
          focusTakeoffPage={deepLinkedTakeoffPage}
        />
      </Box>
    );
  };

export default DrawingsPage;
