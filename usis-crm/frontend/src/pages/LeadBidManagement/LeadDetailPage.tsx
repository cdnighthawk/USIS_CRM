import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Tab,
  Tabs,
  Typography,
  Snackbar,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import DrawingViewer, { type DrawingRecord } from '../../components/DrawingViewer';
import PortalInviteModal from '../../components/PortalInviteModal';
import PunchListTab from '../QualityCompliance/PunchListTab';
import { aiReviewBus } from '../../events/aiReviewBus';
import { activityApi, contactsApi, leadsApi, rfpsApi } from '../../services/api';
import type { LeadBid, LeadReviewRecord, LeadStatus } from '../../types/lead';
import BidPackageDialog, { type BidPackageDialogPayload, type BidPackageRfpOption } from '../../components/reports/BidPackageDialog';
import NewChangeOrderModal from '../ChangeOrders/NewChangeOrderModal';
import { qualityApi } from '../../services/api';
import {
  formatCurrency,
  formatDate,
  leadAttachmentsToImages,
  leadReviewContext,
  severityChipColor,
  severityLabel,
  statusChipColor,
  statusLabel,
  winProbabilityColor,
} from './leadUtils';
import OfflineStatusIndicator from '../../components/OfflineStatusIndicator';

const tabLabels = ['Overview', 'Drawings', 'AI Reviews', 'RFP Pricing', 'Notes & History', 'Punch List'] as const;

const LeadDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const leadId = Number(id);

  const [lead, setLead] = useState<LeadBid | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState(0);
  const [reviews, setReviews] = useState<LeadReviewRecord[]>([]);
  const [rfps, setRfps] = useState<BidPackageRfpOption[]>([]);
  const [rfpsLoading, setRfpsLoading] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [bidPackageOpen, setBidPackageOpen] = useState(false);
  const [selectedDrawing, setSelectedDrawing] = useState<DrawingRecord | null>(null);
  const [changeOrderOpen, setChangeOrderOpen] = useState(false);
  const [changeOrderDefaults, setChangeOrderDefaults] = useState<{ annotationId?: number | null; title?: string; originalAmount?: number; revisedAmount?: number; reason?: Record<string, any> }>({});
  const [portalInviteOpen, setPortalInviteOpen] = useState(false);
  const [vendorPortalSummary, setVendorPortalSummary] = useState<any | null>(null);
  const [portalSummaryLoading, setPortalSummaryLoading] = useState(false);
  const [toast, setToast] = useState<{ open: boolean; severity: 'success' | 'error' | 'info'; text: string }>({
    open: false,
    severity: 'info',
    text: '',
  });

  const loadLead = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await leadsApi.getById(leadId);
      const payload = (response as any)?.data ?? response;
      setLead(payload?.data || null);
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to load lead');
      setLead(null);
    } finally {
      setLoading(false);
    }
  };

  const loadReviews = async () => {
    try {
      const response = await activityApi.list({ limit: 20, entity_type: 'lead', action_type: 'lead_ai_review_saved' });
      const payload = (response as any)?.data ?? response;
      const records = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setReviews(records.filter((item: any) => Number(item.entity_id) === leadId || Number(item.metadata?.lead_id) === leadId));
    } catch {
      setReviews([]);
    }
  };

  const loadRfps = async () => {
    if (!lead?.projectId && !lead?.id) return;
    setRfpsLoading(true);
    try {
      const response = await rfpsApi.list({ project_id: lead?.projectId || lead?.id });
      const payload = (response as any)?.data ?? response;
      const records = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setRfps(
        records.map((rfp: any) => ({
          id: Number(rfp.id),
          title: String(rfp.title || `RFP #${rfp.id}`),
          status: rfp.status,
          due_date: rfp.due_date,
        }))
      );
    } catch {
      setRfps([]);
    } finally {
      setRfpsLoading(false);
    }
  };

  useEffect(() => {
    void loadLead();
  }, [leadId]);

  useEffect(() => {
    if (lead) {
      void loadReviews();
      void loadRfps();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead?.id]);

  const overviewCards = useMemo(() => {
    if (!lead) return [];
    return [
      { label: 'Estimated Value', value: formatCurrency(lead.estimatedValue) },
      { label: 'Due Date', value: formatDate(lead.dueDate) },
      { label: 'Days Until Due', value: typeof lead.daysUntilDue === 'number' ? `${lead.daysUntilDue}` : '—' },
      { label: 'GC', value: lead.gcCompanyName || '—' },
    ];
  }, [lead]);

  const governmentFlags = useMemo(() => [
    { label: 'Government', active: Boolean(lead?.isGovernmentProject), color: 'success' as const },
    { label: 'Prevailing Wage', active: Boolean(lead?.isPrevailingWage), color: 'warning' as const },
    { label: 'DBE', active: Boolean(lead?.requiresDbe), color: 'info' as const },
    { label: 'Bonds', active: Boolean(lead?.requiresBonds), color: 'secondary' as const },
  ], [lead]);

  const toDrawingRecord = (attachment: any, index: number): DrawingRecord => ({
    id: Number(attachment.drawing_id || attachment.id || index + 1),
    project_id: Number(lead?.projectId || lead?.id || 0),
    sheet_number: String(attachment.sheet_number || attachment.label || index + 1),
    title: String(attachment.name || attachment.label || `Drawing ${index + 1}`),
    revision: String(attachment.revision || 'A'),
    discipline: String(attachment.discipline || 'Lead Bid'),
    drawing_set: String(attachment.drawing_set || 'Lead Attachments'),
    status: 'review',
    viewer_url: String(attachment.url || attachment.path || attachment.file_path || attachment.data_url || ''),
    thumbnail_url: String(attachment.data_url || attachment.url || attachment.path || ''),
  });

  const reviewSingleDrawing = async (attachment: any, index: number) => {
    const drawingRecord = toDrawingRecord(attachment, index);
    setSelectedDrawing(drawingRecord);
    const image = await leadAttachmentsToImages({ ...lead, attachedDrawings: [attachment] } as LeadBid);
    if (!image.length) {
      setError('No image could be extracted from this drawing.');
      return;
    }
    aiReviewBus.emit({
      mode: 'construction_review',
      provider: 'local',
      images: image,
      drawingLabel: drawingRecord.title,
      userMessage: `${leadReviewContext(lead)} Review this drawing only.`,
      context: `${leadReviewContext(lead)} Review this drawing only.`,
      onSave: async () => {
        await leadsApi.runAiReview(lead.id);
        await loadLead();
        await loadReviews();
        setToast({ open: true, severity: 'success', text: 'Drawing review saved to this lead.' });
      },
    });
  };

  const launchChangeOrderFromReview = (review: LeadReviewRecord) => {
    const metadata = review.metadata || {};
    const annotationId = Number(metadata.annotation_id || metadata.annotationId || lead?.aiReviewAnnotationId || 0) || null;
    const summary = metadata.summary || metadata.review_text || review.description || leadReviewContext(lead);
    const originalAmount = Number(metadata.original_amount || metadata.originalAmount || 0);
    const revisedAmount = Number(metadata.revised_amount || metadata.revisedAmount || metadata.suggested_amount || 0);

    setChangeOrderDefaults({
      annotationId,
      title: `CO - ${lead?.leadNumber || lead?.title || 'AI Review'}`,
      originalAmount,
      revisedAmount,
      reason: {
        severity: metadata.severity || metadata.overall_severity || 'minor',
        summary,
        citations: metadata.citations || metadata.findings || [],
        review_text: metadata.review_text,
        lead_id: lead?.id,
        annotation_id: annotationId,
      },
    });
    setChangeOrderOpen(true);
  };

  const createPunchItemsFromReview = async (review: LeadReviewRecord) => {
    try {
      const response = await qualityApi.createPunchItemsFromAiReview({
        ai_review_id: Number(review.id),
        project_id: lead?.projectId || lead?.id,
        lead_bid_id: lead?.id,
        create_items: true,
      });
      const payload = (response as any)?.data ?? response;
      const created = Array.isArray(payload?.data?.created_ids) ? payload.data.created_ids.length : 0;
      setToast({ open: true, severity: 'success', text: `Created ${created} punch item(s) from this review.` });
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to create punch items from this review.');
    }
  };

  const handleReview = async () => {
    if (!lead) return;
    const images = await leadAttachmentsToImages(lead);
    if (!images.length) {
      setError('No reviewable drawings found for this lead.');
      return;
    }

    aiReviewBus.emit({
      mode: 'construction_review',
      provider: 'local',
      images,
      drawingLabel: lead.title,
      userMessage: leadReviewContext(lead),
      context: leadReviewContext(lead),
      onSave: async () => {
        await leadsApi.runAiReview(lead.id);
        await loadLead();
        await loadReviews();
      },
    });
  };

  const handleStatusChange = async (status: LeadStatus) => {
    if (!lead) return;
    setStatusSaving(true);
    try {
      const response = await leadsApi.updateStatus(lead.id, { status });
      const payload = (response as any)?.data ?? response;
      await loadLead();
      await loadReviews();
      if (status === 'AWARDED' && payload?.data?.handoff?.projectId) {
        setToast({ open: true, severity: 'success', text: 'Award handoff completed. Opening the new project…' });
        navigate(`/project/${payload.data.handoff.projectId}`);
      }
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.message || 'Failed to update lead status');
    } finally {
      setStatusSaving(false);
    }
  };

  const loadVendorPortalSummary = async (companyId: number, companyName?: string) => {
    try {
      setPortalSummaryLoading(true);
      const response = await contactsApi.getCompanyPortal(companyId);
      const payload = (response as any)?.data ?? response;
      const data = payload?.data || payload;
      setVendorPortalSummary({
        companyId,
        companyName: companyName || data?.company?.company_name || 'Vendor',
        portalUrl: data?.portal_url || null,
        company: data?.company || null,
        rfps: Array.isArray(data?.rfps) ? data.rfps : [],
        contacts: Array.isArray(data?.contacts) ? data.contacts : [],
      });
    } catch {
      setVendorPortalSummary({ companyId, companyName: companyName || 'Vendor', portalUrl: null, rfps: [], contacts: [] });
    } finally {
      setPortalSummaryLoading(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!lead) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">{error || 'Lead not found'}</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 }, pb: 4 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2} sx={{ mb: 2 }}>
        <Box>
          <Button startIcon={<ArrowBackIcon />} onClick={() => navigate('/leads')} sx={{ mb: 1 }}>
            Back
          </Button>
          <Typography variant="h5" sx={{ fontWeight: 800 }}>{lead.title}</Typography>
          <Typography variant="body2" color="text.secondary">
            {lead.leadNumber} • {lead.clientName || 'No client'}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} flexWrap="wrap" justifyContent="flex-end">
          <OfflineStatusIndicator compact />
          <Chip label={statusLabel(lead.status)} color={statusChipColor(lead.status)} />
          <Chip label={severityLabel(lead.aiSeverity)} color={severityChipColor(lead.aiSeverity)} />
          {lead.projectId ? (
            <Chip
              label={`Project #${lead.projectId}`}
              color="success"
              variant="outlined"
              onClick={() => navigate(`/project/${lead.projectId}`)}
            />
          ) : null}
          {governmentFlags.map((flag) => (
            <Chip
              key={flag.label}
              label={flag.label}
              color={flag.color}
              variant={flag.active ? 'filled' : 'outlined'}
              sx={{ opacity: flag.active ? 1 : 0.6 }}
            />
          ))}
        </Stack>
      </Stack>

      {error ? <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert> : null}

      <Paper variant="outlined" sx={{ mb: 2, p: 2 }}>
        <Grid container spacing={2}>
          {overviewCards.map((card) => (
            <Grid item xs={12} sm={6} md={3} key={card.label}>
              <Card variant="outlined" sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" color="text.secondary">{card.label}</Typography>
                  <Typography variant="h6" sx={{ fontWeight: 800 }}>{card.value}</Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
          <Grid item xs={12}>
            <Stack spacing={0.5}>
              <Stack direction="row" justifyContent="space-between" alignItems="center">
                <Typography variant="body2" color="text.secondary">Win Probability</Typography>
                <Typography variant="body2" fontWeight={700}>{Math.round(lead.winProbability || 0)}%</Typography>
              </Stack>
              <LinearProgress
                variant="determinate"
                value={Number(lead.winProbability || 0)}
                sx={{
                  height: 10,
                  borderRadius: 999,
                  bgcolor: '#E5E7EB',
                  '& .MuiLinearProgress-bar': { bgcolor: winProbabilityColor(lead.winProbability) },
                }}
              />
            </Stack>
          </Grid>
          <Grid item xs={12}>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap">
              <Select
                size="small"
                value={lead.status}
                onChange={(e) => void handleStatusChange(e.target.value as LeadStatus)}
                sx={{ minWidth: 180 }}
                disabled={statusSaving}
              >
                <MenuItem value="INVITED">Invited</MenuItem>
                <MenuItem value="SUBMITTED">Submitted</MenuItem>
                <MenuItem value="AWARDED">Awarded</MenuItem>
                <MenuItem value="LOST">Lost</MenuItem>
              </Select>
              <Button
                variant="outlined"
                startIcon={<AutoAwesomeIcon />}
                sx={{ color: '#7C3AED', borderColor: '#7C3AED' }}
                onClick={handleReview}
              >
                Run Bid Feasibility Review with Local AI
              </Button>
              <Button variant="outlined" onClick={() => setPortalInviteOpen(true)}>
                Invite to Portal
              </Button>
              {lead.projectId ? (
                <Button variant="outlined" endIcon={<OpenInNewIcon />} onClick={() => navigate(`/project/${lead.projectId}`)}>
                  Open Project
                </Button>
              ) : null}
            </Stack>
          </Grid>
        </Grid>
      </Paper>

      <Paper variant="outlined" sx={{ mb: 2, p: 2 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1.5 }}>
          <Box>
            <Typography variant="h6" fontWeight={800}>
              Vendor Portal
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Invite vendors and review token-based portal activity.
            </Typography>
          </Box>
          <Button variant="contained" onClick={() => setPortalInviteOpen(true)}>
            Invite vendors
          </Button>
        </Stack>

        {portalSummaryLoading ? <LinearProgress sx={{ mb: 1.5 }} /> : null}
        {vendorPortalSummary ? (
          <Grid container spacing={1.5}>
            <Grid item xs={12} md={4}>
              <Card variant="outlined" sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" color="text.secondary">Company</Typography>
                  <Typography variant="subtitle1" fontWeight={800}>{vendorPortalSummary.companyName}</Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                    Portal access: {vendorPortalSummary.company?.portal_access_enabled ? 'Enabled' : 'Prepared'}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    Last activity: {vendorPortalSummary.company?.portal_last_accessed_at ? new Date(vendorPortalSummary.company.portal_last_accessed_at).toLocaleString() : '—'}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={4}>
              <Card variant="outlined" sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" color="text.secondary">Linked RFPs</Typography>
                  <Typography variant="h5" fontWeight={900}>{vendorPortalSummary.rfps?.length || 0}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    Quote status and due dates from the portal dashboard.
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item xs={12} md={4}>
              <Card variant="outlined" sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="caption" color="text.secondary">Contacts</Typography>
                  <Typography variant="h5" fontWeight={900}>{vendorPortalSummary.contacts?.length || 0}</Typography>
                  {vendorPortalSummary.portalUrl ? (
                    <Button href={vendorPortalSummary.portalUrl} target="_blank" rel="noreferrer" sx={{ mt: 1 }}>
                      Open portal link
                    </Button>
                  ) : null}
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        ) : (
          <Alert severity="info">Invite a vendor to view portal activity here.</Alert>
        )}
      </Paper>

      <Paper variant="outlined" sx={{ mb: 2 }}>
        <Tabs value={tab} onChange={(_, next) => setTab(next)} variant="scrollable" scrollButtons="auto">
          {tabLabels.map((label) => <Tab key={label} label={label} />)}
        </Tabs>
      </Paper>

      {tab === 0 && (
        <Stack spacing={2}>
          <Card variant="outlined">
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1 }}>Overview</Typography>
              <Stack spacing={1}>
                <Typography variant="body2"><strong>GC Company:</strong> {lead.gcCompanyName || '—'}</Typography>
                <Typography variant="body2"><strong>Scope Notes:</strong> {lead.scopeNotes || '—'}</Typography>
                <Typography variant="body2"><strong>Government:</strong> {lead.isGovernmentProject ? 'Yes' : 'No'}</Typography>
                <Typography variant="body2"><strong>Prevailing Wage:</strong> {lead.isPrevailingWage ? 'Yes' : 'No'}</Typography>
                <Typography variant="body2"><strong>DBE:</strong> {lead.requiresDbe ? 'Yes' : 'No'}</Typography>
                <Typography variant="body2"><strong>Bonds:</strong> {lead.requiresBonds ? 'Yes' : 'No'}</Typography>
              </Stack>
            </CardContent>
          </Card>
        </Stack>
      )}

      {tab === 1 && (
        <Stack spacing={2}>
          <Alert severity="info">
            DrawingViewer embed is represented here by the review assets below. Use the Local AI button to launch the exact aiReviewBus flow.
          </Alert>
          <Grid container spacing={2}>
            {(lead.attachedDrawings || []).map((attachment, index) => (
              <Grid item xs={12} sm={6} md={4} key={`${attachment.name || attachment.label || index}`}>
                <Card variant="outlined">
                  <CardContent>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {attachment.name || attachment.label || `Drawing ${index + 1}`}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                      {attachment.mime_type || 'attachment'}
                    </Typography>
                    <Stack direction="row" spacing={1} flexWrap="wrap">
                      <Button size="small" variant="outlined" onClick={() => void reviewSingleDrawing(attachment, index)} sx={{ color: '#7C3AED', borderColor: '#7C3AED' }}>
                        Review This Drawing
                      </Button>
                      <Button size="small" variant="text" onClick={() => setSelectedDrawing(toDrawingRecord(attachment, index))}>
                        Open in DrawingViewer
                      </Button>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
            {!lead.attachedDrawings?.length ? (
              <Grid item xs={12}>
                <Alert severity="warning">No drawings attached.</Alert>
              </Grid>
            ) : null}
          </Grid>
        </Stack>
      )}

      {tab === 2 && (
        <Stack spacing={2}>
          {reviews.length ? (
            reviews.map((review) => {
              const metadata = review.metadata || {};
              const severity = metadata.severity || metadata.overall_severity || 'none';
              return (
                <Card key={review.id} variant="outlined">
                  <CardContent>
                    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
                      <Typography variant="subtitle1" fontWeight={700}>{review.description || 'AI Review'}</Typography>
                      <Chip size="small" label={severityLabel(severity)} color={severityChipColor(severity)} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      {review.created_at ? new Date(review.created_at).toLocaleString() : ''}
                    </Typography>
                    {metadata.review_text ? <Typography variant="body2" sx={{ mt: 1 }}>{metadata.review_text}</Typography> : null}
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                      Win Probability: {metadata.win_probability ?? '—'}%
                    </Typography>
                    <Button
                      size="small"
                      variant="outlined"
                      sx={{ mt: 1.5, color: '#7C3AED', borderColor: '#7C3AED' }}
                      onClick={() => launchChangeOrderFromReview(review)}
                    >
                      Create Change Order from This Review
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      sx={{ mt: 1.5, ml: 1, color: '#7C3AED', borderColor: '#7C3AED' }}
                      onClick={() => void createPunchItemsFromReview(review)}
                    >
                      Create Punch Items from This Review
                    </Button>
                  </CardContent>
                </Card>
              );
            })
          ) : (
            <Alert severity="info">No saved AI reviews yet.</Alert>
          )}
        </Stack>
      )}

      {tab === 3 && (
        <Stack spacing={2}>
          <Stack direction="row" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Linked RFP Pricing</Typography>
            <Button variant="outlined" onClick={() => setBidPackageOpen(true)} disabled={!rfps.length}>
              Open Comparison
            </Button>
          </Stack>
          {rfpsLoading ? <CircularProgress size={24} /> : null}
          {rfps.length ? (
            rfps.map((rfp) => (
              <Card key={rfp.id} variant="outlined">
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="center">
                    <Box>
                      <Typography variant="subtitle1" fontWeight={700}>{rfp.title}</Typography>
                      <Typography variant="body2" color="text.secondary">Due {formatDate(rfp.due_date)}</Typography>
                    </Box>
                    <Button endIcon={<OpenInNewIcon />} onClick={() => navigate(`/rfps/${rfp.id}`)}>
                      Open RFP
                    </Button>
                  </Stack>
                </CardContent>
              </Card>
            ))
          ) : (
            <Alert severity="info">No RFPs linked to this lead yet.</Alert>
          )}
        </Stack>
      )}

      {tab === 4 && (
        <Stack spacing={2}>
          <Typography variant="h6">Notes & History</Typography>
          <Card variant="outlined">
            <CardContent>
              <Typography variant="body2">Created {formatDate(lead.createdAt)} • Updated {formatDate(lead.updatedAt)}</Typography>
            </CardContent>
          </Card>
        </Stack>
      )}

      {tab === 5 && (
        <PunchListTab projectId={lead.projectId ?? lead.id} leadBidId={lead.id} />
      )}

      <BidPackageDialog
        open={bidPackageOpen}
        projectName={lead.title}
        loading={false}
        error={null}
        rfps={rfps}
        onClose={() => setBidPackageOpen(false)}
        onConfirm={async (_payload: BidPackageDialogPayload) => {
          setBidPackageOpen(false);
        }}
      />

      <DrawingViewer
        open={Boolean(selectedDrawing)}
        drawing={selectedDrawing}
        onClose={() => setSelectedDrawing(null)}
      />

      <Snackbar
        open={toast.open}
        autoHideDuration={4500}
        onClose={() => setToast((prev) => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert severity={toast.severity} variant="filled" onClose={() => setToast((prev) => ({ ...prev, open: false }))}>
          {toast.text}
        </Alert>
      </Snackbar>

      <NewChangeOrderModal
        open={changeOrderOpen}
        projectId={lead.projectId ?? undefined}
        leadBidId={lead.id}
        defaultAnnotationId={changeOrderDefaults.annotationId ?? null}
        defaultTitle={changeOrderDefaults.title}
        defaultOriginalAmount={changeOrderDefaults.originalAmount}
        defaultRevisedAmount={changeOrderDefaults.revisedAmount}
        defaultReason={changeOrderDefaults.reason}
        onClose={() => setChangeOrderOpen(false)}
        onCreated={() => {
          setToast({ open: true, severity: 'success', text: 'Change order created from AI review.' });
        }}
      />
      <PortalInviteModal
        open={portalInviteOpen}
        onClose={() => setPortalInviteOpen(false)}
        title="Invite vendors to portal"
        subtitle="Generate portal access for subcontractors or vendors and review the token summary after invite."
        onInvited={(payload) => {
          setToast({ open: true, severity: 'success', text: `Portal invite prepared for ${payload.companyName}` });
          void loadVendorPortalSummary(payload.companyId, payload.companyName);
          setPortalInviteOpen(false);
        }}
      />
    </Box>
  );
};

export default LeadDetailPage;
