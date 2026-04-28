import React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogContent,
  FormControl,
  FormControlLabel,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  Typography,
  useMediaQuery,
  useTheme,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AssignmentTurnedInRoundedIcon from '@mui/icons-material/AssignmentTurnedInRounded';
import WarningAmberRoundedIcon from '@mui/icons-material/WarningAmberRounded';
import { DataGrid, type GridColDef, type GridRowSelectionModel } from '@mui/x-data-grid';
import { changeOrdersApi, qualityApi } from '../../services/api';
import type { PunchItem, PunchItemSeverity, PunchItemStatus } from '../../types/punchList';
import NewPunchItemModal from './NewPunchItemModal';
import NewChangeOrderModal from '../ChangeOrders/NewChangeOrderModal';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';

interface PunchListTabProps {
  projectId: number;
  leadBidId?: number | null;
  changeOrderId?: number | null;
  vendorToken?: string | null;
  vendorMode?: boolean;
}

const severityColor: Record<PunchItemSeverity, 'default' | 'error' | 'warning' | 'info'> = {
  critical: 'error',
  major: 'warning',
  minor: 'info',
  observation: 'default',
};

const statusColor: Record<PunchItemStatus, 'default' | 'success' | 'warning' | 'info'> = {
  OPEN: 'warning',
  IN_PROGRESS: 'info',
  RESOLVED: 'success',
  CLOSED: 'default',
  DEFERRED: 'info',
};

