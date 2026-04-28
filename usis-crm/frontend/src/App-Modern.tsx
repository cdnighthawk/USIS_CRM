import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from '@mui/material/styles';
import { CssBaseline, Box } from '@mui/material';
import { AuthProvider } from './hooks/AuthContext';
import { useAuth } from './hooks/useAuth';
import usmaTheme from './theme';

// Import components
import Login from './components/Login';
import DashboardHome from './components/DashboardHome';
import ActiveProjects from './components/ActiveProjects';
import AllProjects from './components/AllProjects';
import Leads from './components/Leads';
import LeadsModern from './components/LeadsModern';
import LeadsMinimalist from './components/LeadsMinimalist';
import LeadsDashboard from './components/LeadsDashboard';
import LeadsTimeline from './components/LeadsTimeline';
import LeadsCompact from './components/LeadsCompact';
import ProjectDetails from './components/ProjectDetails';
import Estimates from './components/Estimates';
import Communications from './components/Communications';
import Materials from './components/Materials';
import UserManagement from './components/UserManagement';
import Analytics from './components/Analytics';
import Approvals from './components/Approvals';
import SubmittalsPage from './components/SubmittalsPage';
import ModernHeader from './components/ModernHeader';
import WageRatesPage from './pages/WageRatesPage';

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh">
        <div>Loading...</div>
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <ModernHeader />
      <Box component="main" sx={{ flex: 1, backgroundColor: '#F8F9FA' }}>
        <Routes>
          <Route path="/" element={<DashboardHome />} />
          <Route path="/dashboard" element={<Navigate to="/" replace />} />
          <Route path="/leads" element={<Leads />} />
          <Route path="/leads-modern" element={<LeadsModern />} />
          <Route path="/leads-minimalist" element={<LeadsMinimalist />} />
          <Route path="/leads-dashboard" element={<LeadsDashboard />} />
          <Route path="/leads-timeline" element={<LeadsTimeline />} />
          <Route path="/leads-compact" element={<LeadsCompact />} />
          <Route path="/project/:id" element={<ProjectDetails />} />
          <Route path="/estimates" element={<Estimates />} />
          <Route path="/active-projects" element={<ActiveProjects />} />
          <Route path="/all-projects" element={<AllProjects />} />
          <Route path="/communications" element={<Communications />} />
          <Route path="/submittals" element={<SubmittalsPage />} />
          <Route path="/materials" element={<Materials />} />
          <Route path="/wage-rates" element={<WageRatesPage />} />
          <Route path="/approvals" element={<Approvals />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/users" element={<UserManagement />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Box>
    </Box>
  );
};

const App: React.FC = () => {
  return (
    <ThemeProvider theme={usmaTheme}>
      <CssBaseline />
      <AuthProvider>
        <Router>
          <AppContent />
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;

