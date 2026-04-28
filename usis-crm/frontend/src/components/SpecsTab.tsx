import React from 'react';
import { Box, Typography, Card, CardContent } from '@mui/material';

interface SpecsTabProps {
  projectId: string;
}

const SpecsTab: React.FC<SpecsTabProps> = ({ projectId }) => {
  return (
    <Box>
      <Typography variant="h6" fontWeight="bold" gutterBottom>
        Specifications Management
      </Typography>
      <Card>
        <CardContent>
          <Typography variant="body1">
            Project specifications and documentation features for Project ID: {projectId}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            Coming soon...
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
};

export default SpecsTab;
