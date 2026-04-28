import React from 'react';
import { useSubmittalStore } from '../store/submittalStore';
import { Submittal } from '../types/submittal';
import { Box, Typography, Chip, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Paper, Button, CircularProgress } from '@mui/material';

interface SubmittalLogProps {
  projectId: number;
  onSelect: (submittal: Submittal) => void;
}

export const SubmittalLog: React.FC<SubmittalLogProps> = ({ projectId, onSelect }) => {
  const { submittals, loading, error, fetchSubmittals } = useSubmittalStore();

  React.useEffect(() => {
    fetchSubmittals(projectId);
  }, [projectId, fetchSubmittals]);

  if (loading) return <CircularProgress />;
  if (error) return <Typography color="error">{error}</Typography>;

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Submittal Log</Typography>
      <TableContainer component={Paper}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Title</TableCell>
              <TableCell>Status</TableCell>
              <TableCell>Spec Section</TableCell>
              <TableCell>Due Date</TableCell>
              <TableCell>Revision</TableCell>
              <TableCell>Actions</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {submittals.map((s: Submittal) => (
              <TableRow key={s.id} hover>
                <TableCell>{s.title}</TableCell>
                <TableCell><Chip label={s.status} color={s.status === 'closed' ? 'success' : s.status === 'rejected' ? 'error' : 'primary'} /></TableCell>
                <TableCell>{s.spec_section}</TableCell>
                <TableCell>{s.due_date}</TableCell>
                <TableCell>{s.revision}</TableCell>
                <TableCell>
                  <Button size="small" onClick={() => onSelect(s)}>View</Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
};
