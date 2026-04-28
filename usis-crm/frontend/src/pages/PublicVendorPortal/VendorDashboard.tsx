import React from 'react';
import { Link as RouterLink, useOutletContext, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  TextField,
  Stack,
  Typography,
} from '@mui/material';
import AccessTimeRoundedIcon from '@mui/icons-material/AccessTimeRounded';
import DescriptionRoundedIcon from '@mui/icons-material/DescriptionRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import RequestQuoteRoundedIcon from '@mui/icons-material/RequestQuoteRounded';
import TaskAltRoundedIcon from '@mui/icons-material/TaskAltRounded';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';
import { vendorPortalApi } from '../../services/vendorPortalApi';
import { qualityApi } from '../../services/api';
import type { VendorPortalDashboardPayload, VendorPortalOpportunity } from '../../types/vendorPortal';
import type { PunchItem } from '../../types/punchList';
import type { VendorPortalOutletContext } from './VendorPortalLayout';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';

const statusColorMap: Record<string, 'default' | 'primary' | 'success' | 'warning' | 'error' | 'info'> = {
  open: 'primary',
  pending: 'warning',
  sent: 'info',
  responded: 'success',
  awarded: 'success',
  closed: 'default',
  draft: 'default',
  overdue: 'error',
  in_review: 'warning',
};

const urgencyLabelMap: Record<string, string> = {
  low: 'Low urgency',
  medium: 'Medium urgency',
  high: 'High urgency',
  critical: 'Critical',
};

const dueBadgeColor = (dueDate?: string | null) => {
  if (!dueDate) return 'default';
  const diffMs = new Date(dueDate).getTime() - Date.now();
  const hours = diffMs / (1000 * 60 * 60);
  if (hours < 0) return 'error';
  if (hours <= 24) return 'error';
  if (hours <= 72) return 'warning';
  return 'success';
};

const normalizeItems = (payload?: VendorPortalDashboardPayload | null): VendorPortalOpportunity[] => {
  if (!payload) return [];
  if (Array.isArray(payload.items) && payload.items.length) return payload.items;
  if (Array.isArray(payload.rfps)) {
    return payload.rfps.map((rfp: any) => ({
      id: String(rfp.rfp_vendor_id ?? rfp.id ?? rfp.rfp_id),
      kind: 'rfp',
      title: rfp.title || 'Opportunity',
      status: rfp.vendor_status || rfp.rfp_status || 'open',
      due_date: rfp.due_date || null,
      urgency: rfp.due_date ? undefined : 'medium',
      source_label: 'RFP',
      description: rfp.description || rfp.quote_notes || null,
      quote_total: typeof rfp.quote_total === 'number' ? rfp.quote_total : Number(rfp.quote_total || 0),
      rfp_vendor_id: rfp.rfp_vendor_id ?? null,
      rfp_id: rfp.rfp_id ?? null,
      last_activity_at: rfp.quote_submitted_at || rfp.responded_at || rfp.sent_at || null,
    }));
  }
  return [];
};

