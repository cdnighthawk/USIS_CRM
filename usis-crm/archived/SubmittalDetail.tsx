import React from 'react';
import { Submittal } from '../types/submittal';
import { Box, Typography, Chip, Divider, List, ListItem, ListItemText } from '@mui/material';

interface SubmittalDetailProps {
  submittal: Submittal;
}

export const SubmittalDetail: React.FC<SubmittalDetailProps> = ({ submittal }) => {
  return (
    <Box p={3} minWidth={400}>
      <Typography variant="h6">{submittal.title}</Typography>
      <Chip label={submittal.status} sx={{ mb: 1 }} />
      <Typography variant="body2">Spec Section: {submittal.spec_section}</Typography>
      <Typography variant="body2">Type: {submittal.submittal_type}</Typography>
      <Typography variant="body2">Due: {submittal.due_date}</Typography>
      <Typography variant="body2">Revision: {submittal.revision}</Typography>
      <Divider sx={{ my: 2 }} />
      <Typography variant="subtitle2">Attachments</Typography>
      <List dense>
        {submittal.attachments.map((a, i) => (
          <ListItem key={i} component="a" href={`/uploads/submittals/${a.filename}`} target="_blank">
            <ListItemText primary={a.original} secondary={a.mimetype} />
          </ListItem>
        ))}
      </List>
      <Divider sx={{ my: 2 }} />
      <Typography variant="subtitle2">Change History</Typography>
      <List dense>
        {(submittal.change_history || []).map((h, i) => (
          <ListItem key={i}>
            <ListItemText primary={h.action} secondary={h.at} />
          </ListItem>
        ))}
      </List>
    </Box>
  );
};
