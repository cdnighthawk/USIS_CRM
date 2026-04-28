import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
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
  Chip,
  Alert,
  CircularProgress,
  IconButton,
  Tooltip,
  Grid,
  Card,
  CardContent,
  Tabs,
  Tab,
} from '@mui/material';
import {
  CheckCircle as ApproveIcon,
  Cancel as RejectIcon,
  Comment as CommentIcon,
  Visibility as ViewIcon,
  TrendingUp as TrendingUpIcon,
  AccessTime as PendingIcon,
  Assignment as AssignmentIcon,
  Warning as WarningIcon,
} from '@mui/icons-material';
import axios from 'axios';

// USISConstruction management Theme Colors
const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Approval {
  id: number;
  approval_type: string;
  entity_type: string;
  entity_id: number;
  project_id: number;
  status: string;
  title: string;
  description: string;
  business_justification: string;
  estimated_value: number;
  priority: string;
  requested_by_name: string;
  assigned_to_name: string;
  approved_by_name: string;
  rejected_by_name: string;
  due_date: string;
  created_at: string;
  urgency_status: string;
  days_pending: number;
  project_name: string;
  project_client: string;
}

interface ApprovalComment {
  id: number;
  comment: string;
  comment_type: string;
  author_name: string;
  created_at: string;
}

interface ApprovalStats {
  approval_type: string;
  total_requests: number;
  pending_count: number;
  approved_count: number;
  rejected_count: number;
  avg_processing_days: number;
  total_approved_value: number;
}

