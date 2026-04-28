// File Sets Dashboard - Main component for managing construction document sets
// Features discipline-sorted table, set selector, and drawing date management

import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  TablePagination,
  Chip,
  IconButton,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  FormControl,
  InputLabel,
  Select,
  Tabs,
  Tab,
  Badge,
  Tooltip,
  Menu,
  ListItemIcon,
  ListItemText,
  Divider,
  Grid,
  Card,
  CardContent,
  CardActions,
  Collapse,
  Alert
} from '@mui/material';
import {
  Add as AddIcon,
  Upload as UploadIcon,
  Visibility as ViewIcon,
  History as HistoryIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  FilterList as FilterIcon,
  Clear as ClearIcon,
  CloudUpload as CloudUploadIcon,
  Description as DocumentIcon,
  Architecture as ArchitectureIcon,
  Engineering as EngineeringIcon,
  Construction as ConstructionIcon,
  ElectricalServices as ElectricalIcon,
  Plumbing as PlumbingIcon,
  Security as SecurityIcon,
  Landscape as LandscapeIcon,
  ExpandMore as ExpandMoreIcon,
  ExpandLess as ExpandLessIcon,
  Download as DownloadIcon,
  Compare as CompareIcon
} from '@mui/icons-material';

import { useFileSetsStore, ProjectFile, FileSet, FileUploadData } from '../store/fileSetsStore';
import FileViewer from './FileViewer';
import RevisionHistoryDialog from './RevisionHistoryDialog';

