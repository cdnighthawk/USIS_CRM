
import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useCrmStore } from '../store/crmStore';
import './SidebarMinimal.css';
import {
  BarChart as BarChartIcon,
  Dashboard as DashboardIcon,
  People as PeopleIcon,
  AttachMoney as MoneyIcon,
  Construction as ConstructionIcon,
  Business as BusinessIcon,
  Chat as ChatIcon,
  Person as PersonIcon,
  Security as SecurityIcon,
  Inventory as InventoryIcon,
  FolderOpen as FolderIcon,
  Assignment as SubmittalIcon,
  Help as RfiIcon,
  Approval as ApprovalIcon
} from '@mui/icons-material';

interface SidebarMinimalProps {
  onLogout: () => void;
}

const SidebarMinimal: React.FC<SidebarMinimalProps> = ({ onLogout }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser } = useCrmStore();

  const menuItems = [
    { text: 'Dashboard', path: '/dashboard', icon: <DashboardIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Leads', path: '/leads', icon: <PeopleIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Estimates', path: '/estimates', icon: <MoneyIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Active Projects', path: '/active-projects', icon: <ConstructionIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Clients', path: '/clients', icon: <BusinessIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Communications', path: '/communications', icon: <ChatIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'HR', path: '/hr', icon: <PersonIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Safety', path: '/safety', icon: <SecurityIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Materials', path: '/materials', icon: <InventoryIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Submittals', path: '/submittals', icon: <SubmittalIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'RFI', path: '/rfi', icon: <RfiIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Approvals', path: '/approvals', icon: <ApprovalIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'All Projects', path: '/all-projects', icon: <FolderIcon sx={{ color: '#D4BF91' }} /> },
    { text: 'Reports', path: '/reports', icon: <BarChartIcon sx={{ color: '#D4BF91' }} aria-label="Reports" /> }
  ];

  const handleNavigation = (path: string) => {
    navigate(path);
  };

  const isActive = (path: string) => {
    return location.pathname === path || location.pathname.startsWith(path + '/');
  };

  const handleAccountClick = () => {
    navigate('/account');
  };

  return (
    <div className="sidebar-minimal">
      <div className="sidebar-logo">
        <ConstructionIcon sx={{ fontSize: 28, color: '#D4BF91' }} />
      </div>
      
      <nav className="sidebar-nav">
        {menuItems.map((item) => (
          <button
            key={item.text}
            className={`nav-item ${isActive(item.path) ? 'active' : ''}`}
            onClick={() => handleNavigation(item.path)}
            title={item.text}
          >
            <span className="nav-icon">{item.icon}</span>
          </button>
        ))}
      </nav>
      
      <div className="sidebar-bottom">
        <button
          className={`nav-item account-button ${isActive('/account') ? 'active' : ''}`}
          onClick={handleAccountClick}
          title="Account Information"
        >
          <span className="user-initials">{currentUser?.initials || 'U'}</span>
        </button>
      </div>
    </div>
  );
};

export default SidebarMinimal;
