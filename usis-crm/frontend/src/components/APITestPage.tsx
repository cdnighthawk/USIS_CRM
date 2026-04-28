import React, { useEffect, useState } from 'react';
import { Box, Typography, Button, CircularProgress } from '@mui/material';

const APITestPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const testAPI = async () => {
    try {
      setLoading(true);
      setError(null);
      console.log('Testing API...');
      
      const response = await fetch('/api/projects?limit=5');
      const json = await response.json();
      
      console.log('API Response:', json);
      setData(json);
      
    } catch (err: any) {
      console.error('API Error:', err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // Auto-test on load
    testAPI();
  }, []);

  return (
    <Box sx={{ p: 4 }}>
      <Typography variant="h4" gutterBottom>API Test Page</Typography>
      
      <Button variant="contained" onClick={testAPI} sx={{ mb: 2 }}>
        Test API Again
      </Button>

      {loading && <CircularProgress />}
      
      {error && (
        <Typography color="error" sx={{ mt: 2 }}>
          Error: {error}
        </Typography>
      )}
      
      {data && (
        <Box sx={{ mt: 4, p: 2, bgcolor: '#F8F9FA', borderRadius: 1 }}>
          <Typography>
            <strong>Total Projects:</strong> {data.total}
          </Typography>
          <Typography>
            <strong>Returned:</strong> {data.count}
          </Typography>
          <Typography sx={{ mt: 2 }}>
            <strong>First Project:</strong>
          </Typography>
          <pre>{JSON.stringify(data.data?.[0], null, 2)}</pre>
        </Box>
      )}
    </Box>
  );
};

export default APITestPage;

