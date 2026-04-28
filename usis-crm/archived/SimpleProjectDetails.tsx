import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Paper,
  Button,
  Grid,
  Chip,
  IconButton,
  CircularProgress,
  Alert,
  Card,
  CardContent,
  Toolbar,
  AppBar,
  Tooltip,
  Divider,
} from '@mui/material';
import {
  ArrowBack as ArrowBackIcon,
  Edit as EditIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  LocationOn as LocationIcon,
  Save as SaveIcon,
  Print as PrintIcon,
  Share as ShareIcon,
  Refresh as RefreshIcon,
  Archive as ArchiveIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  AttachFile as AttachFileIcon,
  Comment as CommentIcon,
  Flag as FlagIcon,
  Description as ProjectDetailsIcon,
  Architecture as DrawingsIcon,
  Article as SpecsIcon,
} from '@mui/icons-material';
import axios from 'axios';

// Define constants to prevent re-creation
const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
  lightGray: '#f5f5f5',
};

const STATUS_COLORS = {
  'active': '#4caf50',
  'pending': '#ff9800',
  'won': '#2196f3',
  'lost': '#f44336',
  'on_hold': '#9e9e9e',
  'undecided': '#9c27b0',
};

interface SimpleProjectDetailsProps {
  projectId: number;
  onBack: () => void;
}

interface ProjectData {
  id: number;
  name: string;
  client_name?: string;
  location_city?: string;
  location_state?: string;
  project_type?: string;
  status?: string;
  project_value?: number;
  bid_date?: string;
  contact_name?: string;
  contact_phone?: string;
  contact_email?: string;
  description?: string;
  notes?: string;
  created_at?: string;
  updated_at?: string;
  // Add any other fields that might exist
  [key: string]: any;
}

