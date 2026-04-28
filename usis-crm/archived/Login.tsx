import React, { useState } from 'react';
import axios from 'axios';
import { 
  Button, 
  TextField, 
  Typography, 
  Paper, 
  Box,
  Alert,
  CircularProgress
} from '@mui/material';
import {
  Business as BusinessIcon
} from '@mui/icons-material';

interface Props {
  onLogin: (token: string, role: string, userInfo: any) => void;
}

const Login: React.FC<Props> = ({ onLogin }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      // Use absolute URL to backend server
      const res = await axios.post('http://localhost:3001/api/login', { 
        username, 
        password 
      });
      localStorage.setItem('token', res.data.token);
      localStorage.setItem('user', JSON.stringify(res.data.user));
      onLogin(res.data.token, res.data.user.role, res.data.user);
    } catch (backendError: any) {
      console.error('Login error:', backendError);
      setError(backendError?.response?.data?.error || 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // USMA color scheme: Gold (#B8860B) and Black (#1C1C1C)
  return (
    <Box sx={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #1C1C1C 0%, #2C2C2C 100%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      p: 2
    }}>
      <Box sx={{ maxWidth: 400, width: '100%' }}>
        {/* Header */}
        <Box sx={{ textAlign: 'center', mb: 4 }}>
          <BusinessIcon sx={{ fontSize: 60, color: '#B8860B', mb: 2 }} />
          <Typography variant="h3" sx={{ color: '#B8860B', fontWeight: 'bold', mb: 1 }}>
            CRM Dashboard
          </Typography>
          <Typography variant="h6" sx={{ color: 'rgba(184,134,11,0.8)' }}>
            Construction Management System
          </Typography>
        </Box>

        {/* Login Form */}
        <Paper elevation={12} sx={{
          p: 4,
          borderRadius: 3,
          background: 'rgba(255,255,255,0.98)',
          border: '2px solid #B8860B',
          boxShadow: '0 8px 32px rgba(184,134,11,0.3)'
        }}>
          <Box sx={{ textAlign: 'center', mb: 3 }}>
            <Typography variant="h4" sx={{ fontWeight: 'bold', mb: 1, color: '#1C1C1C' }}>
              Welcome Back
            </Typography>
            <Typography variant="body1" sx={{ color: '#666' }}>
              Sign in to access your dashboard
            </Typography>
          </Box>

          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}

          <form onSubmit={handleLogin}>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <TextField
                fullWidth
                label="Username"
                variant="outlined"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                disabled={loading}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    '&:hover fieldset': { borderColor: '#B8860B' },
                    '&.Mui-focused fieldset': { borderColor: '#B8860B' }
                  },
                  '& .MuiInputLabel-root.Mui-focused': { color: '#B8860B' }
                }}
              />
              
              <TextField
                fullWidth
                label="Password"
                type="password"
                variant="outlined"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                disabled={loading}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    '&:hover fieldset': { borderColor: '#B8860B' },
                    '&.Mui-focused fieldset': { borderColor: '#B8860B' }
                  },
                  '& .MuiInputLabel-root.Mui-focused': { color: '#B8860B' }
                }}
              />
              
              <Button
                type="submit"
                variant="contained"
                size="large"
                disabled={loading || !username || !password}
                sx={{
                  mt: 2,
                  py: 1.5,
                  background: '#B8860B',
                  color: '#FFFFFF',
                  fontWeight: 'bold',
                  fontSize: '1.1rem',
                  '&:hover': { 
                    background: '#A0750A',
                    transform: 'translateY(-1px)',
                    boxShadow: '0 4px 12px rgba(184,134,11,0.4)'
                  },
                  '&:disabled': {
                    background: '#ccc'
                  },
                  transition: 'all 0.2s ease-in-out'
                }}
              >
                {loading ? (
                  <CircularProgress size={24} sx={{ color: '#FFFFFF' }} />
                ) : (
                  'Sign In'
                )}
              </Button>
            </Box>
          </form>
        </Paper>
      </Box>
    </Box>
  );
};

export default Login;