import React, { useState } from 'react';
import { Box, Typography, Button, Drawer } from '@mui/material';
import { SubmittalForm } from './SubmittalForm';
import { SubmittalLog } from './SubmittalLog';
import { Submittal } from '../types/submittal';
import { SubmittalDetail } from './SubmittalDetail';

interface SubmittalsPageProps {
  projectId: number;
}

export const SubmittalsPage: React.FC<SubmittalsPageProps> = ({ projectId }) => {
  const [selected, setSelected] = useState<Submittal | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);

  const handleSelect = (submittal: Submittal) => {
    setSelected(submittal);
    setDrawerOpen(true);
  };

  return (
    <Box>
      <Typography variant="h4" gutterBottom>Submittals</Typography>
      <Button variant="contained" color="primary" sx={{ mb: 2 }} onClick={() => setFormOpen(true)}>New Submittal</Button>
      <SubmittalForm projectId={projectId} open={formOpen} onClose={() => setFormOpen(false)} />
      <SubmittalLog projectId={projectId} onSelect={handleSelect} />
      <Drawer anchor="right" open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {selected && <SubmittalDetail submittal={selected} />}
      </Drawer>
    </Box>
  );
};
