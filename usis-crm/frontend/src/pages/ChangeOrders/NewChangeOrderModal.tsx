import React, { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { changeOrdersApi } from '../../services/api';
import type { ChangeOrder } from '../../types/changeOrder';

interface NewChangeOrderModalProps {
  open: boolean;
  projectId?: number;
  leadBidId?: number | null;
  defaultAnnotationId?: number | null;
  defaultTitle?: string;
  defaultOriginalAmount?: number;
  defaultRevisedAmount?: number;
  defaultReason?: Record<string, any>;
  onClose: () => void;
  onCreated: (changeOrder: ChangeOrder) => void;
}

const NewChangeOrderModal: React.FC<NewChangeOrderModalProps> = ({
  open,
  projectId,
  leadBidId,
  defaultAnnotationId = null,
  defaultTitle = '',
  defaultOriginalAmount = 0,
  defaultRevisedAmount = 0,
  defaultReason,
  onClose,
  onCreated,
}) => {
  const [title, setTitle] = useState(defaultTitle);
  const [annotationId, setAnnotationId] = useState<number | ''>(defaultAnnotationId || '');
  const [originalAmount, setOriginalAmount] = useState(String(defaultOriginalAmount));
  const [revisedAmount, setRevisedAmount] = useState(String(defaultRevisedAmount));
  const [reasonText, setReasonText] = useState(defaultReason ? JSON.stringify(defaultReason, null, 2) : '');
  const [scopeOfWork, setScopeOfWork] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isAiMode = useMemo(() => Boolean(annotationId), [annotationId]);

  const resetOnOpen = () => {
    setTitle(defaultTitle);
    setAnnotationId(defaultAnnotationId || '');
    setOriginalAmount(String(defaultOriginalAmount));
    setRevisedAmount(String(defaultRevisedAmount));
    setReasonText(defaultReason ? JSON.stringify(defaultReason, null, 2) : '');
    setScopeOfWork('');
    setNotes('');
    setError(null);
  };

  React.useEffect(() => {
    if (open) resetOnOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleSubmit = async () => {
    setLoading(true);
    setError(null);
    try {
      const parsedReason = reasonText.trim()
        ? (() => {
            try {
              return JSON.parse(reasonText);
            } catch {
              return { summary: reasonText.trim() };
            }
          })()
        : {};

      if (annotationId) {
        // Reuses exact AI review flow from LeadBid and DrawingViewer.
        const response = await changeOrdersApi.createFromAiReview({
          annotation_id: Number(annotationId),
          title: title.trim() || undefined,
          project_id: projectId,
          lead_bid_id: leadBidId ?? undefined,
          revised_amount: Number(revisedAmount || 0),
          original_amount: Number(originalAmount || 0),
          reason: parsedReason,
          line_item_changes: Array.isArray(parsedReason?.line_item_changes) ? parsedReason.line_item_changes : undefined,
        });
        const payload = (response as any)?.data ?? response;
        onCreated(payload?.data || payload);
      } else {
        const response = await changeOrdersApi.createByProject(projectId!, {
          title: title.trim() || undefined,
          description: title.trim() || undefined,
          original_amount: Number(originalAmount || 0),
          revised_amount: Number(revisedAmount || 0),
          reason: parsedReason,
          scope_of_work: scopeOfWork.trim() || undefined,
          notes: notes.trim() || undefined,
          lead_bid_id: leadBidId ?? undefined,
          line_item_changes: Array.isArray(parsedReason?.line_item_changes) ? parsedReason.line_item_changes : [],
        });
        const payload = (response as any)?.data ?? response;
        onCreated(payload?.data || payload);
      }
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Failed to create change order');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{isAiMode ? 'Generate Change Order from AI Review' : 'New Change Order'}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">
            {isAiMode
              ? 'Reuses the exact AI review flow from LeadBid and DrawingViewer.'
              : 'Create a manual change order or start from a saved AI review.'}
          </Alert>
          {error ? <Alert severity="error">{error}</Alert> : null}

          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth />

          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField
                label="Annotation ID"
                value={annotationId}
                onChange={(e) => setAnnotationId(e.target.value ? Number(e.target.value) : '')}
                fullWidth
                type="number"
                helperText="Optional. When filled, the AI review route is used."
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Original Amount" value={originalAmount} onChange={(e) => setOriginalAmount(e.target.value)} fullWidth type="number" />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Revised Amount" value={revisedAmount} onChange={(e) => setRevisedAmount(e.target.value)} fullWidth type="number" />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Project ID" value={projectId || ''} fullWidth InputProps={{ readOnly: true }} />
            </Grid>
          </Grid>

          {!isAiMode ? (
            <>
              <TextField label="Scope of Work" value={scopeOfWork} onChange={(e) => setScopeOfWork(e.target.value)} fullWidth multiline minRows={3} />
              <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} fullWidth multiline minRows={3} />
            </>
          ) : null}

          <TextField
            label="Reason / AI Summary JSON"
            value={reasonText}
            onChange={(e) => setReasonText(e.target.value)}
            fullWidth
            multiline
            minRows={6}
            placeholder='{"severity":"major","summary":"Scope gap at rooftop HVAC","line_item_changes":[...]}'
          />

          <Typography variant="caption" color="text.secondary">
            {isAiMode ? 'AI-generated suggestions will be captured in the reason and line item change JSON.' : 'Manual mode supports a structured reason payload too.'}
          </Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>Cancel</Button>
        <Button variant="contained" onClick={() => void handleSubmit()} disabled={loading || (!projectId && !annotationId)}>
          {loading ? 'Saving…' : isAiMode ? 'Generate Change Order' : 'Create Change Order'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewChangeOrderModal;
