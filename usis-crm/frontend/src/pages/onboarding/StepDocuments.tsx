import React, { useRef, useState } from 'react';
import {
  Box, Typography, Button, Chip, Alert, LinearProgress,
  List, ListItem, ListItemIcon, ListItemText, ListItemSecondaryAction,
} from '@mui/material';
import UploadFileIcon from '@mui/icons-material/UploadFile';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import HourglassEmptyIcon from '@mui/icons-material/HourglassEmpty';
import { publicOnboardingApi } from '../../services/api';

interface DocDef {
  type: string;
  label: string;
  required: boolean;
  description: string;
}

const REQUIRED_DOCS: DocDef[] = [
  { type: 'i9', label: 'Form I-9 — Employment Eligibility', required: true, description: 'Upload your completed I-9 with supporting identity documents (passport, driver license + SSN card, etc.)' },
  { type: 'w4', label: 'Signed W-4 Form', required: true, description: 'Upload a signed copy of your federal W-4 (can be handwritten or electronic).' },
  { type: 'handbook_ack', label: 'Employee Handbook Acknowledgment', required: true, description: 'Upload signed acknowledgment that you have received and read the employee handbook.' },
  { type: 'offer_letter', label: 'Signed Offer Letter', required: false, description: 'Upload your countersigned offer letter if not already on file.' },
  { type: 'nda', label: 'Confidentiality / NDA Agreement', required: false, description: 'Upload signed NDA if applicable to your role.' },
];

interface Props {
  token: string;
  documents: any[];
  onDocumentsUpdated: (docs: any[]) => void;
}

const StepDocuments: React.FC<Props> = ({ token, documents, onDocumentsUpdated }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeType, setActiveType] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [generatingForm, setGeneratingForm] = useState<'i9' | 'w4' | 'ca_de4' | null>(null);

  const getDocStatus = (type: string) => documents.find(d => d.document_type === type)?.status || null;

  const handleUploadClick = (type: string) => {
    setActiveType(type);
    setUploadError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeType) return;
    setUploading(true);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('document_type', activeType);
      const res = await publicOnboardingApi.uploadDocument(token, fd);
      const saved = res?.data || res;
      const existing = documents.filter(d => d.document_type !== saved.document_type);
      onDocumentsUpdated([...existing, saved]);
      setInfoMsg(`${activeType.toUpperCase()} uploaded successfully.`);
    } catch (err: any) {
      setUploadError(err?.response?.data?.message || 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGeneratePrefill = async (formType: 'i9' | 'w4' | 'ca_de4') => {
    setGeneratingForm(formType);
    setUploadError(null);
    setInfoMsg(null);
    try {
      const generated = await publicOnboardingApi.generatePrefillPdf(token, formType);
      const fileName = generated?.data?.file_name || generated?.file_name;
      if (!fileName) throw new Error('No file generated');

      const blobRes = await publicOnboardingApi.downloadGeneratedForm(token, fileName);
      const blob = blobRes.data;
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.URL.revokeObjectURL(url);

      setInfoMsg(`${formType.toUpperCase()} pre-filled PDF downloaded. Complete and upload it back here.`);
    } catch (err: any) {
      setUploadError(err?.response?.data?.message || err?.message || `Failed to generate ${formType.toUpperCase()} PDF.`);
    } finally {
      setGeneratingForm(null);
    }
  };

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>
        Documents & Acknowledgments
      </Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Upload required and optional documents below. Accepted formats: PDF, JPEG, PNG, DOC, DOCX (max 10 MB each).
      </Typography>

      {uploading && <LinearProgress sx={{ mb: 2 }} />}
      {uploadError && <Alert severity="error" sx={{ mb: 2 }}>{uploadError}</Alert>}
      {infoMsg && <Alert severity="success" sx={{ mb: 2 }}>{infoMsg}</Alert>}

      <Box sx={{ mb: 2, p: 1.5, border: '1px dashed #D4DCEC', borderRadius: 2, backgroundColor: '#F8FAFE' }}>
        <Typography variant="caption" sx={{ color: '#555', display: 'block', mb: 1 }}>
          Need a starter form? Generate a pre-filled PDF and complete electronically.
        </Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          <Button size="small" variant="outlined" disabled={!!generatingForm} onClick={() => handleGeneratePrefill('i9')}>
            {generatingForm === 'i9' ? 'Generating I-9…' : 'Generate I-9 PDF'}
          </Button>
          <Button size="small" variant="outlined" disabled={!!generatingForm} onClick={() => handleGeneratePrefill('w4')}>
            {generatingForm === 'w4' ? 'Generating W-4…' : 'Generate W-4 PDF'}
          </Button>
          <Button size="small" variant="outlined" disabled={!!generatingForm} onClick={() => handleGeneratePrefill('ca_de4')}>
            {generatingForm === 'ca_de4' ? 'Generating DE 4…' : 'Generate CA DE 4 PDF'}
          </Button>
        </Box>
      </Box>

      <input ref={fileInputRef} type="file" hidden accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={handleFileChange} />

      <List disablePadding>
        {REQUIRED_DOCS.map(doc => {
          const status = getDocStatus(doc.type);
          const isDone = status === 'completed' || status === 'verified';
          return (
            <ListItem
              key={doc.type}
              alignItems="flex-start"
              sx={{
                border: '1px solid',
                borderColor: isDone ? '#C8E6C9' : doc.required ? '#F5E0A0' : '#DDE3EE',
                borderRadius: 2,
                mb: 1.5,
                background: isDone ? '#F1FBF2' : '#FAFBFC',
                px: 2,
                py: 1.5,
              }}
            >
              <ListItemIcon sx={{ minWidth: 36, mt: 0.5 }}>
                {isDone
                  ? <CheckCircleIcon sx={{ color: '#388E3C' }} />
                  : <HourglassEmptyIcon sx={{ color: doc.required ? 'primary.main' : '#AAAAAA' }} />
                }
              </ListItemIcon>
              <ListItemText
                primary={
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" fontWeight={600}>{doc.label}</Typography>
                    {doc.required && <Chip label="Required" size="small" sx={{ fontSize: 10, height: 18, bgcolor: '#FFF3CD', color: '#7A6000' }} />}
                    {isDone && <Chip label="Uploaded" size="small" sx={{ fontSize: 10, height: 18, bgcolor: '#C8E6C9', color: '#1B5E20' }} />}
                  </Box>
                }
                secondary={<Typography variant="caption" sx={{ color: '#666', lineHeight: 1.5 }}>{doc.description}</Typography>}
              />
              <ListItemSecondaryAction>
                <Button
                  size="small"
                  variant={isDone ? 'outlined' : 'contained'}
                  startIcon={<UploadFileIcon />}
                  onClick={() => handleUploadClick(doc.type)}
                  disabled={uploading}
                  sx={{
                    bgcolor: isDone ? undefined : '#1C2B4A',
                    '&:hover': { bgcolor: isDone ? undefined : '#2A3F6A' },
                    fontSize: '0.75rem',
                  }}
                >
                  {isDone ? 'Replace' : 'Upload'}
                </Button>
              </ListItemSecondaryAction>
            </ListItem>
          );
        })}
      </List>
    </Box>
  );
};

export default StepDocuments;