const Approvals: React.FC = () => {
  const [currentTab, setCurrentTab] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState<Approval[]>([]);
  const [statistics, setStatistics] = useState<ApprovalStats[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Dialog states
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [decisionDialogOpen, setDecisionDialogOpen] = useState(false);
  const [commentsDialogOpen, setCommentsDialogOpen] = useState(false);
  const [selectedApproval, setSelectedApproval] = useState<Approval | null>(null);
  const [comments, setComments] = useState<ApprovalComment[]>([]);
  const [newComment, setNewComment] = useState('');
  const [decision, setDecision] = useState<'approve' | 'reject'>('approve');
  const [decisionComment, setDecisionComment] = useState('');

  const token = localStorage.getItem('token');

  useEffect(() => {
    if (token) {
      fetchPendingApprovals();
      fetchStatistics();
    }
  }, [token]);

  const fetchPendingApprovals = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await axios.get('/api/approvals/pending', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setPendingApprovals(response.data);
    } catch (err: any) {
      console.error('Error fetching pending approvals:', err);
      setError(err.response?.data?.error || 'Failed to fetch pending approvals');
    } finally {
      setLoading(false);
    }
  };

  const fetchStatistics = async () => {
    try {
      const response = await axios.get('/api/approvals/statistics', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStatistics(response.data);
    } catch (err: any) {
      console.error('Error fetching approval statistics:', err);
    }
  };

  const fetchComments = async (approvalId: number) => {
    try {
      const response = await axios.get(`/api/approvals/${approvalId}/comments`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setComments(response.data);
    } catch (err: any) {
      console.error('Error fetching comments:', err);
    }
  };

  const handleApprovalDecision = async () => {
    if (!selectedApproval) return;

    try {
      setLoading(true);
      await axios.put(`/api/approvals/${selectedApproval.id}/decision`, {
        decision,
        comment: decisionComment
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setSuccess(`Approval ${decision === 'approve' ? 'approved' : 'rejected'} successfully`);
      setDecisionDialogOpen(false);
      setDecisionComment('');
      fetchPendingApprovals();
      
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: any) {
      setError(err.response?.data?.error || `Failed to ${decision} approval`);
    } finally {
      setLoading(false);
    }
  };

  const handleAddComment = async () => {
    if (!selectedApproval || !newComment.trim()) return;

    try {
      await axios.post(`/api/approvals/${selectedApproval.id}/comments`, {
        comment: newComment,
        comment_type: 'comment'
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      setNewComment('');
      fetchComments(selectedApproval.id);
      setSuccess('Comment added successfully');
      setTimeout(() => setSuccess(null), 3000);
    } catch (err: any) {
      setError(err.response?.data?.error || 'Failed to add comment');
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'Urgent': return 'error';
      case 'High': return 'warning';
      case 'Normal': return 'info';
      case 'Low': return 'default';
      default: return 'default';
    }
  };

  const getUrgencyColor = (urgency: string) => {
    switch (urgency) {
      case 'Overdue': return '#f44336';
      case 'Due Soon': return '#ff9800';
      case 'On Track': return '#4caf50';
      default: return '#757575';
    }
  };

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setCurrentTab(newValue);
  };

  const openDetailsDialog = (approval: Approval) => {
    setSelectedApproval(approval);
    setDetailsDialogOpen(true);
  };

  const openDecisionDialog = (approval: Approval, decisionType: 'approve' | 'reject') => {
    setSelectedApproval(approval);
    setDecision(decisionType);
    setDecisionDialogOpen(true);
  };

  const openCommentsDialog = (approval: Approval) => {
    setSelectedApproval(approval);
    fetchComments(approval.id);
    setCommentsDialogOpen(true);
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, color: USIS_COLORS.black }}>
        Manager Approvals
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      {/* Statistics Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <PendingIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {pendingApprovals.length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Pending Approvals
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <WarningIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {pendingApprovals.filter(a => a.urgency_status === 'Overdue').length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Overdue
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <TrendingUpIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    ${statistics.reduce((sum, stat) => sum + (stat.total_approved_value || 0), 0).toLocaleString()}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Total Approved Value
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <AssignmentIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {statistics.reduce((sum, stat) => sum + stat.total_requests, 0)}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Total Requests
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Paper sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
        <Tabs 
          value={currentTab} 
          onChange={handleTabChange}
          sx={{
            borderBottom: 1,
            borderColor: 'divider',
            '& .MuiTab-root': {
              color: USIS_COLORS.black,
            },
            '& .Mui-selected': {
              color: `${USIS_COLORS.gold} !important`,
            },
            '& .MuiTabs-indicator': {
              backgroundColor: USIS_COLORS.gold,
            },
          }}
        >
          <Tab 
            icon={<PendingIcon />} 
            label="Pending Approvals" 
            iconPosition="start"
          />
        </Tabs>

        {/* Pending Approvals Tab */}
        {currentTab === 0 && (
          <Box sx={{ p: 3 }}>
            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
                <CircularProgress sx={{ color: USIS_COLORS.gold }} />
              </Box>
            ) : (
              <TableContainer component={Paper}>
                <Table>
                  <TableHead sx={{ backgroundColor: USIS_COLORS.black }}>
                    <TableRow>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Title</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Type</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Project</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Value</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Priority</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Status</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Due Date</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {pendingApprovals.map((approval) => (
                      <TableRow key={approval.id} hover>
                        <TableCell>
                          <Box>
                            <Typography variant="body2" fontWeight="bold">
                              {approval.title}
                            </Typography>
                            <Typography variant="caption" color="textSecondary">
                              Requested by: {approval.requested_by_name}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={approval.approval_type.replace('_', ' ').toUpperCase()}
                            size="small"
                            sx={{ backgroundColor: USIS_COLORS.gold, color: USIS_COLORS.black }}
                          />
                        </TableCell>
                        <TableCell>
                          <Box>
                            <Typography variant="body2">{approval.project_name}</Typography>
                            <Typography variant="caption" color="textSecondary">
                              {approval.project_client}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          {approval.estimated_value ? `$${approval.estimated_value.toLocaleString()}` : 'N/A'}
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={approval.priority}
                            color={getPriorityColor(approval.priority) as any}
                            size="small"
                          />
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            <Box 
                              sx={{ 
                                width: 8, 
                                height: 8, 
                                borderRadius: '50%', 
                                backgroundColor: getUrgencyColor(approval.urgency_status),
                                mr: 1 
                              }} 
                            />
                            <Typography variant="caption">
                              {approval.urgency_status} ({approval.days_pending}d)
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          {approval.due_date ? new Date(approval.due_date).toLocaleDateString() : 'No deadline'}
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', gap: 1 }}>
                            <Tooltip title="View Details">
                              <IconButton
                                onClick={() => openDetailsDialog(approval)}
                                sx={{ color: USIS_COLORS.gold }}
                              >
                                <ViewIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Approve">
                              <IconButton
                                onClick={() => openDecisionDialog(approval, 'approve')}
                                sx={{ color: '#4caf50' }}
                              >
                                <ApproveIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Reject">
                              <IconButton
                                onClick={() => openDecisionDialog(approval, 'reject')}
                                sx={{ color: '#f44336' }}
                              >
                                <RejectIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Comments">
                              <IconButton
                                onClick={() => openCommentsDialog(approval)}
                                sx={{ color: USIS_COLORS.black }}
                              >
                                <CommentIcon />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {pendingApprovals.length === 0 && !loading && (
              <Box sx={{ textAlign: 'center', py: 5 }}>
                <AssignmentIcon sx={{ fontSize: 64, color: 'gray', mb: 2 }} />
                <Typography variant="h6" color="textSecondary">
                  No pending approvals
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  All approval requests have been processed
                </Typography>
              </Box>
            )}
          </Box>
        )}
      </Paper>

      {/* Details Dialog */}
      <Dialog open={detailsDialogOpen} onClose={() => setDetailsDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ backgroundColor: USIS_COLORS.black, color: USIS_COLORS.gold }}>
          Approval Request Details
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          {selectedApproval && (
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                label="Title"
                value={selectedApproval.title}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label="Description"
                value={selectedApproval.description}
                multiline
                rows={3}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <TextField
                label="Business Justification"
                value={selectedApproval.business_justification || 'N/A'}
                multiline
                rows={2}
                fullWidth
                InputProps={{ readOnly: true }}
              />
              <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                <TextField
                  label="Estimated Value"
                  value={selectedApproval.estimated_value ? `$${selectedApproval.estimated_value.toLocaleString()}` : 'N/A'}
                  InputProps={{ readOnly: true }}
                />
                <TextField
                  label="Priority"
                  value={selectedApproval.priority}
                  InputProps={{ readOnly: true }}
                />
                <TextField
                  label="Requested By"
                  value={selectedApproval.requested_by_name}
                  InputProps={{ readOnly: true }}
                />
                <TextField
                  label="Due Date"
                  value={selectedApproval.due_date ? new Date(selectedApproval.due_date).toLocaleDateString() : 'No deadline'}
                  InputProps={{ readOnly: true }}
                />
              </Box>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDetailsDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Decision Dialog */}
      <Dialog open={decisionDialogOpen} onClose={() => setDecisionDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ backgroundColor: USIS_COLORS.black, color: USIS_COLORS.gold }}>
          {decision === 'approve' ? 'Approve Request' : 'Reject Request'}
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <TextField
            label={decision === 'approve' ? 'Approval Comments (Optional)' : 'Rejection Reason'}
            value={decisionComment}
            onChange={(e) => setDecisionComment(e.target.value)}
            multiline
            rows={4}
            fullWidth
            required={decision === 'reject'}
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setDecisionDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={handleApprovalDecision}
            variant="contained"
            disabled={loading || (decision === 'reject' && !decisionComment.trim())}
            sx={{
              backgroundColor: decision === 'approve' ? '#4caf50' : '#f44336',
              '&:hover': {
                backgroundColor: decision === 'approve' ? '#45a049' : '#da190b',
              },
            }}
          >
            {loading ? <CircularProgress size={20} /> : (decision === 'approve' ? 'Approve' : 'Reject')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Comments Dialog */}
      <Dialog open={commentsDialogOpen} onClose={() => setCommentsDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ backgroundColor: USIS_COLORS.black, color: USIS_COLORS.gold }}>
          Approval Comments
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mb: 2 }}>
            {comments.map((comment) => (
              <Paper key={comment.id} sx={{ p: 2, backgroundColor: '#f5f5f5' }}>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 1 }}>
                  <Typography variant="subtitle2" fontWeight="bold">
                    {comment.author_name}
                  </Typography>
                  <Typography variant="caption" color="textSecondary">
                    {new Date(comment.created_at).toLocaleString()}
                  </Typography>
                </Box>
                <Typography variant="body2">{comment.comment}</Typography>
              </Paper>
            ))}
          </Box>
          <TextField
            label="Add Comment"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            multiline
            rows={3}
            fullWidth
            sx={{ mt: 1 }}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setCommentsDialogOpen(false)}>Close</Button>
          <Button 
            onClick={handleAddComment}
            variant="contained"
            disabled={!newComment.trim()}
            sx={{
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': {
                backgroundColor: USIS_COLORS.black,
                color: USIS_COLORS.gold,
              },
            }}
          >
            Add Comment
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default Approvals;
