/**
 * BCIngestButton.tsx
 * ------------------
 * "Ingest BuildingConnected .zip" button with drag-and-drop support.
 * Mobile-first, large touch target, matches existing MUI patterns.
 *
 * Props:
 *   projectId  – the CRM project/lead id
 *   onComplete – called when the Review & Confirm dialog produces a result
 */

import React, { useRef, useState } from 'react';
import { Box, Button, Typography, LinearProgress } from '@mui/material';
import { CloudUpload as CloudUploadIcon } from '@mui/icons-material';

interface BCIngestButtonProps {
  projectId: number;
  /** Called after the user drops / selects a file so the parent can open the review dialog */
  onFileStagingComplete: (sessionId: string, files: StagedFile[]) => void;
  onError?: (msg: string) => void;
}

export interface StagedFile {
  temp_id: string;
  filename: string;
  detected_type: string;
  confidence: 'High' | 'Medium' | 'Low';
  suggested_folder: string;
  thumbnail_b64: string | null;
  text_snippet: string;
  size_bytes: number;
}

const BCIngestButton: React.FC<BCIngestButtonProps> = ({
  projectId,
  onFileStagingComplete,
  onError,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);

  const uploadZip = async (file: File) => {
    if (!file.name.toLowerCase().endsWith('.zip')) {
      onError?.('Please select a .zip file from BuildingConnected.');
      return;
    }

    setUploading(true);
    try {
      const token = localStorage.getItem('token') || '';
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`/api/projects/${projectId}/bc-ingest/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      });
      const data = await res.json();

      if (!res.ok || !data.success) {
        onError?.(data.error || 'Upload failed');
        return;
      }

      onFileStagingComplete(data.session_id, data.files);
    } catch (err: any) {
      onError?.(err?.message || 'Upload error');
    } finally {
      setUploading(false);
      // Reset input so the same file can be re-selected if needed
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadZip(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadZip(file);
  };

  return (
    <Box
      onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={handleDrop}
      sx={{
        border: `2px dashed ${isDragOver ? '#191970' : '#CBD5E1'}`,
        borderRadius: 2,
        p: { xs: 2, sm: 2.5 },
        textAlign: 'center',
        bgcolor: isDragOver ? 'rgba(255,140,0,0.06)' : 'rgba(255,140,0,0.02)',
        transition: 'border-color 0.2s, background-color 0.2s',
        cursor: 'pointer',
      }}
      onClick={() => !uploading && fileInputRef.current?.click()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".zip"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      <Box display="flex" flexDirection={{ xs: 'column', sm: 'row' }}
           alignItems="center" justifyContent="center" gap={1.5}>
        <Button
          variant="contained"
          startIcon={<CloudUploadIcon />}
          size="large"
          disabled={uploading}
          sx={{
            bgcolor: 'primary.main',
            '&:hover': { bgcolor: 'primary.dark' },
            '&.Mui-disabled': { bgcolor: 'rgba(255,140,0,0.4)', color: '#fff' },
            minHeight: 48,
            px: 3,
            fontWeight: 600,
            textTransform: 'none',
            fontSize: '0.95rem',
            pointerEvents: 'none',
          }}
          tabIndex={-1}
        >
          {uploading ? 'Processing…' : 'Ingest BuildingConnected .zip'}
        </Button>
        {!uploading && (
          <Typography variant="caption" color="text.secondary" sx={{ display: { xs: 'block', sm: 'inline' } }}>
            or drag &amp; drop here
          </Typography>
        )}
      </Box>

      {/* Non-blocking slim progress bar — page stays fully usable */}
      {uploading && (
        <Box sx={{ mt: 1 }}>
          <LinearProgress sx={{ borderRadius: 1, height: 4, bgcolor: 'rgba(255,140,0,0.15)', '& .MuiLinearProgress-bar': { bgcolor: 'primary.main' } }} />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block', textAlign: 'center' }}>
            Extracting &amp; classifying in background — keep working!
          </Typography>
        </Box>
      )}
    </Box>
  );
};

export default BCIngestButton;
