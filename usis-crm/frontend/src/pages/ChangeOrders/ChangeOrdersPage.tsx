import React from 'react';
import { Alert, Box, CircularProgress, Typography } from '@mui/material';
import { useParams } from 'react-router-dom';
import ChangeOrderList from './ChangeOrderList';

const ChangeOrdersPage: React.FC = () => {
  const { id } = useParams();
  const projectId = Number(id);

  if (!projectId) {
    return (
      <Box sx={{ p: 3 }}>
        <Alert severity="error">Project not found.</Alert>
      </Box>
    );
  }

  return (
    <Box sx={{ p: { xs: 1.5, md: 3 } }}>
      <Typography variant="h5" sx={{ fontWeight: 800, mb: 2 }}>
        Change Orders
      </Typography>
      <ChangeOrderList projectId={projectId} title="Project Change Orders" />
    </Box>
  );
};

export default ChangeOrdersPage;