const SimpleProjectDetails: React.FC<SimpleProjectDetailsProps> = ({ projectId, onBack }) => {
  const [project, setProject] = useState<ProjectData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    const fetchProject = async () => {
      try {
        setLoading(true);
        setError(null);
        
        const token = localStorage.getItem('token');
        const response = await axios.get(`http://localhost:3001/api/leads/${projectId}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        
        if (isMounted) {
          setProject(response.data);
        }
      } catch (err) {
        console.error('Error fetching project:', err);
        if (isMounted) {
          setError('Failed to load project details');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    if (projectId) {
      fetchProject();
    }

    return () => {
      isMounted = false;
    };
  }, [projectId]);

  const formatCurrency = (value: number | null | undefined): string => {
    if (!value) return 'N/A';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(value);
  };

  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return 'N/A';
    try {
      return new Date(dateString).toLocaleDateString();
    } catch {
      return 'Invalid Date';
    }
  };

  const getStatusColor = (status: string | undefined): string => {
    if (!status) return STATUS_COLORS.pending;
    return STATUS_COLORS[status.toLowerCase() as keyof typeof STATUS_COLORS] || STATUS_COLORS.pending;
  };

  // Toolbar action handlers
  const handleRefresh = () => {
    if (projectId) {
      setProject(null);
      setLoading(true);
      setError(null);
      // The useEffect will trigger a refetch
    }
  };

  const handleEdit = () => {
    console.log('Edit project:', project?.id);
    // TODO: Implement edit functionality
  };

  const handleSave = () => {
    console.log('Save project changes');
    // TODO: Implement save functionality
  };

  const handlePrint = () => {
    window.print();
  };

  const handleShare = () => {
    if (navigator.share && project) {
      navigator.share({
        title: `Project: ${project.name}`,
        text: `Check out this project: ${project.name}`,
        url: window.location.href,
      });
    } else {
      // Fallback: copy to clipboard
      navigator.clipboard.writeText(window.location.href);
      console.log('Project URL copied to clipboard');
    }
  };

  const handleDownload = () => {
    console.log('Download project data');
    // TODO: Implement download functionality
  };

  const handleArchive = () => {
    console.log('Archive project:', project?.id);
    // TODO: Implement archive functionality
  };

  const handleDelete = () => {
    if (confirm('Are you sure you want to delete this project?')) {
      console.log('Delete project:', project?.id);
      // TODO: Implement delete functionality
    }
  };

  const handleAddComment = () => {
    console.log('Add comment to project');
    // TODO: Implement comment functionality
  };

  const handleAttachFile = () => {
    console.log('Attach file to project');
    // TODO: Implement file attachment
  };

  const handleFlag = () => {
    console.log('Flag project for follow-up');
    // TODO: Implement flag functionality
  };

  // Navigation handlers
  const handleProjectDetails = () => {
    console.log('Navigate to Project Details');
    // Already on project details page - could scroll to specific section
  };

  const handleDrawings = () => {
    console.log('Navigate to Drawings for project:', project?.id);
    // TODO: Implement navigation to drawings page/section
  };

  const handleSpecs = () => {
    console.log('Navigate to Specifications for project:', project?.id);
    // TODO: Implement navigation to specs page/section
  };

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 400 }}>
        <CircularProgress sx={{ color: USIS_COLORS.gold }} />
      </Box>
    );
  }

  if (error) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
        <Button 
          variant="outlined" 
          onClick={onBack}
          startIcon={<ArrowBackIcon />}
        >
          Back to Leads
        </Button>
      </Box>
    );
  }

  if (!project) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="warning" sx={{ mb: 2 }}>
          Project not found
        </Alert>
        <Button 
          variant="outlined" 
          onClick={onBack}
          startIcon={<ArrowBackIcon />}
        >
          Back to Leads
        </Button>
      </Box>
    );
  }

  return (
    <Box sx={{ flexGrow: 1 }}>
      {/* Top Navigation Bar */}
      <AppBar 
        position="static" 
        sx={{ 
          backgroundColor: USIS_COLORS.black,
          mb: 0
        }}
      >
        <Toolbar>
          <IconButton 
            edge="start"
            onClick={onBack}
            sx={{ mr: 2, color: USIS_COLORS.gold }}
          >
            <ArrowBackIcon />
          </IconButton>
          
          <Typography variant="h6" sx={{ color: 'white', mr: 3 }}>
            {project?.name || 'Project Details'}
          </Typography>

          {/* Navigation Links */}
          <Box sx={{ display: 'flex', gap: 1, mr: 'auto' }}>
            <Tooltip title="Project Details">
              <IconButton 
                onClick={handleProjectDetails} 
                sx={{ 
                  color: USIS_COLORS.gold,
                  backgroundColor: 'rgba(184, 134, 11, 0.1)',
                  '&:hover': { backgroundColor: 'rgba(184, 134, 11, 0.2)' }
                }}
              >
                <ProjectDetailsIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Drawings">
              <IconButton 
                onClick={handleDrawings} 
                sx={{ 
                  color: 'white',
                  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.1)' }
                }}
              >
                <DrawingsIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Specifications">
              <IconButton 
                onClick={handleSpecs} 
                sx={{ 
                  color: 'white',
                  '&:hover': { backgroundColor: 'rgba(255, 255, 255, 0.1)' }
                }}
              >
                <SpecsIcon />
              </IconButton>
            </Tooltip>
          </Box>

          <Box sx={{ display: 'flex', gap: 1 }}>
            <Tooltip title="Refresh">
              <IconButton onClick={handleRefresh} sx={{ color: USIS_COLORS.gold }}>
                <RefreshIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Edit Project">
              <IconButton onClick={handleEdit} sx={{ color: USIS_COLORS.gold }}>
                <EditIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Save Changes">
              <IconButton onClick={handleSave} sx={{ color: USIS_COLORS.gold }}>
                <SaveIcon />
              </IconButton>
            </Tooltip>
            
            <Divider orientation="vertical" flexItem sx={{ mx: 1, backgroundColor: USIS_COLORS.gold }} />
            
            <Tooltip title="Print">
              <IconButton onClick={handlePrint} sx={{ color: 'white' }}>
                <PrintIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Share">
              <IconButton onClick={handleShare} sx={{ color: 'white' }}>
                <ShareIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Download">
              <IconButton onClick={handleDownload} sx={{ color: 'white' }}>
                <DownloadIcon />
              </IconButton>
            </Tooltip>
            
            <Divider orientation="vertical" flexItem sx={{ mx: 1, backgroundColor: 'white' }} />
            
            <Tooltip title="Attach File">
              <IconButton onClick={handleAttachFile} sx={{ color: 'white' }}>
                <AttachFileIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Add Comment">
              <IconButton onClick={handleAddComment} sx={{ color: 'white' }}>
                <CommentIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Flag for Follow-up">
              <IconButton onClick={handleFlag} sx={{ color: 'white' }}>
                <FlagIcon />
              </IconButton>
            </Tooltip>
            
            <Divider orientation="vertical" flexItem sx={{ mx: 1, backgroundColor: 'white' }} />
            
            <Tooltip title="Archive">
              <IconButton onClick={handleArchive} sx={{ color: '#ff9800' }}>
                <ArchiveIcon />
              </IconButton>
            </Tooltip>
            
            <Tooltip title="Delete">
              <IconButton onClick={handleDelete} sx={{ color: '#f44336' }}>
                <DeleteIcon />
              </IconButton>
            </Tooltip>
          </Box>
        </Toolbar>
      </AppBar>

      {/* Main Content */}
      <Box sx={{ p: 3 }}>
        {/* Status and Basic Info */}
      <Paper sx={{ p: 3, mb: 3 }}>
        <Grid container spacing={3}>
          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Project Status
              </Typography>
              <Chip
                label={project.status || 'Unknown'}
                sx={{
                  backgroundColor: getStatusColor(project.status),
                  color: 'white',
                  fontWeight: 'bold',
                }}
              />
            </Box>
            
            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Project Type
              </Typography>
              <Typography variant="body1">
                {project.project_type || 'Not specified'}
              </Typography>
            </Box>

            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Project Value
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 'bold', fontSize: '1.1em' }}>
                {formatCurrency(project.project_value)}
              </Typography>
            </Box>
          </Grid>

          <Grid item xs={12} md={6}>
            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Location
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <LocationIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                <Typography variant="body1">
                  {project.location_city && project.location_state 
                    ? `${project.location_city}, ${project.location_state}`
                    : 'Location not specified'
                  }
                </Typography>
              </Box>
            </Box>

            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Bid Date
              </Typography>
              <Typography variant="body1">
                {formatDate(project.bid_date)}
              </Typography>
            </Box>

            <Box sx={{ mb: 2 }}>
              <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
                Client
              </Typography>
              <Typography variant="body1" sx={{ fontWeight: 'bold' }}>
                {project.client_name || 'Not specified'}
              </Typography>
            </Box>
          </Grid>
        </Grid>
      </Paper>

      {/* Contact Information */}
      <Paper sx={{ p: 3, mb: 3 }}>
        <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
          Contact Information
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} md={4}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <Typography variant="subtitle2" sx={{ fontWeight: 'bold', mr: 1 }}>
                Name:
              </Typography>
              <Typography variant="body2">
                {project.contact_name || 'Not provided'}
              </Typography>
            </Box>
          </Grid>
          
          <Grid item xs={12} md={4}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <PhoneIcon sx={{ mr: 1, color: USIS_COLORS.gold, fontSize: 20 }} />
              <Typography variant="body2">
                {project.contact_phone || 'Not provided'}
              </Typography>
            </Box>
          </Grid>
          
          <Grid item xs={12} md={4}>
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
              <EmailIcon sx={{ mr: 1, color: USIS_COLORS.gold, fontSize: 20 }} />
              <Typography variant="body2">
                {project.contact_email || 'Not provided'}
              </Typography>
            </Box>
          </Grid>
        </Grid>
      </Paper>

      {/* Description */}
      {project.description && (
        <Paper sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
            Description
          </Typography>
          <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>
            {project.description}
          </Typography>
        </Paper>
      )}

      {/* Notes */}
      {project.notes && (
        <Paper sx={{ p: 3, mb: 3 }}>
          <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
            Notes
          </Typography>
          <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap' }}>
            {project.notes}
          </Typography>
        </Paper>
      )}

      {/* Timestamps */}
      <Paper sx={{ p: 3, backgroundColor: USIS_COLORS.lightGray }}>
        <Typography variant="h6" gutterBottom sx={{ color: USIS_COLORS.black }}>
          Project Timeline
        </Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} md={6}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
              Created:
            </Typography>
            <Typography variant="body2">
              {formatDate(project.created_at)}
            </Typography>
          </Grid>
          <Grid item xs={12} md={6}>
            <Typography variant="subtitle2" sx={{ fontWeight: 'bold' }}>
              Last Updated:
            </Typography>
            <Typography variant="body2">
              {formatDate(project.updated_at)}
            </Typography>
          </Grid>
        </Grid>
      </Paper>
      </Box>
    </Box>
  );
};

export default SimpleProjectDetails;
