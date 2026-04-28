import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Box,
  Button,
  Container,
  Tabs,
  Tab,
  Typography,
  Card,
  CardContent,
  Breadcrumbs,
  Link as MuiLink,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import RFIList from '../components/RFIList';
import RFICreationForm from '../components/RFICreationForm';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

const TabPanel = (props: TabPanelProps) => {
  const { children, value, index } = props;
  return (
    <div role="tabpanel" hidden={value !== index}>
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  );
};

const RFIDashboardPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();
  const [tabValue, setTabValue] = useState(0);
  const [showCreateForm, setShowCreateForm] = useState(false);

  if (!projectId) {
    return (
      <Container>
        <Typography color="error">Invalid project ID</Typography>
      </Container>
    );
  }

  const projectIdNum = parseInt(projectId);

  const handleFormSuccess = () => {
    setShowCreateForm(false);
    setTabValue(0); // Switch to list view
    // Trigger refresh of RFI list
    window.location.reload();
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
      {/* Breadcrumbs */}
      <Breadcrumbs
        separator={<NavigateNextIcon fontSize="small" />}
        sx={{ mb: 3 }}
      >
        <MuiLink
          color="inherit"
          onClick={() => navigate('/projects')}
          sx={{ cursor: 'pointer' }}
        >
          Projects
        </MuiLink>
        <MuiLink
          color="inherit"
          onClick={() => navigate(`/projects/${projectId}`)}
          sx={{ cursor: 'pointer' }}
        >
          Project Details
        </MuiLink>
        <span>RFIs</span>
      </Breadcrumbs>

      {/* Header */}
      <Box sx={{ mb: 3 }}>
        <Typography variant="h4" gutterBottom>
          Project RFI Management
        </Typography>
        <Typography variant="body2" color="textSecondary">
          Create, track, and manage Requests for Information for this project.
        </Typography>
      </Box>

      {/* Tabbed Interface */}
      <Card>
        <Tabs
          value={tabValue}
          onChange={(_, val) => setTabValue(val)}
          sx={{ borderBottom: 1, borderColor: 'divider', bgcolor: '#F8F9FA' }}
        >
          <Tab label="RFI List" />
          <Tab label="Create New RFI" />
        </Tabs>

        <CardContent>
          {/* TAB 0: RFI LIST */}
          <TabPanel value={tabValue} index={0}>
            <RFIList
              projectId={projectIdNum}
              onAddNew={() => setTabValue(1)}
            />
          </TabPanel>

          {/* TAB 1: CREATE RFI */}
          <TabPanel value={tabValue} index={1}>
            <RFICreationForm
              projectId={projectIdNum}
              onSuccess={handleFormSuccess}
            />
          </TabPanel>
        </CardContent>
      </Card>

      {/* Quick Stats (Optional) */}
      <Box sx={{ mt: 4, display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(4, 1fr)' }, gap: 2 }}>
        <Card>
          <CardContent sx={{ textAlign: 'center' }}>
            <Typography color="textSecondary" gutterBottom>
              Total RFIs
            </Typography>
            <Typography variant="h6">—</Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent sx={{ textAlign: 'center' }}>
            <Typography color="textSecondary" gutterBottom>
              Open
            </Typography>
            <Typography variant="h6" color="info">—</Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent sx={{ textAlign: 'center' }}>
            <Typography color="textSecondary" gutterBottom>
              Answered
            </Typography>
            <Typography variant="h6" color="success">—</Typography>
          </CardContent>
        </Card>
        <Card>
          <CardContent sx={{ textAlign: 'center' }}>
            <Typography color="textSecondary" gutterBottom>
              Overdue
            </Typography>
            <Typography variant="h6" color="error">—</Typography>
          </CardContent>
        </Card>
      </Box>
    </Container>
  );
};

export default RFIDashboardPage;

