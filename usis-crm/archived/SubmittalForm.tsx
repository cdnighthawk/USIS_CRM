import React, { useState } from 'react';
import { Box, Button, Dialog, DialogTitle, DialogContent, DialogActions, TextField, MenuItem } from '@mui/material';
import { useSubmittalStore } from '../store/submittalStore';

interface SubmittalFormProps {
  projectId: number;
  open: boolean;
  onClose: () => void;
}

export const SubmittalForm: React.FC<SubmittalFormProps> = ({ projectId, open, onClose }) => {
  const { createSubmittal, loading } = useSubmittalStore();
  const [title, setTitle] = useState('');
  const [specSection, setSpecSection] = useState('');
  const [submittalType, setSubmittalType] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [file, setFile] = useState<File | null>(null);

  const handleSubmit = async () => {
    const formData = new FormData();
    formData.append('project_id', String(projectId));
    formData.append('title', title);
    formData.append('spec_section', specSection);
    formData.append('submittal_type', submittalType);
    formData.append('due_date', dueDate);
    if (file) formData.append('attachments', file);
    await createSubmittal(formData);
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>New Submittal</DialogTitle>
      <DialogContent>
        <TextField label="Title" value={title} onChange={e => setTitle(e.target.value)} fullWidth margin="normal" />
        <TextField label="Spec Section" value={specSection} onChange={e => setSpecSection(e.target.value)} fullWidth margin="normal" />
        <TextField label="Type" value={submittalType} onChange={e => setSubmittalType(e.target.value)} select fullWidth margin="normal">
          <MenuItem value="Shop Drawing">Shop Drawing</MenuItem>
          <MenuItem value="Sample">Sample</MenuItem>
          <MenuItem value="Product Data">Product Data</MenuItem>
        </TextField>
        <TextField label="Due Date" type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} fullWidth margin="normal" InputLabelProps={{ shrink: true }} />
        <Button variant="contained" component="label" sx={{ mt: 2 }}>
          Upload PDF
          <input type="file" accept="application/pdf" hidden onChange={e => setFile(e.target.files?.[0] || null)} />
        </Button>
        {file && <Box mt={1}>{file.name}</Box>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button onClick={handleSubmit} disabled={loading} variant="contained">Create</Button>
      </DialogActions>
    </Dialog>
  );
};
