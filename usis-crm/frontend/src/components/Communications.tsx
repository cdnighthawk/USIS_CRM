import React from 'react';
import { Box, Typography, Card, CardContent } from '@mui/material';

const Communications: React.FC = () => {
  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" gutterBottom>
        Communications Center
      </Typography>
      <Card>
        <CardContent>
          <Typography variant="body1">
            Project communications and messaging features coming soon...
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
};

export default Communications;
