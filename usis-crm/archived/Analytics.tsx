import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Grid,
  Paper,
  Tabs,
  Tab,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Button,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  LinearProgress,
  Divider
} from '@mui/material';
import {
  TrendingUp,
  Assessment,
  PieChart,
  Timeline,
  LocationOn,
  Business,
  AttachMoney,
  Speed,
  Build,
  Schedule,
  CheckCircle,
  Cancel,
  Warning
} from '@mui/icons-material';
import {
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart as RechartsPieChart,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Pie
} from 'recharts';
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
      id={`analytics-tabpanel-${index}`}
      aria-labelledby={`analytics-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ p: 3 }}>{children}</Box>}
    </div>
  );
}

const Analytics: React.FC = () => {
  const { projects, users } = useCrmStore();
  const [tabValue, setTabValue] = useState(0);
  const [timeRange, setTimeRange] = useState('30d');

  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  const chartColors = ['#D4BF91', '#4CAF50', '#2196F3', '#FF9800', '#F44336', '#9C27B0', '#00BCD4'];

  // Calculate analytics data
  const analytics = React.useMemo(() => {
    const now = new Date();
    const timeRangeMap = {
      '7d': 7,
      '30d': 30,
      '90d': 90,
      '1y': 365
    };
    const daysBack = timeRangeMap[timeRange as keyof typeof timeRangeMap];
    const startDate = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000);

    const filteredProjects = projects.filter(p => 
      new Date(p.dueAt) >= startDate
    );

    // Project status breakdown
    const statusCounts = {
      'ACCEPTED': filteredProjects.filter(p => p.submissionState === 'ACCEPTED').length,
      'UNDECIDED_ACTIVE_ORPHAN': filteredProjects.filter(p => p.submissionState === 'UNDECIDED_ACTIVE_ORPHAN').length,
      'DISAPPROVED': filteredProjects.filter(p => p.submissionState === 'DISAPPROVED').length,
      'DECLINED': filteredProjects.filter(p => p.submissionState === 'DECLINED').length
    };

    // Monthly trends
    const monthlyData = [];
    for (let i = 11; i >= 0; i--) {
      const monthStart = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthEnd = new Date(now.getFullYear(), now.getMonth() - i + 1, 0);
      
      const monthProjects = projects.filter(p => {
        const projectDate = new Date(p.dueAt);
        return projectDate >= monthStart && projectDate <= monthEnd;
      });

      monthlyData.push({
        month: monthStart.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        total: monthProjects.length,
        won: monthProjects.filter(p => p.submissionState === 'ACCEPTED').length,
        pending: monthProjects.filter(p => p.submissionState === 'UNDECIDED_ACTIVE_ORPHAN').length,
        lost: monthProjects.filter(p => p.submissionState === 'DISAPPROVED' || p.submissionState === 'DECLINED').length,
        value: monthProjects.reduce((sum, p) => sum + (p.estimatedValue || 0), 0)
      });
    }

    // Geographic distribution
    const stateData = filteredProjects.reduce((acc, project) => {
      const state = project.location_state || 'Unknown';
      if (!acc[state]) {
        acc[state] = { count: 0, value: 0, won: 0 };
      }
      acc[state].count++;
      acc[state].value += project.estimatedValue || 0;
      if (project.submissionState === 'ACCEPTED') {
        acc[state].won++;
      }
      return acc;
    }, {} as Record<string, { count: number; value: number; won: number }>);

    const topStates = Object.entries(stateData)
      .map(([state, data]) => ({ state, ...data }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    // Client analysis
    const clientData = filteredProjects.reduce((acc, project) => {
      const client = project.client_company_name;
      if (!acc[client]) {
        acc[client] = { count: 0, value: 0, won: 0 };
      }
      acc[client].count++;
      acc[client].value += project.estimatedValue || 0;
      if (project.submissionState === 'ACCEPTED') {
        acc[client].won++;
      }
      return acc;
    }, {} as Record<string, { count: number; value: number; won: number }>);

    const topClients = Object.entries(clientData)
      .map(([client, data]) => ({ client, ...data, winRate: data.count > 0 ? (data.won / data.count * 100) : 0 }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 10);

    // Auto-processing metrics
    const autoProcessedCount = filteredProjects.filter(p => p.isAutoProcessed).length;
    const autoApprovedCount = filteredProjects.filter(p => p.isAutoProcessed && p.submissionState === 'ACCEPTED').length;
    const autoDeclinedCount = filteredProjects.filter(p => p.isAutoProcessed && (p.submissionState === 'DISAPPROVED' || p.submissionState === 'DECLINED')).length;

    return {
      statusCounts,
      monthlyData,
      topStates,
      topClients,
      totalProjects: filteredProjects.length,
      totalValue: filteredProjects.reduce((sum, p) => sum + (p.estimatedValue || 0), 0),
      winRate: filteredProjects.length > 0 ? (statusCounts.ACCEPTED / filteredProjects.length * 100) : 0,
      autoProcessingRate: filteredProjects.length > 0 ? (autoProcessedCount / filteredProjects.length * 100) : 0,
      autoApprovedCount,
      autoDeclinedCount,
      autoProcessedCount
    };
  }, [projects, timeRange]);

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setTabValue(newValue);
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(amount);
  };

  const pieChartData = [
    { name: 'Won', value: analytics.statusCounts.ACCEPTED, color: '#4CAF50' },
    { name: 'Pending', value: analytics.statusCounts.UNDECIDED_ACTIVE_ORPHAN, color: '#FF9800' },
    { name: 'Lost', value: analytics.statusCounts.DISAPPROVED + analytics.statusCounts.DECLINED, color: '#F44336' }
  ];

  return (
    <Box sx={{ p: 3, bgcolor: 'background.default', minHeight: '100vh' }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 3 }}>
        <Typography 
          variant="h4" 
          sx={{ 
            fontWeight: 'bold',
            color: colors.richBlack 
          }}
        >
          Analytics & Reports
        </Typography>
        
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Time Range</InputLabel>
          <Select
            value={timeRange}
            label="Time Range"
            onChange={(e) => setTimeRange(e.target.value)}
          >
            <MenuItem value="7d">Last 7 days</MenuItem>
            <MenuItem value="30d">Last 30 days</MenuItem>
            <MenuItem value="90d">Last 90 days</MenuItem>
            <MenuItem value="1y">Last year</MenuItem>
          </Select>
        </FormControl>
      </Box>

      {/* Key Metrics Cards */}
      <Grid container spacing={3} sx={{ mb: 4 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', border: `1px solid ${colors.gold}30` }}>
            <CardContent sx={{ textAlign: 'center' }}>
              <Assessment sx={{ fontSize: 40, color: colors.gold, mb: 1 }} />
              <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.gold }}>
                {analytics.totalProjects}
              </Typography>
              <Typography variant="h6" sx={{ color: colors.richBlack }}>
                Total Projects
              </Typography>
              <Typography variant="body2" sx={{ color: colors.gray }}>
                {formatCurrency(analytics.totalValue)} value
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', border: `1px solid #4CAF5030` }}>
            <CardContent sx={{ textAlign: 'center' }}>
              <CheckCircle sx={{ fontSize: 40, color: '#4CAF50', mb: 1 }} />
              <Typography variant="h4" sx={{ fontWeight: 'bold', color: '#4CAF50' }}>
                {analytics.winRate.toFixed(1)}%
              </Typography>
              <Typography variant="h6" sx={{ color: colors.richBlack }}>
                Win Rate
              </Typography>
              <Typography variant="body2" sx={{ color: colors.gray }}>
                {analytics.statusCounts.ACCEPTED} projects won
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', border: `1px solid #2196F330` }}>
            <CardContent sx={{ textAlign: 'center' }}>
              <Speed sx={{ fontSize: 40, color: '#2196F3', mb: 1 }} />
              <Typography variant="h4" sx={{ fontWeight: 'bold', color: '#2196F3' }}>
                {analytics.autoProcessingRate.toFixed(1)}%
              </Typography>
              <Typography variant="h6" sx={{ color: colors.richBlack }}>
                Auto-Processed
              </Typography>
              <Typography variant="body2" sx={{ color: colors.gray }}>
                {analytics.autoProcessedCount} automated decisions
              </Typography>
            </CardContent>
          </Card>
        </Grid>

        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ height: '100%', border: `1px solid #FF980030` }}>
            <CardContent sx={{ textAlign: 'center' }}>
              <Schedule sx={{ fontSize: 40, color: '#FF9800', mb: 1 }} />
              <Typography variant="h4" sx={{ fontWeight: 'bold', color: '#FF9800' }}>
                {analytics.statusCounts.UNDECIDED_ACTIVE_ORPHAN}
              </Typography>
              <Typography variant="h6" sx={{ color: colors.richBlack }}>
                Pending Review
              </Typography>
              <Typography variant="body2" sx={{ color: colors.gray }}>
                Awaiting decision
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Tabs */}
      <Paper sx={{ width: '100%' }}>
        <Tabs
          value={tabValue}
          onChange={handleTabChange}
          aria-label="analytics tabs"
          sx={{
            borderBottom: 1,
            borderColor: 'divider',
            '& .MuiTab-root': {
              color: colors.gray,
              '&.Mui-selected': {
                color: colors.gold
              }
            },
            '& .MuiTabs-indicator': {
              backgroundColor: colors.gold
            }
          }}
        >
          <Tab label="Trends" icon={<Timeline />} />
          <Tab label="Geographic" icon={<LocationOn />} />
          <Tab label="Clients" icon={<Business />} />
          <Tab label="Automation" icon={<Speed />} />
        </Tabs>

        {/* Trends Tab */}
        <TabPanel value={tabValue} index={0}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={8}>
              <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
                Project Volume & Value Trends
              </Typography>
              <ResponsiveContainer width="100%" height={400}>
                <AreaChart data={analytics.monthlyData}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="month" />
                  <YAxis yAxisId="left" />
                  <YAxis yAxisId="right" orientation="right" />
                  <Tooltip 
                    formatter={(value, name) => [
                      name === 'value' ? formatCurrency(Number(value)) : value,
                      name
                    ]}
                  />
                  <Legend />
                  <Area yAxisId="left" type="monotone" dataKey="total" stackId="1" stroke="#2196F3" fill="#2196F3" name="Total Projects" />
                  <Area yAxisId="left" type="monotone" dataKey="won" stackId="2" stroke="#4CAF50" fill="#4CAF50" name="Won" />
                  <Area yAxisId="left" type="monotone" dataKey="pending" stackId="2" stroke="#FF9800" fill="#FF9800" name="Pending" />
                  <Line yAxisId="right" type="monotone" dataKey="value" stroke={colors.gold} strokeWidth={3} name="Project Value ($)" />
                </AreaChart>
              </ResponsiveContainer>
            </Grid>

            <Grid item xs={12} md={4}>
              <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
                Project Status Distribution
              </Typography>
              <ResponsiveContainer width="100%" height={300}>
                <RechartsPieChart>
                  <Pie
                    data={pieChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={120}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {pieChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </RechartsPieChart>
              </ResponsiveContainer>
            </Grid>
          </Grid>
        </TabPanel>

        {/* Geographic Tab */}
        <TabPanel value={tabValue} index={1}>
          <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
            Top States by Project Volume
          </Typography>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 'bold' }}>State</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Projects</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Won</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Win Rate</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Total Value</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {analytics.topStates.map((row, index) => (
                  <TableRow key={row.state} sx={{ '&:nth-of-type(odd)': { bgcolor: 'grey.50' } }}>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Chip
                          label={index + 1}
                          size="small"
                          sx={{ bgcolor: colors.gold, color: colors.richBlack, width: 24, height: 24 }}
                        />
                        {row.state}
                      </Box>
                    </TableCell>
                    <TableCell align="right">{row.count}</TableCell>
                    <TableCell align="right">{row.won}</TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
                        {((row.won / row.count) * 100).toFixed(1)}%
                        <LinearProgress 
                          variant="determinate" 
                          value={(row.won / row.count) * 100}
                          sx={{ width: 60, height: 8 }}
                        />
                      </Box>
                    </TableCell>
                    <TableCell align="right" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                      {formatCurrency(row.value)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </TabPanel>

        {/* Clients Tab */}
        <TabPanel value={tabValue} index={2}>
          <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
            Top Clients by Project Value
          </Typography>
          <TableContainer>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell sx={{ fontWeight: 'bold' }}>Client</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Projects</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Won</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Win Rate</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold' }}>Total Value</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {analytics.topClients.map((row, index) => (
                  <TableRow key={row.client} sx={{ '&:nth-of-type(odd)': { bgcolor: 'grey.50' } }}>
                    <TableCell>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Chip
                          label={index + 1}
                          size="small"
                          sx={{ bgcolor: colors.gold, color: colors.richBlack, width: 24, height: 24 }}
                        />
                        {row.client}
                      </Box>
                    </TableCell>
                    <TableCell align="right">{row.count}</TableCell>
                    <TableCell align="right">{row.won}</TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 1 }}>
                        {row.winRate.toFixed(1)}%
                        <LinearProgress 
                          variant="determinate" 
                          value={row.winRate}
                          sx={{ width: 60, height: 8 }}
                        />
                      </Box>
                    </TableCell>
                    <TableCell align="right" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                      {formatCurrency(row.value)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </TabPanel>

        {/* Automation Tab */}
        <TabPanel value={tabValue} index={3}>
          <Grid container spacing={3}>
            <Grid item xs={12} md={6}>
              <Paper sx={{ p: 3, height: '300px' }}>
                <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
                  Automation Performance
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="body1">Auto-Approved Projects</Typography>
                    <Chip 
                      label={analytics.autoApprovedCount}
                      sx={{ bgcolor: '#4CAF50', color: 'white' }}
                    />
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="body1">Auto-Declined Projects</Typography>
                    <Chip 
                      label={analytics.autoDeclinedCount}
                      sx={{ bgcolor: '#F44336', color: 'white' }}
                    />
                  </Box>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="body1">Manual Review Required</Typography>
                    <Chip 
                      label={analytics.totalProjects - analytics.autoProcessedCount}
                      sx={{ bgcolor: '#FF9800', color: 'white' }}
                    />
                  </Box>
                  <Divider />
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Typography variant="h6" sx={{ fontWeight: 'bold' }}>
                      Automation Rate
                    </Typography>
                    <Typography variant="h6" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                      {analytics.autoProcessingRate.toFixed(1)}%
                    </Typography>
                  </Box>
                </Box>
              </Paper>
            </Grid>
            
            <Grid item xs={12} md={6}>
              <Paper sx={{ p: 3, height: '300px' }}>
                <Typography variant="h6" sx={{ mb: 2, color: colors.richBlack, fontWeight: 'bold' }}>
                  Time Savings
                </Typography>
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Estimated time saved through automation:
                  </Typography>
                  <Typography variant="h4" sx={{ color: colors.gold, fontWeight: 'bold' }}>
                    {(analytics.autoProcessedCount * 0.5).toFixed(1)} hrs
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Based on 30 minutes per manual review
                  </Typography>
                  <Divider />
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Cost savings estimate:
                  </Typography>
                  <Typography variant="h5" sx={{ color: '#4CAF50', fontWeight: 'bold' }}>
                    {formatCurrency(analytics.autoProcessedCount * 25)}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Based on $50/hour labor cost
                  </Typography>
                </Box>
              </Paper>
            </Grid>
          </Grid>
        </TabPanel>
      </Paper>

      {/* Export Actions */}
      <Box sx={{ mt: 3, display: 'flex', gap: 2 }}>
        <Button
          variant="contained"
          sx={{
            bgcolor: colors.gold,
            color: colors.richBlack,
            '&:hover': { bgcolor: `${colors.gold}CC` }
          }}
        >
          Export Report (PDF)
        </Button>
        <Button
          variant="outlined"
          sx={{
            borderColor: colors.richBlack,
            color: colors.richBlack,
            '&:hover': { 
              borderColor: colors.gold,
              color: colors.gold 
            }
          }}
        >
          Export Data (CSV)
        </Button>
      </Box>
    </Box>
  );
};

export default Analytics;
