import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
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
  TablePagination,
  Alert,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Snackbar
} from '@mui/material';
import {
  Build as BuildIcon,
  AttachMoney as MoneyIcon,
  Schedule as ScheduleIcon,
  CheckCircle as CheckIcon,
  Visibility as VisibilityIcon,
  Assignment as AssignmentIcon
} from '@mui/icons-material';
import { useCrmStore } from '../store/crmStore';

const defaultNewEstimate = {
  name: '',
  description: '',
  value: '',
};

const defaultNewProject = {
  name: '',
  location_city: '',
  location_state: '',
  client_company_name: '',
  estimatedValue: '',
};

interface ActiveProjectsProps {
  onProjectClick?: (projectId: string) => void;
}

const ActiveProjects: React.FC<ActiveProjectsProps> = ({ onProjectClick }) => {
  // Add Estimate Dialog State
  const [addEstimateDialogOpen, setAddEstimateDialogOpen] = useState(false);
  const [estimateProjectId, setEstimateProjectId] = useState<string | null>(null);
  const [newEstimate, setNewEstimate] = useState(defaultNewEstimate);
  const navigate = useNavigate();
  const { projects, users } = useCrmStore();
  
  // State
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [selectedProject, setSelectedProject] = useState<any>(null);
  const [selectedProjectManager, setSelectedProjectManager] = useState('');
  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'warning' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'success'
  });

  // Add Project Dialog State
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [addOptionDialogOpen, setAddOptionDialogOpen] = useState(false);
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [showEstimateSelect, setShowEstimateSelect] = useState(false);
  const [newProject, setNewProject] = useState(defaultNewProject);

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  // Helper functions
  const getDaysUntilDue = (dueDate: string) => {
    const now = new Date();
    const due = new Date(dueDate);
    const diffTime = due.getTime() - now.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const getDueDateColor = (dueDate: string) => {
    const daysUntil = getDaysUntilDue(dueDate);
    if (daysUntil < 0) return '#f44336'; // Red - overdue
    if (daysUntil <= 7) return '#ff9800'; // Orange - due soon
    if (daysUntil <= 30) return '#ffc107'; // Yellow - upcoming
    return '#4caf50'; // Green - plenty of time
  };

  const getStatusColor = (status: string) => {
    switch (status?.toLowerCase()) {
      case 'lead-denied': return '#f44336'; // Red
      case 'lead': return '#2196f3'; // Blue
      case 'estimate': return '#ff9800'; // Orange
      case 'submitted lost': return '#e91e63'; // Pink
      case 'submitted won': return '#9c27b0'; // Purple
      case 'active': return '#4caf50'; // Green
      case 'active warranty': return '#00bcd4'; // Cyan
      case 'active closed': return '#607d8b'; // Blue Grey
      default: return colors.gray;
    }
  };

  const getStatusDisplay = (project: any) => {
    const status = project.status || project.submissionState || project.projectStatus || 'Lead';
    const statusMap: { [key: string]: string } = {
      'lead': 'Lead',
      'estimate': 'Estimate',
      'estimating': 'Estimate',
      'submitted': 'Submitted Won',
      'submitted-won': 'Submitted Won',
      'submitted-lost': 'Submitted Lost',
      'lost': 'Submitted Lost',
      'won': 'Submitted Won',
      'accepted': 'Active',
      'active': 'Active',
      'active-warranty': 'Active Warranty',
      'warranty': 'Active Warranty',
      'active-closed': 'Active Closed',
      'closed': 'Active Closed',
      'completed': 'Active Closed',
      'denied': 'Lead-Denied',
      'rejected': 'Lead-Denied',
      'lead-denied': 'Lead-Denied'
    };
    return statusMap[status?.toLowerCase()] || status || 'Lead';
  };

  // Data filtering
  const activeProjects = projects.filter(project => 
    project.submissionState === 'ACCEPTED'
  );

  const visibleProjects = projects.filter(project => {
    return project.submissionState !== 'DECLINED';
  });

  // Calculate summary stats
  const totalActiveProjects = activeProjects.length;
  const totalValue = activeProjects.reduce((sum, project) => sum + (project.estimatedValue || 0), 0);
  const urgentProjects = activeProjects.filter(project => {
    if (!project.dueAt) return false;
    const daysUntilDue = getDaysUntilDue(project.dueAt);
    return daysUntilDue <= 30 && daysUntilDue >= 0;
  }).length;
  const completedProjects = activeProjects.length; // All active projects are "completed" in the sense that they're won

  // Event handlers
  const handleChangePage = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleViewProject = (project: any) => {
    if (onProjectClick) {
      onProjectClick(project.id.toString());
    } else {
      navigate(`/active-projects/${project.id}`);
    }
  };

  const handleAssignProjectManager = (project: any) => {
    setSelectedProject(project);
    setSelectedProjectManager(project.assignedEstimator || '');
    setAssignDialogOpen(true);
  };

  const handleAssignSubmit = async () => {
    if (selectedProject && selectedProjectManager) {
      setNotification({
        open: true,
        message: `Project manager would be assigned to ${selectedProject.name}`,
        severity: 'success'
      });

      setAssignDialogOpen(false);
      setSelectedProject(null);
      setSelectedProjectManager('');
    }
  };

  // Get project managers
  const projectManagers = users.filter(user => 
    user.role === 'admin' || user.role === 'estimator'
  );

  const getAssignedProjectManagerName = (managerId: string | undefined) => {
    if (!managerId) return 'Unassigned';
    const manager = users.find(user => user.id === managerId);
    return manager ? manager.name : 'Unassigned';
  };

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 3 }}>
        <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
          Active Projects
        </Typography>
        <Button
          variant="contained"
          color="primary"
          sx={{ bgcolor: colors.gold, color: colors.richBlack, fontWeight: 'bold', boxShadow: 0, '&:hover': { bgcolor: colors.richBlack, color: colors.gold } }}
          onClick={() => setAddOptionDialogOpen(true)}
        >
          Add New Project
        </Button>
      </Box>

      {/* Add Project Option Dialog */}
      <Dialog open={addOptionDialogOpen} onClose={() => setAddOptionDialogOpen(false)}>
        <DialogTitle>Add Project</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 1, minWidth: 300, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Button
              variant="outlined"
              sx={{ fontWeight: 'bold', mb: 1 }}
              onClick={() => {
                setAddOptionDialogOpen(false);
                setShowEstimateSelect(true);
              }}
            >
              Select Estimate
            </Button>
            <Button
              variant="contained"
              sx={{ fontWeight: 'bold', bgcolor: colors.gold, color: colors.richBlack, '&:hover': { bgcolor: colors.richBlack, color: colors.gold } }}
              onClick={() => {
                setAddOptionDialogOpen(false);
                setShowNewProjectForm(true);
              }}
            >
              Create New Project
            </Button>
          </Box>
        </DialogContent>
      </Dialog>

      {/* Select Estimate Dialog (placeholder) */}
      <Dialog open={showEstimateSelect} onClose={() => setShowEstimateSelect(false)}>
        <DialogTitle>Select Estimate to Convert</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            (Estimate selection UI goes here)
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowEstimateSelect(false)}>Cancel</Button>
          <Button variant="contained" disabled>
            Convert to Project
          </Button>
        </DialogActions>
      </Dialog>

      {/* Add Project Dialog (only show if Create New Project is chosen) */}
      <Dialog open={showNewProjectForm} onClose={() => setShowNewProjectForm(false)}>
        <DialogTitle>Add New Project</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, minWidth: 300, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <FormControl fullWidth>
              <InputLabel shrink>Project Name</InputLabel>
              <input
                type="text"
                value={newProject.name}
                onChange={e => setNewProject({ ...newProject, name: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Project Name"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>City</InputLabel>
              <input
                type="text"
                value={newProject.location_city}
                onChange={e => setNewProject({ ...newProject, location_city: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="City"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>State</InputLabel>
              <input
                type="text"
                value={newProject.location_state}
                onChange={e => setNewProject({ ...newProject, location_state: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="State"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>Client Company</InputLabel>
              <input
                type="text"
                value={newProject.client_company_name}
                onChange={e => setNewProject({ ...newProject, client_company_name: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Client Company Name"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>Estimated Value</InputLabel>
              <input
                type="number"
                value={newProject.estimatedValue}
                onChange={e => setNewProject({ ...newProject, estimatedValue: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Estimated Value"
              />
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setShowNewProjectForm(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => {
              if (!newProject.name) {
                setNotification({ open: true, message: 'Project name is required', severity: 'error' });
                return;
              }
              const id = Math.floor(Math.random() * 1000000).toString();
              const projectToAdd = {
                id,
                name: newProject.name,
                location_city: newProject.location_city,
                location_state: newProject.location_state,
                client_company_name: newProject.client_company_name,
                estimatedValue: Number(newProject.estimatedValue) || 0,
                submissionState: "ACCEPTED" as const,
                status: 'active',
              };
              if (typeof (window as any).addProjectToStore === 'function') {
                (window as any).addProjectToStore(projectToAdd);
              } else if (useCrmStore.getState().addProject) {
                useCrmStore.getState().addProject(projectToAdd);
              }
              setNotification({ open: true, message: 'Project added!', severity: 'success' });
              setShowNewProjectForm(false);
              setNewProject({ name: '', location_city: '', location_state: '', client_company_name: '', estimatedValue: '' });
            }}
          >
            Add
          </Button>
        </DialogActions>
      </Dialog>

      {/* Summary Cards removed as requested */}

      {/* Projects Table */}
      <Card elevation={2}>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 2, fontWeight: 'bold', color: colors.richBlack }}>
            Active Projects Overview
          </Typography>
          
          <TableContainer component={Paper} elevation={0}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell><strong>Project Name</strong></TableCell>
                  <TableCell><strong>Status</strong></TableCell>
                  <TableCell><strong>Location</strong></TableCell>
                  <TableCell><strong>Client</strong></TableCell>
                  <TableCell><strong>Actions</strong></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {activeProjects
                  .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
                  .map((project) => {
                    return (
                      <TableRow 
                        key={project.id}
                        sx={{ 
                          '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                          cursor: 'pointer' 
                        }}
                        onClick={() => handleViewProject(project)}
                      >
                        <TableCell>
                          <Box>
                            <Typography variant="body1" sx={{ fontWeight: 'medium', color: colors.richBlack }}>
                              {project.name}
                            </Typography>
                            <Typography variant="body2" sx={{ color: colors.gray, fontSize: '0.875rem' }}>
                              #{project.id}
                            </Typography>
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Chip
                            label={getStatusDisplay(project)}
                            sx={{
                              bgcolor: getStatusColor(getStatusDisplay(project)),
                              color: 'white',
                              fontWeight: 'bold',
                              fontSize: '0.75rem'
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            {project.location_city && project.location_state ? `${project.location_city}, ${project.location_state}` : 'Location TBD'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Typography variant="body2" sx={{ color: colors.richBlack }}>
                            {project.client_company_name || 'Client TBD'}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Tooltip title="View Project Details">
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleViewProject(project);
                              }}
                            >
                              <VisibilityIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Assign Project Manager">
                            <IconButton 
                              size="small" 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAssignProjectManager(project);
                              }}
                            >
                              <AssignmentIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </TableCell>
      {/* Add Estimate Dialog */}
      <Dialog open={addEstimateDialogOpen} onClose={() => setAddEstimateDialogOpen(false)}>
        <DialogTitle>Add Estimate</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, minWidth: 300, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <FormControl fullWidth>
              <InputLabel shrink>Estimate Name</InputLabel>
              <input
                type="text"
                value={newEstimate.name}
                onChange={e => setNewEstimate({ ...newEstimate, name: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Estimate Name"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>Description</InputLabel>
              <input
                type="text"
                value={newEstimate.description}
                onChange={e => setNewEstimate({ ...newEstimate, description: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Description"
              />
            </FormControl>
            <FormControl fullWidth>
              <InputLabel shrink>Value</InputLabel>
              <input
                type="number"
                value={newEstimate.value}
                onChange={e => setNewEstimate({ ...newEstimate, value: e.target.value })}
                style={{ padding: 8, borderRadius: 4, border: '1px solid #ccc' }}
                placeholder="Estimate Value"
              />
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAddEstimateDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => {
              if (!newEstimate.name) {
                setNotification({ open: true, message: 'Estimate name is required', severity: 'error' });
                return;
              }
              // Add to project (local demo, assumes project has 'estimates' array)
              if (estimateProjectId) {
                const state = useCrmStore.getState();
                const project = state.projects.find((p: any) => p.id === estimateProjectId);
                if (project) {
                  // Type assertion to allow estimates property for demo
                  const projectWithEstimates = { ...project, estimates: Array.isArray((project as any).estimates) ? (project as any).estimates : [] } as any;
                  projectWithEstimates.estimates.push({
                    id: Math.floor(Math.random() * 1000000).toString(),
                    name: newEstimate.name,
                    description: newEstimate.description,
                    value: Number(newEstimate.value) || 0,
                  });
                  if (typeof (window as any).updateProjectInStore === 'function') {
                    (window as any).updateProjectInStore(projectWithEstimates);
                  } else if (state.updateProject) {
                    state.updateProject(projectWithEstimates.id, projectWithEstimates);
                  }
                }
              }
              setNotification({ open: true, message: 'Estimate added!', severity: 'success' });
              setAddEstimateDialogOpen(false);
              setNewEstimate({ name: '', description: '', value: '' });
              setEstimateProjectId(null);
            }}
          >
            Add Estimate
          </Button>
        </DialogActions>
      </Dialog>
                      </TableRow>
                    );
                  })}
              </TableBody>
            </Table>
          </TableContainer>

          <TablePagination
            rowsPerPageOptions={[5, 10, 25]}
            component="div"
            count={activeProjects.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={handleChangePage}
            onRowsPerPageChange={handleChangeRowsPerPage}
          />
        </CardContent>
      </Card>

      {/* Assignment Dialog */}
      <Dialog open={assignDialogOpen} onClose={() => setAssignDialogOpen(false)}>
        <DialogTitle>Assign Project Manager</DialogTitle>
        <DialogContent>
          <Box sx={{ mt: 2, minWidth: 300 }}>
            <Typography variant="body2" sx={{ mb: 2 }}>
              Assign a project manager to: <strong>{selectedProject?.name}</strong>
            </Typography>
            <FormControl fullWidth>
              <InputLabel>Project Manager</InputLabel>
              <Select
                value={selectedProjectManager}
                label="Project Manager"
                onChange={(e) => setSelectedProjectManager(e.target.value)}
              >
                {projectManagers.map((manager) => (
                  <MenuItem key={manager.id} value={manager.id}>
                    {manager.name} ({manager.role})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAssignDialogOpen(false)}>Cancel</Button>
          <Button onClick={handleAssignSubmit} variant="contained">Assign</Button>
        </DialogActions>
      </Dialog>

      {/* Notification Snackbar */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification(prev => ({ ...prev, open: false }))}
      >
        <Alert severity={notification.severity} onClose={() => setNotification(prev => ({ ...prev, open: false }))}>
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default ActiveProjects;
