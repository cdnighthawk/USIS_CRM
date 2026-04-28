import React from 'react';
import {
  Box, Typography, Divider, Chip, Alert, Button,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import Grid from '@mui/material/GridLegacy';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

interface Props {
  onboarding: any;
  stepData: Record<string, Record<string, any>>;
  answers: Record<number, string>;
  questions: any[];
  documents: any[];
  signatureData: string | null;
  submitting: boolean;
  onSubmit: () => void;
}

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <Box sx={{ mb: 3 }}>
    <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 1 }}>{title}</Typography>
    {children}
    <Divider sx={{ mt: 2 }} />
  </Box>
);

const Row: React.FC<{ label: string; value?: any }> = ({ label, value }) => (
  <Grid item xs={6}>
    <Typography variant="caption" sx={{ color: '#888' }}>{label}</Typography>
    <Typography variant="body2" fontWeight={500} sx={{ color: value ? '#1C2B4A' : '#BBB' }}>
      {value || '—'}
    </Typography>
  </Grid>
);

const StepReview: React.FC<Props> = ({ onboarding, stepData, answers, questions, documents, signatureData, submitting, onSubmit }) => {
  const pi = stepData['personal_info'] || {};
  const tax = stepData['tax_withholding'] || {};
  const dd = stepData['direct_deposit'] || {};

  const requiredDocTypes = ['i9', 'w4', 'handbook_ack'];
  const missingDocs = requiredDocTypes.filter(t => !documents.find(d => d.document_type === t && (d.status === 'completed' || d.status === 'verified')));

  const missingTax = !tax['federal_filing_status'];
  const missingSignature = !signatureData;

  const hasBlockers = missingDocs.length > 0 || missingTax || missingSignature;

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>Review & Submit</Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        Review your submission below. Once submitted, HR will be notified to complete your onboarding file.
      </Typography>

      {hasBlockers && (
        <Alert severity="warning" icon={<WarningAmberIcon />} sx={{ mb: 3 }}>
          <strong>Please complete the following before submitting:</strong>
          <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
            {missingTax && <li>Federal filing status (Tax Withholding step)</li>}
            {missingDocs.map(t => <li key={t}>Missing required document: <strong>{t.toUpperCase()}</strong></li>)}
            {missingSignature && <li>Digital signature (Signature step)</li>}
          </ul>
        </Alert>
      )}

      <Section title="Personal Information">
        <Grid container spacing={1.5}>
          <Row label="Full Name" value={`${pi['first_name'] || onboarding?.first_name || ''} ${pi['last_name'] || onboarding?.last_name || ''}`.trim()} />
          <Row label="Email" value={pi['email'] || onboarding?.contact_email} />
          <Row label="Phone" value={pi['phone'] || onboarding?.phone} />
          <Row label="Date of Birth" value={pi['date_of_birth']} />
          <Row label="Home Address" value={[pi['home_address_street'], pi['home_address_city'], pi['home_address_state'], pi['home_address_zip']].filter(Boolean).join(', ')} />
          <Row label="Emergency Contact" value={pi['emergency_name'] ? `${pi['emergency_name']} (${pi['emergency_relationship'] || ''}) ${pi['emergency_phone'] || ''}` : undefined} />
        </Grid>
      </Section>

      <Section title="Tax Withholding">
        <Grid container spacing={1.5}>
          <Row label="Federal Filing Status" value={tax['federal_filing_status']} />
          <Row label="Additional Federal Withholding" value={tax['federal_additional_withholding'] ? `$${tax['federal_additional_withholding']}` : undefined} />
          {tax['ca_filing_status'] && <Row label="CA Filing Status" value={tax['ca_filing_status']} />}
          {tax['ca_allowances'] !== undefined && <Row label="CA Allowances" value={String(tax['ca_allowances'])} />}
        </Grid>
      </Section>

      <Section title="Direct Deposit">
        {dd['skip_direct_deposit']
          ? <Typography variant="body2" sx={{ color: '#666' }}>Paper check requested.</Typography>
          : (
            <Grid container spacing={1.5}>
              <Row label="Bank" value={dd['bank_name']} />
              <Row label="Account Type" value={dd['account_type']} />
              <Row label="Routing Number" value={dd['routing_number'] ? `•••${dd['routing_number'].slice(-4)}` : undefined} />
              <Row label="Account Number" value={dd['account_number'] ? `••••${dd['account_number'].slice(-4)}` : undefined} />
            </Grid>
          )}
      </Section>

      <Section title="Documents">
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
          {['i9', 'w4', 'ca_de4', 'handbook_ack', 'offer_letter', 'nda'].map(type => {
            const doc = documents.find(d => d.document_type === type);
            const done = doc && (doc.status === 'completed' || doc.status === 'verified');
            return (
              <Chip
                key={type}
                icon={done ? <CheckCircleIcon /> : <WarningAmberIcon />}
                label={type.toUpperCase()}
                size="small"
                sx={{
                  bgcolor: done ? '#E8F5E9' : '#FFF3E0',
                  color: done ? '#2E7D32' : '#E65100',
                  fontWeight: 600,
                }}
              />
            );
          })}
        </Box>
      </Section>

      {questions.length > 0 && (
        <Section title="Questionnaire Answers">
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {questions.map(q => (
              <Box key={q.id}>
                <Typography variant="caption" sx={{ color: '#888' }}>{q.question_text}</Typography>
                <Typography variant="body2" fontWeight={500} sx={{ color: answers[q.id] ? '#1C2B4A' : '#BBB' }}>
                  {answers[q.id] || '—'}
                </Typography>
              </Box>
            ))}
          </Box>
        </Section>
      )}

      <Section title="Signature">
        {signatureData
          ? (
            <Box>
              <img src={signatureData} alt="Your signature" style={{ maxWidth: 320, border: '1px solid #DDE3EE', borderRadius: 8 }} />
              <Typography variant="caption" sx={{ color: '#388E3C', display: 'block', mt: 0.5 }}>✓ Signature on file</Typography>
            </Box>
          )
          : <Alert severity="warning" sx={{ fontSize: '0.8rem' }}>No signature — please go back to the Signature step.</Alert>
        }
      </Section>

      <Box sx={{ mt: 2, pt: 2 }}>
        <Button
          variant="contained" size="large" disabled={hasBlockers || submitting}
          onClick={onSubmit}
          sx={{
            bgcolor: '#1C2B4A', color: '#FFFFFF', px: 5, py: 1.5, fontSize: '1rem', fontWeight: 700,
            '&:hover': { bgcolor: '#2A3F6A' },
          }}
        >
          {submitting ? 'Submitting…' : 'Submit Onboarding'}
        </Button>
        <Typography variant="caption" sx={{ color: '#888', display: 'block', mt: 1 }}>
          By submitting you confirm all provided information is accurate.
        </Typography>
      </Box>
    </Box>
  );
};

export default StepReview;

