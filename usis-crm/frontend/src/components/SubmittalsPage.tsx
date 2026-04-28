import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Button,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Chip,
  IconButton,
  Tooltip,
  TextField,
  InputAdornment,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  LinearProgress,
} from '@mui/material';
import {
  Add as AddIcon,
  Search as SearchIcon,
  Edit as EditIcon,
  Visibility as ViewIcon,
  CloudUpload as UploadIcon,
  Description as DocumentIcon,
} from '@mui/icons-material';

interface Submittal {
  id: number;
  submittalNumber: string;
  title: string;
  description: string;
  status: 'pending' | 'under-review' | 'approved' | 'rejected' | 'resubmit';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  projectId: number;
  projectName: string;
  submittedBy: string;
  submittedDate: string;
  reviewedBy?: string;
  reviewedDate?: string;
  dueDate: string;
  progress: number;
  attachments: number;
}

const SubmittalsPage: React.FC = () => {
  const [submittals, setSubmittals] = useState<Submittal[]>([]);
  const [filteredSubmittals, setFilteredSubmittals] = useState<Submittal[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  // Mock data
  useEffect(() => {
    const mockSubmittals: Submittal[] = [
      {
        id: 1,
        submittalNumber: 'SUB-001',
        title: 'Structural Steel Details',
        description: 'Shop drawings for structural steel beams and connections',
        status: 'under-review',
        priority: 'high',
        projectId: 1,
        projectName: 'Fort Knox Barracks Renovation',
        submittedBy: 'Steel Contractor LLC',
        submittedDate: '2024-08-01',
        reviewedBy: 'John Smith',
        reviewedDate: '2024-08-05',
        dueDate: '2024-08-15',
        progress: 60,
        attachments: 5,
      },
      {
        id: 2,
        submittalNumber: 'SUB-002',
        title: 'HVAC Equipment Specifications',
        description: 'Equipment specifications for air handling units and ductwork',
        status: 'pending',
        priority: 'medium',
        projectId: 2,
        projectName: 'West Point Dining Facility',
        submittedBy: 'HVAC Systems Inc.',
        submittedDate: '2024-08-03',
        dueDate: '2024-08-18',
        progress: 25,
        attachments: 3,
      },
      {
        id: 3,
        submittalNumber: 'SUB-003',
        title: 'Electrical Panel Schedule',
        description: 'Electrical panel schedule and circuit layouts',
        status: 'approved',
        priority: 'high',
        projectId: 3,
        projectName: 'Pentagon Office Complex',
        submittedBy: 'Elite Electric Corp',
        submittedDate: '2024-07-28',
        reviewedBy: 'Sarah Johnson',
        reviewedDate: '2024-08-02',
        dueDate: '2024-08-10',
        progress: 100,
        attachments: 8,
      },
      {
        id: 4,
        submittalNumber: 'SUB-004',
        title: 'Concrete Mix Design',
        description: 'Concrete mix design for foundation and structural elements',
        status: 'rejected',
        priority: 'urgent',
        projectId: 4,
        projectName: 'Fort Bragg Training Center',
        submittedBy: 'Concrete Solutions Ltd',
        submittedDate: '2024-07-30',
        reviewedBy: 'Mike Davis',
        reviewedDate: '2024-08-04',
        dueDate: '2024-08-12',
        progress: 15,
        attachments: 2,
      },
      {
        id: 5,
        submittalNumber: 'SUB-005',
        title: 'Window and Door Schedule',
        description: 'Window and door specifications with hardware details',
        status: 'resubmit',
        priority: 'medium',
        projectId: 5,
        projectName: 'Naval Academy Library',
        submittedBy: 'Window World Inc',
        submittedDate: '2024-08-02',
        reviewedBy: 'Lisa Brown',
        reviewedDate: '2024-08-06',
        dueDate: '2024-08-20',
        progress: 40,
        attachments: 6,
      },
    ];
    setSubmittals(mockSubmittals);
    setFilteredSubmittals(mockSubmittals);
  }, []);

  // Filter and search logic
  useEffect(() => {
    let filtered = submittals;

    if (searchTerm) {
      filtered = filtered.filter(
        (submittal) =>
          submittal.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
          submittal.submittalNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
          submittal.projectName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          submittal.submittedBy.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (statusFilter !== 'all') {
      filtered = filtered.filter((submittal) => submittal.status === statusFilter);
    }

    if (priorityFilter !== 'all') {
      filtered = filtered.filter((submittal) => submittal.priority === priorityFilter);
    }

    setFilteredSubmittals(filtered);
  }, [submittals, searchTerm, statusFilter, priorityFilter]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved': return 'success';
      case 'under-review': return 'info';
      case 'pending': return 'warning';
      case 'rejected': return 'error';
      case 'resubmit': return 'secondary';
      default: return 'default';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'error';
      case 'high': return 'warning';
      case 'medium': return 'info';
      case 'low': return 'default';
      default: return 'default';
    }
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };

  const getStatusCounts = () => {
    return {
      total: submittals.length,
      pending: submittals.filter(s => s.status === 'pending').length,
      underReview: submittals.filter(s => s.status === 'under-review').length,
      approved: submittals.filter(s => s.status === 'approved').length,
      rejected: submittals.filter(s => s.status === 'rejected').length,
    };
  };

  const statusCounts = getStatusCounts();

  return (
    <Box>
      {/* Header */}
      <Box sx={{ mb: 4, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <Box>
          <Typography variant="h4" fontWeight="bold" gutterBottom>
            Submittals Management
          </Typography>
          <Typography variant="subtitle1" color="text.secondary">
            Track and manage project submittals and documentation
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          sx={{
            backgroundColor: 'primary.main',
            '&:hover': { backgroundColor: 'primary.dark' },
          }}
        >
          New Submittal
        </Button>
      </Box>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="primary" fontWeight="bold">
                {statusCounts.total}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Total Submittals
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="warning.main" fontWeight="bold">
                {statusCounts.pending}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Pending Review
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="info.main" fontWeight="bold">
                {statusCounts.underReview}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Under Review
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="success.main" fontWeight="bold">
                {statusCounts.approved}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Approved
              </Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={2.4}>
          <Card>
            <CardContent sx={{ textAlign: 'center' }}>
              <Typography variant="h4" color="error.main" fontWeight="bold">
                {statusCounts.rejected}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Rejected
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Filters */}
      <Paper sx={{ p: 3, mb: 3 }}>
        <Grid container spacing={3} alignItems="center">
          <Grid item xs={12} md={4}>
            <TextField
              fullWidth
              label="Search Submittals"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Status</InputLabel>
              <Select
                value={statusFilter}
                label="Status"
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <MenuItem value="all">All Statuses</MenuItem>
                <MenuItem value="pending">Pending</MenuItem>
                <MenuItem value="under-review">Under Review</MenuItem>
                <MenuItem value="approved">Approved</MenuItem>
                <MenuItem value="rejected">Rejected</MenuItem>
                <MenuItem value="resubmit">Resubmit</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={3}>
            <FormControl fullWidth>
              <InputLabel>Priority</InputLabel>
              <Select
                value={priorityFilter}
                label="Priority"
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <MenuItem value="all">All Priorities</MenuItem>
                <MenuItem value="urgent">Urgent</MenuItem>
                <MenuItem value="high">High</MenuItem>
                <MenuItem value="medium">Medium</MenuItem>
                <MenuItem value="low">Low</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} md={2}>
            <Button
              variant="outlined"
              startIcon={<UploadIcon />}
              fullWidth
              sx={{
                bordercolor: 'primary.main',
                color: 'primary.main',
                '&:hover': { bordercolor: 'primary.main', backgroundColor: 'rgba(217, 119, 87, 0.04)' },
              }}
            >
              Upload
            </Button>
          </Grid>
        </Grid>
      </Paper>

      {/* Submittals Table */}
      <TableContainer component={Paper}>
        <Table>
          <TableHead>
            <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
              <TableCell><strong>Submittal #</strong></TableCell>
              <TableCell><strong>Title</strong></TableCell>
              <TableCell><strong>Project</strong></TableCell>
              <TableCell><strong>Status</strong></TableCell>
              <TableCell><strong>Priority</strong></TableCell>
              <TableCell><strong>Progress</strong></TableCell>
              <TableCell><strong>Due Date</strong></TableCell>
              <TableCell><strong>Attachments</strong></TableCell>
              <TableCell><strong>Actions</strong></TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredSubmittals.map((submittal) => (
              <TableRow key={submittal.id} hover>
                <TableCell>
                  <Typography variant="subtitle2" fontWeight="medium">
                    {submittal.submittalNumber}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="subtitle2" fontWeight="medium">
                    {submittal.title}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    by {submittal.submittedBy}
                  </Typography>
                </TableCell>
                <TableCell>{submittal.projectName}</TableCell>
                <TableCell>
                  <Chip
                    label={submittal.status.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase())}
                    color={getStatusColor(submittal.status) as any}
                    size="small"
                  />
                </TableCell>
                <TableCell>
                  <Chip
                    label={submittal.priority.charAt(0).toUpperCase() + submittal.priority.slice(1)}
                    color={getPriorityColor(submittal.priority) as any}
                    size="small"
                    variant="outlined"
                  />
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                    <LinearProgress
                      variant="determinate"
                      value={submittal.progress}
                      sx={{ width: 60, height: 6, borderRadius: 3 }}
                    />
                    <Typography variant="caption">{submittal.progress}%</Typography>
                  </Box>
                </TableCell>
                <TableCell>{formatDate(submittal.dueDate)}</TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                    <DocumentIcon fontSize="small" color="action" />
                    <Typography variant="body2">{submittal.attachments}</Typography>
                  </Box>
                </TableCell>
                <TableCell>
                  <Box sx={{ display: 'flex', gap: 0.5 }}>
                    <Tooltip title="View Details">
                      <IconButton size="small" color="primary">
                        <ViewIcon />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit Submittal">
                      <IconButton size="small" color="warning">
                        <EditIcon />
                      </IconButton>
                    </Tooltip>
                  </Box>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      {filteredSubmittals.length === 0 && (
        <Paper sx={{ p: 4, textAlign: 'center', mt: 3 }}>
          <Typography variant="h6" color="text.secondary">
            No submittals found
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Try adjusting your search criteria or filters
          </Typography>
        </Paper>
      )}
    </Box>
  );
};

export default SubmittalsPage;

