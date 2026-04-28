import React, { useState, useEffect } from 'react';
import {
  Box,
  Paper,
  Tabs,
  Tab,
  Typography,
  Button,
  Card,
  CardContent,
  Grid,
  Alert,
  Snackbar
} from '@mui/material';
import {
  CheckCircle as ApproveIcon,
  Cancel as DeclineIcon,
  Public as StateIcon,
  MyLocation as RadiusIcon
} from '@mui/icons-material';
import { useCrmStore } from '../store/crmStore';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;
  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`settings-tabpanel-${index}`}
      aria-labelledby={`settings-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

const AutoProcessingSettings: React.FC = () => {
  const { currentUser } = useCrmStore();
  
  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const [activeTab, setActiveTab] = useState(0);
  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'warning' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'success'
  });

  // Initialize with empty data for API integration
  const autoApproveCompanies: any[] = [];
  const autoDeclineCompanies: any[] = [];
  const autoDeclineStates: any[] = [];
  const proximityRules: any[] = [];

  // Admin-only check
  const isAdmin = currentUser?.role === 'admin';

  useEffect(() => {
    if (!isAdmin) {
      setNotification({
        open: true,
        message: 'Admin access required to modify auto-processing settings',
        severity: 'warning'
      });
    }
  }, [isAdmin]);

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, fontWeight: 'bold', color: colors.richBlack }}>
        Auto-Processing Settings
      </Typography>

      {!isAdmin && (
        <Alert severity="warning" sx={{ mb: 3 }}>
          Admin privileges required to modify auto-processing settings. Contact your administrator for assistance.
        </Alert>
      )}

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                    {autoApproveCompanies.filter(r => r.enabled).length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Auto-Approve Companies
                  </Typography>
                </Box>
                <ApproveIcon sx={{ fontSize: 40, color: '#4caf50' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                    {autoDeclineCompanies.filter(r => r.enabled).length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Auto-Decline Companies
                  </Typography>
                </Box>
                <DeclineIcon sx={{ fontSize: 40, color: '#f44336' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                    {autoDeclineStates.filter(r => r.enabled).length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Auto-Decline States
                  </Typography>
                </Box>
                <StateIcon sx={{ fontSize: 40, color: colors.gold }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card elevation={2}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                    {proximityRules.filter(r => r.enabled).length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Proximity Rules
                  </Typography>
                </Box>
                <RadiusIcon sx={{ fontSize: 40, color: '#2196f3' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Tabs */}
      <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs
            value={activeTab}
            onChange={handleTabChange}
            sx={{
              bgcolor: colors.richBlack,
              '& .MuiTab-root': {
                color: colors.gray,
                textTransform: 'none',
                fontWeight: 'bold',
                '&.Mui-selected': {
                  color: colors.gold
                }
              },
              '& .MuiTabs-indicator': {
                backgroundColor: colors.gold,
                height: 3
              }
            }}
          >
            <Tab 
              label="Auto-Approve Companies" 
              icon={<ApproveIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
            <Tab 
              label="Auto-Decline Companies" 
              icon={<DeclineIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
            <Tab 
              label="Auto-Decline States" 
              icon={<StateIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
            <Tab 
              label="Zip Code Proximity" 
              icon={<RadiusIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
          </Tabs>
        </Box>

        <Box sx={{ bgcolor: colors.white }}>
          <TabPanel value={activeTab} index={0}>
            <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2 }}>
              Auto-Approve Companies
            </Typography>
            <Typography variant="body2" sx={{ color: colors.gray }}>
              Projects from these companies will be automatically approved and moved to the Estimates phase.
              Company approval rules override state decline rules.
            </Typography>
            <Box sx={{ mt: 2 }}>
              {autoApproveCompanies.map((company) => (
                <Typography key={company.id} variant="body1" sx={{ color: colors.richBlack, mb: 1 }}>
                  • {company.value} {company.enabled ? '(Active)' : '(Disabled)'}
                </Typography>
              ))}
            </Box>
          </TabPanel>

          <TabPanel value={activeTab} index={1}>
            <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2 }}>
              Auto-Decline Companies
            </Typography>
            <Typography variant="body2" sx={{ color: colors.gray }}>
              Projects from these companies will be automatically declined and archived.
            </Typography>
            <Box sx={{ mt: 2 }}>
              {autoDeclineCompanies.map((company) => (
                <Typography key={company.id} variant="body1" sx={{ color: colors.richBlack, mb: 1 }}>
                  • {company.value} {company.enabled ? '(Active)' : '(Disabled)'}
                </Typography>
              ))}
            </Box>
          </TabPanel>

          <TabPanel value={activeTab} index={2}>
            <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2 }}>
              Auto-Decline States
            </Typography>
            <Typography variant="body2" sx={{ color: colors.gray }}>
              Projects from these states will be automatically declined unless the company is in the auto-approve list.
            </Typography>
            <Box sx={{ mt: 2 }}>
              {autoDeclineStates.map((state) => (
                <Typography key={state.id} variant="body1" sx={{ color: colors.richBlack, mb: 1 }}>
                  • {state.value} {state.enabled ? '(Active)' : '(Disabled)'}
                </Typography>
              ))}
            </Box>
          </TabPanel>

          <TabPanel value={activeTab} index={3}>
            <Typography variant="h6" sx={{ color: colors.richBlack, mb: 2 }}>
              Zip Code Proximity Rules
            </Typography>
            <Typography variant="body2" sx={{ color: colors.gray }}>
              Projects within the specified radius of these zip codes will be automatically approved.
              Distance is calculated using great circle distance.
            </Typography>
            <Box sx={{ mt: 2 }}>
              {proximityRules.map((rule) => (
                <Typography key={rule.id} variant="body1" sx={{ color: colors.richBlack, mb: 1 }}>
                  • {rule.value} ({rule.radius} miles) {rule.enabled ? '(Active)' : '(Disabled)'}
                </Typography>
              ))}
            </Box>
          </TabPanel>
        </Box>
      </Paper>

      {/* Notification */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification({ ...notification, open: false })}
      >
        <Alert
          onClose={() => setNotification({ ...notification, open: false })}
          severity={notification.severity}
          sx={{ width: '100%' }}
        >
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default AutoProcessingSettings;