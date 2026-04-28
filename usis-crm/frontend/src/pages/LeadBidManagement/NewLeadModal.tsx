import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { contactsApi, leadsApi } from '../../services/api';
import type { LeadFormPayload } from '../../types/lead';

interface CompanyOption {
  id: number;
  company_name: string;
  company_type?: string | null;
  email?: string | null;
}

interface NewLeadModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}

const NewLeadModal: React.FC<NewLeadModalProps> = ({ open, onClose, onCreated }) => {
  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [estimatedValue, setEstimatedValue] = useState('');
  const [scopeNotes, setScopeNotes] = useState('');
  const [gcOptions, setGcOptions] = useState<CompanyOption[]>([]);
  const [gcCompany, setGcCompany] = useState<CompanyOption | null>(null);
  const [loadingCompanies, setLoadingCompanies] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queueAiReview, setQueueAiReview] = useState(true);
  const [isGovernmentProject, setIsGovernmentProject] = useState(false);
  const [isPrevailingWage, setIsPrevailingWage] = useState(false);
  const [requiresDbe, setRequiresDbe] = useState(false);
  const [requiresBonds, setRequiresBonds] = useState(false);
  const [attachments, setAttachments] = useState<Array<{ data_url: string; name?: string; mime_type?: string }>>([]);

  const loadCompanies = async () => {
    setLoadingCompanies(true);
    try {
      const response = await contactsApi.listCompanies({});
      const payload = (response as any)?.data ?? response;
      const records = Array.isArray(payload?.data) ? payload.data : Array.isArray(payload) ? payload : [];
      const filtered = records.filter((company: any) => {
        const type = String(company.company_type || '').toLowerCase();
        const name = String(company.company_name || '').toLowerCase();
        return type.includes('contract') || type.includes('general') || name.includes('contractor') || name.includes('general');
      });
      setGcOptions(filtered.map((company: any) => ({
        id: Number(company.id),
        company_name: String(company.company_name || ''),
        company_type: company.company_type,
        email: company.email,
      })));
    } catch {
      setGcOptions([]);
    } finally {
      setLoadingCompanies(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadCompanies();
    }
  }, [open]);

  const reset = () => {
    setTitle('');
    setClientName('');
    setDueDate('');
    setEstimatedValue('');
    setScopeNotes('');
    setGcCompany(null);
    setError(null);
    setQueueAiReview(true);
    setIsGovernmentProject(false);
    setIsPrevailingWage(false);
    setRequiresDbe(false);
    setRequiresBonds(false);
    setAttachments([]);
  };

  const canSubmit = useMemo(() => title.trim().length > 0, [title]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList?.length) return;
    const files = await Promise.all(
      Array.from(fileList).map(
        (file) =>
          new Promise<{ data_url: string; name?: string; mime_type?: string }>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve({ data_url: String(reader.result || ''), name: file.name, mime_type: file.type || 'application/octet-stream' });
            reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
            reader.readAsDataURL(file);
          })
      )
    );
    setAttachments((prev) => [...prev, ...files]);
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const payload: LeadFormPayload = {
        title: title.trim(),
        clientName: clientName.trim() || undefined,
        gcCompanyId: gcCompany?.id || undefined,
        dueDate: dueDate || undefined,
        estimatedValue: Number(estimatedValue || 0),
        scopeNotes: scopeNotes.trim() || undefined,
        isGovernmentProject,
        isPrevailingWage,
        requiresDbe,
        requiresBonds,
        attachedDrawings: attachments,
        queueAiReview,
      };
      await leadsApi.create({
        ...payload,
        gc_company_id: payload.gcCompanyId,
        attached_drawings: payload.attachedDrawings,
        queue_ai_review: payload.queueAiReview,
      });
      reset();
      onCreated();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error || err?.response?.data?.message || err?.message || 'Failed to create lead');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={submitting ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>New Lead</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error ? <Alert severity="error">{error}</Alert> : null}

          <TextField label="Title" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth required />
          <TextField label="Client Name" value={clientName} onChange={(e) => setClientName(e.target.value)} fullWidth />

          <Autocomplete
            options={gcOptions}
            value={gcCompany}
            onChange={(_, value) => setGcCompany(value)}
            loading={loadingCompanies}
            getOptionLabel={(option) => option.company_name || ''}
            renderInput={(params) => <TextField {...params} label="GC Company" placeholder="General contractor" />}
            isOptionEqualToValue={(option, value) => option.id === value.id}
          />

          <Grid container spacing={2}>
            <Grid item xs={12} sm={6}>
              <TextField label="Due Date" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} fullWidth InputLabelProps={{ shrink: true }} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Estimated Value" type="number" value={estimatedValue} onChange={(e) => setEstimatedValue(e.target.value)} fullWidth inputProps={{ min: 0, step: 1000 }} />
            </Grid>
          </Grid>

          <TextField label="Scope Notes" value={scopeNotes} onChange={(e) => setScopeNotes(e.target.value)} fullWidth multiline minRows={3} />

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 1 }}>Drawings / Bid Files</Typography>
            <Button component="label" variant="outlined" sx={{ mb: 1 }}>
              Upload files
              <input hidden type="file" multiple accept="image/*,.pdf" onChange={(e) => void handleFiles(e.target.files)} />
            </Button>
            {attachments.length ? (
              <Typography variant="body2" color="text.secondary">{attachments.length} attachment(s) ready.</Typography>
            ) : (
              <Typography variant="body2" color="text.secondary">Attach drawings or photos to enable Local AI review.</Typography>
            )}
          </Box>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexWrap="wrap">
            <FormControlLabel control={<Checkbox checked={queueAiReview} onChange={(e) => setQueueAiReview(e.target.checked)} />} label="Queue AI review after save" />
            <FormControlLabel control={<Checkbox checked={isGovernmentProject} onChange={(e) => setIsGovernmentProject(e.target.checked)} />} label="Government project" />
            <FormControlLabel control={<Checkbox checked={isPrevailingWage} onChange={(e) => setIsPrevailingWage(e.target.checked)} />} label="Prevailing wage" />
            <FormControlLabel control={<Checkbox checked={requiresDbe} onChange={(e) => setRequiresDbe(e.target.checked)} />} label="DBE" />
            <FormControlLabel control={<Checkbox checked={requiresBonds} onChange={(e) => setRequiresBonds(e.target.checked)} />} label="Bonds" />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={submitting}>Cancel</Button>
        <Button variant="contained" onClick={() => void handleSubmit()} disabled={!canSubmit || submitting}>
          {submitting ? 'Saving…' : 'Create Lead'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default NewLeadModal;
