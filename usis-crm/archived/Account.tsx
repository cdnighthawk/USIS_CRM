import React from 'react';
import {
  Box,
  Paper,
  Typography,
  Card,
  CardContent,
  Grid,
  Avatar,
  Divider,
  Button,
  Link
} from '@mui/material';
import { Link as RouterLink } from 'react-router-dom';
import {
  Person as PersonIcon,
  Email as EmailIcon,
  Business as BusinessIcon,
  Security as SecurityIcon
} from '@mui/icons-material';
import { useCrmStore } from '../store/crmStore';

const Account: React.FC = () => {
  const { currentUser } = useCrmStore();

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  if (!currentUser) {
    return (
      <Box sx={{ p: 3 }}>
        <Typography variant="h4" sx={{ color: colors.richBlack }}>
          Account Information
        </Typography>
        <Typography variant="body1" sx={{ mt: 2, color: colors.gray }}>
          No user information available.
        </Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, fontWeight: 'bold', color: colors.richBlack }}>
        Account Information
      </Typography>

      <Grid container spacing={3}>
        {/* User Profile Card */}
        <Grid item xs={12} md={6}>
          <Card elevation={2} sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Box sx={{ display: 'flex', alignItems: 'center', mb: 3 }}>
                <Avatar
                  sx={{
                    width: 64,
                    height: 64,
                    bgcolor: colors.gold,
                    color: colors.richBlack,
                    fontSize: '24px',
                    fontWeight: 'bold',
                    mr: 2
                  }}
                >
                  {currentUser.initials}
                </Avatar>
                <Box>
                  <Typography variant="h5" sx={{ fontWeight: 'bold', color: colors.richBlack }}>
                    {currentUser.name}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray, textTransform: 'capitalize' }}>
                    {currentUser.role}
                  </Typography>
                </Box>
              </Box>

              <Divider sx={{ my: 2 }} />

              <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <EmailIcon sx={{ color: colors.gray, mr: 2 }} />
                <Typography variant="body1" sx={{ color: colors.richBlack }}>
                  {currentUser.email}
                </Typography>
              </Box>

              {currentUser.businessUnit && (
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                  <BusinessIcon sx={{ color: colors.gray, mr: 2 }} />
                  <Typography variant="body1" sx={{ color: colors.richBlack }}>
                    {currentUser.businessUnit}
                  </Typography>
                </Box>
              )}

              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <SecurityIcon sx={{ color: colors.gray, mr: 2 }} />
                <Typography variant="body1" sx={{ color: colors.richBlack }}>
                  ID: {currentUser.id}
                </Typography>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* Account Actions Card */}
        <Grid item xs={12} md={6}>
          <Card elevation={2} sx={{ height: '100%' }}>
            <CardContent sx={{ p: 3 }}>
              <Typography variant="h6" sx={{ mb: 3, fontWeight: 'bold', color: colors.richBlack }}>
                Account Actions
              </Typography>

              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {currentUser.role === 'admin' && (
                  <Button
                    variant="contained"
                    color="primary"
                    component={RouterLink}
                    to="/users"
                    replace={false}
                    sx={{
                      bgcolor: colors.gold,
                      color: colors.richBlack,
                      fontWeight: 'bold',
                      '&:hover': {
                        bgcolor: '#e2cfa3'
                      }
                    }}
                  >
                    User Management
                  </Button>
                )}
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.richBlack,
                    '&:hover': {
                      borderColor: colors.gold,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                  onClick={() => {
                    // TODO: Implement edit profile functionality
                    console.log('Edit Profile clicked');
                  }}
                >
                  Edit Profile
                </Button>

                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.richBlack,
                    '&:hover': {
                      borderColor: colors.gold,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                  onClick={() => {
                    // TODO: Implement change password functionality
                    console.log('Change Password clicked');
                  }}
                >
                  Change Password
                </Button>

                <Button
                  variant="outlined"
                  sx={{
                    borderColor: colors.gold,
                    color: colors.richBlack,
                    '&:hover': {
                      borderColor: colors.gold,
                      bgcolor: 'rgba(212, 191, 145, 0.1)'
                    }
                  }}
                  onClick={() => {
                    // TODO: Implement notification settings functionality
                    console.log('Notification Settings clicked');
                  }}
                >
                  Notification Settings
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
};

export default Account;
