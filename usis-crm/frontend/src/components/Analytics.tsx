import React from 'react';
import { Box, Typography, Card, CardContent } from '@mui/material';

const Analytics: React.FC = () => {
  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" gutterBottom>
        Analytics Dashboard
      </Typography>
      <Card>
        <CardContent>
          <Typography variant="body1">
            Analytics and reporting features coming soon...
          </Typography>
        </CardContent>
      </Card>
    </Box>
  );
};

export default Analytics;