const PunchListTab: React.FC<PunchListTabProps> = ({ projectId, leadBidId, changeOrderId, vendorToken, vendorMode }) => {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<PunchItem[]>([]);
  const [openOnly, setOpenOnly] = React.useState(true);
  const [tradeFilter, setTradeFilter] = React.useState('');
  const [severityFilter, setSeverityFilter] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [resolvingId, setResolvingId] = React.useState<number | null>(null);
  const [selectionModel, setSelectionModel] = React.useState<GridRowSelectionModel>({ type: 'include', ids: new Set<number>() });
  const [coOpen, setCoOpen] = React.useState(false);
  const [lightboxUrl, setLightboxUrl] = React.useState<string | null>(null);
  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('sm'));

  const loadItems = React.useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      if (vendorMode && vendorToken) {
        const response = await qualityApi.listVendorPunchItems(vendorToken);
        const payload = (response as any)?.data ?? response;
        setItems(Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : []);
      } else {
        const response = await qualityApi.listProjectPunchItems(projectId, {
          status: openOnly ? 'OPEN' : undefined,
          severity: severityFilter || undefined,
          trade: tradeFilter || undefined,
        });
        const payload = (response as any)?.data ?? response;
        const data = payload?.data || payload;
        setItems(Array.isArray(data?.items) ? data.items : Array.isArray(data) ? data : []);
      }
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load punch items.');
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [projectId, severityFilter, tradeFilter, openOnly, vendorMode, vendorToken]);

  React.useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const markResolved = async (item: PunchItem) => {
    if (vendorMode && vendorToken) {
      try {
        setResolvingId(item.id);
        await qualityApi.resolveVendorPunchItem(vendorToken, item.id, { status: 'RESOLVED' });
        await loadItems();
      } catch (err: any) {
        setError(err?.response?.data?.message || err?.message || 'Unable to resolve punch item.');
      } finally {
        setResolvingId(null);
      }
      return;
    }
    try {
      setResolvingId(item.id);
      await qualityApi.resolvePunchItem(item.id, { status: 'RESOLVED' });
      await loadItems();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to resolve punch item.');
    } finally {
      setResolvingId(null);
    }
  };

  const createChangeOrder = async (item: PunchItem) => {
    const annotationId = Number(item.ai_review_id || item.ai_summary?.annotation_id || item.ai_summary?.ai_review_id || 0);
    if (!annotationId) {
      setError('This punch item does not include an AI review annotation.');
      return;
    }
    try {
      setResolvingId(item.id);
      await changeOrdersApi.createFromAiReview({
        annotation_id: annotationId,
        project_id: projectId,
        lead_bid_id: leadBidId || undefined,
        title: `CO from ${item.punch_number}`,
        reason: {
          source: 'punch_item',
          punch_item_id: item.id,
          summary: item.description,
          severity: item.severity,
        },
      });
      setError(null);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to create change order.');
    } finally {
      setResolvingId(null);
    }
  };

  const openCount = items.filter((item) => String(item.status || '').toUpperCase() === 'OPEN').length;
  const criticalCount = items.filter((item) => String(item.severity || '').toLowerCase() === 'critical').length;

  const displayedItems = React.useMemo(() => {
    return items.filter((item) => {
      if (openOnly && String(item.status || '').toUpperCase() !== 'OPEN') return false;
      if (severityFilter && String(item.severity || '').toLowerCase() !== severityFilter.toLowerCase()) return false;
      if (tradeFilter) {
        const trade = String(item.trade_type || item.trade_name || '').toLowerCase();
        if (!trade.includes(tradeFilter.toLowerCase())) return false;
      }
      return true;
    });
  }, [items, openOnly, severityFilter, tradeFilter]);

  const selectedItems = React.useMemo(
    () => displayedItems.filter((item) => selectionModel.ids.has(item.id)),
    [displayedItems, selectionModel]
  );

  const createSelectedChangeOrder = () => {
    if (!selectedItems.length) return;
    setCoOpen(true);
  };

  const tradeOptions = React.useMemo(() => {
    const trades = new Set(
      items
        .map((item) => String(item.trade_type || item.trade_name || '').trim())
        .filter(Boolean)
    );
    return Array.from(trades).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const columns = React.useMemo<GridColDef<PunchItem>[]>(() => [
    {
      field: 'punch_number',
      headerName: 'Punch Item',
      flex: 1.5,
      minWidth: 220,
      renderCell: (params) => (
        <Stack spacing={0.25} sx={{ py: 0.75 }}>
          <Typography variant="body2" fontWeight={800} noWrap>
            {params.row.punch_number}
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
            {params.row.title || params.row.description}
          </Typography>
        </Stack>
      ),
    },
    {
      field: 'severity',
      headerName: 'Severity',
      width: 130,
      renderCell: (params) => (
        <Chip
          size="small"
          label={String(params.value || 'minor')}
          color={severityColor[String(params.value || 'minor') as PunchItemSeverity] || 'default'}
          variant="outlined"
        />
      ),
    },
    {
      field: 'status',
      headerName: 'Status',
      width: 130,
      renderCell: (params) => (
        <Chip
          size="small"
          label={String(params.value || 'OPEN')}
          color={statusColor[String(params.value || 'OPEN') as PunchItemStatus] || 'default'}
        />
      ),
    },
    {
      field: 'location',
      headerName: 'Location',
      minWidth: 180,
      flex: 1,
      renderCell: (params) => (
        <Typography variant="body2" noWrap>{params.value || '—'}</Typography>
      ),
    },
    {
      field: 'trade_type',
      headerName: 'Trade',
      minWidth: 150,
      flex: 0.9,
      renderCell: (params) => (
        <Typography variant="body2" noWrap>{params.row.trade_type || params.row.trade_name || '—'}</Typography>
      ),
    },
    {
      field: 'photos',
      headerName: 'Photos',
      minWidth: 180,
      flex: 1,
      sortable: false,
      renderCell: (params) => (
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ py: 0.5 }}>
          {(params.row.photos || []).slice(0, 3).map((photo) => (
            <Box
              key={photo.path || photo.filename || photo.original_filename}
              component={photo.path ? 'button' : 'div'}
              type={photo.path ? 'button' : undefined}
              onClick={photo.path ? (() => setLightboxUrl(photo.path || null)) : undefined}
              sx={{
                width: 28,
                height: 28,
                borderRadius: 1,
                objectFit: 'cover',
                border: '1px solid',
                borderColor: 'divider',
                bgcolor: photo.path ? 'transparent' : 'grey.100',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.62rem',
                color: 'text.secondary',
                p: 0,
                cursor: photo.path ? 'pointer' : 'default',
              }}
            >
              {photo.path ? (
                <Box
                  component="img"
                  src={photo.path}
                  alt={photo.original_filename || photo.filename || 'Photo'}
                  sx={{ width: '100%', height: '100%', borderRadius: 1, objectFit: 'cover' }}
                />
              ) : '📷'}
            </Box>
          ))}
        </Stack>
      ),
    },
    {
      field: 'assigned_company_id',
      headerName: 'Assigned',
      minWidth: 120,
      renderCell: (params) => (
        <Typography variant="body2" noWrap>
          {params.row.assigned_company_id ? `Company #${params.row.assigned_company_id}` : 'Unassigned'}
        </Typography>
      ),
    },
    {
      field: 'due_date',
      headerName: 'Due Date',
      minWidth: 140,
      renderCell: (params) => (
        <Typography variant="body2" noWrap>
          {params.value ? new Date(String(params.value)).toLocaleDateString() : '—'}
        </Typography>
      ),
    },
    {
      field: 'actions',
      headerName: 'Actions',
      minWidth: 250,
      sortable: false,
      filterable: false,
      renderCell: (params) => (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {!vendorMode ? (
            <Button size="small" variant="outlined" onClick={() => createChangeOrder(params.row)} disabled={resolvingId === params.row.id}>
              Create CO
            </Button>
          ) : null}
          <Button size="small" variant="contained" onClick={() => void markResolved(params.row)} disabled={resolvingId === params.row.id || String(params.row.status).toUpperCase() === 'RESOLVED'}>
            {resolvingId === params.row.id ? 'Working…' : 'Resolve'}
          </Button>
        </Stack>
      ),
    },
  ], [createChangeOrder, markResolved, resolvingId, vendorMode]);

  return (
    <Stack spacing={2}>
      <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
        <Box>
          <Typography variant="h6" fontWeight={800}>Punch List</Typography>
          <Typography variant="body2" color="text.secondary">
            AI-assisted daily safety logs and photo-driven punch items.
          </Typography>
          <Box sx={{ mt: 1 }}>
            <OfflineStatusIndicator compact />
          </Box>
        </Box>
        <Stack direction="row" spacing={1}>
          <Chip icon={<WarningAmberRoundedIcon />} label={`Open: ${openCount}`} color="warning" />
          <Chip icon={<AssignmentTurnedInRoundedIcon />} label={`Critical: ${criticalCount}`} color="error" />
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreateOpen(true)}>
            Add Punch Item
          </Button>
          <Button variant="outlined" onClick={createSelectedChangeOrder} disabled={!selectedItems.length}>
            Create CO from Selected Items
          </Button>
        </Stack>
      </Stack>

      {!vendorMode ? (
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems={{ sm: 'center' }}>
          <FormControlLabel
            control={<Switch checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />}
            label="Open only"
          />
          <FormControl size="small" sx={{ minWidth: 160 }}>
            <InputLabel id="severity-filter-label">Severity</InputLabel>
            <Select
              labelId="severity-filter-label"
              label="Severity"
              value={severityFilter}
              onChange={(e) => setSeverityFilter(String(e.target.value))}
            >
              <MenuItem value="">All severities</MenuItem>
              <MenuItem value="critical">Critical</MenuItem>
              <MenuItem value="major">Major</MenuItem>
              <MenuItem value="minor">Minor</MenuItem>
              <MenuItem value="observation">Observation</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel id="trade-filter-label">Trade</InputLabel>
            <Select
              labelId="trade-filter-label"
              label="Trade"
              value={tradeFilter}
              onChange={(e) => setTradeFilter(String(e.target.value))}
            >
              <MenuItem value="">All trades</MenuItem>
              {tradeOptions.map((trade) => (
                <MenuItem key={trade} value={trade}>{trade}</MenuItem>
              ))}
            </Select>
          </FormControl>
          <Button variant="outlined" onClick={() => void loadItems()}>Refresh</Button>
        </Stack>
      ) : null}

      {error ? <Alert severity="error">{error}</Alert> : null}

      {loading ? (
        <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
          <CircularProgress />
        </Box>
      ) : displayedItems.length ? (
        isMobile ? (
          <Stack spacing={1.5}>
            {displayedItems.map((item) => (
              <Box key={item.id} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 2 }}>
                <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" fontWeight={800} noWrap>
                      {item.punch_number}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {item.title || item.description}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5}>
                    <Chip size="small" label={item.status} color={statusColor[item.status] || 'default'} />
                    <Chip size="small" label={item.severity} color={severityColor[item.severity] || 'default'} />
                  </Stack>
                </Stack>
                <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
                  <Button size="small" variant="outlined" onClick={() => setSelectionModel({ type: 'include', ids: new Set([item.id]) })}>
                    Select
                  </Button>
                  <Button size="small" variant="contained" onClick={() => void markResolved(item)}>
                    Resolve
                  </Button>
                </Stack>
              </Box>
            ))}
          </Stack>
        ) : (
          <Box sx={{ width: '100%' }}>
            <DataGrid
              autoHeight
              rows={displayedItems}
              columns={columns}
              checkboxSelection
              rowSelectionModel={selectionModel}
              onRowSelectionModelChange={(model) => setSelectionModel(model)}
              disableRowSelectionOnClick
              hideFooterSelectedRowCount
              pageSizeOptions={[10, 25, 50]}
              initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
              getRowHeight={() => 'auto'}
              sx={{
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 2,
                '& .MuiDataGrid-cell': { alignItems: 'center', py: 1 },
                '& .MuiDataGrid-columnHeaders': { bgcolor: 'grey.50' },
              }}
            />
          </Box>
        )
      ) : (
        <Alert severity="info">No punch items found.</Alert>
      )}

      <NewPunchItemModal
        open={createOpen}
        projectId={projectId}
        onClose={() => setCreateOpen(false)}
        onCreated={() => {
          setCreateOpen(false);
          void loadItems();
        }}
      />

      <NewChangeOrderModal
        open={coOpen}
        projectId={projectId}
        leadBidId={leadBidId ?? null}
        defaultAnnotationId={selectedItems.find((item) => item.ai_review_id)?.ai_review_id ?? null}
        defaultTitle={`CO from ${selectedItems.length} punch item${selectedItems.length === 1 ? '' : 's'}`}
        defaultReason={{
          source: 'punch_items',
          punch_item_ids: selectedItems.map((item) => item.id),
          summary: selectedItems.map((item) => item.description).join('; '),
          severity: selectedItems.some((item) => item.severity === 'critical') ? 'critical' : selectedItems.some((item) => item.severity === 'major') ? 'major' : 'minor',
        }}
        onClose={() => setCoOpen(false)}
        onCreated={() => {
          setCoOpen(false);
        }}
      />

      <Dialog open={Boolean(lightboxUrl)} onClose={() => setLightboxUrl(null)} maxWidth="md" fullWidth>
        <DialogContent sx={{ p: 1.5 }}>
          {lightboxUrl ? (
            <Box
              component="img"
              src={lightboxUrl}
              alt="Punch item photo"
              sx={{ width: '100%', height: 'auto', borderRadius: 2, display: 'block' }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </Stack>
  );
};

export default PunchListTab;
