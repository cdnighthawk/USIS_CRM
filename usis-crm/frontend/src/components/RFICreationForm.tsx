import React, { useState, useCallback } from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormControlLabel,
  FormHelperText,
  Grid,
  InputAdornment,
  MenuItem,
  Paper,
  Select,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
  Alert,
  CircularProgress,
  Tooltip,
  IconButton,
} from '@mui/material';
import { styled } from '@mui/material/styles';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import DeleteIcon from '@mui/icons-material/Delete';
import InfoIcon from '@mui/icons-material/Info';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import axios from 'axios';

interface RFIFormData {
  rfi_number: string;
  question: string;
  assigned_to: string;
  response_due_date: string;
  created_by: string;
  received_from: string;
  location: string;
  drawing_reference: string;
  spec_section: string;
  cost_impact: 'yes' | 'no' | 'unknown';
  estimated_cost: number | null;
  schedule_impact: 'yes' | 'no' | 'unknown';
  estimated_days: number | null;
  proposed_solution: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  is_private: boolean;
  responsible_contractor: string;
  cost_code: string;
}

interface AttachmentFile {
  file: File;
  preview: string;
  uploaded: boolean;
}

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel = (props: TabPanelProps) => {
  const { children, value, index, ...other } = props;
  return (
    <div role="tabpanel" hidden={value !== index} {...other}>
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  );
};

const UploadArea = styled(Box)(({ theme }) => ({
  border: `2px dashed ${theme.palette.divider}`,
  borderRadius: theme.shape.borderRadius,
  padding: theme.spacing(3),
  textAlign: 'center',
  cursor: 'pointer',
  transition: 'all 0.3s ease',
  backgroundColor: theme.palette.mode === 'light' ? '#fafafa' : '#1e1e1e',
  '&:hover': {
    borderColor: theme.palette.primary.main,
    backgroundColor: theme.palette.mode === 'light' ? '#F8F9FA' : '#2a2a2a',
  },
}));

const HelpBox = styled(Paper)(({ theme }) => ({
  backgroundColor: theme.palette.mode === 'light' ? '#e3f2fd' : '#1a237e',
  padding: theme.spacing(2),
  marginBottom: theme.spacing(2),
  border: `1px solid ${theme.palette.primary.light}`,
  borderRadius: theme.shape.borderRadius,
}));

interface RFICreationFormProps {
  projectId: number;
  onSuccess?: () => void;
}

