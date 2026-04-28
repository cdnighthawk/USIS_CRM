import React from 'react';
import { useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  Grid,
  Stack,
  Typography,
} from '@mui/material';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import OpenInFullRoundedIcon from '@mui/icons-material/OpenInFullRounded';
import { vendorPortalApi } from '../../services/vendorPortalApi';
import type { VendorPortalDocument } from '../../types/vendorPortal';
import DrawingViewer, { type DrawingRecord } from '../../components/DrawingViewer';
import type { VendorPortalOutletContext } from './VendorPortalLayout';

const DocumentViewerPage: React.FC = () => {
  const { token: routeToken = '' } = useParams<{ token: string }>();
  const { token: outletToken } = useOutletContext<VendorPortalOutletContext>();
  const token = routeToken || outletToken;

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [documents, setDocuments] = React.useState<VendorPortalDocument[]>([]);
  const [selectedDrawing, setSelectedDrawing] = React.useState<DrawingRecord | null>(null);

  const loadDocuments = React.useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await vendorPortalApi.listDocuments(token);
      const data = response?.data?.data || response?.data;
      setDocuments(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load shared documents.');
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const openDrawingViewer = (doc: VendorPortalDocument) => {
    const drawing = (doc.metadata?.drawing_record || doc.metadata?.drawing || null) as DrawingRecord | null;
    if (!drawing) return;
    setSelectedDrawing(drawing);
  };

  return (
    <Stack spacing={2.5}>
      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <DescriptionRoundedIcon color="primary" />
            <Box>
              <Typography variant="h5" fontWeight={800}>
                Shared documents
              </Typography>
              <Typography variant="body2" color="text.secondary">
                DrawingViewer read-only mode matching existing canvas patterns.
              </Typography>
            </Box>
          </Stack>
        </CardContent>
      </Card>

      {error ? <Alert severity="error">{error}</Alert> : null}

      {loading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : documents.length ? (
        <Grid container spacing={2}>
          {documents.map((doc) => {
            const drawing = doc.metadata?.drawing_record || doc.metadata?.drawing;
            const canOpenViewer = Boolean(drawing);
            return (
              <Grid item xs={12} md={6} lg={4} key={doc.id}>
                <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
                  <CardContent>
                    <Stack spacing={1.25}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="subtitle1" fontWeight={800} noWrap>
                            {doc.original_filename}
                          </Typography>
                          <Typography variant="caption" color="text.secondary" noWrap>
                            {doc.category || 'Document'} • {doc.version ? `v${doc.version}` : 'Latest'}
                          </Typography>
                        </Box>
                        <Chip label={doc.linked_entity_type || 'file'} size="small" variant="outlined" />
                      </Stack>

                      <Typography variant="body2" color="text.secondary" sx={{ minHeight: 48 }}>
                        {doc.description || 'Shared vendor portal document.'}
                      </Typography>

                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        {doc.file_size ? <Chip size="small" label={`${Math.max(1, Math.round(doc.file_size / 1024))} KB`} /> : null}
                        {doc.uploaded_at ? <Chip size="small" label={new Date(doc.uploaded_at).toLocaleDateString()} variant="outlined" /> : null}
                      </Stack>

                      <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
                        <Button
                          variant="contained"
                          size="small"
                          startIcon={<OpenInFullRoundedIcon />}
                          onClick={() => openDrawingViewer(doc)}
                          disabled={!canOpenViewer}
                        >
                          Open in DrawingViewer
                        </Button>
                        {doc.file_path ? (
                          <Button
                            variant="outlined"
                            size="small"
                            href={`${doc.file_path}${doc.file_path.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open file
                          </Button>
                        ) : null}
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      ) : (
        <Card variant="outlined" sx={{ borderRadius: 3 }}>
          <CardContent>
            <Typography variant="body2" color="text.secondary">
              No shared documents are available yet.
            </Typography>
          </CardContent>
        </Card>
      )}

      <Dialog
        open={Boolean(selectedDrawing)}
        onClose={() => setSelectedDrawing(null)}
        fullScreen
        PaperProps={{ sx: { bgcolor: '#111827' } }}
      >
        <DialogContent sx={{ p: 0, position: 'relative' }}>
          {selectedDrawing ? (
            <Box sx={{ position: 'relative' }}>
              {/* DrawingViewer read-only mode matching existing canvas patterns */}
              <DrawingViewer
                open={Boolean(selectedDrawing)}
                drawing={selectedDrawing}
                onClose={() => setSelectedDrawing(null)}
              />
              <Box
                sx={{
                  position: 'absolute',
                  top: 16,
                  left: 16,
                  zIndex: 10,
                  pointerEvents: 'none',
                }}
              >
                <Alert severity="info" sx={{ bgcolor: 'rgba(17,24,39,0.92)', color: '#fff' }}>
                  Read-only review mode
                </Alert>
              </Box>
            </Box>
          ) : null}
        </DialogContent>
      </Dialog>
    </Stack>
  );
};

export default DocumentViewerPage;
