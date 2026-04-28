import React from 'react';
import { Box, Typography, Card, CardContent } from '@mui/material';

const Approvals: React.FC = () => {
  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" gutterBottom>
        Approvals Workflow
      </Typography>
      <Card>
        <CardContent>
          <Typography variant="body1">
            Project approval and workflow management features coming soon...
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
};

export default Approvals;