const VendorDashboard: React.FC = () => {
  const { token: routeToken = '' } = useParams<{ token: string }>();
  const { token: outletToken } = useOutletContext<VendorPortalOutletContext>();
  const token = routeToken || outletToken;

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [payload, setPayload] = React.useState<VendorPortalDashboardPayload | null>(null);
  const [punchItems, setPunchItems] = React.useState<PunchItem[]>([]);
  const [punchLoading, setPunchLoading] = React.useState(false);
  const [resolveOpen, setResolveOpen] = React.useState(false);
  const [selectedPunchItem, setSelectedPunchItem] = React.useState<PunchItem | null>(null);
  const [resolvePhotos, setResolvePhotos] = React.useState<File[]>([]);
  const [resolveNotes, setResolveNotes] = React.useState('');
  const [resolvingPunch, setResolvingPunch] = React.useState(false);

  const loadDashboard = React.useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await vendorPortalApi.getDashboard(token);
      const data = response?.data?.data || response?.data;
      setPayload((data || null) as VendorPortalDashboardPayload | null);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load vendor portal.');
      setPayload(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  React.useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  React.useEffect(() => {
    const loadPunchItems = async () => {
      if (!token) return;
      try {
        setPunchLoading(true);
        const response = await qualityApi.listVendorPunchItems(token);
        const payload = (response as any)?.data ?? response;
        const rows = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
        setPunchItems(rows.filter((item: PunchItem) => String(item.status || '').toUpperCase() === 'OPEN'));
      } catch {
        setPunchItems([]);
      } finally {
        setPunchLoading(false);
      }
    };
    void loadPunchItems();
  }, [token]);

  const companyName = payload?.company?.company_name || 'Vendor Portal';
  const items = React.useMemo(() => normalizeItems(payload), [payload]);
  const urgentCount = items.filter((item) => {
    if (!item.due_date) return false;
    const diffHours = (new Date(item.due_date).getTime() - Date.now()) / (1000 * 60 * 60);
    return diffHours <= 72;
  }).length;
  const respondedCount = items.filter((item) => String(item.status || '').toLowerCase() === 'responded').length;
  const openPunchCount = punchItems.length;

  const punchColumns = React.useMemo<GridColDef<PunchItem>[]>(() => [
    {
      field: 'punch_number',
      headerName: 'Punch Item',
      flex: 1.1,
      minWidth: 180,
      renderCell: (params) => (
        <Box sx={{ py: 0.75 }}>
          <Typography variant="body2" fontWeight={800} noWrap>{params.row.punch_number}</Typography>
          <Typography variant="caption" color="text.secondary" noWrap>{params.row.description}</Typography>
        </Box>
      ),
    },
    {
      field: 'severity',
      headerName: 'Severity',
      width: 110,
      renderCell: (params) => (
        <Chip size="small" label={String(params.value || 'minor')} color={String(params.value || '').toLowerCase() === 'critical' ? 'error' : String(params.value || '').toLowerCase() === 'major' ? 'warning' : 'info'} variant="outlined" />
      ),
    },
    {
      field: 'location',
      headerName: 'Location',
      flex: 0.9,
      minWidth: 140,
      renderCell: (params) => <Typography variant="body2" noWrap>{params.value || '—'}</Typography>,
    },
    {
      field: 'due_date',
      headerName: 'Due',
      width: 120,
      renderCell: (params) => <Typography variant="body2">{params.value ? new Date(String(params.value)).toLocaleDateString() : '—'}</Typography>,
    },
    {
      field: 'actions',
      headerName: 'Actions',
      width: 180,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Button
          size="small"
          variant="contained"
          onClick={() => {
            setSelectedPunchItem(params.row);
            setResolvePhotos([]);
            setResolveNotes('');
            setResolveOpen(true);
          }}
        >
          Resolve with Photo
        </Button>
      ),
    },
  ], []);

  const submitPunchResolution = async () => {
    if (!selectedPunchItem) return;
    try {
      setResolvingPunch(true);
      const formData = new FormData();
      formData.append('payload', JSON.stringify({ resolution_notes: resolveNotes, status: 'RESOLVED' }));
      resolvePhotos.forEach((photo) => formData.append('photos', photo));
      await qualityApi.resolveVendorPunchItem(token, selectedPunchItem.id, formData);
      const response = await qualityApi.listVendorPunchItems(token);
      const nextPayload = (response as any)?.data ?? response;
      const rows = Array.isArray(nextPayload?.data) ? nextPayload.data : Array.isArray(nextPayload) ? nextPayload : [];
      setPunchItems(rows.filter((item: PunchItem) => String(item.status || '').toUpperCase() === 'OPEN'));
      setResolveOpen(false);
      setSelectedPunchItem(null);
      setResolvePhotos([]);
      setResolveNotes('');
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to resolve punch item.');
    } finally {
      setResolvingPunch(false);
    }
  };

  const cards = [
    { label: 'Active opportunities', value: String(items.length), icon: <RequestQuoteRoundedIcon /> },
    { label: 'Urgent due soon', value: String(urgentCount), icon: <AccessTimeRoundedIcon /> },
    { label: 'Responded', value: String(respondedCount), icon: <TaskAltRoundedIcon /> },
    { label: 'Shared documents', value: String(payload?.documents?.length || 0), icon: <DescriptionRoundedIcon /> },
    { label: 'Open punch items', value: String(openPunchCount), icon: <TaskAltRoundedIcon /> },
  ];

  const renderOpportunityCard = (item: VendorPortalOpportunity) => {
    const status = String(item.status || '').toLowerCase();
    const statusColor = statusColorMap[status] || 'default';
    const dueColor = dueBadgeColor(item.due_date || null);

    return (
      <Card key={item.id} variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
        <CardContent>
          <Stack spacing={1.25}>
            <Stack direction="row" spacing={1} justifyContent="space-between" alignItems="flex-start">
              <Box sx={{ minWidth: 0 }}>
                <Typography variant="subtitle1" fontWeight={800} noWrap>
                  {item.title}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {item.source_label || item.kind.toUpperCase()}
                </Typography>
              </Box>
              <Chip label={item.kind.replace('_', ' ').toUpperCase()} size="small" color="primary" variant="outlined" />
            </Stack>

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip label={item.status.replace(/_/g, ' ')} size="small" color={statusColor} />
              {item.due_date ? (
                <Chip label={new Date(item.due_date).toLocaleDateString()} size="small" color={dueColor} variant="outlined" />
              ) : null}
              {item.urgency ? (
                <Chip label={urgencyLabelMap[item.urgency] || item.urgency} size="small" color={item.urgency === 'critical' ? 'error' : 'warning'} variant="outlined" />
              ) : null}
            </Stack>

            {item.description ? (
              <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.5 }}>
                {item.description}
              </Typography>
            ) : null}

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
              {typeof item.quote_total === 'number' ? (
                <Chip label={`Quote ${item.quote_total.toLocaleString(undefined, { style: 'currency', currency: 'USD' })}`} size="small" />
              ) : null}
              {item.last_activity_at ? (
                <Chip label={`Updated ${new Date(item.last_activity_at).toLocaleDateString()}`} size="small" variant="outlined" />
              ) : null}
            </Stack>

            <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
              <Button
                component={RouterLink}
                to={`/portal/${token}/quotes/${item.rfp_vendor_id ?? item.id}`}
                variant="contained"
                size="small"
              >
                Open quote
              </Button>
              <Button
                component={RouterLink}
                to={`/portal/${token}/documents`}
                variant="outlined"
                size="small"
              >
                Documents
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    );
  };

  if (loading) {
    return (
      <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Stack spacing={3}>
      {error ? <Alert severity="error">{error}</Alert> : null}

      <Card sx={{ borderRadius: 3, background: 'linear-gradient(135deg, #111827 0%, #1F2937 60%, #B8860B 100%)', color: '#fff' }}>
        <CardContent>
          <Stack spacing={1.5}>
            <Typography variant="overline" sx={{ opacity: 0.85 }}>
              Invited vendor workspace
            </Typography>
            <Typography variant="h4" fontWeight={900}>
              {companyName}
            </Typography>
              <Box>
                <OfflineStatusIndicator compact />
              </Box>
            <Typography variant="body2" sx={{ opacity: 0.9, maxWidth: 760 }}>
              Token-based auth consistent with existing public forms. Review your assigned bids, upload quotes,
              track documents, and send portal messages without a full login.
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        {cards.map((card) => (
          <Grid item xs={12} sm={6} md={3} key={card.label}>
            <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
              <CardContent>
                <Stack direction="row" spacing={1.5} alignItems="center">
                  <Box sx={{ color: 'primary.main' }}>{card.icon}</Box>
                  <Box>
                    <Typography variant="h5" fontWeight={900}>
                      {card.value}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      {card.label}
                    </Typography>
                  </Box>
                </Stack>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Stack spacing={1.5}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="h6" fontWeight={800}>
            Assigned opportunities
          </Typography>
          <Button variant="text" onClick={() => void loadDashboard()}>
            Refresh
          </Button>
        </Stack>
        {items.length ? (
          <Grid container spacing={2}>
            {items.map((item) => (
              <Grid item xs={12} md={6} key={item.id}>
                {renderOpportunityCard(item)}
              </Grid>
            ))}
          </Grid>
        ) : (
          <Card variant="outlined" sx={{ borderRadius: 3 }}>
            <CardContent>
              <Typography variant="body2" color="text.secondary">
                No assigned items are available yet.
              </Typography>
            </CardContent>
          </Card>
        )}
      </Stack>

      <Grid container spacing={2}>
        <Grid item xs={12} lg={6}>
          <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <DescriptionRoundedIcon color="primary" />
                <Typography variant="h6" fontWeight={800}>
                  Shared documents
                </Typography>
              </Stack>
              <Stack spacing={1.25}>
                {payload?.documents?.length ? payload.documents.slice(0, 4).map((doc) => (
                  <Stack key={doc.id} direction="row" spacing={1.5} justifyContent="space-between" alignItems="center">
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={700} noWrap>
                        {doc.original_filename}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap>
                        {doc.category || 'Document'} • {doc.uploaded_at ? new Date(doc.uploaded_at).toLocaleDateString() : 'Recently added'}
                      </Typography>
                    </Box>
                    <Chip size="small" label={doc.version ? `v${doc.version}` : 'File'} />
                  </Stack>
                )) : (
                  <Typography variant="body2" color="text.secondary">
                    No shared documents yet.
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} lg={6}>
          <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
                <NotificationsActiveRoundedIcon color="primary" />
                <Typography variant="h6" fontWeight={800}>
                  Portal messages
                </Typography>
              </Stack>
              <Stack spacing={1.25}>
                {payload?.messages?.length ? payload.messages.slice(0, 4).map((msg) => (
                  <Box key={msg.id} sx={{ p: 1.5, borderRadius: 2, bgcolor: 'rgba(17,24,39,0.03)' }}>
                    <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                      <Typography variant="body2" fontWeight={700}>
                        {msg.subject || msg.message_type.toUpperCase()}
                      </Typography>
                      <Chip size="small" label={msg.status} color={statusColorMap[String(msg.status || '').toLowerCase()] || 'default'} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} noWrap>
                      {msg.message}
                    </Typography>
                  </Box>
                )) : (
                  <Typography variant="body2" color="text.secondary">
                    No portal messages yet.
                  </Typography>
                )}
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} lg={6}>
          <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
            <CardContent>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
                <Stack direction="row" spacing={1} alignItems="center">
                  <AssignmentTurnedInRoundedIcon color="primary" />
                  <Typography variant="h6" fontWeight={800}>
                    My Punch Items
                  </Typography>
                </Stack>
                <Chip label={`${openPunchCount} open`} color={openPunchCount > 0 ? 'warning' : 'default'} />
              </Stack>
              {punchLoading ? (
                <CircularProgress size={22} />
              ) : punchItems.length ? (
                <Box sx={{ width: '100%' }}>
                  <DataGrid
                    autoHeight
                    rows={punchItems}
                    columns={punchColumns}
                    disableRowSelectionOnClick
                    hideFooterSelectedRowCount
                    pageSizeOptions={[5, 10]}
                    initialState={{ pagination: { paginationModel: { pageSize: 5, page: 0 } } }}
                    getRowHeight={() => 'auto'}
                    sx={{
                      border: '1px solid',
                      borderColor: 'divider',
                      borderRadius: 2,
                      '& .MuiDataGrid-cell': { alignItems: 'center', py: 1 },
                    }}
                  />
                </Box>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No punch items assigned yet.
                </Typography>
              )}
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Dialog open={resolveOpen} onClose={() => setResolveOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Resolve Punch Item</DialogTitle>
        <DialogContent dividers>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2" color="text.secondary">
              Reuses the field photo upload pattern from the punch item modal, with token-based portal access.
            </Typography>
            <TextField
              label="Resolution Notes"
              value={resolveNotes}
              onChange={(e) => setResolveNotes(e.target.value)}
              multiline
              minRows={3}
              fullWidth
            />
            <Button component="label" variant="outlined" fullWidth>
              {resolvePhotos.length ? `${resolvePhotos.length} photo(s) attached` : 'Add photo proof'}
              <input
                hidden
                type="file"
                accept="image/*"
                multiple
                capture="environment"
                onChange={(e) => setResolvePhotos(Array.from(e.target.files || []))}
              />
            </Button>
            {selectedPunchItem ? (
              <Alert severity="info">
                {selectedPunchItem.punch_number} • {selectedPunchItem.description}
              </Alert>
            ) : null}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResolveOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => void submitPunchResolution()} disabled={resolvingPunch}>
            {resolvingPunch ? 'Resolving…' : 'Resolve Punch Item'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
};

export default VendorDashboard;
