import React from 'react';
import {
  Alert,
  Card,
  CardContent,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Box,
  Stack,
  TextField,
  Typography,
  Chip,
} from '@mui/material';
import PhotoCameraRoundedIcon from '@mui/icons-material/PhotoCameraRounded';
import AutoAwesomeRoundedIcon from '@mui/icons-material/AutoAwesomeRounded';
import { qualityApi } from '../../services/api';
import type { PunchItemFormPayload } from '../../types/punchList';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';
import { filesToDataUrls, offlineSync } from '../../services/offlineSync';

interface NewPunchItemModalProps {
  open: boolean;
  projectId: number;
  onClose: () => void;
  onCreated?: () => void;
}

const NewPunchItemModal: React.FC<NewPunchItemModalProps> = ({ open, projectId, onClose, onCreated }) => {
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState<string | null>(null);
  const [description, setDescription] = React.useState('');
  const [photos, setPhotos] = React.useState<File[]>([]);
  const [analysis, setAnalysis] = React.useState<string>('');
  const [previewItems, setPreviewItems] = React.useState<PunchItemFormPayload[]>([]);
  const [offlineQueueing, setOfflineQueueing] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setError(null);
      setSuccess(null);
      setDescription('');
      setPhotos([]);
      setAnalysis('');
      setPreviewItems([]);
      setSaving(false);
      setOfflineQueueing(false);
    }
  }, [open]);

  const analyzeWithLocalAI = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      // Reuses aiReviewBus + photo flow from Punch List / DrawingViewer

      if (!navigator.onLine) {
        setOfflineQueueing(true);
        const encodedPhotos = await filesToDataUrls(photos);
        await offlineSync.queuePhotoReview({
          project_id: projectId,
          prompt: description || undefined,
          create_items: false,
          photos: encodedPhotos,
        });
        setAnalysis('Queued for Local AI review. Photos are saved locally and will sync when back online.');
        setPreviewItems([]);
        setSuccess(`Queued ${encodedPhotos.length} photo(s) for sync.`);
        return;
      }

      const formData = new FormData();
      formData.append('payload', JSON.stringify({ project_id: projectId, prompt: description || undefined, create_items: false }));
      photos.forEach((photo) => formData.append('photos', photo));

      const response = await qualityApi.createPunchItemsFromPhoto(formData);
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload;
      setAnalysis(JSON.stringify(data?.ai_review || data || {}, null, 2));
      setPreviewItems(Array.isArray(data?.generated_items) ? data.generated_items : []);
      setSuccess(`Generated ${Array.isArray(data?.generated_items) ? data.generated_items.length : 0} punch item preview(s).`);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to analyze photo.');
    } finally {
      setSaving(false);
      setOfflineQueueing(false);
    }
  };

  const createAllPreviewItems = async () => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      if (!navigator.onLine) {
        const encodedPhotos = await filesToDataUrls(photos);
        await offlineSync.queuePunchItem({
          project_id: projectId,
          title: description.slice(0, 120) || 'Offline punch item',
          description: description || 'Offline punch item',
          severity: 'minor',
          status: 'OPEN',
          photos: encodedPhotos,
          created_from_ai: false,
          source_type: 'offline',
        });
        setSuccess('Queued punch item creation for sync.');
        return;
      }
      const response = await qualityApi.createProjectPunchItems(projectId, { items: previewItems });
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload;
      setSuccess(`Created ${Array.isArray(data?.created_ids) ? data.created_ids.length : 0} punch item(s).`);
      onCreated?.();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to create punch items.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>New Punch Item</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Mobile-first photo upload matching field ops vision.
          </Typography>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
            <OfflineStatusIndicator compact />
            <Chip size="small" label={navigator.onLine ? 'Local AI ready' : 'Offline capture ready'} variant="outlined" />
          </Stack>
          {error ? <Alert severity="error">{error}</Alert> : null}
          {success ? <Alert severity="success">{success}</Alert> : null}
          <TextField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            multiline
            minRows={3}
            fullWidth
            placeholder="Describe the issue or add a note before analysis."
          />
          <Box>
            <Button component="label" variant="outlined" startIcon={<PhotoCameraRoundedIcon />} fullWidth>
              {photos.length ? `${photos.length} photo(s) selected` : 'Upload photo(s)'}
              <input
                hidden
                type="file"
                accept="image/*"
                multiple
                capture="environment"
                onChange={(e) => setPhotos(Array.from(e.target.files || []))}
              />
            </Button>
            {photos.length ? (
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
                {photos.map((file) => file.name).join(', ')}
              </Typography>
            ) : null}
          </Box>
          {analysis ? (
            <TextField
              label="AI analysis"
              value={analysis}
              multiline
              minRows={8}
              fullWidth
              InputProps={{ readOnly: true }}
            />
          ) : null}
          {previewItems.length ? (
            <Stack spacing={1.25}>
              <Typography variant="subtitle2" fontWeight={800}>
                Generated item preview
              </Typography>
              {previewItems.map((item, index) => (
                <Card key={`${item.title || item.description}-${index}`} variant="outlined" sx={{ borderRadius: 2 }}>
                  <CardContent sx={{ py: 1.25, '&:last-child': { pb: 1.25 } }}>
                    <Typography variant="body2" fontWeight={700}>
                      {item.title || item.description}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" display="block">
                      {item.trade_type || item.trade_name || 'General'} • {item.severity || 'minor'} • {item.location || 'No location'}
                    </Typography>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        {previewItems.length ? (
          <Button
            variant="contained"
            onClick={() => void createAllPreviewItems()}
            disabled={saving}
            sx={{ bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
          >
            {saving ? 'Creating…' : 'Create All'}
          </Button>
        ) : (
          <Button
            variant="contained"
            startIcon={<AutoAwesomeRoundedIcon />}
            onClick={analyzeWithLocalAI}
              disabled={saving || offlineQueueing || (!photos.length && !description.trim())}
            sx={{ bgcolor: '#7c3aed', '&:hover': { bgcolor: '#6d28d9' } }}
          >
              {saving ? 'Analyzing…' : navigator.onLine ? 'Analyze with Local AI' : 'Queue Review'}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};

export default NewPunchItemModal;
