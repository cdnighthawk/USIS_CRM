import type { LeadAttachment, LeadBid, LeadSeverity } from '../../types/lead';

export const formatCurrency = (value?: number | null) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(value || 0));

export const formatDate = (value?: string | null) => {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString();
  } catch {
    return value;
  }
};

export const statusLabel = (status?: string | null) => (status || 'INVITED').toUpperCase();

export const statusChipColor = (status?: string | null): 'default' | 'info' | 'warning' | 'success' | 'error' => {
  const s = statusLabel(status);
  if (s === 'SUBMITTED') return 'info';
  if (s === 'AWARDED') return 'success';
  if (s === 'LOST') return 'error';
  return 'warning';
};

export const severityChipColor = (severity?: LeadSeverity | string | null): 'default' | 'error' | 'warning' | 'info' | 'success' => {
  const s = String(severity || 'none').toLowerCase();
  if (s === 'critical') return 'error';
  if (s === 'major') return 'warning';
  if (s === 'minor') return 'info';
  if (s === 'observation') return 'success';
  return 'default';
};

export const severityLabel = (severity?: LeadSeverity | string | null) => {
  const s = String(severity || 'none').toLowerCase();
  if (s === 'none') return 'None';
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const winProbabilityColor = (value?: number | null) => {
  const score = Number(value || 0);
  if (score >= 70) return '#15803D';
  if (score >= 40) return '#D97706';
  return '#DC2626';
};

export const leadReviewContext = (lead: LeadBid) =>
  `Bid Feasibility Review – ${lead.title} (${lead.leadNumber}). Finish trades focus: scope gaps, CBC 2025/2026, Title 24, prevailing wage, DBE, ROM pricing.`;

export const attachmentToPossibleImage = async (attachment: LeadAttachment): Promise<{ data_url: string; name?: string; mime_type?: string } | null> => {
  const directDataUrl = attachment.data_url;
  if (directDataUrl && directDataUrl.startsWith('data:image/')) {
    return { data_url: directDataUrl, name: attachment.name || attachment.label, mime_type: attachment.mime_type || 'image/png' };
  }

  const candidate = attachment.url || attachment.file_path || attachment.path;
  if (!candidate) return null;

  const resolvedUrl = candidate.startsWith('http://') || candidate.startsWith('https://')
    ? candidate
    : candidate.startsWith('/')
      ? `${window.location.origin}${candidate}`
      : `${window.location.origin}/${candidate.replace(/^\/+/, '')}`;

  try {
    const response = await fetch(resolvedUrl, { credentials: 'include' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const mime_type = blob.type || attachment.mime_type || 'image/png';
    if (!mime_type.startsWith('image/')) return null;
    const data_url = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read attachment'));
      reader.readAsDataURL(blob);
    });
    return { data_url, name: attachment.name || attachment.label, mime_type };
  } catch {
    return null;
  }
};

export const leadAttachmentsToImages = async (lead: LeadBid) => {
  const list = Array.isArray(lead.attachedDrawings) ? lead.attachedDrawings : [];
  const converted = await Promise.all(list.map((attachment) => attachmentToPossibleImage(attachment)));
  return converted.filter(Boolean) as Array<{ data_url: string; name?: string; mime_type?: string }>;
};
