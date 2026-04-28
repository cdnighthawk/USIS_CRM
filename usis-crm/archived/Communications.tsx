import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Chip,
  IconButton,
  Card,
  CardContent,
  Grid,
  Avatar,
} from '@mui/material';
import {
  Add as AddIcon,
  Email as EmailIcon,
  Phone as PhoneIcon,
  VideoCall as VideoCallIcon,
  Message as MessageIcon,
  Send as SendIcon,
  Attachment as AttachmentIcon,
  Reply as ReplyIcon,
  Forward as ForwardIcon,
  Delete as DeleteIcon,
  Person as PersonIcon,
  Business as BusinessIcon,
} from '@mui/icons-material';
import axios from 'axios';

const defaultFormData = {
  type: 'email',
  subject: '',
  content: '',
  from_contact: '',
  to_contact: '',
  project_id: '',
  priority: 'medium',
  status: 'draft',
  scheduled_date: '',
  notes: '',
};

const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Communication {
  id: number;
  type: string;
  subject: string;
  content: string;
  from_contact: string;
  to_contact: string;
  project_id?: number;
  project_name?: string;
  priority: string;
  status: string;
  created_date: string;
  scheduled_date?: string;
  completed_date?: string;
  notes: string;
  attachments: string[];
}

const Communications: React.FC = () => {
  const [communications, setCommunications] = useState<Communication[]>([]);
  const [openDialog, setOpenDialog] = useState(false);
  const [editingCommunication, setEditingCommunication] = useState<Communication | null>(null);
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [formData, setFormData] = useState(defaultFormData);

  const communicationTypes = [
    'email',
    'phone',
    'meeting',
    'video_call',
    'text_message',
    'mail',
    'rfi',
    'submittal',
    'change_order'
  ];

  const priorityLevels = [
    'low',
    'medium',
    'high',
    'urgent'
  ];

  const communicationStatuses = [
    'draft',
    'scheduled',
    'sent',
    'delivered',
    'read',
    'replied',
    'completed',
    'failed'
  ];

  useEffect(() => {
    fetchCommunications();
  }, []);

  const fetchCommunications = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get('http://localhost:3001/api/communications', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setCommunications(response.data);
    } catch (error) {
      console.error('Error fetching communications:', error);
    }
  };

  const handleSubmit = async () => {
    try {
      const token = localStorage.getItem('token');
      const submitData = {
        ...formData,
        project_id: formData.project_id ? parseInt(formData.project_id) : null,
        attachments: [],
      };

      if (editingCommunication) {
        await axios.put(`http://localhost:3001/api/communications/${editingCommunication.id}`, submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      } else {
        await axios.post('http://localhost:3001/api/communications', submitData, {
          headers: { Authorization: `Bearer ${token}` }
        });
      }
      
      fetchCommunications();
      handleCloseDialog();
    } catch (error) {
      console.error('Error saving communication:', error);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this communication?')) {
      try {
        const token = localStorage.getItem('token');
        await axios.delete(`http://localhost:3001/api/communications/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        fetchCommunications();
      } catch (error) {
        console.error('Error deleting communication:', error);
      }
    }
  };

  const handleEdit = (communication: Communication) => {
    setEditingCommunication(communication);
    setFormData({
      type: communication.type,
      subject: communication.subject,
      content: communication.content,
      from_contact: communication.from_contact,
      to_contact: communication.to_contact,
      project_id: communication.project_id?.toString() || '',
      priority: communication.priority,
      status: communication.status,
      scheduled_date: communication.scheduled_date ? communication.scheduled_date.split('T')[0] : '',
      notes: communication.notes,
    });
    setOpenDialog(true);
  };

  const handleCloseDialog = () => {
    setOpenDialog(false);
    setEditingCommunication(null);
    setFormData({
      type: 'email',
      subject: '',
      content: '',
      from_contact: '',
      to_contact: '',
      project_id: '',
      priority: 'medium',
      status: 'draft',
      scheduled_date: '',
      notes: '',
    });
  };

  const getTypeIcon = (type: string) => {
    const icons: { [key: string]: React.ReactElement } = {
      email: <EmailIcon />,
      phone: <PhoneIcon />,
      video_call: <VideoCallIcon />,
      meeting: <PersonIcon />,
      text_message: <MessageIcon />,
      mail: <EmailIcon />,
      rfi: <BusinessIcon />,
      submittal: <AttachmentIcon />,
      change_order: <BusinessIcon />
    };
    return icons[type] || <MessageIcon />;
  };

  const getStatusColor = (status: string) => {
    const colors: { [key: string]: string } = {
      draft: '#757575',
      scheduled: '#2196f3',
      sent: '#ff9800',
      delivered: '#4caf50',
      read: '#4caf50',
      replied: '#9c27b0',
      completed: '#4caf50',
      failed: '#f44336'
    };
    return colors[status] || '#757575';
  };

  const getPriorityColor = (priority: string) => {
    const colors: { [key: string]: string } = {
      low: '#4caf50',
      medium: '#ff9800',
      high: '#f44336',
      urgent: '#9c27b0'
    };
    return colors[priority] || '#757575';
  };

  const filteredCommunications = communications.filter(comm => {
    if (filterType !== 'all' && comm.type !== filterType) return false;
    if (filterStatus !== 'all' && comm.status !== filterStatus) return false;
    return true;
  });

  const stats = {
    total: communications.length,
    draft: communications.filter(c => c.status === 'draft').length,
    sent: communications.filter(c => c.status === 'sent').length,
    pending: communications.filter(c => ['scheduled', 'sent', 'delivered'].includes(c.status)).length,
    completed: communications.filter(c => ['completed', 'replied'].includes(c.status)).length,
    emails: communications.filter(c => c.type === 'email').length,
    calls: communications.filter(c => c.type === 'phone').length,
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
          Communications
        </Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setOpenDialog(true)}
          sx={{ 
            backgroundColor: USIS_COLORS.gold,
            color: USIS_COLORS.black,
            '&:hover': { backgroundColor: '#9b7c0b' }
          }}
        >
          New Communication
        </Button>
      </Box>

      {/* Stats Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Total
              </Typography>
              <Typography variant="h4" sx={{ color: USIS_COLORS.black }}>
                {stats.total}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Draft
              </Typography>
              <Typography variant="h4" sx={{ color: '#757575' }}>
                {stats.draft}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Pending
              </Typography>
              <Typography variant="h4" sx={{ color: '#ff9800' }}>
                {stats.pending}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Completed
              </Typography>
              <Typography variant="h4" sx={{ color: '#4caf50' }}>
                {stats.completed}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Emails
              </Typography>
              <Typography variant="h4" sx={{ color: '#2196f3' }}>
                {stats.emails}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={2}>
          <Card sx={{ border: `2px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Typography color="textSecondary" gutterBottom>
                Calls
              </Typography>
              <Typography variant="h4" sx={{ color: '#9c27b0' }}>
                {stats.calls}
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Box sx={{ display: 'flex', gap: 2, mb: 3 }}>
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Type</InputLabel>
          <Select value={filterType} onChange={(e) => setFilterType(e.target.value)}>
            <MenuItem value="all">All Types</MenuItem>
            {communicationTypes.map((type) => (
              <MenuItem key={type} value={type}>
                {type.replace('_', ' ').toUpperCase()}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Status</InputLabel>
          <Select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <MenuItem value="all">All Status</MenuItem>
            {communicationStatuses.map((status) => (
              <MenuItem key={status} value={status}>
                {status.replace('_', ' ').toUpperCase()}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Box>

      {/* Communications List/Table */}
      <Paper sx={{ border: `1px solid ${USIS_COLORS.gold}` }}>
        <TableContainer>
          <Table>
            <TableHead sx={{ backgroundColor: `${USIS_COLORS.gold}20` }}>
              <TableRow>
                <TableCell><strong>Type</strong></TableCell>
                <TableCell><strong>Subject/Content</strong></TableCell>
                <TableCell><strong>Contacts</strong></TableCell>
                <TableCell><strong>Project</strong></TableCell>
                <TableCell><strong>Priority</strong></TableCell>
                <TableCell><strong>Status</strong></TableCell>
                <TableCell><strong>Date</strong></TableCell>
                <TableCell><strong>Actions</strong></TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredCommunications.map((comm) => (
                <TableRow key={comm.id} hover>
                  <TableCell>
                    <Box sx={{ display: 'flex', alignItems: 'center' }}>
                      <Avatar sx={{ backgroundColor: USIS_COLORS.gold, mr: 1, width: 32, height: 32 }}>
                        {getTypeIcon(comm.type)}
                      </Avatar>
                      <Typography variant="caption">
                        {comm.type.replace('_', ' ').toUpperCase()}
                      </Typography>
                    </Box>
                  </TableCell>
                  <TableCell>
                    <Typography variant="subtitle2">{comm.subject || 'No Subject'}</Typography>
                    <Typography variant="caption" color="textSecondary">
                      {comm.content.length > 50 
                        ? `${comm.content.substring(0, 50)}...`
                        : comm.content
                      }
                    </Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption">
                      <strong>From:</strong> {comm.from_contact}
                    </Typography>
                    <br />
                    <Typography variant="caption">
                      <strong>To:</strong> {comm.to_contact}
                    </Typography>
                  </TableCell>
                  <TableCell>
                    {comm.project_name || 'No Project'}
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={comm.priority.toUpperCase()}
                      size="small"
                      sx={{
                        backgroundColor: getPriorityColor(comm.priority),
                        color: 'white',
                        fontWeight: 'bold'
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Chip
                      label={comm.status.replace('_', ' ').toUpperCase()}
                      size="small"
                      sx={{
                        backgroundColor: getStatusColor(comm.status),
                        color: 'white',
                        fontWeight: 'bold'
                      }}
                    />
                  </TableCell>
                  <TableCell>
                    <Typography variant="caption">
                      {new Date(comm.created_date).toLocaleDateString()}
                    </Typography>
                    {comm.scheduled_date && (
                      <>
                        <br />
                        <Typography variant="caption" color="textSecondary">
                          Scheduled: {new Date(comm.scheduled_date).toLocaleDateString()}
                        </Typography>
                      </>
                    )}
                  </TableCell>
                  <TableCell>
                    <IconButton onClick={() => handleEdit(comm)} size="small">
                      <ReplyIcon />
                    </IconButton>
                    <IconButton size="small">
                      <ForwardIcon />
                    </IconButton>
                    <IconButton onClick={() => handleDelete(comm.id)} size="small">
                      <DeleteIcon />
                    </IconButton>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Add/Edit Communication Dialog */}
      <Dialog open={openDialog} onClose={handleCloseDialog} maxWidth="md" fullWidth>
        <DialogTitle>
          {editingCommunication ? 'Edit Communication' : 'New Communication'}
        </DialogTitle>
        <DialogContent>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 1 }}>
            <FormControl fullWidth>
              <InputLabel>Type</InputLabel>
              <Select
                value={formData.type}
                onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              >
                {communicationTypes.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type.replace('_', ' ').toUpperCase()}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Priority</InputLabel>
              <Select
                value={formData.priority}
                onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
              >
                {priorityLevels.map((priority) => (
                  <MenuItem key={priority} value={priority}>
                    {priority.toUpperCase()}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="From"
              value={formData.from_contact}
              onChange={(e) => setFormData({ ...formData, from_contact: e.target.value })}
              fullWidth
            />
            <TextField
              label="To"
              value={formData.to_contact}
              onChange={(e) => setFormData({ ...formData, to_contact: e.target.value })}
              fullWidth
            />
            <FormControl fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                value={formData.status}
                onChange={(e) => setFormData({ ...formData, status: e.target.value })}
              >
                {communicationStatuses.map((status) => (
                  <MenuItem key={status} value={status}>
                    {status.replace('_', ' ').toUpperCase()}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Scheduled Date"
              type="datetime-local"
              value={formData.scheduled_date}
              onChange={(e) => setFormData({ ...formData, scheduled_date: e.target.value })}
              fullWidth
              InputLabelProps={{ shrink: true }}
            />
          </Box>
          
          <TextField
            label="Subject"
            value={formData.subject}
            onChange={(e) => setFormData({ ...formData, subject: e.target.value })}
            fullWidth
            sx={{ mt: 2 }}
          />
          
          <TextField
            label="Content/Message"
            multiline
            rows={4}
            value={formData.content}
            onChange={(e) => setFormData({ ...formData, content: e.target.value })}
            fullWidth
            sx={{ mt: 2 }}
          />
          
          <TextField
            label="Notes"
            multiline
            rows={2}
            value={formData.notes}
            onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
            fullWidth
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseDialog}>Cancel</Button>
          <Button 
            onClick={handleSubmit} 
            variant="contained"
            startIcon={<SendIcon />}
            sx={{ 
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': { backgroundColor: '#9b7c0b' }
            }}
          >
            {editingCommunication ? 'Update' : 'Send'} Communication
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Communications;
