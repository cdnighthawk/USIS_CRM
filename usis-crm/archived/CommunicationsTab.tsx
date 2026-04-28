import React, { useState, useEffect } from 'react';
import {
  Box,
  Paper,
  Typography,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Chip,
  IconButton,
  Tooltip,
  Grid,
  Card,
  CardContent,
  Alert,
  CircularProgress,
  Divider,
  FormControlLabel,
  Switch
} from '@mui/material';
import {
  Email as EmailIcon,
  Send as SendIcon,
  Refresh as RefreshIcon,
  Person as PersonIcon,
  Business as BusinessIcon,
  Schedule as ScheduleIcon,
  CheckCircle as CheckCircleIcon,
  Error as ErrorIcon,
  Pending as PendingIcon,
  Add as AddIcon
} from '@mui/icons-material';
import ColumnSelector, { ColumnConfig } from './ColumnSelector';

// USMA Color Scheme
const colors = {
  richBlack: '#1C2526',
  gold: '#D4BF91',
  gray: '#B2B4B3',
  white: '#FFFFFF'
};

interface Communication {
  id: number;
  estimate_id: number;
  recipient_type: 'vendor' | 'client' | 'internal';
  email_type: 'quote_request' | 'takeoff_done' | 'welcome' | 'proposal' | 'reminder' | 'follow_up';
  recipient_email: string;
  recipient_name: string;
  subject: string;
  body: string;
  status: 'pending' | 'sent' | 'failed' | 'bounced';
  sent_at: string;
  error_message?: string;
  template_used?: string;
  created_by_name: string;
  created_at: string;
}

interface EmailTemplate {
  id: number;
  template_name: string;
  email_type: string;
  subject_template: string;
  body_template: string;
  variables: any;
}

interface Contact {
  id: number;
  name: string;
  email: string;
  contact_type: string;
  company?: string;
  title?: string;
  vendor_name?: string;
  specialty?: string;
}

interface CommunicationsTabProps {
  estimateId: string;
}

// Default send form data to prevent React error #310
const defaultSendForm = {
  emailType: '',
  recipientType: 'client',
  recipientEmail: '',
  recipientName: '',
  customSubject: '',
  customBody: '',
  useTemplate: true
};