const RFICreationForm: React.FC<RFICreationFormProps> = ({ projectId, onSuccess }) => {
  const [tabValue, setTabValue] = useState(0);
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successDialog, setSuccessDialog] = useState(false);
  const [createdRFI, setCreatedRFI] = useState<any>(null);
  const [showCostAmount, setShowCostAmount] = useState(false);
  const [showScheduleDays, setShowScheduleDays] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<RFIFormData>({
    rfi_number: `RFI-${new Date().getTime().toString().slice(-6)}`,
    question: '',
    assigned_to: '',
    response_due_date: '',
    created_by: 'current_user',
    received_from: '',
    location: '',
    drawing_reference: '',
    spec_section: '',
    cost_impact: 'unknown',
    estimated_cost: null,
    schedule_impact: 'unknown',
    estimated_days: null,
    proposed_solution: '',
    priority: 'medium',
    is_private: false,
    responsible_contractor: '',
    cost_code: '',
  });

  const [errors, setErrors] = useState<Partial<Record<keyof RFIFormData, string>>>({});

  const handleFieldChange = (field: keyof RFIFormData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => ({ ...prev, [field]: '' }));
    }
  };

  const handleCostImpactChange = (value: 'yes' | 'no' | 'unknown') => {
    handleFieldChange('cost_impact', value);
    setShowCostAmount(value === 'yes');
    if (value !== 'yes') {
      handleFieldChange('estimated_cost', null);
    }
  };

  const handleScheduleImpactChange = (value: 'yes' | 'no' | 'unknown') => {
    handleFieldChange('schedule_impact', value);
    setShowScheduleDays(value === 'yes');
    if (value !== 'yes') {
      handleFieldChange('estimated_days', null);
    }
  };

  const validateForm = (): boolean => {
    const newErrors: Partial<Record<keyof RFIFormData, string>> = {};

    if (!formData.question.trim()) newErrors.question = 'Question is required';
    if (!formData.assigned_to) newErrors.assigned_to = 'Assignee is required';
    if (!formData.response_due_date) newErrors.response_due_date = 'Due date is required';

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleFileSelect = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.currentTarget.files;
    if (files) {
      const newFiles = Array.from(files).map(file => ({
        file,
        preview: URL.createObjectURL(file),
        uploaded: false,
      }));
      setAttachments(prev => [...prev, ...newFiles]);
    }
  }, []);

  const removeAttachment = (index: number) => {
    setAttachments(prev => {
      const updated = [...prev];
      URL.revokeObjectURL(updated[index].preview);
      updated.splice(index, 1);
      return updated;
    });
  };

  const handleSubmit = async (asDraft: boolean = false) => {
    if (!validateForm()) {
      setError('Please fill in all required fields');
      setTabValue(0);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const rfiPayload = {
        ...formData,
        status: asDraft ? 'draft' : 'open',
      };

      const headers = {
        Authorization: `Bearer ${localStorage.getItem('token')}`,
      };

      const shouldTryLegacyRoute = (error: any): boolean => {
        const status = error?.response?.status;
        return !status || status === 404 || status === 405;
      };

      let response;
      try {
        response = await axios.post(
          `http://localhost:5000/api/rfis/projects/${projectId}`,
          rfiPayload,
          { headers }
        );
      } catch (primaryError: any) {
        if (!shouldTryLegacyRoute(primaryError)) {
          throw primaryError;
        }
        response = await axios.post(
          `http://localhost:5000/api/projects/${projectId}/rfis`,
          rfiPayload,
          { headers }
        );
      }

      const createdId = response?.data?.data?.id ?? response?.data?.id;

      // Handle attachments if any
      if (attachments.length > 0 && createdId) {
        const formDataMultipart = new FormData();
        attachments.forEach((att, idx) => {
          formDataMultipart.append(`files`, att.file);
        });

        try {
          await axios.post(
            `http://localhost:5000/api/rfis/projects/${projectId}/${createdId}/attachments`,
            formDataMultipart,
            {
              headers: {
                ...headers,
                'Content-Type': 'multipart/form-data',
              },
            }
          );
        } catch (primaryError: any) {
          if (!shouldTryLegacyRoute(primaryError)) {
            throw primaryError;
          }
          await axios.post(
            `http://localhost:5000/api/projects/${projectId}/rfis/${createdId}/attachments`,
            formDataMultipart,
            {
              headers: {
                ...headers,
                'Content-Type': 'multipart/form-data',
              },
            }
          );
        }
      }

      setCreatedRFI(response.data.data);
      setSuccessDialog(true);

      if (onSuccess) {
        setTimeout(onSuccess, 1500);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to create RFI');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box sx={{ maxWidth: 1200, mx: 'auto', p: 3 }}>
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          Create Request for Information (RFI)
          <Tooltip title="An RFI is used to request clarification or additional information needed to proceed with the project.">
            <InfoIcon fontSize="small" color="info" />
          </Tooltip>
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Submit your question to get clarification from the team. Include relevant drawings, specifications, and context.
        </Typography>
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <HelpBox elevation={0}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600, mb: 1 }}>
          📋 RFI Best Practices:
        </Typography>
        <Typography variant="caption" component="div" sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
          <span>✓ Be specific and attach supporting evidence</span>
          <span>✓ Reference exact drawings/specs (e.g., A-101)</span>
          <span>✓ Document cost/schedule impacts early</span>
          <span>✓ Provide proposed solution when possible</span>
        </Typography>
      </HelpBox>

      <Card>
        <Tabs value={tabValue} onChange={(_, val) => setTabValue(val)} sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tab label="General Information" />
          <Tab label="Question & Details" />
          <Tab label="Impacts & Distribution" />
          <Tab label="Attachments" />
        </Tabs>

        <CardContent>
          {/* TAB 0: GENERAL INFORMATION */}
          <TabPanel value={tabValue} index={0}>
            <Grid container spacing={3}>
              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="RFI Number"
                  value={formData.rfi_number}
                  onChange={(e) => handleFieldChange('rfi_number', e.target.value)}
                  helperText="Auto-generated or edit for custom number"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Subject"
                  value={formData.question}
                  onChange={(e) => handleFieldChange('question', e.target.value)}
                  error={!!errors.question}
                  helperText={errors.question || 'Brief summary of the RFI'}
                  placeholder="E.g., Clarification on Foundation Rebar Placement - Drawing A-101"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <FormControl fullWidth error={!!errors.assigned_to}>
                  <Select
                    value={formData.assigned_to}
                    onChange={(e) => handleFieldChange('assigned_to', e.target.value)}
                    displayEmpty
                  >
                    <MenuItem value="">Select Assignee *</MenuItem>
                    <MenuItem value="john_smith">John Smith (GC Superintendent)</MenuItem>
                    <MenuItem value="jane_doe">Jane Doe (Architect)</MenuItem>
                    <MenuItem value="bob_contractor">Bob Johnson (Electrical Contractor)</MenuItem>
                    <MenuItem value="lisa_owner">Lisa Rodriguez (Owner Rep)</MenuItem>
                  </Select>
                  <FormHelperText>{errors.assigned_to || 'Who will answer this RFI?'}</FormHelperText>
                </FormControl>
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  type="date"
                  label="Response Due Date"
                  value={formData.response_due_date}
                  onChange={(e) => handleFieldChange('response_due_date', e.target.value)}
                  error={!!errors.response_due_date}
                  helperText={errors.response_due_date}
                  InputLabelProps={{ shrink: true }}
                  variant="outlined"
                  required
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Received From"
                  value={formData.received_from}
                  onChange={(e) => handleFieldChange('received_from', e.target.value)}
                  placeholder="E.g., XYZ Electrical Contractor"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Location"
                  value={formData.location}
                  onChange={(e) => handleFieldChange('location', e.target.value)}
                  placeholder="E.g., Building 2, Floor 3, Grid B4"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Drawing Number / Reference"
                  value={formData.drawing_reference}
                  onChange={(e) => handleFieldChange('drawing_reference', e.target.value)}
                  placeholder="E.g., A-101, M-205"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Specification Section"
                  value={formData.spec_section}
                  onChange={(e) => handleFieldChange('spec_section', e.target.value)}
                  placeholder="E.g., 03 30 00 - Cast-in-Place Concrete"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <Select
                    value={formData.priority}
                    onChange={(e) => handleFieldChange('priority', e.target.value)}
                  >
                    <MenuItem value="low">Low</MenuItem>
                    <MenuItem value="medium">Medium</MenuItem>
                    <MenuItem value="high">High</MenuItem>
                    <MenuItem value="urgent">Urgent</MenuItem>
                  </Select>
                  <FormHelperText>Priority Level</FormHelperText>
                </FormControl>
              </Grid>

              <Grid item xs={12} sm={6}>
                <FormControl fullWidth>
                  <Select
                    value={formData.responsible_contractor}
                    onChange={(e) => handleFieldChange('responsible_contractor', e.target.value)}
                  >
                    <MenuItem value="">Select Contractor</MenuItem>
                    <MenuItem value="general_contractor">General Contractor</MenuItem>
                    <MenuItem value="electrical">Electrical Contractor</MenuItem>
                    <MenuItem value="mechanical">Mechanical Contractor</MenuItem>
                    <MenuItem value="plumbing">Plumbing Contractor</MenuItem>
                  </Select>
                  <FormHelperText>Responsible Party</FormHelperText>
                </FormControl>
              </Grid>

              <Grid item xs={12} sm={6}>
                <TextField
                  fullWidth
                  label="Cost Code"
                  value={formData.cost_code}
                  onChange={(e) => handleFieldChange('cost_code', e.target.value)}
                  placeholder="E.g., 03.30.00.00"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12} sm={6}>
                <FormControlLabel
                  control={
                    <Switch
                      checked={formData.is_private}
                      onChange={(e) => handleFieldChange('is_private', e.target.checked)}
                    />
                  }
                  label="Private RFI (visible to selected users only)"
                />
              </Grid>
            </Grid>
          </TabPanel>

          {/* TAB 1: QUESTION & DETAILS */}
          <TabPanel value={tabValue} index={1}>
            <Grid container spacing={3}>
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom>Main Question</Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={8}
                  label="Detailed Question"
                  value={formData.question}
                  onChange={(e) => handleFieldChange('question', e.target.value)}
                  error={!!errors.question}
                  helperText={errors.question || 'Enter the detailed question, background context, exact references (drawings, specs, etc.), and why the information is needed.'}
                  placeholder="Describe the issue in detail...&#10;&#10;Include:&#10;• What is the question?&#10;• Why is this information needed?&#10;• What drawings/specs are referenced?&#10;• What have you already tried?"
                  variant="outlined"
                />
              </Grid>

              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom>Proposed Solution</Typography>
                <TextField
                  fullWidth
                  multiline
                  rows={6}
                  label="Your Suggested Resolution"
                  value={formData.proposed_solution}
                  onChange={(e) => handleFieldChange('proposed_solution', e.target.value)}
                  placeholder="What do you think the solution should be? This helps accelerate the response..."
                  variant="outlined"
                  helperText="Optional, but encouraged. Providing a suggested solution often speeds up the response."
                />
              </Grid>
            </Grid>
          </TabPanel>

          {/* TAB 2: IMPACTS & DISTRIBUTION */}
          <TabPanel value={tabValue} index={2}>
            <Grid container spacing={3}>
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom sx={{ mb: 2 }}>Cost Impact</Typography>
                <FormControl fullWidth>
                  <Select
                    value={formData.cost_impact}
                    onChange={(e) => handleCostImpactChange(e.target.value as any)}
                  >
                    <MenuItem value="unknown">Unknown</MenuItem>
                    <MenuItem value="no">No Impact</MenuItem>
                    <MenuItem value="yes">Yes - Will Impact Costs</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {showCostAmount && (
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    type="number"
                    label="Estimated Cost Impact"
                    value={formData.estimated_cost || ''}
                    onChange={(e) => handleFieldChange('estimated_cost', e.target.value ? parseFloat(e.target.value) : null)}
                    InputProps={{
                      startAdornment: <InputAdornment position="start">$</InputAdornment>,
                    }}
                    placeholder="0.00"
                    variant="outlined"
                  />
                </Grid>
              )}

              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom sx={{ mb: 2 }}>Schedule Impact</Typography>
                <FormControl fullWidth>
                  <Select
                    value={formData.schedule_impact}
                    onChange={(e) => handleScheduleImpactChange(e.target.value as any)}
                  >
                    <MenuItem value="unknown">Unknown</MenuItem>
                    <MenuItem value="no">No Impact</MenuItem>
                    <MenuItem value="yes">Yes - Will Impact Schedule</MenuItem>
                  </Select>
                </FormControl>
              </Grid>

              {showScheduleDays && (
                <Grid item xs={12} sm={6}>
                  <TextField
                    fullWidth
                    type="number"
                    label="Estimated Days Impacted"
                    value={formData.estimated_days || ''}
                    onChange={(e) => handleFieldChange('estimated_days', e.target.value ? parseInt(e.target.value) : null)}
                    InputProps={{
                      endAdornment: <InputAdornment position="end">days</InputAdornment>,
                    }}
                    placeholder="0"
                    variant="outlined"
                  />
                </Grid>
              )}

              <Grid item xs={12}>
                <Divider sx={{ my: 2 }} />
                <Typography variant="h6" gutterBottom sx={{ mt: 3, mb: 2 }}>Distribution List</Typography>
                <FormHelperText sx={{ mb: 2 }}>
                  Who else should receive notification of this RFI and responses?
                </FormHelperText>
                {/* Placeholder for multi-select - in full implementation, use Autocomplete */}
                <TextField
                  fullWidth
                  placeholder="Start typing to add recipients..."
                  helperText="Multi-select: search and click to add team members"
                  variant="outlined"
                />
              </Grid>
            </Grid>
          </TabPanel>

          {/* TAB 3: ATTACHMENTS */}
          <TabPanel value={tabValue} index={3}>
            <Grid container spacing={3}>
              <Grid item xs={12}>
                <Typography variant="h6" gutterBottom>Attach Supporting Documents</Typography>
                <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
                  Upload photos, marked-up drawings, PDFs, specifications, or other relevant files.
                </Typography>

                <UploadArea onClick={() => fileInputRef.current?.click()}>
                  <CloudUploadIcon sx={{ fontSize: 48, color: 'primary.main', mb: 1 }} />
                  <Typography variant="body1" sx={{ mb: 1 }}>
                    Click to upload or drag and drop
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    PNG, JPG, PDF, DWG (up to 50MB each)
                  </Typography>
                </UploadArea>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  onChange={handleFileSelect}
                  style={{ display: 'none' }}
                  accept=".png,.jpg,.jpeg,.pdf,.dwg,.doc,.docx,.xls,.xlsx,.mp4,.mov"
                />
              </Grid>

              {attachments.length > 0 && (
                <Grid item xs={12}>
                  <Typography variant="subtitle2" sx={{ mb: 2 }}>Attached Files ({attachments.length})</Typography>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)' }, gap: 2 }}>
                    {attachments.map((att, idx) => (
                      <Paper key={idx} sx={{ p: 2, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: 1 }}>
                          <AttachFileIcon fontSize="small" />
                          <Box>
                            <Typography variant="body2" noWrap sx={{ maxWidth: 200 }}>
                              {att.file.name}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                              {(att.file.size / 1024 / 1024).toFixed(2)} MB
                            </Typography>
                          </Box>
                        </Box>
                        <IconButton
                          size="small"
                          onClick={() => removeAttachment(idx)}
                          color="error"
                        >
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Paper>
                    ))}
                  </Box>
                </Grid>
              )}
            </Grid>
          </TabPanel>
        </CardContent>
      </Card>

      {/* ACTION BUTTONS */}
      <Box sx={{ mt: 4, display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
        <Button
          variant="outlined"
          onClick={() => handleSubmit(true)}
          disabled={loading}
        >
          Save as Draft
        </Button>
        <Button
          variant="contained"
          color="primary"
          onClick={() => handleSubmit(false)}
          disabled={loading}
          endIcon={loading && <CircularProgress size={20} />}
        >
          Create RFI (Open)
        </Button>
      </Box>

      {/* SUCCESS DIALOG */}
      <Dialog open={successDialog} onClose={() => setSuccessDialog(false)}>
        <DialogTitle>✅ RFI Created Successfully!</DialogTitle>
        <DialogContent>
          <Box sx={{ py: 2 }}>
            <Typography variant="body2" gutterBottom>
              <strong>RFI Number:</strong> {createdRFI?.rfi_number}
            </Typography>
            <Typography variant="body2" gutterBottom>
              <strong>Status:</strong> {createdRFI?.status?.toUpperCase()}
            </Typography>
            <Typography variant="body2" gutterBottom>
              <strong>Assigned to:</strong> {createdRFI?.assigned_to}
            </Typography>
            <Typography variant="body2">
              <strong>Due Date:</strong> {new Date(createdRFI?.response_due_date).toLocaleDateString()}
            </Typography>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSuccessDialog(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default RFICreationForm;

// Helper for Divider if not imported
const Divider = styled(Box)(({ theme }) => ({
  borderTop: `1px solid ${theme.palette.divider}`,
}));

