import React from 'react';
import { Chip, Tooltip } from '@mui/material';
import { useOfflineSync } from '../services/offlineSync';

interface OfflineStatusIndicatorProps {
  compact?: boolean;
  showQueueCount?: boolean;
}

const OfflineStatusIndicator: React.FC<OfflineStatusIndicatorProps> = ({ compact = false, showQueueCount = true }) => {
  const { online, syncing, queuedCount, failedCount, statusColor, statusLabel, syncNow } = useOfflineSync();
  const envLabel = React.useMemo(() => {
    const raw = (import.meta as any)?.env?.VITE_APP_ENV || (import.meta as any)?.env?.MODE || 'development';
    const normalized = String(raw).trim().toLowerCase();
    if (normalized === 'production') return 'Beta';
    if (normalized === 'staging') return 'Staging';
    return 'Local';
  }, []);

  const label = React.useMemo(() => {
    const base = online ? (syncing ? '🟡 Syncing' : '🟢 Online') : '🔴 Offline';
    const envSuffix = ` • ${envLabel}`;
    if (!showQueueCount) return base;
    if (failedCount > 0) return `${base}${envSuffix} • ${failedCount} failed`;
    if (queuedCount > 0) return `${base}${envSuffix} • ${queuedCount} queued`;
    return `${base}${envSuffix}`;
  }, [envLabel, failedCount, online, queuedCount, showQueueCount, syncing]);

  return (
    <Tooltip title={`${statusLabel} • ${envLabel}${queuedCount ? ` • ${queuedCount} queued` : ''}${failedCount ? ` • ${failedCount} failed` : ''}`}>
      <Chip
        size={compact ? 'small' : 'medium'}
        label={label}
        color={statusColor}
        variant={online && !syncing && queuedCount === 0 && failedCount === 0 ? 'outlined' : 'filled'}
        onClick={() => void syncNow()}
        sx={{ fontWeight: 700, borderRadius: 999 }}
      />
    </Tooltip>
  );
};

export default OfflineStatusIndicator;