const CommunicationsTab: React.FC<CommunicationsTabProps> = ({ estimateId }) => {
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [clientContacts, setClientContacts] = useState<Contact[]>([]);
  const [vendorContacts, setVendorContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendDialogOpen, setSendDialogOpen] = useState(false);
  const [statsDialogOpen, setStatsDialogOpen] = useState(false);
  
  // Column configuration for table
  const [columns, setColumns] = useState<ColumnConfig[]>([
    { key: 'status', label: 'Status', visible: true },
    { key: 'type', label: 'Type', visible: true },
    { key: 'recipient', label: 'Recipient', visible: true },
    { key: 'subject', label: 'Subject', visible: true },
    { key: 'sent', label: 'Sent', visible: true },
    { key: 'actions', label: 'Actions', visible: true, required: true }
  ]);
  
  // Send email form state
  const [sendForm, setSendForm] = useState(defaultSendForm);

  const [stats, setStats] = useState<any[]>([]);

  // Get visible columns for rendering
  const visibleColumns = columns.filter(col => col.visible);

  useEffect(() => {
    fetchCommunications();
    fetchTemplates();
    fetchContacts();
  }, [estimateId]);

  const fetchCommunications = async () => {
    try {
      const response = await fetch(`/api/communications/${estimateId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (response.ok) {
        const data = await response.json();
        // Ensure data is an array, default to empty array if not
        setCommunications(Array.isArray(data) ? data : []);
      } else {
        console.error('Failed to fetch communications:', response.statusText);
        setCommunications([]);
      }
    } catch (error) {
      console.error('Error fetching communications:', error);
      setCommunications([]);
    }
  };

  const fetchTemplates = async () => {
    try {
      const response = await fetch('/api/communications/templates', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await response.json();
      setTemplates(data);
    } catch (error) {
      console.error('Error fetching templates:', error);
    }
  };

  const fetchContacts = async () => {
    try {
      // Fetch client contacts
      const clientResponse = await fetch(`/api/communications/contacts/clients/${estimateId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (clientResponse.ok) {
        const clientData = await clientResponse.json();
        setClientContacts(Array.isArray(clientData) ? clientData : []);
      } else {
        console.error('Failed to fetch client contacts:', clientResponse.statusText);
        setClientContacts([]);
      }

      // Fetch vendor contacts
      const vendorResponse = await fetch('/api/communications/contacts/vendors', {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      
      if (vendorResponse.ok) {
        const vendorData = await vendorResponse.json();
        setVendorContacts(Array.isArray(vendorData) ? vendorData : []);
      } else {
        console.error('Failed to fetch vendor contacts:', vendorResponse.statusText);
        setVendorContacts([]);
      }

      setLoading(false);
    } catch (error) {
      console.error('Error fetching contacts:', error);
      setClientContacts([]);
      setVendorContacts([]);
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const response = await fetch(`/api/communications/stats/${estimateId}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('token')}` }
      });
      const data = await response.json();
      setStats(data);
    } catch (error) {
      console.error('Error fetching stats:', error);
    }
  };

  const handleSendEmail = async () => {
    try {
      const response = await fetch('/api/communications/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          estimateId,
          ...sendForm
        })
      });

      const result = await response.json();
      
      if (result.success) {
        setSendDialogOpen(false);
        setSendForm({
          emailType: '',
          recipientType: 'client',
          recipientEmail: '',
          recipientName: '',
          customSubject: '',
          customBody: '',
          useTemplate: true
        });
        fetchCommunications(); // Refresh the list
      }
    } catch (error) {
      console.error('Error sending email:', error);
    }
  };

  const triggerAutomatedEmail = async (eventType: string) => {
    try {
      await fetch(`/api/communications/trigger/${eventType}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ estimateId })
      });
      
      fetchCommunications(); // Refresh the list
    } catch (error) {
      console.error('Error triggering automated email:', error);
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'sent':
        return <CheckCircleIcon sx={{ color: '#4caf50', fontSize: 20 }} />;
      case 'failed':
        return <ErrorIcon sx={{ color: '#f44336', fontSize: 20 }} />;
      case 'pending':
        return <PendingIcon sx={{ color: colors.gold, fontSize: 20 }} />;
      default:
        return <ScheduleIcon sx={{ color: colors.gray, fontSize: 20 }} />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'sent':
        return '#4caf50';
      case 'failed':
        return '#f44336';
      case 'pending':
        return colors.gold;
      default:
        return colors.gray;
    }
  };

  const getEmailTypeLabel = (emailType: string) => {
    const labels: Record<string, string> = {
      quote_request: 'Quote Request',
      takeoff_done: 'Takeoff Complete',
      welcome: 'Welcome Email',
      proposal: 'Proposal Ready',
      reminder: 'Reminder',
      follow_up: 'Follow Up'
    };
    return labels[emailType] || emailType;
  };

  const getCurrentContacts = () => {
    const contacts = sendForm.recipientType === 'client' ? clientContacts : vendorContacts;
    return Array.isArray(contacts) ? contacts : [];
  };

  // Function to render table cell based on column key
  const renderTableCell = (columnKey: string, comm: Communication) => {
    switch (columnKey) {
      case 'status':
        return (
          <TableCell key="status">
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              {getStatusIcon(comm.status)}
              <Chip
                label={comm.status.toUpperCase()}
                size="small"
                sx={{
                  bgcolor: getStatusColor(comm.status),
                  color: colors.white,
                  fontSize: '0.7rem',
                  fontWeight: 'bold'
                }}
              />
            </Box>
          </TableCell>
        );
      case 'type':
        return (
          <TableCell key="type">
            <Chip
              label={getEmailTypeLabel(comm.email_type)}
              size="small"
              variant="outlined"
              sx={{
                borderColor: colors.gold,
                color: colors.richBlack,
                fontSize: '0.75rem'
              }}
            />
          </TableCell>
        );
      case 'recipient':
        return (
          <TableCell key="recipient">
            <Box>
              <Typography variant="body2" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                {comm.recipient_name}
              </Typography>
              <Typography variant="caption" sx={{ color: colors.gray }}>
                {comm.recipient_email}
              </Typography>
              <br />
              <Chip
                icon={comm.recipient_type === 'client' ? <PersonIcon /> : <BusinessIcon />}
                label={comm.recipient_type.toUpperCase()}
                size="small"
                sx={{
                  bgcolor: comm.recipient_type === 'client' ? '#e3f2fd' : '#f3e5f5',
                  fontSize: '0.7rem',
                  mt: 0.5
                }}
              />
            </Box>
          </TableCell>
        );
      case 'subject':
        return (
          <TableCell key="subject">
            <Typography variant="body2" sx={{ color: colors.richBlack }}>
              {comm.subject}
            </Typography>
            {comm.template_used && (
              <Typography variant="caption" sx={{ color: colors.gray }}>
                Template: {comm.template_used}
              </Typography>
            )}
          </TableCell>
        );
      case 'sent':
        return (
          <TableCell key="sent">
            {comm.sent_at ? (
              <Typography variant="body2" sx={{ color: colors.richBlack }}>
                {new Date(comm.sent_at).toLocaleDateString()} {new Date(comm.sent_at).toLocaleTimeString()}
              </Typography>
            ) : (
              <Typography variant="body2" sx={{ color: colors.gray }}>
                Not sent
              </Typography>
            )}
            <Typography variant="caption" sx={{ color: colors.gray }}>
              by {comm.created_by_name}
            </Typography>
          </TableCell>
        );
      case 'actions':
        return (
          <TableCell key="actions">
            <Tooltip title="View Details">
              <IconButton size="small" sx={{ color: colors.gold }}>
                <EmailIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </TableCell>
        );
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
        <CircularProgress sx={{ color: colors.gold }} />
      </Box>
    );
  }

  return (
    <Box>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
          Communications
        </Typography>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center' }}>
          <ColumnSelector
            columns={columns}
            onColumnChange={setColumns}
            disabled={loading}
          />
          <Button
            variant="outlined"
            startIcon={<RefreshIcon />}
            onClick={fetchCommunications}
            sx={{
              borderColor: colors.gold,
              color: colors.gold,
              '&:hover': {
                borderColor: colors.richBlack,
                bgcolor: 'rgba(212, 191, 145, 0.1)'
              }
            }}
          >
            Refresh
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setSendDialogOpen(true)}
            sx={{
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4af81' }
            }}
          >
            Send Email
          </Button>
        </Box>
      </Box>

      {/* Quick Actions */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        <Grid item xs={12} md={3}>
          <Card sx={{ borderRadius: 2, boxShadow: 2 }}>
            <CardContent sx={{ textAlign: 'center', py: 2 }}>
              <Typography variant="subtitle2" sx={{ color: colors.richBlack, mb: 1 }}>
                Quick Actions
              </Typography>
              <Button
                size="small"
                variant="outlined"
                onClick={() => triggerAutomatedEmail('takeoff_complete')}
                sx={{
                  borderColor: colors.gold,
                  color: colors.gold,
                  fontSize: '0.75rem',
                  mb: 1,
                  '&:hover': { borderColor: colors.richBlack }
                }}
              >
                Notify Takeoff Complete
              </Button>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card sx={{ borderRadius: 2, boxShadow: 2 }}>
            <CardContent sx={{ textAlign: 'center', py: 2 }}>
              <Typography variant="subtitle2" sx={{ color: colors.richBlack, mb: 1 }}>
                Total Sent
              </Typography>
              <Typography variant="h4" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                {(communications || []).filter(c => c.status === 'sent').length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card sx={{ borderRadius: 2, boxShadow: 2 }}>
            <CardContent sx={{ textAlign: 'center', py: 2 }}>
              <Typography variant="subtitle2" sx={{ color: colors.richBlack, mb: 1 }}>
                Pending
              </Typography>
              <Typography variant="h4" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                {(communications || []).filter(c => c.status === 'pending').length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={3}>
          <Card sx={{ borderRadius: 2, boxShadow: 2 }}>
            <CardContent sx={{ textAlign: 'center', py: 2 }}>
              <Typography variant="subtitle2" sx={{ color: colors.richBlack, mb: 1 }}>
                Failed
              </Typography>
              <Typography variant="h4" sx={{ color: '#f44336', fontWeight: 'bold' }}>
                {(communications || []).filter(c => c.status === 'failed').length}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Communications Table */}
      <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ bgcolor: colors.richBlack }}>
              <TableRow>
                {visibleColumns.map((column) => (
                  <TableCell key={column.key} sx={{ color: colors.white, fontWeight: 'bold' }}>
                    {column.label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {(communications || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={visibleColumns.length} sx={{ textAlign: 'center', py: 4 }}>
                    <EmailIcon sx={{ fontSize: 64, color: colors.gray, mb: 2 }} />
                    <Typography variant="h6" sx={{ color: colors.richBlack, mb: 1 }}>
                      No Communications Yet
                    </Typography>
                    <Typography variant="body1" sx={{ color: colors.gray }}>
                      Start by sending your first email or triggering automated notifications.
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                (communications || []).map((comm, index) => (
                  <TableRow 
                    key={comm.id}
                    sx={{ 
                      '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                      bgcolor: index % 2 === 0 ? colors.white : 'rgba(178, 180, 179, 0.05)'
                    }}
                  >
                    {visibleColumns.map((column) => renderTableCell(column.key, comm))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Send Email Dialog */}
      <Dialog 
        open={sendDialogOpen} 
        onClose={() => setSendDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ bgcolor: colors.richBlack, color: colors.white }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <SendIcon />
            Send Email Communication
          </Box>
        </DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth>
                <InputLabel>Email Type</InputLabel>
                <Select
                  value={sendForm.emailType}
                  onChange={(e) => setSendForm({...sendForm, emailType: e.target.value})}
                  label="Email Type"
                >
                  <MenuItem value="quote_request">Quote Request</MenuItem>
                  <MenuItem value="takeoff_done">Takeoff Complete</MenuItem>
                  <MenuItem value="welcome">Welcome Email</MenuItem>
                  <MenuItem value="proposal">Proposal Ready</MenuItem>
                  <MenuItem value="reminder">Reminder</MenuItem>
                  <MenuItem value="follow_up">Follow Up</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth>
                <InputLabel>Recipient Type</InputLabel>
                <Select
                  value={sendForm.recipientType}
                  onChange={(e) => setSendForm({...sendForm, recipientType: e.target.value})}
                  label="Recipient Type"
                >
                  <MenuItem value="client">Client</MenuItem>
                  <MenuItem value="vendor">Vendor</MenuItem>
                  <MenuItem value="internal">Internal</MenuItem>
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={6}>
              <FormControl fullWidth>
                <InputLabel>Select Contact</InputLabel>
                <Select
                  value={`${sendForm.recipientEmail}|${sendForm.recipientName}`}
                  onChange={(e) => {
                    const [email, name] = e.target.value.split('|');
                    setSendForm({...sendForm, recipientEmail: email, recipientName: name});
                  }}
                  label="Select Contact"
                >
                  {getCurrentContacts().map((contact) => (
                    <MenuItem key={contact.id} value={`${contact.email}|${contact.name}`}>
                      {contact.name} ({contact.email})
                      {contact.company && ` - ${contact.company}`}
                      {contact.vendor_name && ` - ${contact.vendor_name}`}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={6}>
              <FormControlLabel
                control={
                  <Switch
                    checked={sendForm.useTemplate}
                    onChange={(e) => setSendForm({...sendForm, useTemplate: e.target.checked})}
                    sx={{ '& .MuiSwitch-thumb': { bgcolor: colors.gold } }}
                  />
                }
                label="Use Email Template"
              />
            </Grid>
            {!sendForm.useTemplate && (
              <>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Custom Subject"
                    value={sendForm.customSubject}
                    onChange={(e) => setSendForm({...sendForm, customSubject: e.target.value})}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    multiline
                    rows={6}
                    label="Custom Message"
                    value={sendForm.customBody}
                    onChange={(e) => setSendForm({...sendForm, customBody: e.target.value})}
                  />
                </Grid>
              </>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 3 }}>
          <Button onClick={() => setSendDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={handleSendEmail}
            disabled={!sendForm.emailType || !sendForm.recipientEmail}
            sx={{
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4af81' }
            }}
          >
            Send Email
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default CommunicationsTab;
