import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

export interface BidPackageRfpOption {
  id: number;
  title: string;
  status?: string;
  due_date?: string;
}

export interface BidPackageDialogPayload {
  rfp_ids: number[];
  include_takeoffs: boolean;
  include_drawings: boolean;
  notes?: string;
}

interface BidPackageDialogProps {
  open: boolean;
  projectName?: string;
  loading?: boolean;
  error?: string | null;
  rfps: BidPackageRfpOption[];
  defaultIncludeTakeoffs?: boolean;
  defaultIncludeDrawings?: boolean;
  onClose: () => void;
  onConfirm: (payload: BidPackageDialogPayload) => Promise<void> | void;
}

const BidPackageDialog: React.FC<BidPackageDialogProps> = ({
  open,
  projectName,
  loading = false,
  error,
  rfps,
  defaultIncludeTakeoffs = true,
  defaultIncludeDrawings = true,
  onClose,
  onConfirm,
}) => {
  const [selectedRfpIds, setSelectedRfpIds] = useState<number[]>([]);
  const [includeTakeoffs, setIncludeTakeoffs] = useState(defaultIncludeTakeoffs);
  const [includeDrawings, setIncludeDrawings] = useState(defaultIncludeDrawings);
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!open) return;
    setSelectedRfpIds([]);
    setIncludeTakeoffs(defaultIncludeTakeoffs);
    setIncludeDrawings(defaultIncludeDrawings);
    setNotes('');
  }, [open, defaultIncludeTakeoffs, defaultIncludeDrawings]);

  const canSubmit = useMemo(() => rfps.length > 0 && !loading, [rfps.length, loading]);

  return (
    <Dialog open={open} onClose={loading ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Generate Full Bid Package</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            Compile a premium package for {projectName || 'this project'} in one click.
          </Typography>

          {error ? <Alert severity="error">{error}</Alert> : null}

          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.75 }}>
              Select RFPs to include
            </Typography>
            <Select
              multiple
              size="small"
              fullWidth
              value={selectedRfpIds}
              onChange={(event) => {
                const raw = event.target.value as number[] | string[];
                setSelectedRfpIds(raw.map((v) => Number(v)).filter((v) => Number.isFinite(v)));
              }}
              renderValue={(selected) => {
                const values = selected as number[];
                if (values.length === 0) return 'All project RFPs';
                return `${values.length} selected`;
              }}
            >
              {rfps.map((rfp) => (
                <MenuItem key={rfp.id} value={rfp.id}>
                  <Checkbox checked={selectedRfpIds.includes(rfp.id)} size="small" />
                  <Typography variant="body2">
                    {rfp.title}
                    {rfp.status ? ` • ${rfp.status}` : ''}
                  </Typography>
                </MenuItem>
              ))}
            </Select>
          </Box>

          <FormControlLabel
            control={<Checkbox checked={includeTakeoffs} onChange={(event) => setIncludeTakeoffs(event.target.checked)} />}
            label="Include Takeoff Summary"
          />

          <FormControlLabel
            control={<Checkbox checked={includeDrawings} onChange={(event) => setIncludeDrawings(event.target.checked)} />}
            label="Include Drawing Thumbnails"
          />

          <TextField
            fullWidth
            multiline
            minRows={3}
            maxRows={6}
            size="small"
            label="Notes (Optional)"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Add clarifications or package notes for recipients..."
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={loading}>Cancel</Button>
        <Button
          variant="contained"
          sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
          onClick={() =>
            void onConfirm({
              rfp_ids: selectedRfpIds,
              include_takeoffs: includeTakeoffs,
              include_drawings: includeDrawings,
              notes: notes.trim(),
            })
          }
          disabled={!canSubmit}
        >
          {loading ? 'Compiling bid comparison...' : 'Generate Full Bid Package'}
        </Button>
      </DialogActions>
    </Dialog>
  );
};

export default BidPackageDialog;

