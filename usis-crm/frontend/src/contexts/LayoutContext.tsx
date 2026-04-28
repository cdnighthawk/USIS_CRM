import React, { createContext, useContext, useState } from 'react';

type LayoutType = 
  | 'modern' 
  | 'sidebar' 
  | 'topnav' 
  | 'floating' 
  | 'bottom' 
  | 'collapsible' 
  | 'card' 
  | 'minimal' 
  | 'dashboard';

interface LayoutContextType {
  currentLayout: LayoutType;
  setLayout: (layout: LayoutType) => void;
}

const LayoutContext = createContext<LayoutContextType | undefined>(undefined);

export const LayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentLayout, setCurrentLayout] = useState<LayoutType>('modern');

  const setLayout = (layout: LayoutType) => {
    setCurrentLayout(layout);
    // Store in localStorage to persist across sessions
    localStorage.setItem('preferredLayout', layout);
  };

  // Initialize from localStorage if available
  React.useEffect(() => {
    const saved = localStorage.getItem('preferredLayout') as LayoutType;
    if (saved) {
      setCurrentLayout(saved);
    }
  }, []);

  return (
    <LayoutContext.Provider value={{ currentLayout, setLayout }}>
      {children}
    </LayoutContext.Provider>
  );
};

export const useLayout = () => {
  const context = useContext(LayoutContext);
  if (context === undefined) {
    throw new Error('useLayout must be used within a LayoutProvider');
  }
  return context;
};
