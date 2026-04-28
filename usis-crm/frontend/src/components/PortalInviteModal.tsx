import React from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { contactsApi } from '../services/api';

export interface PortalInviteCompanyOption {
  id: number;
  company_name: string;
  company_type?: string | null;
  email?: string | null;
  portal_access_enabled?: boolean;
}

interface PortalInviteModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  onInvited?: (payload: { companyId: number; companyName: string; portalUrl?: string | null; portalToken?: string | null }) => void;
}

const PortalInviteModal: React.FC<PortalInviteModalProps> = ({ open, onClose, title = 'Invite to Portal', subtitle, onInvited }) => {
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [options, setOptions] = React.useState<PortalInviteCompanyOption[]>([]);
  const [selected, setSelected] = React.useState<PortalInviteCompanyOption[]>([]);
  const [note, setNote] = React.useState('');
  const [results, setResults] = React.useState<Array<{ companyId: number; companyName: string; portalUrl?: string | null; portalToken?: string | null }>>([]);

  const loadCompanies = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await contactsApi.listCompanies({ type: ['vendor', 'subcontractor'], is_active: true });
      const payload = (response as any)?.data ?? response;
      const data = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      setOptions(
        data.map((row: any) => ({
          id: Number(row.id),
          company_name: String(row.company_name || 'Unknown Company'),
          company_type: row.company_type,
          email: row.email,
          portal_access_enabled: Boolean(row.portal_access_enabled),
        }))
      );
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to load companies.');
      setOptions([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (open) {
      void loadCompanies();
    } else {
      setSelected([]);
      setNote('');
      setResults([]);
      setError(null);
    }
  }, [loadCompanies, open]);

  const submit = async () => {
    if (!selected.length) return;
    try {
      setSaving(true);
      setError(null);
      const nextResults: Array<{ companyId: number; companyName: string; portalUrl?: string | null; portalToken?: string | null }> = [];
      for (const company of selected) {
        const response = await contactsApi.inviteCompanyPortal(company.id, { note: note.trim() || undefined, regenerate_token: false });
        const payload = (response as any)?.data ?? response;
        const data = payload?.data || payload;
        const entry = {
          companyId: company.id,
          companyName: company.company_name,
          portalUrl: data?.portal_url || null,
          portalToken: data?.portal_token || null,
        };
        nextResults.push(entry);
        onInvited?.(entry);
      }
      setResults(nextResults);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to prepare portal invite.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{title}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            {subtitle || 'Select one or more vendors or subcontractors to grant portal access and generate a secure token.'}
          </Typography>

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Autocomplete
            multiple
            options={options}
            loading={loading}
            value={selected}
            onChange={(_, value) => setSelected(value)}
            getOptionLabel={(option) => `${option.company_name}${option.company_type ? ` • ${option.company_type}` : ''}`}
            isOptionEqualToValue={(option, value) => option.id === value.id}
            renderInput={(params) => <TextField {...params} label="Companies" placeholder="Select vendors" />}
          />

          <TextField
            label="Invite note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            multiline
            minRows={3}
            placeholder="Optional branded note that will accompany the invite."
            fullWidth
          />

          {results.length ? (
            <Stack spacing={1}>
              <Divider />
              <Typography variant="subtitle2" fontWeight={800}>
                Generated portal links
              </Typography>
              {results.map((result) => (
                <Box key={result.companyId} sx={{ p: 1.5, bgcolor: 'rgba(17,24,39,0.03)', borderRadius: 2 }}>
                  <Typography variant="body2" fontWeight={700}>
                    {result.companyName}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ wordBreak: 'break-all' }}>
                    {result.portalUrl || result.portalToken || 'Portal access prepared'}
                  </Typography>
                </Box>
              ))}
            </Stack>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        <Button variant="contained" onClick={submit} disabled={saving || !selected.length}>
          {saving ? 'Inviting…' : 'Invite selected'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default PortalInviteModal;