// Simple date formatting utility
const formatDate = (dateString: string, includeTime = false): string => {
  const date = new Date(dateString);
  const options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(includeTime && {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
  };
  return date.toLocaleDateString('en-US', options).replace(/(\d+)\/(\d+)\/(\d+)/, '$1/$2/$3') + (includeTime ? ` ${date.toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit' })}` : '');
};

interface FileSetsDashboardProps {
  projectId: string;
}

// Default set data to prevent React error #310
const defaultSetData = { name: '', description: '' };

// Default upload data to prevent React error #310
const defaultUploadData: Partial<FileUploadData> = {};

const FileSetsDashboard: React.FC<FileSetsDashboardProps> = ({ projectId }) => {
  const {
    sets,
    files,
    selectedSet,
    selectedFile,
    filters,
    tableSettings,
    loading,
    error,
    disciplines,
    fetchSets,
    fetchFiles,
    createSet,
    uploadFile,
    fetchFileDetails,
    deleteFile,
    setSelectedSet,
    setSelectedFile,
    setFilters,
    setTableSettings,
    clearFilters,
    getFilteredFiles,
    getFilesByDiscipline,
    getFileUrl
  } = useFileSetsStore();

  // Local state
  const [showUploadDialog, setShowUploadDialog] = useState(false);
  const [showSetDialog, setShowSetDialog] = useState(false);
  const [showRevisionHistory, setShowRevisionHistory] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [uploadData, setUploadData] = useState<Partial<FileUploadData>>(defaultUploadData);
  const [setData, setSetData] = useState(defaultSetData);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  // Load data on mount and project change
  useEffect(() => {
    if (projectId) {
      fetchSets(projectId);
      fetchFiles(projectId);
    }
  }, [projectId]);

  // Load files when selected set changes
  useEffect(() => {
    if (projectId) {
      fetchFiles(projectId, selectedSet || undefined);
    }
  }, [selectedSet, projectId]);

  const currentSets = sets[projectId] || [];
  const filteredFiles = getFilteredFiles(projectId);
  const filesByDiscipline = getFilesByDiscipline(projectId);

  // Discipline icons mapping
  const getDisciplineIcon = (discipline: string) => {
    const iconProps = { fontSize: 'small' as const };
    switch (discipline) {
      case 'Architectural': return <ArchitectureIcon {...iconProps} />;
      case 'Structural': return <EngineeringIcon {...iconProps} />;
      case 'Civil': return <ConstructionIcon {...iconProps} />;
      case 'Mechanical': return <EngineeringIcon {...iconProps} />;
      case 'Electrical': return <ElectricalIcon {...iconProps} />;
      case 'Plumbing': return <PlumbingIcon {...iconProps} />;
      case 'Fire Protection': return <SecurityIcon {...iconProps} />;
      case 'Technology': return <SecurityIcon {...iconProps} />;
      case 'Landscape': return <LandscapeIcon {...iconProps} />;
      default: return <DocumentIcon {...iconProps} />;
    }
  };

  // Handle file upload
  const handleFileUpload = async () => {
    if (!uploadData.file || !uploadData.name || !uploadData.type || !uploadData.discipline) {
      return;
    }

    try {
      await uploadFile(projectId, uploadData as FileUploadData);
      setShowUploadDialog(false);
      setUploadData({});
    } catch (error) {
      console.error('Failed to upload file:', error);
    }
  };

  // Handle set creation
  const handleCreateSet = async () => {
    if (!setData.name) return;

    try {
      await createSet(projectId, setData);
      setShowSetDialog(false);
      setSetData({ name: '', description: '' });
    } catch (error) {
      console.error('Failed to create set:', error);
    }
  };

  // Handle file selection for viewing
  const handleViewFile = async (file: ProjectFile) => {
    await fetchFileDetails(projectId, file.file_id);
  };

  // Handle file deletion
  const handleDeleteFile = async (fileId: string) => {
    if (window.confirm('Are you sure you want to delete this file and all its revisions?')) {
      try {
        await deleteFile(projectId, fileId);
      } catch (error) {
        console.error('Failed to delete file:', error);
      }
    }
  };

  // Handle table sorting
  const handleSort = (column: string) => {
    const isAsc = tableSettings.sortBy === column && tableSettings.sortDirection === 'asc';
    setTableSettings({
      sortBy: column,
      sortDirection: isAsc ? 'desc' : 'asc'
    });
  };

  // Handle pagination
  const handleChangePage = (event: unknown, newPage: number) => {
    setTableSettings({ currentPage: newPage + 1 });
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setTableSettings({
      pageSize: parseInt(event.target.value, 10),
      currentPage: 1
    });
  };

  return (
    <Box sx={{ p: 3 }}>
        {/* Header */}
        <Box sx={{ display: 'flex', justifyContent: 'between', alignItems: 'center', mb: 3 }}>
          <Typography variant="h4" component="h1" gutterBottom>
            Construction Documents
          </Typography>
          <Box sx={{ display: 'flex', gap: 2 }}>
            <Button
              variant="outlined"
              startIcon={<AddIcon />}
              onClick={() => setShowSetDialog(true)}
            >
              New Set
            </Button>
            <Button
              variant="contained"
              startIcon={<UploadIcon />}
              onClick={() => setShowUploadDialog(true)}
            >
              Upload Document
            </Button>
          </Box>
        </Box>

        {/* Error Alert */}
        {error && (
          <Alert severity="error" sx={{ mb: 2 }} onClose={() => useFileSetsStore.setState({ error: null })}>
            {error}
          </Alert>
        )}

        {/* Set Selector Tabs */}
        <Paper sx={{ mb: 3 }}>
          <Tabs
            value={selectedSet || 'all'}
            onChange={(_, value) => setSelectedSet(value === 'all' ? null : value)}
            variant="scrollable"
            scrollButtons="auto"
          >
            <Tab
              label={
                <Badge badgeContent={filteredFiles.length} color="primary">
                  All Documents
                </Badge>
              }
              value="all"
            />
            {currentSets.map(set => (
              <Tab
                key={set.set_id}
                label={
                  <Badge badgeContent={set.file_count} color="secondary">
                    {set.name}
                  </Badge>
                }
                value={set.set_id}
              />
            ))}
          </Tabs>
        </Paper>

        {/* Filters */}
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Box sx={{ display: 'flex', justifyContent: 'between', alignItems: 'center' }}>
              <Typography variant="h6">Filters</Typography>
              <Box>
                <IconButton onClick={() => setShowFilters(!showFilters)}>
                  {showFilters ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                </IconButton>
                <Button
                  size="small"
                  startIcon={<ClearIcon />}
                  onClick={clearFilters}
                >
                  Clear All
                </Button>
              </Box>
            </Box>
            
            <Collapse in={showFilters}>
              <Grid container spacing={2} sx={{ mt: 1 }}>
                <Grid item xs={12} sm={6} md={3}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Discipline</InputLabel>
                    <Select
                      value={filters.discipline || ''}
                      onChange={(e) => setFilters({ discipline: e.target.value || undefined })}
                      label="Discipline"
                    >
                      <MenuItem value="">All</MenuItem>
                      {disciplines.map(discipline => (
                        <MenuItem key={discipline} value={discipline}>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                            {getDisciplineIcon(discipline)}
                            {discipline}
                          </Box>
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Grid>
                
                <Grid item xs={12} sm={6} md={3}>
                  <FormControl fullWidth size="small">
                    <InputLabel>Type</InputLabel>
                    <Select
                      value={filters.type || ''}
                      onChange={(e) => setFilters({ type: e.target.value || undefined })}
                      label="Type"
                    >
                      <MenuItem value="">All</MenuItem>
                      <MenuItem value="Drawing">Drawing</MenuItem>
                      <MenuItem value="Specification">Specification</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                
                <Grid item xs={12} sm={6} md={3}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search"
                    value={filters.searchTerm || ''}
                    onChange={(e) => setFilters({ searchTerm: e.target.value || undefined })}
                    placeholder="Search files..."
                  />
                </Grid>
                
                <Grid item xs={12} sm={6} md={3}>
                  <Button
                    fullWidth
                    variant="outlined"
                    startIcon={<FilterIcon />}
                    onClick={(e) => setAnchorEl(e.currentTarget)}
                  >
                    More Filters
                  </Button>
                </Grid>
              </Grid>
            </Collapse>
          </CardContent>
        </Card>

        {/* Files Table */}
        <TableContainer component={Paper}>
          <Table stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>
                  <TableSortLabel
                    active={tableSettings.sortBy === 'discipline'}
                    direction={tableSettings.sortDirection}
                    onClick={() => handleSort('discipline')}
                  >
                    Discipline
                  </TableSortLabel>
                </TableCell>
                <TableCell>
                  <TableSortLabel
                    active={tableSettings.sortBy === 'name'}
                    direction={tableSettings.sortDirection}
                    onClick={() => handleSort('name')}
                  >
                    Name
                  </TableSortLabel>
                </TableCell>
                <TableCell>Type</TableCell>
                <TableCell>Set</TableCell>
                <TableCell>
                  <TableSortLabel
                    active={tableSettings.sortBy === 'drawing_date'}
                    direction={tableSettings.sortDirection}
                    onClick={() => handleSort('drawing_date')}
                  >
                    Drawing Date
                  </TableSortLabel>
                </TableCell>
                <TableCell>Rev</TableCell>
                <TableCell>Uploaded By</TableCell>
                <TableCell>
                  <TableSortLabel
                    active={tableSettings.sortBy === 'last_updated'}
                    direction={tableSettings.sortDirection}
                    onClick={() => handleSort('last_updated')}
                  >
                    Last Updated
                  </TableSortLabel>
                </TableCell>
                <TableCell>Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredFiles
                .slice(
                  (tableSettings.currentPage - 1) * tableSettings.pageSize,
                  tableSettings.currentPage * tableSettings.pageSize
                )
                .map((file) => (
                  <TableRow key={file.file_id} hover>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        {getDisciplineIcon(file.discipline)}
                        <Typography variant="body2">
                          {file.discipline}
                        </Typography>
                      </Box>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={500}>
                        {file.name}
                      </Typography>
                      {file.description && (
                        <Typography variant="caption" color="text.secondary">
                          {file.description}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={file.type}
                        size="small"
                        color={file.type === 'Drawing' ? 'primary' : 'secondary'}
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={file.set_name || 'No Set'}
                        size="small"
                        variant="outlined"
                      />
                    </TableCell>
                    <TableCell>
                      {file.drawing_date ? (
                        <Typography variant="body2">
                          {formatDate(file.drawing_date)}
                        </Typography>
                      ) : (
                        <Typography variant="body2" color="text.secondary">
                          -
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={`Rev ${file.current_revision}`}
                        size="small"
                        color="info"
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {file.uploaded_by_name}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {formatDate(file.last_updated, true)}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 0.5 }}>
                        <Tooltip title="View Document">
                          <IconButton
                            size="small"
                            onClick={() => handleViewFile(file)}
                          >
                            <ViewIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Revision History">
                          <IconButton
                            size="small"
                            onClick={() => {
                              setSelectedFile(file);
                              setShowRevisionHistory(true);
                            }}
                          >
                            <HistoryIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Download">
                          <IconButton
                            size="small"
                            component="a"
                            href={getFileUrl(projectId, file.file_id, file.current_filename)}
                            target="_blank"
                          >
                            <DownloadIcon />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton
                            size="small"
                            color="error"
                            onClick={() => handleDeleteFile(file.file_id)}
                          >
                            <DeleteIcon />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
          
          <TablePagination
            component="div"
            count={filteredFiles.length}
            page={tableSettings.currentPage - 1}
            onPageChange={handleChangePage}
            rowsPerPage={tableSettings.pageSize}
            onRowsPerPageChange={handleChangeRowsPerPage}
            rowsPerPageOptions={[10, 25, 50, 100]}
          />
        </TableContainer>

        {/* Upload Dialog */}
        <Dialog open={showUploadDialog} onClose={() => setShowUploadDialog(false)} maxWidth="md" fullWidth>
          <DialogTitle>Upload Document</DialogTitle>
          <DialogContent>
            <Grid container spacing={2} sx={{ mt: 1 }}>
              <Grid item xs={12}>
                <Button
                  variant="outlined"
                  component="label"
                  fullWidth
                  startIcon={<CloudUploadIcon />}
                  sx={{ height: 80, borderStyle: 'dashed' }}
                >
                  {uploadData.file ? uploadData.file.name : 'Choose File'}
                  <input
                    type="file"
                    hidden
                    accept=".pdf,.docx,.doc,.xlsx,.xls,.png,.jpg,.jpeg,.tiff"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setUploadData({ ...uploadData, file });
                      }
                    }}
                  />
                </Button>
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Document Name"
                  value={uploadData.name || ''}
                  onChange={(e) => setUploadData({ ...uploadData, name: e.target.value })}
                  required
                />
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth required>
                  <InputLabel>Type</InputLabel>
                  <Select
                    value={uploadData.type || ''}
                    onChange={(e) => setUploadData({ ...uploadData, type: e.target.value as 'Drawing' | 'Specification' })}
                    label="Type"
                  >
                    <MenuItem value="Drawing">Drawing</MenuItem>
                    <MenuItem value="Specification">Specification</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth required>
                  <InputLabel>Discipline</InputLabel>
                  <Select
                    value={uploadData.discipline || ''}
                    onChange={(e) => setUploadData({ ...uploadData, discipline: e.target.value })}
                    label="Discipline"
                  >
                    {disciplines.map(discipline => (
                      <MenuItem key={discipline} value={discipline}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {getDisciplineIcon(discipline)}
                          {discipline}
                        </Box>
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <InputLabel>Set</InputLabel>
                  <Select
                    value={uploadData.setId || ''}
                    onChange={(e) => setUploadData({ ...uploadData, setId: e.target.value })}
                    label="Set"
                  >
                    <MenuItem value="">No Set</MenuItem>
                    {currentSets.map(set => (
                      <MenuItem key={set.set_id} value={set.set_id}>
                        {set.name}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Drawing Date"
                  type="date"
                  value={uploadData.drawingDate || ''}
                  onChange={(e) => setUploadData({ 
                    ...uploadData, 
                    drawingDate: e.target.value || undefined 
                  })}
                  InputLabelProps={{
                    shrink: true,
                  }}
                />
              </Grid>
              
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Notes"
                  value={uploadData.notes || ''}
                  onChange={(e) => setUploadData({ ...uploadData, notes: e.target.value })}
                  multiline
                  rows={2}
                />
              </Grid>
              
              <Grid item xs={12}>
                <TextField
                  fullWidth
                  label="Description"
                  value={uploadData.description || ''}
                  onChange={(e) => setUploadData({ ...uploadData, description: e.target.value })}
                  multiline
                  rows={2}
                />
              </Grid>
            </Grid>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setShowUploadDialog(false)}>Cancel</Button>
            <Button
              onClick={handleFileUpload}
              variant="contained"
              disabled={!uploadData.file || !uploadData.name || !uploadData.type || !uploadData.discipline}
            >
              Upload
            </Button>
          </DialogActions>
        </Dialog>

        {/* Create Set Dialog */}
        <Dialog open={showSetDialog} onClose={() => setShowSetDialog(false)} maxWidth="sm" fullWidth>
          <DialogTitle>Create New Set</DialogTitle>
          <DialogContent>
            <TextField
              fullWidth
              label="Set Name"
              value={setData.name}
              onChange={(e) => setSetData({ ...setData, name: e.target.value })}
              margin="normal"
              required
              placeholder="e.g., 50% DD, 90% DD, Issue for Construction"
            />
            <TextField
              fullWidth
              label="Description"
              value={setData.description}
              onChange={(e) => setSetData({ ...setData, description: e.target.value })}
              margin="normal"
              multiline
              rows={3}
              placeholder="Optional description of this document set"
            />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setShowSetDialog(false)}>Cancel</Button>
            <Button
              onClick={handleCreateSet}
              variant="contained"
              disabled={!setData.name}
            >
              Create Set
            </Button>
          </DialogActions>
        </Dialog>

        {/* Revision History Dialog */}
        {selectedFile && (
          <RevisionHistoryDialog
            open={showRevisionHistory}
            onClose={() => setShowRevisionHistory(false)}
            file={selectedFile}
            projectId={projectId}
          />
        )}

        {/* File Viewer */}
        {selectedFile && (
          <FileViewer
            file={selectedFile}
            projectId={projectId}
            onClose={() => setSelectedFile(null)}
          />
        )}
      </Box>
  );
};

export default FileSetsDashboard;
