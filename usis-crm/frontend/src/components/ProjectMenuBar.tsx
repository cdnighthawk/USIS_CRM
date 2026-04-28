import React, { useState } from 'react';
import {
  Box,
  Tabs,
  Tab,
  Paper,
} from '@mui/material';
import {
  Info as OverviewIcon,
  Assessment as EstimatesIcon,
  Message as CommunicationsIcon,
  Description as SubmittalsIcon,
  Inventory as MaterialsIcon,
  CalendarToday as CalendarIcon,
  Folder as DocumentsIcon,
  Architecture as DrawingsIcon,
  Assignment as SpecsIcon,
  RequestQuote as VendorQuotesIcon,
  AttachMoney as BudgetIcon,
} from '@mui/icons-material';

export interface MenuTab {
  id: string;
  label: string;
  icon: React.ReactElement;
}

interface ProjectMenuBarProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  menuType?: 'default' | 'leads' | 'estimates';
  customTabs?: MenuTab[];
}

const ProjectMenuBar: React.FC<ProjectMenuBarProps> = ({ 
  activeTab = 'overview',
  onTabChange,
  menuType = 'default',
  customTabs
}) => {
  const [currentTab, setCurrentTab] = useState(activeTab);

  const defaultMenuItems: MenuTab[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <OverviewIcon fontSize="small" />,
    },
    {
      id: 'drawings',
      label: 'Drawings',
      icon: <DrawingsIcon fontSize="small" />,
    },
    {
      id: 'estimates',
      label: 'Estimates',
      icon: <EstimatesIcon fontSize="small" />,
    },
    {
      id: 'communications',
      label: 'Communications',
      icon: <CommunicationsIcon fontSize="small" />,
    },
    {
      id: 'submittals',
      label: 'Submittals',
      icon: <SubmittalsIcon fontSize="small" />,
    },
    {
      id: 'materials',
      label: 'Materials',
      icon: <MaterialsIcon fontSize="small" />,
    },
    {
      id: 'calendar',
      label: 'Calendar',
      icon: <CalendarIcon fontSize="small" />,
    },
    {
      id: 'documents',
      label: 'Documents',
      icon: <DocumentsIcon fontSize="small" />,
    },
  ];

  const leadsMenuItems: MenuTab[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <OverviewIcon fontSize="small" />,
    },
    {
      id: 'drawings',
      label: 'Drawings',
      icon: <DrawingsIcon fontSize="small" />,
    },
    {
      id: 'specs',
      label: 'Specs',
      icon: <SpecsIcon fontSize="small" />,
    },
  ];

  const estimatesMenuItems: MenuTab[] = [
    {
      id: 'overview',
      label: 'Overview',
      icon: <OverviewIcon fontSize="small" />,
    },
    {
      id: 'drawings',
      label: 'Drawings',
      icon: <DrawingsIcon fontSize="small" />,
    },
    {
      id: 'specs',
      label: 'Specs',
      icon: <SpecsIcon fontSize="small" />,
    },
    {
      id: 'vendor-quotes',
      label: 'Vendor Quotes',
      icon: <VendorQuotesIcon fontSize="small" />,
    },
    {
      id: 'budget',
      label: 'Budget',
      icon: <BudgetIcon fontSize="small" />,
    },
  ];

  const getMenuItems = (): MenuTab[] => {
    if (customTabs) return customTabs;
    
    switch (menuType) {
      case 'leads':
        return leadsMenuItems;
      case 'estimates':
        return estimatesMenuItems;
      default:
        return defaultMenuItems;
    }
  };

  const menuItems = getMenuItems();

  const handleTabChange = (_event: React.SyntheticEvent, newValue: string) => {
    setCurrentTab(newValue);
    if (onTabChange) {
      onTabChange(newValue);
    }
  };

  return (
    <Paper 
      elevation={1} 
      sx={{ 
        mb: 3,
        borderRadius: 2,
        backgroundColor: '#fff',
        border: '1px solid #e0e0e0',
      }}
    >
      <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
        <Tabs
          value={currentTab}
          onChange={handleTabChange}
          variant="scrollable"
          scrollButtons="auto"
          sx={{
            minHeight: '60px',
            '& .MuiTabs-flexContainer': {
              minHeight: '60px',
            },
            '& .MuiTab-root': {
              minHeight: '60px',
              textTransform: 'none',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#666',
              gap: 1,
              minWidth: 120,
              maxWidth: 200,
              '&:hover': {
                color: 'primary.main',
                backgroundColor: 'rgba(217, 119, 87, 0.04)',
              },
              '&.Mui-selected': {
                color: 'primary.main',
                fontWeight: 600,
              },
            },
            '& .MuiTabs-indicator': {
              backgroundColor: 'primary.main',
              height: 3,
            },
            '& .MuiTabs-scrollButtons': {
              color: 'primary.main',
              '&.Mui-disabled': {
                opacity: 0.3,
              },
            },
          }}
        >
          {menuItems.map((item) => (
            <Tab
              key={item.id}
              value={item.id}
              label={item.label}
              icon={item.icon}
              iconPosition="start"
              sx={{
                '& .MuiTab-iconWrapper': {
                  marginBottom: '0 !important',
                  marginRight: '6px',
                },
              }}
            />
          ))}
        </Tabs>
      </Box>
    </Paper>
  );
};

export default ProjectMenuBar;

