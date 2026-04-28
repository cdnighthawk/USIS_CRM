import React, { useState, useEffect, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import {
  Box, Typography, Stepper, Step, StepLabel, StepContent,
  Button, CircularProgress, Alert, LinearProgress, Snackbar,
  Chip, Divider,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LockIcon from '@mui/icons-material/Lock';
import { publicOnboardingApi } from '../services/api';

import StepWelcome from './onboarding/StepWelcome';
import StepPersonalInfo from './onboarding/StepPersonalInfo';
import StepTaxWithholding from './onboarding/StepTaxWithholding';
import StepDirectDeposit from './onboarding/StepDirectDeposit';
import StepDocuments from './onboarding/StepDocuments';
import StepQuestions from './onboarding/StepQuestions';
import StepSignature from './onboarding/StepSignature';
import StepReview from './onboarding/StepReview';

// ────────────────────────────────────────────────────────────────────────────
// Constants
// ────────────────────────────────────────────────────────────────────────────

const STEPS = [
  { id: 'welcome',        label: 'Welcome',             stepKey: null },
  { id: 'personal_info',  label: 'Personal Information', stepKey: 'personal_info' },
  { id: 'tax_withholding',label: 'Tax Withholding',      stepKey: 'tax_withholding' },
  { id: 'direct_deposit', label: 'Direct Deposit',       stepKey: 'direct_deposit' },
  { id: 'documents',      label: 'Documents',            stepKey: 'documents' },
  { id: 'questions',      label: 'New Hire Questions',   stepKey: 'answers' },
  { id: 'signature',      label: 'Digital Signature',    stepKey: 'signature' },
  { id: 'review',         label: 'Review & Submit',      stepKey: null },
] as const;

const USMA_NAVY = '#1C2B4A';
const USMA_GOLD = 'primary.main';

// ────────────────────────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────────────────────────

const OnboardingPortalPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [onboarding, setOnboarding] = useState<any>(null);
  const [activeStep, setActiveStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [snack, setSnack] = useState<string | null>(null);

  // Per-step form data
  const [stepData, setStepData] = useState<Record<string, Record<string, any>>>({});
  // Q&A
  const [answers, setAnswers] = useState<Record<number, string>>({});
  // Signature
  const [signatureData, setSignatureData] = useState<string | null>(null);
  // Documents (live list)
  const [documents, setDocuments] = useState<any[]>([]);
  // Validation errors
  const [errors, setErrors] = useState<Record<string, string>>({});

  // ── Load onboarding ──────────────────────────────────────────────────────

  useEffect(() => {
    if (!token) { setErrorMsg('No onboarding token provided.'); setLoading(false); return; }
    (async () => {
      try {
        const res = await publicOnboardingApi.getByToken(token);
        const data = res.data?.data;
        if (!data) throw new Error(res.data?.message || 'Invalid or expired link');

        setOnboarding(data);
        setDocuments(data.documents || []);

        // Pre-populate step data from existing profile fields
        const pi = data.personal_info || {};
        const tax = data.tax_withholding || {};
        const payroll = data.payroll_info || {};
        const nhd = data.new_hire_data || {};

        setStepData({
          personal_info: {
            first_name: data.first_name || '',
            last_name: data.last_name || '',
            email: data.contact_email || '',
            phone: data.phone || '',
            mobile: data.mobile || '',
            preferred_name: pi.preferred_name || '',
            date_of_birth: pi.date_of_birth || '',
            home_address_street: pi.home_address?.street || '',
            home_address_city: pi.home_address?.city || '',
            home_address_state: pi.home_address?.state || '',
            home_address_zip: pi.home_address?.zip || '',
            home_address_country: pi.home_address?.country || 'USA',
            emergency_name: pi.emergency_contact?.name || '',
            emergency_relationship: pi.emergency_contact?.relationship || '',
            emergency_phone: pi.emergency_contact?.phone || '',
            emergency_email: pi.emergency_contact?.email || '',
            ...((nhd as any)['personal_info'] || {}),
          },
          tax_withholding: {
            federal_filing_status: tax.federal_filing_status || '',
            multiple_jobs_amount: tax.multiple_jobs_amount || '',
            dependents_amount: tax.dependents_amount || '',
            other_income: tax.other_income || '',
            deductions_amount: tax.deductions_amount || '',
            federal_additional_withholding: tax.federal_additional_withholding || '',
            federal_exempt: tax.federal_exempt || false,
            ca_filing_status: tax.ca_filing_status || '',
            ca_allowances: tax.ca_allowances ?? '',
            ca_additional_withholding: tax.ca_additional_withholding || '',
            ca_exempt: tax.ca_exempt || false,
            ...((nhd as any)['tax_withholding'] || {}),
          },
          direct_deposit: {
            skip_direct_deposit: payroll.direct_deposit?.skip || false,
            bank_name: payroll.direct_deposit?.bank_name || '',
            routing_number: payroll.direct_deposit?.routing_number || '',
            account_number: '',
            account_number_confirm: '',
            account_type: payroll.direct_deposit?.account_type || '',
            ...((nhd as any)['direct_deposit'] || {}),
          },
        });

        // Pre-fill answers
        if (data.answers?.length) {
          const ans: Record<number, string> = {};
          data.answers.forEach((a: any) => { ans[a.question_id] = a.answer_text || ''; });
          setAnswers(ans);
        }

        if (data.completed_by_new_hire) setCompleted(true);
      } catch (err: any) {
        setErrorMsg(err?.response?.data?.message || err?.message || 'This onboarding link is invalid or has expired.');
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  // ── Field helpers ────────────────────────────────────────────────────────

  const handleStepField = useCallback((step: string, field: string, value: any) => {
    setStepData(prev => ({ ...prev, [step]: { ...(prev[step] || {}), [field]: value } }));
    if (errors[field]) setErrors(prev => { const e = { ...prev }; delete e[field]; return e; });
  }, [errors]);

  const handleAnswerChange = useCallback((qId: number, value: string) => {
    setAnswers(prev => ({ ...prev, [qId]: value }));
  }, []);

  // ── Validate step before advancing ──────────────────────────────────────

  const validateStep = (stepIndex: number): boolean => {
    const errs: Record<string, string> = {};
    const data = stepData[STEPS[stepIndex]?.id] || {};

    if (stepIndex === 1) {
      if (!data['first_name']?.trim()) errs['first_name'] = 'Required';
      if (!data['last_name']?.trim()) errs['last_name'] = 'Required';
      if (!data['emergency_name']?.trim()) errs['emergency_name'] = 'Required';
      if (!data['emergency_phone']?.trim()) errs['emergency_phone'] = 'Required';
    }
    if (stepIndex === 2) {
      if (!data['federal_filing_status']) errs['federal_filing_status'] = 'Federal filing status is required';
      const isCA = (() => {
        const state = (data['home_address_state'] || '').toUpperCase();
        const wl = (onboarding?.employment_details?.work_location || '').toUpperCase();
        return state === 'CA' || wl.includes('CA');
      })();
      if (isCA && !data['ca_filing_status']) errs['ca_filing_status'] = 'CA filing status is required for California employees';
      if (isCA && data['ca_allowances'] === '') errs['ca_allowances'] = 'CA allowances required (enter 0 if unsure)';
    }
    if (stepIndex === 3) {
      if (!data['skip_direct_deposit']) {
        if (!data['bank_name']?.trim()) errs['bank_name'] = 'Required';
        if (!/^\d{9}$/.test(data['routing_number'] || '')) errs['routing_number'] = 'Must be a 9-digit number';
        if (!data['account_number']?.trim()) errs['account_number'] = 'Required';
        if (data['account_number'] !== data['account_number_confirm']) errs['account_number_confirm'] = 'Account numbers do not match';
        if (!data['account_type']) errs['account_type'] = 'Required';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // ── Save current step to backend ─────────────────────────────────────────

  const saveCurrentStep = async (stepIndex: number) => {
    const step = STEPS[stepIndex];
    if (!step.stepKey || !token) return;
    setSaving(true);
    try {
      if (step.id === 'questions') {
        const answersArr = Object.entries(answers).map(([qId, val]) => ({ question_id: Number(qId), answer_text: val, answer_value: val }));
        await publicOnboardingApi.saveStep(token, 'answers', { answers: answersArr });
      } else if (step.id === 'signature') {
        if (signatureData) {
          await publicOnboardingApi.sign(token, 'offer_letter', signatureData);
        }
      } else {
        const data = stepData[step.id] || {};
        await publicOnboardingApi.saveStep(token, step.stepKey, data);
      }
    } catch (err: any) {
      setSnack('Auto-save failed — your data is still here. Please continue.');
    } finally {
      setSaving(false);
    }
  };

  // ── Navigation ────────────────────────────────────────────────────────────

  const handleNext = async () => {
    if (!validateStep(activeStep)) return;
    await saveCurrentStep(activeStep);
    setActiveStep(s => s + 1);
    window.scrollTo(0, 0);
  };

  const handleBack = () => {
    setActiveStep(s => Math.max(0, s - 1));
    window.scrollTo(0, 0);
  };

  // ── Submit ────────────────────────────────────────────────────────────────

  const handleSubmit = async () => {
    if (!token) return;
    setSubmitting(true);
    try {
      await publicOnboardingApi.complete(token);
      setCompleted(true);
      window.scrollTo(0, 0);
    } catch (err: any) {
      setSnack(err?.response?.data?.message || 'Submission failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Progress ──────────────────────────────────────────────────────────────

  const progress = Math.round(((activeStep) / (STEPS.length - 1)) * 100);

  // ── Render guards ─────────────────────────────────────────────────────────

  if (loading) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#F7F9FC' }}>
        <Box sx={{ textAlign: 'center' }}>
          <CircularProgress sx={{ color: USMA_NAVY }} />
          <Typography sx={{ mt: 2, color: '#555' }}>Loading your onboarding…</Typography>
        </Box>
      </Box>
    );
  }

  if (errorMsg) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#F7F9FC', p: 4 }}>
        <Box sx={{ maxWidth: 480, textAlign: 'center' }}>
          <LockIcon sx={{ fontSize: 56, color: '#AAA', mb: 2 }} />
          <Typography variant="h5" fontWeight={700} sx={{ color: '#1C2B4A', mb: 1 }}>Link Unavailable</Typography>
          <Typography sx={{ color: '#666', mb: 3 }}>{errorMsg}</Typography>
          <Typography variant="body2" sx={{ color: '#888' }}>
            If you believe this is an error, please contact your HR representative.
          </Typography>
        </Box>
      </Box>
    );
  }

  if (completed) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#F7F9FC', p: 4 }}>
        <Box sx={{ maxWidth: 540, textAlign: 'center' }}>
          <CheckCircleIcon sx={{ fontSize: 64, color: '#388E3C', mb: 2 }} />
          <Typography variant="h5" fontWeight={700} sx={{ color: USMA_NAVY, mb: 1 }}>
            Onboarding Complete!
          </Typography>
          <Typography sx={{ color: '#555', mb: 3, lineHeight: 1.75 }}>
            Thank you, <strong>{onboarding?.first_name || 'New Hire'}</strong>! Your onboarding has been submitted to HR for review.
            You will be contacted once all documents have been verified.
          </Typography>
          <Box sx={{ background: '#F7F9FC', border: '1px solid #DDE3EE', borderRadius: 2, p: 2.5, textAlign: 'left' }}>
            <Typography variant="subtitle2" fontWeight={600} sx={{ mb: 1, color: USMA_NAVY }}>What happens next?</Typography>
            <ul style={{ margin: 0, paddingLeft: 20, color: '#555', lineHeight: 1.8 }}>
              <li>HR will verify your documents and information</li>
              <li>You'll receive a confirmation email within 1-2 business days</li>
              <li>Your manager will reach out with first-day details</li>
            </ul>
          </Box>
        </Box>
      </Box>
    );
  }

  const currentStepId = STEPS[activeStep]?.id;

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: '#F0F2F5', display: 'flex', flexDirection: 'column' }}>

      {/* ── Top header ────────────────────────────────────────────────── */}
      <Box sx={{ bgcolor: USMA_NAVY, color: '#FFF', px: 4, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: 3 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <Box sx={{ width: 36, height: 36, bgcolor: USMA_GOLD, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Typography variant="caption" fontWeight={900} sx={{ color: '#FFF', fontSize: 13 }}>U</Typography>
          </Box>
          <Box>
            <Typography variant="subtitle1" fontWeight={700} sx={{ lineHeight: 1 }}>USIS</Typography>
            <Typography variant="caption" sx={{ color: '#AAC4E8', lineHeight: 1 }}>New Hire Onboarding Portal</Typography>
          </Box>
        </Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          {saving && <Typography variant="caption" sx={{ color: '#B8D4F0' }}>Saving…</Typography>}
          <Chip
            label={`${onboarding?.first_name || ''} ${onboarding?.last_name || ''}`.trim() || 'New Hire'}
            size="small"
            sx={{ bgcolor: 'rgba(255,255,255,0.15)', color: '#FFF', fontSize: 12 }}
          />
        </Box>
      </Box>

      {/* ── Progress bar ─────────────────────────────────────────────── */}
      <Box sx={{ bgcolor: USMA_NAVY }}>
        <LinearProgress
          variant="determinate" value={progress}
          sx={{
            height: 3,
            bgcolor: 'rgba(255,255,255,0.15)',
            '& .MuiLinearProgress-bar': { bgcolor: USMA_GOLD },
          }}
        />
      </Box>

      {/* ── Two-column layout ─────────────────────────────────────────── */}
      <Box sx={{ display: 'flex', flex: 1, maxWidth: 1200, mx: 'auto', width: '100%', px: 3, py: 4, gap: 4, alignItems: 'flex-start' }}>

        {/* ── LEFT: Sidebar stepper ─────────────────────────────── */}
        <Box sx={{ width: 260, flexShrink: 0, position: 'sticky', top: 24 }}>
          <Box sx={{ bgcolor: '#FFF', border: '1px solid #DDE3EE', borderRadius: 2, p: 2.5, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
            <Typography variant="overline" sx={{ color: USMA_GOLD, fontWeight: 700, letterSpacing: 1.1, display: 'block', mb: 2 }}>
              Your Progress — {progress}%
            </Typography>
            <Stepper activeStep={activeStep} orientation="vertical" connector={null}>
              {STEPS.map((s, idx) => {
                const done = idx < activeStep;
                const active = idx === activeStep;
                return (
                  <Step key={s.id} completed={done}>
                    <StepLabel
                      icon={
                        done
                          ? <CheckCircleIcon sx={{ fontSize: 18, color: '#388E3C' }} />
                          : (
                            <Box sx={{
                              width: 22, height: 22, borderRadius: '50%',
                              bgcolor: active ? USMA_NAVY : '#E0E7F0',
                              display: 'flex', alignItems: 'center', justifyContent: 'center',
                            }}>
                              <Typography sx={{ color: active ? '#FFF' : '#888', fontSize: 11, fontWeight: 700 }}>{idx + 1}</Typography>
                            </Box>
                          )
                      }
                      sx={{
                        cursor: done ? 'pointer' : 'default',
                        '& .MuiStepLabel-label': {
                          fontSize: 13,
                          fontWeight: active ? 700 : done ? 500 : 400,
                          color: active ? USMA_NAVY : done ? '#388E3C' : '#888',
                        },
                        py: 0.75,
                      }}
                      onClick={() => done && setActiveStep(idx)}
                    >
                      {s.label}
                    </StepLabel>
                    <StepContent>
                      <Divider sx={{ my: 0.5 }} />
                    </StepContent>
                  </Step>
                );
              })}
            </Stepper>
          </Box>
        </Box>

        {/* ── RIGHT: Step content ───────────────────────────────── */}
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ bgcolor: '#FFF', border: '1px solid #DDE3EE', borderRadius: 2, p: 4, boxShadow: '0 2px 8px rgba(0,0,0,0.06)', mb: 3 }}>

            {currentStepId === 'welcome' && <StepWelcome onboarding={onboarding} />}

            {currentStepId === 'personal_info' && (
              <StepPersonalInfo
                data={stepData['personal_info'] || {}}
                onChange={(f, v) => handleStepField('personal_info', f, v)}
                onboarding={onboarding}
              />
            )}

            {currentStepId === 'tax_withholding' && (
              <StepTaxWithholding
                data={stepData['tax_withholding'] || {}}
                onChange={(f, v) => handleStepField('tax_withholding', f, v)}
                onboarding={onboarding}
                errors={errors}
              />
            )}

            {currentStepId === 'direct_deposit' && (
              <StepDirectDeposit
                data={stepData['direct_deposit'] || {}}
                onChange={(f, v) => handleStepField('direct_deposit', f, v)}
                errors={errors}
              />
            )}

            {currentStepId === 'documents' && token && (
              <StepDocuments
                token={token}
                documents={documents}
                onDocumentsUpdated={setDocuments}
              />
            )}

            {currentStepId === 'questions' && (
              <StepQuestions
                questions={onboarding?.questions || []}
                answers={answers}
                onChange={handleAnswerChange}
              />
            )}

            {currentStepId === 'signature' && (
              <StepSignature
                signatureData={signatureData}
                onSignatureChange={setSignatureData}
              />
            )}

            {currentStepId === 'review' && (
              <StepReview
                onboarding={onboarding}
                stepData={stepData}
                answers={answers}
                questions={onboarding?.questions || []}
                documents={documents}
                signatureData={signatureData}
                submitting={submitting}
                onSubmit={handleSubmit}
              />
            )}
          </Box>

          {/* ── Navigation buttons ───────────────────────────────── */}
          {currentStepId !== 'review' && (
            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <Button
                variant="outlined" onClick={handleBack} disabled={activeStep === 0}
                sx={{ color: '#555', borderColor: '#CCC', '&:hover': { borderColor: '#999' } }}
              >
                ← Back
              </Button>
              <Button
                variant="contained" onClick={handleNext} disabled={saving}
                sx={{ bgcolor: USMA_NAVY, color: '#FFF', px: 4, '&:hover': { bgcolor: '#2A3F6A' } }}
              >
                {activeStep === STEPS.length - 2 ? 'Review Submission' : 'Save & Continue →'}
              </Button>
            </Box>
          )}
        </Box>
      </Box>

      <Snackbar open={!!snack} autoHideDuration={5000} onClose={() => setSnack(null)} message={snack} />
    </Box>
  );
};

export default OnboardingPortalPage;

