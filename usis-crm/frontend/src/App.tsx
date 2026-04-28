import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { CssBaseline, Box } from '@mui/material';
import { AuthProvider } from './hooks/AuthContext';
import { useAuth } from './hooks/useAuth';
import { ThemeSettingsProvider } from './contexts/ThemeSettingsContext';

import Login from './components/Login';
import DashboardHome from './components/DashboardHome';
import ActiveProjects from './components/ActiveProjects';
import AllProjects from './components/AllProjects';
import LeadsModern from './components/LeadsModern';
import LeadsMinimalist from './components/LeadsMinimalist';
import LeadsDashboard from './components/LeadsDashboard';
import LeadsTimeline from './components/LeadsTimeline';
import LeadsCompact from './components/LeadsCompact';
import LeadsPage from './pages/LeadBidManagement/LeadsPage';
import LeadDetailPage from './pages/LeadBidManagement/LeadDetailPage';
import ProjectDetails from './components/ProjectDetails';
import Estimates from './components/Estimates';
import SubmittedJobs from './components/SubmittedJobs';
import APITestPage from './components/APITestPage';
import Communications from './components/Communications';
import UserManagement from './components/UserManagement';
import BcSettings from './components/admin/BcSettings';
import Analytics from './components/Analytics';
import Approvals from './components/Approvals';
import SubmittalsPage from './components/SubmittalsPage';
import JobCostCodes from './components/JobCostCodes';
import SidebarLayout from './components/SidebarLayout';
import ContactsPage from './pages/ContactsPage';
import HRPage from './pages/HRPage';
import EmployeeDetailPage from './pages/EmployeeDetailPage';
import MaterialsPage from './pages/MaterialsPage';
import OfficesPage from './pages/OfficesPage';
import ReportsPage from './pages/Reports/ReportsPage';
import FieldDashboard from './pages/FieldOps/FieldDashboard';
import TimesheetPage from './pages/FieldOps/TimesheetPage';
import ProjectScheduleView from './pages/Scheduling/ProjectScheduleView';
import ChangeOrdersPage from './pages/ChangeOrders/ChangeOrdersPage';
import WorkflowsPage from './pages/WorkflowsPage';
import ActivityLogPage from './pages/ActivityLogPage';
import AITemplatesPage from './pages/AITemplatesPage';
import AIAgentPage from './pages/AIAgentPage';
import WageRatesPage from './pages/WageRatesPage';
import MarkupsPage from './pages/MarkupsPage';
import DrawingsPage from './pages/DrawingsPage';
import CertifiedPayrollPage from './pages/CertifiedPayrollPage';
import TaxRatesPage from './pages/TaxRatesPage';
import RFPListPage from './pages/RFPListPage';
import RFPEditPage from './pages/RFPEditPage';
import RFPDetailPage from './pages/RFPDetailPage';
import RFPPublicSubmitPage from './pages/RFPPublicSubmitPage';
import OnboardingPortalPage from './pages/OnboardingPortalPage';
import SharedReportPage from './pages/SharedReportPage';
import VendorPerformancePage from './pages/VendorPerformancePage';
import VendorPortalLayout from './pages/PublicVendorPortal/VendorPortalLayout';
import VendorDashboard from './pages/PublicVendorPortal/VendorDashboard';
import QuoteSubmissionPage from './pages/PublicVendorPortal/QuoteSubmissionPage';
import DocumentViewerPage from './pages/PublicVendorPortal/DocumentViewerPage';
import PortalMessages from './pages/PublicVendorPortal/PortalMessages';
import RfiSubmissionForm from './pages/PublicVendorPortal/RfiSubmissionForm';
import ThemeSettings from './pages/settings/ThemeSettings';
import LicenseSettings from './pages/settings/LicenseSettings';
import ChatBot from './components/ChatBot';
import GlobalSearch from './components/GlobalSearch';

