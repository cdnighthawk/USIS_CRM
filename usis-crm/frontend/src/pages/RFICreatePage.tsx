import React from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Box, Container, Breadcrumbs, Link as MuiLink } from '@mui/material';
import NavigateNextIcon from '@mui/icons-material/NavigateNext';
import RFICreationForm from '../components/RFICreationForm';

interface RFICreatePageProps {
  projectName?: string;
}

const RFICreatePage: React.FC<RFICreatePageProps> = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const navigate = useNavigate();

  const handleSuccess = () => {
    navigate(`/projects/${projectId}/rfis`);
  };

  return (
    <Container maxWidth="lg" sx={{ py: 3 }}>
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
        <span>Create RFI</span>
      </Breadcrumbs>

      <RFICreationForm
        projectId={parseInt(projectId || '0')}
        onSuccess={handleSuccess}
      />
    </Container>
  );
};

export default RFICreatePage;
