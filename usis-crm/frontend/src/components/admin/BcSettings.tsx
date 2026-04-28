import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Card,
  CardContent,
  Button,
  TextField,
  Chip,
  Alert,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
} from '@mui/material';
import {
  Add,
  Settings,
} from '@mui/icons-material';
import api from '../../services/api';

interface FilterSetting {
  id: number;
  value: string;
  createdAt: string;
  updatedAt: string;
}

interface FilterSettings {
  auto_accept_gcs: FilterSetting[];
  auto_decline_gcs: FilterSetting[];
  no_work_states: FilterSetting[];
}

interface AutodeskSettingsState {
  client_id: string;
  client_secret: string;
  redirect_uri: string;
  scopes: string;
  connected: boolean;
  expires_at?: string | null;
  client_secret_configured?: boolean;
}

// Redirect URI is now read from the backend settings (BC_REDIRECT_URI env var)
// so the frontend always uses the same value that's configured on the server.

const BcSettings: React.FC = () => {
  const [settings, setSettings] = useState<FilterSettings>({
    auto_accept_gcs: [],
    auto_decline_gcs: [],
    no_work_states: []
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedSetting, setSelectedSetting] = useState<{ type: string; setting?: FilterSetting } | null>(null);
  const [newValue, setNewValue] = useState('');
  const defaultRedirectUri = `${window.location.origin}/api/webhooks/autodesk/oauth/callback`;

  const [autodeskSettings, setAutodeskSettings] = useState<AutodeskSettingsState>({
    client_id: '',
    client_secret: '',
    redirect_uri: defaultRedirectUri,
    scopes: 'data:read data:write',
    connected: false,
    expires_at: null,
    client_secret_configured: false,
  });
  const [autodeskSaving, setAutodeskSaving] = useState(false);

  useEffect(() => {
    fetchSettings();
    fetchAutodeskSettings();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('autodesk');
    const message = params.get('message');
    if (status === 'connected') {
      setSuccess('Autodesk integration credentials saved successfully. Server-to-server sync is enabled.');
      fetchAutodeskSettings();
    } else if (status === 'error') {
      setError(message || 'Autodesk configuration failed.');
    }
  }, []);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get('/bc-settings');
      setSettings(response.data);
    } catch (err: any) {
      console.error('Error fetching BC settings:', err);
      setError('Failed to load settings: ' + (err.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  const fetchAutodeskSettings = async () => {
    try {
      const response = await api.get('/webhooks/autodesk/settings');
      const data = response?.data || response;
      setAutodeskSettings((prev) => ({
        ...prev,
        client_id: data?.client_id || '',
        client_secret: '',
        redirect_uri: data?.redirect_uri || prev.redirect_uri,
        scopes: data?.scopes || prev.scopes,
        connected: Boolean(data?.connected),
        expires_at: data?.expires_at || null,
        client_secret_configured: Boolean(data?.client_secret_configured),
      }));
    } catch (err: any) {
      console.error('Error fetching Autodesk settings:', err);
    }
  };

  const handleAdd = async () => {
    if (!selectedSetting || !newValue.trim()) return;

    try {
      setSaving(true);
      setError(null);
      
      await api.post('/bc-settings', {
        setting_type: selectedSetting.type,
        value: newValue.trim()
      });

      setSuccess('Setting added successfully');
      setAddDialogOpen(false);
      setNewValue('');
      setSelectedSetting(null);
      fetchSettings();
    } catch (err: any) {
      console.error('Error adding setting:', err);
      setError('Failed to add setting: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async () => {
    if (!selectedSetting?.setting || !newValue.trim()) return;

    try {
      setSaving(true);
      setError(null);
      
      await api.put(`/bc-settings/${selectedSetting.setting.id}`, {
        value: newValue.trim()
      });

      setSuccess('Setting updated successfully');
      setEditDialogOpen(false);
      setNewValue('');
      setSelectedSetting(null);
      fetchSettings();
    } catch (err: any) {
      console.error('Error updating setting:', err);
      setError('Failed to update setting: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (settingId: number) => {
    if (!confirm('Are you sure you want to delete this setting?')) return;

    try {
      setSaving(true);
      setError(null);
      
      await api.delete(`/bc-settings/${settingId}`);
      
      setSuccess('Setting deleted successfully');
      fetchSettings();
    } catch (err: any) {
      console.error('Error deleting setting:', err);
      setError('Failed to delete setting: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const openAddDialog = (type: string) => {
    setSelectedSetting({ type });
    setNewValue('');
    setAddDialogOpen(true);
  };

  const openEditDialog = (type: string, setting: FilterSetting) => {
    setSelectedSetting({ type, setting });
    setNewValue(setting.value);
    setEditDialogOpen(true);
  };

  const getSettingTypeLabel = (type: string) => {
    switch (type) {
      case 'auto_accept_gcs':
        return 'Auto-Accept General Contractors';
      case 'auto_decline_gcs':
        return 'Auto-Decline General Contractors';
      case 'no_work_states':
        return 'No-Work States';
      default:
        return type;
    }
  };

  const getSettingDescription = (type: string) => {
    switch (type) {
      case 'auto_accept_gcs':
        return 'General contractors that will be automatically accepted when projects are imported from BuildingConnected.';
      case 'auto_decline_gcs':
        return 'General contractors that will be automatically declined and archived when projects are imported.';
      case 'no_work_states':
        return 'States where we do not perform work. Projects from these states will be automatically declined.';
      default:
        return '';
    }
  };

  const closeDialogs = () => {
    setAddDialogOpen(false);
    setEditDialogOpen(false);
    setSelectedSetting(null);
    setNewValue('');
  };

  const handleAutodeskSettingsSave = async () => {
    if (!autodeskSettings.client_id.trim()) {
      setError('Autodesk Client ID is required.');
      return;
    }

    try {
      setAutodeskSaving(true);
      setError(null);
      await api.post('/webhooks/autodesk/settings', {
        client_id: autodeskSettings.client_id.trim(),
        client_secret: autodeskSettings.client_secret.trim(),
        scopes: autodeskSettings.scopes.trim(),
      });
      setAutodeskSettings((prev) => ({ ...prev, client_secret: '' }));
      setSuccess('Autodesk settings saved. Manual Upload Files / drag-and-drop remains unchanged for non-BC bids.');
      fetchAutodeskSettings();
    } catch (err: any) {
      console.error('Error saving Autodesk settings:', err);
      setError('Failed to save Autodesk settings: ' + (err.response?.data?.message || err.message));
    } finally {
      setAutodeskSaving(false);
    }
  };

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  if (loading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="400px">
        <CircularProgress sx={{ color: 'primary.main' }} />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3, backgroundColor: '#FAFAFA', minHeight: 'calc(100vh - 100px)' }}>
      <Box sx={{ mb: 3 }}>
        <Typography 
          variant="h4" 
          sx={{ 
            fontWeight: 600, 
            color: 'text.primary',
            display: 'flex',
            alignItems: 'center',
            gap: 2
          }}
        >
          <Settings sx={{ color: 'primary.main' }} />
          BuildingConnected Filter Settings
        </Typography>
        <Typography variant="body1" color="text.secondary" sx={{ mt: 1 }}>
          Configure automatic filtering rules for BuildingConnected project imports.
        </Typography>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 3 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 3 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      <Card sx={{ mb: 3, border: '1px solid #E0E0E0' }}>
        <CardContent>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 2, flexWrap: 'wrap', alignItems: 'flex-start', mb: 2 }}>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 600, color: 'text.primary' }}>
                Autodesk / BuildingConnected Connection
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                BuildingConnected requires a user-authorized (3-legged OAuth) token. Save your credentials below, then click <strong>Connect Autodesk Account</strong> to authorize access. Existing manual upload flows remain unchanged.
              </Typography>
            </Box>
            <Chip
              label={autodeskSettings.connected ? 'Connected' : (autodeskSettings.client_id && autodeskSettings.client_secret_configured ? 'Credentials Saved' : 'Not Configured')}
              color={autodeskSettings.connected ? 'success' : (autodeskSettings.client_id && autodeskSettings.client_secret_configured ? 'warning' : 'default')}
              variant={autodeskSettings.connected ? 'filled' : 'outlined'}
            />
          </Box>

          <Alert severity="info" sx={{ mb: 2 }}>
            <strong>Step 1:</strong> Save your Client ID &amp; Secret below. <strong>Step 2:</strong> Click <em>Connect Autodesk Account</em> to complete the OAuth authorization. The redirect URI must be registered in your Autodesk Developer Portal app.
          </Alert>

          <Box
            sx={{
              mb: 2,
              display: 'grid',
              gap: 2,
              gridTemplateColumns: {
                xs: '1fr',
                md: 'repeat(3, minmax(0, 1fr))',
              },
            }}
          >
            <Box>
              <TextField
                label="Autodesk Client ID"
                fullWidth
                value={autodeskSettings.client_id}
                onChange={(e) => setAutodeskSettings((prev) => ({ ...prev, client_id: e.target.value }))}
              />
            </Box>
            <Box>
              <TextField
                label={autodeskSettings.client_secret_configured ? 'Autodesk Client Secret (leave blank to keep current)' : 'Autodesk Client Secret'}
                fullWidth
                type="password"
                value={autodeskSettings.client_secret}
                onChange={(e) => setAutodeskSettings((prev) => ({ ...prev, client_secret: e.target.value }))}
              />
            </Box>
            <Box>
              <TextField
                label="Scopes"
                fullWidth
                value={autodeskSettings.scopes}
                onChange={(e) => setAutodeskSettings((prev) => ({ ...prev, scopes: e.target.value }))}
              />
            </Box>
            <Box sx={{ gridColumn: { xs: 'auto', md: '1 / -1' } }}>
              <TextField
                label="OAuth Redirect URI"
                fullWidth
                value={autodeskSettings.redirect_uri}
                InputProps={{ readOnly: true }}
                helperText="Register this exact URI in your Autodesk Developer Portal app → Callback URLs. Used during the Connect Autodesk Account flow."
              />
            </Box>
          </Box>

          <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
            <Button
              variant="contained"
              onClick={handleAutodeskSettingsSave}
              disabled={autodeskSaving}
              sx={{ backgroundColor: 'primary.main', color: 'text.primary', '&:hover': { backgroundColor: '#DAA520' } }}
            >
              {autodeskSaving ? 'Saving...' : 'Save Autodesk Settings'}
            </Button>
            <Button
              variant="outlined"
              disabled={!autodeskSettings.client_id || !autodeskSettings.client_secret_configured || autodeskSaving}
              onClick={async () => {
                try {
                  const redirectUri = autodeskSettings.redirect_uri || `${window.location.origin}/api/webhooks/autodesk/oauth/callback`;
                  const res = await api.post('/webhooks/autodesk/oauth/start', { redirect_uri: redirectUri });
                  const authUrl = res?.data?.auth_url || res?.auth_url;
                  if (authUrl) {
                    window.location.href = authUrl;
                  } else {
                    setError('Failed to get Autodesk authorization URL from server.');
                  }
                } catch (err: any) {
                  setError('Failed to start Autodesk OAuth: ' + (err.response?.data?.message || err.message));
                }
              }}
              sx={{ bordercolor: 'text.primary', color: 'text.primary' }}
            >
              {autodeskSettings.connected ? '🔄 Re-Connect Autodesk Account' : '🔐 Connect Autodesk Account'}
            </Button>
          </Box>

          {autodeskSettings.expires_at && (
            <Typography variant="caption" display="block" sx={{ mt: 2 }} color="text.secondary">
              Cached Autodesk token expires at: {new Date(autodeskSettings.expires_at).toLocaleString()}
            </Typography>
          )}
        </CardContent>
      </Card>

      <Box
        sx={{
          display: 'grid',
          gap: 3,
          gridTemplateColumns: {
            xs: '1fr',
            md: 'repeat(3, minmax(0, 1fr))',
          },
        }}
      >
        {Object.entries(settings).map(([type, settingList]) => (
          <Box key={type}>
            <Card sx={{ height: '100%', border: '1px solid #E0E0E0' }}>
              <CardContent>
                <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 2 }}>
                  <Box>
                    <Typography variant="h6" sx={{ fontWeight: 600, color: 'text.primary' }}>
                      {getSettingTypeLabel(type)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 1, mb: 2 }}>
                      {getSettingDescription(type)}
                    </Typography>
                  </Box>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<Add />}
                    onClick={() => openAddDialog(type)}
                    sx={{
                      backgroundColor: 'primary.main',
                      color: 'text.primary',
                      '&:hover': {
                        backgroundColor: '#DAA520',
                      },
                    }}
                  >
                    Add
                  </Button>
                </Box>

                <Divider sx={{ mb: 2 }} />

                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, minHeight: '60px' }}>
                  {settingList.length === 0 ? (
                    <Typography variant="body2" color="text.secondary" sx={{ fontStyle: 'italic' }}>
                      No settings configured
                    </Typography>
                  ) : (
                    settingList.map((setting: FilterSetting) => (
                      <Chip
                        key={setting.id}
                        label={setting.value}
                        onDelete={() => handleDelete(setting.id)}
                        onClick={() => openEditDialog(type, setting)}
                        sx={{
                          backgroundColor: '#F8F9FA',
                          color: 'text.primary',
                          '&:hover': {
                            backgroundColor: '#E0E0E0',
                          },
                          '& .MuiChip-deleteIcon': {
                            color: '#C62828',
                            '&:hover': {
                              color: '#B71C1C',
                            },
                          },
                        }}
                      />
                    ))
                  )}
                </Box>
              </CardContent>
            </Card>
          </Box>
        ))}
      </Box>

      {/* Add Dialog */}
      <Dialog open={addDialogOpen} onClose={closeDialogs} maxWidth="sm" fullWidth>
        <DialogTitle>
          Add New {selectedSetting ? getSettingTypeLabel(selectedSetting.type) : 'Setting'}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Value"
            fullWidth
            variant="outlined"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder={
              selectedSetting?.type === 'no_work_states' 
                ? 'e.g., CA, NY, TX' 
                : 'e.g., General Contractor Name'
            }
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialogs} color="inherit">
            Cancel
          </Button>
          <Button 
            onClick={handleAdd} 
            variant="contained"
            disabled={saving || !newValue.trim()}
            sx={{
              backgroundColor: 'primary.main',
              color: 'text.primary',
              '&:hover': {
                backgroundColor: '#DAA520',
              },
            }}
          >
            {saving ? <CircularProgress size={20} /> : 'Add'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onClose={closeDialogs} maxWidth="sm" fullWidth>
        <DialogTitle>
          Edit {selectedSetting ? getSettingTypeLabel(selectedSetting.type) : 'Setting'}
        </DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Value"
            fullWidth
            variant="outlined"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            sx={{ mt: 2 }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={closeDialogs} color="inherit">
            Cancel
          </Button>
          <Button 
            onClick={handleEdit} 
            variant="contained"
            disabled={saving || !newValue.trim()}
            sx={{
              backgroundColor: 'primary.main',
              color: 'text.primary',
              '&:hover': {
                backgroundColor: '#DAA520',
              },
            }}
          >
            {saving ? <CircularProgress size={20} /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default BcSettings;

