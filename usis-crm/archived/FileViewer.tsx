// File Viewer Component - Display construction documents with revision support
// Handles PDFs, images, and other document types with professional viewer

import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Box,
  Typography,
  IconButton,
  Toolbar,
  Chip,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  CircularProgress,
  Alert,
  Paper,
  Divider
} from '@mui/material';
import {
  Close as CloseIcon,
  Download as DownloadIcon,
  ZoomIn as ZoomInIcon,
  ZoomOut as ZoomOutIcon,
  Fullscreen as FullscreenIcon,
  Print as PrintIcon,
  History as HistoryIcon,
  ArrowBack as ArrowBackIcon,
  ArrowForward as ArrowForwardIcon
} from '@mui/icons-material';
import { format, parseISO } from 'date-fns';

import { ProjectFile, FileRevision, useFileSetsStore } from '../store/fileSetsStore';

interface FileViewerProps {
  file: ProjectFile;
  projectId: string;
  onClose: () => void;
  initialRevision?: number;
}

const FileViewer: React.FC<FileViewerProps> = ({
  file,
  projectId,
  onClose,
  initialRevision
}) => {
  const { selectedRevision, setSelectedRevision, getFileUrl } = useFileSetsStore();
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [fullscreen, setFullscreen] = useState(false);

  const currentRevision = selectedRevision || initialRevision || file.current_revision;
  const revisions = file.revisions || [];
  const currentRevisionData = revisions.find(r => r.revision_number === currentRevision);
  
  // Get file URL for current revision
  const getRevisionUrl = (revisionNumber: number) => {
    const revision = revisions.find(r => r.revision_number === revisionNumber);
    if (revision) {
      return getFileUrl(projectId, file.file_id, revision.filename);
    }
    return getFileUrl(projectId, file.file_id, file.current_filename);
  };

  const currentFileUrl = getRevisionUrl(currentRevision);

  // Reset state when file changes
  useEffect(() => {
    setLoading(true);
    setError(null);
    setZoom(100);
    setSelectedRevision(initialRevision || file.current_revision);
  }, [file.file_id, initialRevision]);

  // Handle revision change
  const handleRevisionChange = (revisionNumber: number) => {
    setSelectedRevision(revisionNumber);
    setLoading(true);
    setError(null);
  };

  // Navigate between revisions
  const navigateRevision = (direction: 'prev' | 'next') => {
    const currentIndex = revisions.findIndex(r => r.revision_number === currentRevision);
    if (direction === 'prev' && currentIndex > 0) {
      handleRevisionChange(revisions[currentIndex - 1].revision_number);
    } else if (direction === 'next' && currentIndex < revisions.length - 1) {
      handleRevisionChange(revisions[currentIndex + 1].revision_number);
    }
  };

  // Handle zoom
  const handleZoom = (newZoom: number) => {
    setZoom(Math.max(25, Math.min(500, newZoom)));
  };

  // Render viewer content based on file type
  const renderViewer = () => {
    const extension = file.extension.toLowerCase();

    if (loading) {
      return (
        <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 400 }}>
          <CircularProgress />
        </Box>
      );
    }

    if (error) {
      return (
        <Alert severity="error" sx={{ m: 2 }}>
          {error}
        </Alert>
      );
    }

    // PDF Viewer
    if (extension === 'pdf') {
      return (
        <Box sx={{ height: '70vh', width: '100%' }}>
          <iframe
            src={`${currentFileUrl}#zoom=${zoom}`}
            style={{
              width: '100%',
              height: '100%',
              border: 'none'
            }}
            title={file.name}
            onLoad={() => setLoading(false)}
            onError={() => {
              setError('Failed to load PDF');
              setLoading(false);
            }}
          />
        </Box>
      );
    }

    // Image Viewer
    if (['png', 'jpg', 'jpeg', 'tiff', 'gif'].includes(extension)) {
      return (
        <Box sx={{ 
          display: 'flex', 
          justifyContent: 'center', 
          alignItems: 'center',
          height: '70vh',
          overflow: 'auto',
          p: 2
        }}>
          <img
            src={currentFileUrl}
            alt={file.name}
            style={{
              maxWidth: `${zoom}%`,
              maxHeight: `${zoom}%`,
              objectFit: 'contain'
            }}
            onLoad={() => setLoading(false)}
            onError={() => {
              setError('Failed to load image');
              setLoading(false);
            }}
          />
        </Box>
      );
    }

    // Document preview (Word, Excel, etc.)
    if (['docx', 'doc', 'xlsx', 'xls'].includes(extension)) {
      return (
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <Typography variant="h6" gutterBottom>
            Document Preview Not Available
          </Typography>
          <Typography color="text.secondary" paragraph>
            {extension.toUpperCase()} files cannot be previewed in the browser.
          </Typography>
          <Button
            variant="contained"
            startIcon={<DownloadIcon />}
            href={currentFileUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Download to View
          </Button>
        </Box>
      );
    }

    // Default fallback
    return (
      <Box sx={{ p: 3, textAlign: 'center' }}>
        <Typography variant="h6" gutterBottom>
          File Preview Not Available
        </Typography>
        <Typography color="text.secondary" paragraph>
          This file type cannot be previewed in the browser.
        </Typography>
        <Button
          variant="contained"
          startIcon={<DownloadIcon />}
          href={currentFileUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Download File
        </Button>
      </Box>
    );
  };

  return (
    <Dialog
      open={true}
      onClose={onClose}
      maxWidth={false}
      fullWidth
      fullScreen={fullscreen}
      PaperProps={{
        sx: {
          width: fullscreen ? '100%' : '90vw',
          height: fullscreen ? '100%' : '90vh',
          maxWidth: 'none',
          maxHeight: 'none'
        }
      }}
    >
      <DialogTitle sx={{ p: 0 }}>
        <Toolbar>
          <Box sx={{ flex: 1 }}>
            <Typography variant="h6" component="div">
              {file.name}
            </Typography>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}>
              <Chip
                size="small"
                label={file.discipline}
                color="primary"
                variant="outlined"
              />
              <Chip
                size="small"
                label={file.type}
                color="secondary"
                variant="outlined"
              />
              {file.drawing_date && (
                <Chip
                  size="small"
                  label={format(parseISO(file.drawing_date), 'MM/dd/yyyy')}
                  variant="outlined"
                />
              )}
            </Box>
          </Box>

          {/* Revision Selector */}
          {revisions.length > 1 && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mx: 2 }}>
              <IconButton
                size="small"
                onClick={() => navigateRevision('prev')}
                disabled={revisions.findIndex(r => r.revision_number === currentRevision) === 0}
              >
                <ArrowBackIcon />
              </IconButton>
              
              <FormControl size="small" sx={{ minWidth: 120 }}>
                <InputLabel>Revision</InputLabel>
                <Select
                  value={currentRevision}
                  onChange={(e) => handleRevisionChange(e.target.value as number)}
                  label="Revision"
                >
                  {revisions
                    .sort((a, b) => b.revision_number - a.revision_number)
                    .map((revision) => (
                      <MenuItem key={revision.revision_id} value={revision.revision_number}>
                        Rev {revision.revision_number} - {format(parseISO(revision.timestamp), 'MM/dd/yyyy')}
                      </MenuItem>
                    ))}
                </Select>
              </FormControl>
              
              <IconButton
                size="small"
                onClick={() => navigateRevision('next')}
                disabled={revisions.findIndex(r => r.revision_number === currentRevision) === revisions.length - 1}
              >
                <ArrowForwardIcon />
              </IconButton>
            </Box>
          )}

          {/* Zoom Controls */}
          {['pdf', 'png', 'jpg', 'jpeg', 'tiff'].includes(file.extension.toLowerCase()) && (
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mx: 2 }}>
              <IconButton size="small" onClick={() => handleZoom(zoom - 25)}>
                <ZoomOutIcon />
              </IconButton>
              <Typography variant="body2" sx={{ minWidth: 60, textAlign: 'center' }}>
                {zoom}%
              </Typography>
              <IconButton size="small" onClick={() => handleZoom(zoom + 25)}>
                <ZoomInIcon />
              </IconButton>
            </Box>
          )}

          {/* Action Buttons */}
          <Box sx={{ display: 'flex', gap: 1 }}>
            <IconButton
              size="small"
              onClick={() => setFullscreen(!fullscreen)}
              title={fullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
            >
              <FullscreenIcon />
            </IconButton>
            
            <IconButton
              size="small"
              component="a"
              href={currentFileUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Download"
            >
              <DownloadIcon />
            </IconButton>
            
            <IconButton size="small" onClick={onClose} title="Close">
              <CloseIcon />
            </IconButton>
          </Box>
        </Toolbar>
        <Divider />
      </DialogTitle>

      <DialogContent sx={{ p: 0, overflow: 'hidden' }}>
        {renderViewer()}
      </DialogContent>

      {/* Revision Info Footer */}
      {currentRevisionData && (
        <Paper sx={{ p: 2, m: 1, bgcolor: 'grey.50' }}>
          <Box sx={{ display: 'flex', justifyContent: 'between', alignItems: 'center' }}>
            <Box>
              <Typography variant="body2" fontWeight={500}>
                Revision {currentRevisionData.revision_number}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Uploaded by {currentRevisionData.uploaded_by_name} on{' '}
                {format(parseISO(currentRevisionData.timestamp), 'MMM dd, yyyy HH:mm')}
              </Typography>
            </Box>
            {currentRevisionData.notes && (
              <Box sx={{ maxWidth: 300 }}>
                <Typography variant="caption" color="text.secondary">
                  Notes: {currentRevisionData.notes}
                </Typography>
              </Box>
            )}
            <Typography variant="caption" color="text.secondary">
              {(currentRevisionData.file_size / 1024 / 1024).toFixed(2)} MB
            </Typography>
          </Box>
        </Paper>
      )}
    </Dialog>
  );
};

export default FileViewer;
