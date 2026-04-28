// EXAMPLE: Integration into your App.tsx or Router configuration
// This shows where to add the new RFI routes

import React from 'react';
import { createBrowserRouter, RouterProvider, Outlet } from 'react-router-dom';

// Import new RFI components
import RFIDashboardPage from './pages/RFIDashboardPage';
import RFICreatePage from './pages/RFICreatePage';

// Your existing pages
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetailsPage from './pages/ProjectDetailsPage';
import SubmittalsPage from './pages/SubmittalsPage';
// ... other imports

/**
 * PROJECT LAYOUT - Wrapper component for project-related pages
 * This provides consistent navigation and header for all project sub-pages
 */
const ProjectLayout = () => (
  <div>
    {/* Project navigation/header would go here */}
    <Outlet />
  </div>
);

/**
 * MAIN ROUTER CONFIGURATION
 * Add the new RFI routes under the projects path
 */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Outlet />,
    children: [
      // HOME / DASHBOARD
      {
        path: '/',
        element: <ProjectsPage />,
      },

      // PROJECTS - Nested routes structure
      {
        path: '/projects',
        element: <ProjectLayout />,
        children: [
          {
            path: '', // /projects
            element: <ProjectsPage />,
          },
          {
            path: ':projectId', // /projects/1
            element: <ProjectDetailsPage />,
          },
          
          // SUBMITTALS ROUTES
          {
            path: ':projectId/submittals', // /projects/1/submittals
            element: <SubmittalsPage />,
          },
          
          // ===== NEW RFI ROUTES =====
          {
            path: ':projectId/rfis', // /projects/1/rfis - RFI Dashboard
            element: <RFIDashboardPage />,
            loader: async ({ params }) => {
              // Optional: Pre-load RFI data here
              return { projectId: params.projectId };
            },
          },
          {
            path: ':projectId/rfis/create', // /projects/1/rfis/create - Create RFI
            element: <RFICreatePage />,
          },
          // ===== END RFI ROUTES =====
          
          // INVOICES ROUTES (example for other tracking types)
          {
            path: ':projectId/invoices', // /projects/1/invoices
            element: <div>Invoices Page (Coming Soon)</div>,
          },

          // SAFETY DATA ROUTES
          {
            path: ':projectId/safety-data', // /projects/1/safety-data
            element: <div>Safety Data Page (Coming Soon)</div>,
          },
        ],
      },

      // ACCOUNT / SETTINGS
      {
        path: '/account',
        element: <div>Account Page</div>,
      },
    ],
  },
]);

export default function App() {
  return <RouterProvider router={router} />;
}

/**
 * NAVIGATION HELPER - Add this to your navigation/menu component
 * Shows how to link to RFI pages
 */
export const ProjectNavigation = ({ projectId }: { projectId: number }) => {
  const projectNavItems = [
    { label: 'Dashboard', path: `/projects/${projectId}`, icon: 'dashboard' },
    { label: 'Submittals', path: `/projects/${projectId}/submittals`, icon: 'document' },
    { label: 'RFIs', path: `/projects/${projectId}/rfis`, icon: 'question' }, // NEW
    { label: 'Invoices', path: `/projects/${projectId}/invoices`, icon: 'receipt' },
    { label: 'Safety Data', path: `/projects/${projectId}/safety-data`, icon: 'shield' },
  ];

  return (
    <nav>
      {projectNavItems.map(item => (
        <a key={item.path} href={item.path}>
          {item.label}
        </a>
      ))}
    </nav>
  );
};

/**
 * PROJECT DASHBOARD INTEGRATION
 * Add this card to your Project Details page to show RFI summary
 */
export const ProjectDashboardRFICard = ({ projectId }: { projectId: number }) => {
  return (
    <div className="dashboard-card">
      <h3>Requests for Information (RFIs)</h3>
      <p>Track and manage RFIs for this project</p>
      <button onClick={() => window.location.href = `/projects/${projectId}/rfis`}>
        Manage RFIs
      </button>
    </div>
  );
};

/**
 * MOBILE NAVIGATION UPDATE
 * Add RFI option to mobile project menu
 */
export const MobileProjectMenu = ({ projectId }: { projectId: number }) => {
  const menuItems = [
    { label: 'Dashboard', path: `/projects/${projectId}` },
    { label: 'Submittals', path: `/projects/${projectId}/submittals` },
    { label: 'RFIs', path: `/projects/${projectId}/rfis` }, // NEW
    { label: 'Invoices', path: `/projects/${projectId}/invoices` },
    { label: 'Safety', path: `/projects/${projectId}/safety-data` },
  ];

  return (
    <div className="mobile-menu">
      {menuItems.map(item => (
        <a key={item.path} href={item.path} className="menu-item">
          {item.label}
        </a>
      ))}
    </div>
  );
};

/**
 * QUICK ACTION BUTTONS - Add to project header
 */
export const ProjectQuickActions = ({ projectId }: { projectId: number }) => {
  return (
    <div className="quick-actions">
      <button onClick={() => window.location.href = `/projects/${projectId}/submittals/create`}>
        + Submittal
      </button>
      <button onClick={() => window.location.href = `/projects/${projectId}/rfis/create`}>
        + RFI
      </button>
      <button onClick={() => window.location.href = `/projects/${projectId}/invoices/create`}>
        + Invoice
      </button>
    </div>
  );
};
