/**
 * BCIngestReviewDialog.tsx
 * -------------------------
 * Full-screen MUI Dialog: Review & Confirm BuildingConnected zip contents.
 *
 * Features
 * --------
 * • MUI Table showing every extracted file with detected type, confidence,
 *   suggested folder, and thumbnail preview.
 * • Per-row reclassify dropdown (Drawing Sheet / Specification Section /
 *   Schedule / Bid Form / Addendum / Other).
 * • Per-row "Review with Local AI" button – reuses aiReviewBus.ts exactly
 *   as the DrawingViewer "Review This Drawing" purple button does.
 * • Bulk actions: "Confirm All High-Confidence", "Select All", "Deselect All".
 * • "Confirm Import" calls POST /api/projects/:id/bc-ingest/confirm.
 * • Success toast with quick-links to DrawingViewer, Document Hub, Estimating,
 *   and RFP module.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  IconButton,
  LinearProgress,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import {
  AutoAwesome as AIIcon,
  CheckCircle as CheckCircleIcon,
  Close as CloseIcon,
  Description as DocIcon,
  Folder as FolderIcon,
  Image as ImageIcon,
  PictureAsPdf as PdfIcon,
  Warning as WarningIcon,
} from '@mui/icons-material';

import type { StagedFile } from './BCIngestButton';
import { aiReviewBus } from '../events/aiReviewBus';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DetectedType =
  | 'Drawing'
  | 'SpecSection'
  | 'Schedule'
  | 'BidForm'
  | 'Addendum'
  | 'Other';

interface RowState extends StagedFile {
  userType: DetectedType;
  userFolder: string;
  included: boolean;
}

export interface IngestResult {
  imported_drawings: Array<{ id: number; sheet_number: string; title: string; viewer_url: string }>;
  imported_documents: Array<{ id: number; filename: string; category: string }>;
  skipped: string[];
  errors: string[];
}

interface BCIngestReviewDialogProps {
  open: boolean;
  projectId: number;
  sessionId: string;
  files: StagedFile[];
  onClose: () => void;
  onSuccess: (result: IngestResult) => void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const TYPE_OPTIONS: { value: DetectedType; label: string }[] = [
  { value: 'Drawing', label: 'Drawing Sheet' },
  { value: 'SpecSection', label: 'Specification Section' },
  { value: 'Schedule', label: 'Schedule' },
  { value: 'BidForm', label: 'Bid Form' },
  { value: 'Addendum', label: 'Addendum' },
  { value: 'Other', label: 'Other' },
];

const TYPE_FOLDER_MAP: Record<DetectedType, string> = {
  Drawing: 'Drawings/General',
  SpecSection: 'Specs',
  Schedule: 'Schedules',
  BidForm: 'BidDocuments',
  Addendum: 'Addenda',
  Other: 'Other',
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function confidenceChip(level: 'High' | 'Medium' | 'Low') {
  const map = {
    High: { color: 'success' as const, icon: <CheckCircleIcon sx={{ fontSize: 14 }} /> },
    Medium: { color: 'warning' as const, icon: <WarningIcon sx={{ fontSize: 14 }} /> },
    Low: { color: 'error' as const, icon: <WarningIcon sx={{ fontSize: 14 }} /> },
  };
  const { color, icon } = map[level] ?? map.Low;
  return (
    <Chip
      label={level}
      color={color}
      size="small"
      icon={icon}
      sx={{ fontWeight: 600, fontSize: '0.7rem' }}
    />
  );
}

function typeChip(type: DetectedType) {
  const colors: Record<DetectedType, string> = {
    Drawing: '#1565c0',
    SpecSection: '#6a1b9a',
    Schedule: '#2e7d32',
    BidForm: '#e65100',
    Addendum: '#795548',
    Other: '#757575',
  };
  return (
    <Chip
      label={type === 'SpecSection' ? 'Spec Section' : type}
      size="small"
      sx={{
        bgcolor: colors[type] + '18',
        color: colors[type],
        fontWeight: 600,
        fontSize: '0.7rem',
        border: `1px solid ${colors[type]}40`,
      }}
    />
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

const BCIngestReviewDialog: React.FC<BCIngestReviewDialogProps> = ({
  open,
  projectId,
  sessionId,
  files,
  onClose,
  onSuccess,
}) => {
  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down('md'));

  const [rows, setRows] = useState<RowState[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [aiReviewingId, setAiReviewingId] = useState<string | null>(null);

  // Initialise rows from prop
  useEffect(() => {
    if (!open) return;
    setRows(
      files.map((f) => ({
        ...f,
        userType: f.detected_type as DetectedType,
        userFolder: f.suggested_folder || TYPE_FOLDER_MAP[f.detected_type as DetectedType] || 'Other',
        included: true,
      }))
    );
    setConfirmError(null);
  }, [open, files]);

  const allIncluded = rows.length > 0 && rows.every((r) => r.included);
  const someIncluded = rows.some((r) => r.included);

  const includedCount = useMemo(() => rows.filter((r) => r.included).length, [rows]);

  // ── Row mutators ──────────────────────────────────────────────────────────

  const setIncluded = useCallback((temp_id: string, val: boolean) =>
    setRows((prev) => prev.map((r) => r.temp_id === temp_id ? { ...r, included: val } : r)),
  []);

  const setUserType = useCallback((temp_id: string, val: DetectedType) =>
    setRows((prev) =>
      prev.map((r) =>
        r.temp_id === temp_id
          ? { ...r, userType: val, userFolder: TYPE_FOLDER_MAP[val] || r.userFolder }
          : r
      )
    ),
  []);

  const toggleAll = () =>
    setRows((prev) => prev.map((r) => ({ ...r, included: !allIncluded })));

  const confirmHighConfidence = () =>
    setRows((prev) =>
      prev.map((r) => ({ ...r, included: r.confidence === 'High' }))
    );

  // ── AI Review ────────────────────────────────────────────────────────────
  // Reuses aiReviewBus exactly as DrawingViewer does.

  const handleAIReview = (row: RowState) => {
    if (!row.thumbnail_b64) {
      // No thumbnail – send text description instead
      aiReviewBus.emit({
        dataUrl: '', // ChatBot handles empty dataUrl gracefully
        drawingLabel: row.filename,
        userMessage:
          `Please review this file from a BuildingConnected bid package:\n` +
          `File: ${row.filename}\n` +
          `Classified as: ${row.userType} (${row.confidence} confidence)\n` +
          `Folder: ${row.userFolder}\n\n` +
          `${row.text_snippet ? 'Text snippet:\n' + row.text_snippet : ''}`,
      });
      return;
    }

    setAiReviewingId(row.temp_id);
    aiReviewBus.emit({
      dataUrl: `data:image/png;base64,${row.thumbnail_b64}`,
      drawingLabel: row.filename,
      userMessage:
        `Review this file from a BuildingConnected bid package.\n` +
        `Filename: ${row.filename}\n` +
        `Detected type: ${row.userType} (${row.confidence} confidence)\n` +
        `Suggested folder: ${row.userFolder}\n\n` +
        `Does the classification look correct? ` +
        `If it is a drawing, identify the discipline, sheet number, and scale. ` +
        `If it is a spec section, identify the CSI division and confirm it relates to ` +
        `Div 06 (Wood/Plastics), Div 08 (Openings), or Div 10 (Specialties) for our scope.`,
    });
    setTimeout(() => setAiReviewingId(null), 1200);
  };

  // ── Confirm & Import ─────────────────────────────────────────────────────

  const handleConfirm = async () => {
    setConfirming(true);
    setConfirmError(null);
    try {
      const token = localStorage.getItem('token') || '';
      const payload = {
        session_id: sessionId,
        files: rows.map((r) => ({
          temp_id: r.temp_id,
          detected_type: r.userType,
          suggested_folder: r.userFolder,
          confirmed: r.included,
        })),
      };

      const res = await fetch(`/api/projects/${projectId}/bc-ingest/confirm`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        setConfirmError(data.error || 'Import failed');
        return;
      }

      onSuccess(data as IngestResult);
    } catch (err: any) {
      setConfirmError(err?.message || 'Network error during import');
    } finally {
      setConfirming(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <Dialog
      open={open}
      onClose={confirming ? undefined : onClose}
      fullScreen={fullScreen}
      maxWidth="xl"
      fullWidth
      PaperProps={{ sx: { borderRadius: fullScreen ? 0 : 3, maxHeight: '95vh' } }}
    >
      <DialogTitle
        sx={{
          bgcolor: 'text.primary',
          color: '#fff',
          py: 2,
          px: 3,
          display: 'flex',
          alignItems: 'center',
          gap: 1.5,
        }}
      >
        <CloudUploadIcon sx={{ color: 'primary.main' }} />
        <Box flex={1}>
          <Typography variant="h6" fontWeight={700} lineHeight={1.2}>
            Review &amp; Confirm — BuildingConnected Import
          </Typography>
          <Typography variant="caption" sx={{ opacity: 0.75 }}>
            {files.length} file{files.length !== 1 ? 's' : ''} extracted · verify classification before import
          </Typography>
        </Box>
        {!confirming && (
          <IconButton onClick={onClose} sx={{ color: '#fff' }} size="small">
            <CloseIcon />
          </IconButton>
        )}
      </DialogTitle>

      {confirming && <LinearProgress sx={{ bgcolor: 'rgba(25,25,112,0.1)' }} color="warning" />}

      <DialogContent sx={{ p: 0 }}>
        {/* Bulk action bar */}
        <Box
          sx={{
            px: 2,
            py: 1.5,
            bgcolor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 1,
            alignItems: 'center',
          }}
        >
          <Typography variant="body2" color="text.secondary" sx={{ mr: 0.5 }}>
            Bulk actions:
          </Typography>
          <Button
            size="small"
            variant="outlined"
            onClick={confirmHighConfidence}
            sx={{ textTransform: 'none', borderColor: '#22c55e', color: '#166534' }}
          >
            ✓ Select High-Confidence Only
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={toggleAll}
            sx={{ textTransform: 'none' }}
          >
            {allIncluded ? 'Deselect All' : 'Select All'}
          </Button>
          <Box flex={1} />
          <Typography variant="body2" color="text.secondary">
            <strong>{includedCount}</strong> of <strong>{rows.length}</strong> selected for import
          </Typography>
        </Box>

        {/* Table */}
        <TableContainer sx={{ maxHeight: 'calc(95vh - 280px)', overflow: 'auto' }}>
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox" sx={{ bgcolor: '#f1f5f9', width: 48 }}>
                  <Checkbox
                    indeterminate={someIncluded && !allIncluded}
                    checked={allIncluded}
                    onChange={toggleAll}
                    size="small"
                  />
                </TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, minWidth: 180 }}>File Name</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, width: 90 }}>Preview</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, width: 80 }}>Auto-Type</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, width: 80 }}>Confidence</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, minWidth: 180 }}>Reclassify</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, minWidth: 160 }}>
                  <Box display="flex" alignItems="center" gap={0.5}>
                    <FolderIcon sx={{ fontSize: 14, opacity: 0.6 }} />
                    Folder
                  </Box>
                </TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, width: 60 }}>Size</TableCell>
                <TableCell sx={{ bgcolor: '#f1f5f9', fontWeight: 700, width: 80, textAlign: 'center' }}>
                  AI Review
                </TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {rows.map((row) => (
                <TableRow
                  key={row.temp_id}
                  sx={{
                    opacity: row.included ? 1 : 0.45,
                    bgcolor: row.included ? 'inherit' : '#f8fafc',
                    '&:hover': { bgcolor: '#fff8f0' },
                    transition: 'opacity 0.15s',
                  }}
                >
                  {/* Checkbox */}
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={row.included}
                      onChange={(e) => setIncluded(row.temp_id, e.target.checked)}
                      size="small"
                      sx={{ '&.Mui-checked': { color: 'primary.main' } }}
                    />
                  </TableCell>

                  {/* Filename */}
                  <TableCell>
                    <Box display="flex" alignItems="center" gap={0.8}>
                      <PdfIcon sx={{ fontSize: 16, color: '#e53935', flexShrink: 0 }} />
                      <Typography variant="body2" fontWeight={500} sx={{ wordBreak: 'break-word' }}>
                        {row.filename}
                      </Typography>
                    </Box>
                  </TableCell>

                  {/* Thumbnail */}
                  <TableCell>
                    {row.thumbnail_b64 ? (
                      <Tooltip
                        title={
                          <img
                            src={`data:image/png;base64,${row.thumbnail_b64}`}
                            alt={row.filename}
                            style={{ maxWidth: 320, maxHeight: 240, display: 'block' }}
                          />
                        }
                        placement="right"
                      >
                        <img
                          src={`data:image/png;base64,${row.thumbnail_b64}`}
                          alt={row.filename}
                          style={{
                            width: 56,
                            height: 42,
                            objectFit: 'cover',
                            border: '1px solid #e2e8f0',
                            borderRadius: 4,
                            cursor: 'zoom-in',
                          }}
                        />
                      </Tooltip>
                    ) : (
                      <Box
                        sx={{
                          width: 56,
                          height: 42,
                          bgcolor: '#f1f5f9',
                          borderRadius: 1,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <DocIcon sx={{ fontSize: 18, color: '#94a3b8' }} />
                      </Box>
                    )}
                  </TableCell>

                  {/* Auto-detected type */}
                  <TableCell>{typeChip(row.detected_type as DetectedType)}</TableCell>

                  {/* Confidence */}
                  <TableCell>{confidenceChip(row.confidence as 'High' | 'Medium' | 'Low')}</TableCell>

                  {/* Reclassify */}
                  <TableCell>
                    <FormControl size="small" fullWidth>
                      <Select
                        value={row.userType}
                        onChange={(e) => setUserType(row.temp_id, e.target.value as DetectedType)}
                        sx={{ fontSize: '0.8rem' }}
                        disabled={!row.included}
                      >
                        {TYPE_OPTIONS.map((opt) => (
                          <MenuItem key={opt.value} value={opt.value} sx={{ fontSize: '0.8rem' }}>
                            {opt.label}
                          </MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                  </TableCell>

                  {/* Suggested folder */}
                  <TableCell>
                    <Typography variant="caption" sx={{ fontFamily: 'monospace', color: '#64748b' }}>
                      /{row.userFolder}
                    </Typography>
                  </TableCell>

                  {/* Size */}
                  <TableCell>
                    <Typography variant="caption" color="text.secondary">
                      {formatBytes(row.size_bytes)}
                    </Typography>
                  </TableCell>

                  {/* AI Review */}
                  <TableCell align="center">
                    <Tooltip title="Review with Local AI (Llama 4 Scout)">
                      <span>
                        <IconButton
                          size="small"
                          onClick={() => handleAIReview(row)}
                          disabled={aiReviewingId === row.temp_id}
                          sx={{
                            color: '#7c3aed',
                            '&:hover': { bgcolor: '#7c3aed18' },
                          }}
                        >
                          {aiReviewingId === row.temp_id ? (
                            <CircularProgress size={16} sx={{ color: '#7c3aed' }} />
                          ) : (
                            <AIIcon fontSize="small" />
                          )}
                        </IconButton>
                      </span>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>

        {confirmError && (
          <Alert severity="error" sx={{ m: 2 }}>
            {confirmError}
          </Alert>
        )}
      </DialogContent>

      <Divider />
      <DialogActions sx={{ px: 3, py: 2, gap: 1, flexWrap: 'wrap' }}>
        <Button
          onClick={onClose}
          disabled={confirming}
          variant="outlined"
          sx={{ textTransform: 'none' }}
        >
          Cancel
        </Button>
        <Box flex={1} />
        <Button
          variant="contained"
          disabled={confirming || includedCount === 0}
          onClick={handleConfirm}
          startIcon={confirming ? <CircularProgress size={16} sx={{ color: 'inherit' }} /> : <CheckCircleIcon />}
          sx={{
            bgcolor: 'primary.main',
            '&:hover': { bgcolor: 'primary.dark' },
            textTransform: 'none',
            fontWeight: 600,
            minWidth: 180,
            minHeight: 44,
          }}
        >
          {confirming
            ? 'Importing…'
            : `Confirm & Import ${includedCount} File${includedCount !== 1 ? 's' : ''}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

// Icon needed by title
function CloudUploadIcon(props: any) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor" {...props}>
      <path d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z" />
    </svg>
  );
}

export default BCIngestReviewDialog;
