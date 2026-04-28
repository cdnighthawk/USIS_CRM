// Revision History Dialog - Display complete revision history for files
// Allows viewing, comparing, and managing file revisions

import React, { useState } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  IconButton,
  Typography,
  Box,
  Chip,
  Checkbox,
  Tooltip,
  Alert,
  Divider
} from '@mui/material';
import {
  Close as CloseIcon,
  Visibility as ViewIcon,
  Download as DownloadIcon,
  Compare as CompareIcon,
  Upload as UploadIcon,
  Delete as DeleteIcon
} from '@mui/icons-material';
import { format, parseISO } from 'date-fns';

import { ProjectFile, FileRevision, useFileSetsStore } from '../store/fileSetsStore';

interface RevisionHistoryDialogProps {
  open: boolean;
  onClose: () => void;
  file: ProjectFile;
  projectId: string;
}

const RevisionHistoryDialog: React.FC<RevisionHistoryDialogProps> = ({
  open,
  onClose,
  file,
  projectId
}) => {
  const { 
    setSelectedRevision, 
    setSelectedFile,
    getFileUrl 
  } = useFileSetsStore();

  const [selectedRevisions, setSelectedRevisions] = useState<number[]>([]);
  const [showUploadDialog, setShowUploadDialog] = useState(false);

  const revisions = file.revisions || [];
  const sortedRevisions = [...revisions].sort((a, b) => b.revision_number - a.revision_number);

  // Handle revision selection for comparison
  const handleRevisionSelect = (revisionNumber: number) => {
    setSelectedRevisions(prev => {
      if (prev.includes(revisionNumber)) {
        return prev.filter(r => r !== revisionNumber);
      } else if (prev.length < 2) {
        return [...prev, revisionNumber];
      } else {
        // Replace the first selected revision
        return [prev[1], revisionNumber];
      }
    });
  };

  // Handle view revision
  const handleViewRevision = (revisionNumber: number) => {
    setSelectedRevision(revisionNumber);
    // Close this dialog and let the parent handle opening the file viewer
    onClose();
  };

  // Handle compare revisions
  const handleCompareRevisions = () => {
    if (selectedRevisions.length === 2) {
      // Implement comparison logic here
      console.log('Compare revisions:', selectedRevisions);
      // For now, just view the newer revision
      const newerRevision = Math.max(...selectedRevisions);
      handleViewRevision(newerRevision);
    }
  };

  // Get file size in human readable format
  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <>
      <Dialog open={open} onClose={onClose} maxWidth="lg" fullWidth>
        <DialogTitle>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'between' }}>
            <Box>
              <Typography variant="h6">
                Revision History: {file.name}
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
                <Chip size="small" label={file.discipline} color="primary" variant="outlined" />
                <Chip size="small" label={file.type} color="secondary" variant="outlined" />
                <Chip size="small" label={`${revisions.length} Revisions`} variant="outlined" />
              </Box>
            </Box>
            <Box sx={{ display: 'flex', gap: 1 }}>
              <Button
                variant="outlined"
                startIcon={<UploadIcon />}
                onClick={() => setShowUploadDialog(true)}
              >
                Upload New Revision
              </Button>
              <IconButton onClick={onClose}>
                <CloseIcon />
              </IconButton>
            </Box>
          </Box>
        </DialogTitle>

        <DialogContent>
          {/* Compare Actions */}
          {selectedRevisions.length > 0 && (
            <Alert 
              severity="info" 
              sx={{ mb: 2 }}
              action={
                <Box sx={{ display: 'flex', gap: 1 }}>
                  {selectedRevisions.length === 2 && (
                    <Button
                      size="small"
                      startIcon={<CompareIcon />}
                      onClick={handleCompareRevisions}
                    >
                      Compare
                    </Button>
                  )}
                  <Button
                    size="small"
                    onClick={() => setSelectedRevisions([])}
                  >
                    Clear
                  </Button>
                </Box>
              }
            >
              {selectedRevisions.length === 1 
                ? 'Select one more revision to compare' 
                : `${selectedRevisions.length} revisions selected for comparison`
              }
            </Alert>
          )}

          {/* Revisions Table */}
          <TableContainer component={Paper}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox">
                    <Typography variant="body2" color="text.secondary">
                      Compare
                    </Typography>
                  </TableCell>
                  <TableCell>Revision</TableCell>
                  <TableCell>Date & Time</TableCell>
                  <TableCell>Uploaded By</TableCell>
                  <TableCell>File Size</TableCell>
                  <TableCell>Notes</TableCell>
                  <TableCell>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {sortedRevisions.map((revision) => {
                  const isSelected = selectedRevisions.includes(revision.revision_number);
                  const isCurrent = revision.revision_number === file.current_revision;
                  
                  return (
                    <TableRow
                      key={revision.revision_id}
                      hover
                      sx={{ 
                        backgroundColor: isCurrent ? 'action.selected' : 'inherit',
                        '&:hover': {
                          backgroundColor: isCurrent ? 'action.selected' : 'action.hover'
                        }
                      }}
                    >
                      <TableCell padding="checkbox">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => handleRevisionSelect(revision.revision_number)}
                          disabled={selectedRevisions.length >= 2 && !isSelected}
                        />
                      </TableCell>
                      
                      <TableCell>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Chip
                            label={`Rev ${revision.revision_number}`}
                            size="small"
                            color={isCurrent ? 'primary' : 'default'}
                            variant={isCurrent ? 'filled' : 'outlined'}
                          />
                          {isCurrent && (
                            <Chip
                              label="Current"
                              size="small"
                              color="success"
                              variant="outlined"
                            />
                          )}
                        </Box>
                      </TableCell>
                      
                      <TableCell>
                        <Typography variant="body2">
                          {format(parseISO(revision.timestamp), 'MMM dd, yyyy')}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {format(parseISO(revision.timestamp), 'HH:mm:ss')}
                        </Typography>
                      </TableCell>
                      
                      <TableCell>
                        <Typography variant="body2">
                          {revision.uploaded_by_name || 'Unknown'}
                        </Typography>
                      </TableCell>
                      
                      <TableCell>
                        <Typography variant="body2">
                          {formatFileSize(revision.file_size)}
                        </Typography>
                      </TableCell>
                      
                      <TableCell>
                        <Typography 
                          variant="body2" 
                          sx={{ 
                            maxWidth: 200, 
                            overflow: 'hidden', 
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          {revision.notes || '-'}
                        </Typography>
                      </TableCell>
                      
                      <TableCell>
                        <Box sx={{ display: 'flex', gap: 0.5 }}>
                          <Tooltip title="View Revision">
                            <IconButton
                              size="small"
                              onClick={() => handleViewRevision(revision.revision_number)}
                            >
                              <ViewIcon />
                            </IconButton>
                          </Tooltip>
                          
                          <Tooltip title="Download">
                            <IconButton
                              size="small"
                              component="a"
                              href={getFileUrl(projectId, file.file_id, revision.filename)}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <DownloadIcon />
                            </IconButton>
                          </Tooltip>
                          
                          {!isCurrent && (
                            <Tooltip title="Delete Revision">
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => {
                                  if (window.confirm('Are you sure you want to delete this revision?')) {
                                    // Implement delete revision logic
                                    console.log('Delete revision:', revision.revision_number);
                                  }
                                }}
                              >
                                <DeleteIcon />
                              </IconButton>
                            </Tooltip>
                          )}
                        </Box>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>

          {/* File Information */}
          <Paper sx={{ p: 2, mt: 2, bgcolor: 'grey.50' }}>
            <Typography variant="subtitle2" gutterBottom>
              File Information
            </Typography>
            <Divider sx={{ my: 1 }} />
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 2 }}>
              <Box>
                <Typography variant="caption" color="text.secondary">
                  File ID
                </Typography>
                <Typography variant="body2">
                  {file.file_id}
                </Typography>
              </Box>
              
              {file.drawing_date && (
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Drawing Date
                  </Typography>
                  <Typography variant="body2">
                    {format(parseISO(file.drawing_date), 'MMM dd, yyyy')}
                  </Typography>
                </Box>
              )}
              
              {file.set_name && (
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Document Set
                  </Typography>
                  <Typography variant="body2">
                    {file.set_name}
                  </Typography>
                </Box>
              )}
              
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Created
                </Typography>
                <Typography variant="body2">
                  {format(parseISO(file.created_at), 'MMM dd, yyyy')}
                </Typography>
              </Box>
              
              <Box>
                <Typography variant="caption" color="text.secondary">
                  Last Updated
                </Typography>
                <Typography variant="body2">
                  {format(parseISO(file.updated_at), 'MMM dd, yyyy HH:mm')}
                </Typography>
              </Box>
            </Box>
            
            {file.description && (
              <Box sx={{ mt: 2 }}>
                <Typography variant="caption" color="text.secondary">
                  Description
                </Typography>
                <Typography variant="body2">
                  {file.description}
                </Typography>
              </Box>
            )}
          </Paper>
        </DialogContent>

        <DialogActions>
          <Button onClick={onClose}>Close</Button>
          {selectedRevisions.length === 2 && (
            <Button
              variant="contained"
              startIcon={<CompareIcon />}
              onClick={handleCompareRevisions}
            >
              Compare Selected
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Upload New Revision Dialog would go here */}
      {/* This would be similar to the upload dialog in FileSetsDashboard */}
    </>
  );
};

export default RevisionHistoryDialog;
