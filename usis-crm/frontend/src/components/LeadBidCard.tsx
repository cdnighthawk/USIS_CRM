import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import {
  AccountTree,
  CloudSync,
  Link as LinkIcon,
  Save as SaveIcon,
} from '@mui/icons-material';

interface LeadBidCardProps {
  projectName: string;
  context: 'lead' | 'project';
  autodeskOpportunityId?: string;
  autodeskProjectId?: string;
  statusMessage?: string | null;
  saving?: boolean;
  connecting?: boolean;
  onSave: (payload: { autodeskOpportunityId: string; autodeskProjectId: string }) => void;
  onConnect: () => void;
}

const LeadBidCard: React.FC<LeadBidCardProps> = ({
  projectName,
  context,
  autodeskOpportunityId,
  autodeskProjectId,
  statusMessage,
  saving = false,
  connecting = false,
  onSave,
  onConnect,
}) => {
  const [opportunityId, setOpportunityId] = useState(autodeskOpportunityId || '');
  const [projectId, setProjectId] = useState(autodeskProjectId || '');

  useEffect(() => {
    setOpportunityId(autodeskOpportunityId || '');
  }, [autodeskOpportunityId]);

  useEffect(() => {
    setProjectId(autodeskProjectId || '');
  }, [autodeskProjectId]);

  return (
    <Card sx={{ mb: 3, border: '1px solid #E7EAF3' }}>
      <CardContent>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ xs: 'flex-start', md: 'center' }}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <AccountTree sx={{ color: 'primary.main' }} />
                <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 700 }}>
                  Autodesk / Building Connected Link
                </Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                Connect {projectName || 'this bid'} for additive auto-download. Existing manual Upload Files and drag-and-drop flows remain unchanged for non-BC bids.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Chip label={context === 'lead' ? 'Lead Bid Card' : 'Project Bid Card'} size="small" variant="outlined" />
              {statusMessage ? (
                <Chip label={statusMessage} size="small" color={statusMessage.toLowerCase().includes('manual') ? 'default' : 'success'} />
              ) : null}
            </Stack>
          </Stack>

          {statusMessage ? (
            <Alert severity={statusMessage.toLowerCase().includes('failed') ? 'warning' : 'info'}>
              {statusMessage}
            </Alert>
          ) : null}

          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField
              fullWidth
              label="Autodesk Opportunity ID"
              value={opportunityId}
              onChange={(event) => setOpportunityId(event.target.value)}
              placeholder="Paste the Building Connected opportunity ID"
            />
            <TextField
              fullWidth
              label="Autodesk Project ID"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              placeholder="Optional ACC project ID for document lookup"
            />
          </Stack>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Button
              variant="contained"
              startIcon={<SaveIcon />}
              onClick={() => onSave({ autodeskOpportunityId: opportunityId.trim(), autodeskProjectId: projectId.trim() })}
              disabled={saving}
              sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
            >
              {saving ? 'Saving...' : 'Save Autodesk Link'}
            </Button>
            <Button
              variant="outlined"
              startIcon={connecting ? <CloudSync /> : <LinkIcon />}
              onClick={onConnect}
              disabled={connecting}
              sx={{ color: 'text.primary', bordercolor: 'text.primary' }}
            >
              {connecting ? 'Connecting...' : 'Connect Autodesk Account'}
            </Button>
          </Stack>
        </Stack>
      </CardContent>
    </Card>
  );
};

export default LeadBidCard;
