import type React from 'react';

export type SecondaryPanelKey = 'tools' | 'ai' | 'admin';

export interface NavItemConfig {
  text: string;
  path: string;
  icon: React.ReactNode;
}

export interface PanelConfig {
  key: SecondaryPanelKey | string;
  label: string;
  icon: React.ReactNode;
  items: NavItemConfig[];
}