const AppContent: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  const [globalSearchOpen, setGlobalSearchOpen] = React.useState(false);

  if (location.pathname.startsWith('/rfp/submit/')) {
    return <RFPPublicSubmitPage />;
  }

  if (location.pathname.startsWith('/onboard/')) {
    return <OnboardingPortalPage />;
  }

  if (location.pathname.startsWith('/shared-report/')) {
    return (
      <Routes>
        <Route path="/shared-report/:token" element={<SharedReportPage />} />
      </Routes>
    );
  }

  if (location.pathname.startsWith('/portal/')) {
    return (
      <Routes>
        <Route path="/portal/:token" element={<VendorPortalLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<VendorDashboard />} />
          <Route path="quotes/:rfpVendorId" element={<QuoteSubmissionPage />} />
          <Route path="documents" element={<DocumentViewerPage />} />
          <Route path="messages" element={<PortalMessages />} />
          <Route path="rfi" element={<RfiSubmissionForm />} />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Route>
      </Routes>
    );
  }

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh">
        <div>Loading...</div>
      </Box>
    );
  }

  if (!isAuthenticated) {
    return <Login redirectTo={location.pathname + location.search} />;
  }

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <SidebarLayout onOpenGlobalSearch={() => setGlobalSearchOpen(true)}>
        <Box component="main" sx={{ flex: 1, backgroundColor: '#F8F9FA' }}>
          <Routes>
            <Route path="/" element={<DashboardHome />} />
            <Route path="/dashboard" element={<Navigate to="/" replace />} />
            <Route path="/leads" element={<LeadsPage />} />
            <Route path="/leads/:id" element={<LeadDetailPage />} />
            <Route path="/leads-modern" element={<LeadsModern />} />
            <Route path="/leads-minimalist" element={<LeadsMinimalist />} />
            <Route path="/leads-dashboard" element={<LeadsDashboard />} />
            <Route path="/leads-timeline" element={<LeadsTimeline />} />
            <Route path="/leads-compact" element={<LeadsCompact />} />
            <Route path="/project/:id" element={<ProjectDetails />} />
            <Route path="/estimates" element={<Estimates />} />
            <Route path="/submitted-jobs" element={<SubmittedJobs />} />
            <Route path="/contacts" element={<ContactsPage />} />
            <Route path="/hr" element={<HRPage />} />
            <Route path="/hr/employees/:employeeId" element={<EmployeeDetailPage />} />
            <Route path="/active-projects" element={<ActiveProjects />} />
            <Route path="/all-projects" element={<AllProjects />} />
            <Route path="/api-test" element={<APITestPage />} />
            <Route path="/communications" element={<Communications />} />
            <Route path="/submittals" element={<SubmittalsPage />} />
            <Route path="/materials" element={<MaterialsPage />} />
            <Route path="/rfps" element={<RFPListPage />} />
            <Route path="/vendors/performance" element={<VendorPerformancePage />} />
            <Route path="/rfps/new" element={<RFPEditPage />} />
            <Route path="/rfps/:id" element={<RFPDetailPage />} />
            <Route path="/rfps/:id/edit" element={<RFPEditPage />} />
            <Route path="/offices" element={<OfficesPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/projects/:projectId/schedule" element={<ProjectScheduleView />} />
            <Route path="/field" element={<FieldDashboard />} />
            <Route path="/field/timesheet" element={<TimesheetPage />} />
            <Route path="/workflows" element={<WorkflowsPage />} />
            <Route path="/wage-rates" element={<WageRatesPage />} />
            <Route path="/markups" element={<MarkupsPage />} />
            <Route path="/tax-rates" element={<TaxRatesPage />} />
            <Route path="/payroll" element={<CertifiedPayrollPage />} />
            <Route path="/projects/:projectId/payroll" element={<CertifiedPayrollPage />} />
            <Route path="/projects/:id/change-orders" element={<ChangeOrdersPage />} />
            <Route path="/projects/:projectId/drawings" element={<DrawingsPage />} />
            <Route path="/drawing-board" element={<DrawingsPage />} />
            <Route path="/ai-templates" element={<AITemplatesPage />} />
            <Route path="/ai-agent" element={<AIAgentPage />} />
            <Route path="/activity-log" element={<ActivityLogPage />} />
            <Route path="/approvals" element={<Approvals />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/job-cost-codes" element={<JobCostCodes />} />
            <Route path="/users" element={<UserManagement />} />
            <Route path="/admin/bc-settings" element={<BcSettings />} />
            <Route path="/settings/theme" element={<ThemeSettings />} />
            <Route path="/settings/license" element={<LicenseSettings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Box>
      </SidebarLayout>
      <GlobalSearch
        open={globalSearchOpen}
        onOpen={() => setGlobalSearchOpen(true)}
        onClose={() => setGlobalSearchOpen(false)}
      />
      {!location.pathname.startsWith('/project/') ? <ChatBot /> : null}
    </Box>
  );
};

const App: React.FC = () => {
  return (
    <AuthProvider>
      <ThemeSettingsProvider>
        <CssBaseline />
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AppContent />
        </Router>
      </ThemeSettingsProvider>
    </AuthProvider>
  );
};

export default App;

