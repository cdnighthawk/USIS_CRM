import React, { useState } from 'react';
import { Box, Button } from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import RFIList from './RFIList';
import RFICreationForm from './RFICreationForm';

interface RfiTabProps {
  projectId: string;
}

const RfiTab: React.FC<RfiTabProps> = ({ projectId }) => {
  const [showForm, setShowForm] = useState(false);
  const numericProjectId = parseInt(projectId, 10);

  return (
    <Box>
      {showForm ? (
        <Box>
          <Box sx={{ mb: 2 }}>
            <Button
              startIcon={<ArrowBackIcon />}
              onClick={() => setShowForm(false)}
              size="small"
              variant="outlined"
            >
              Back to RFI List
            </Button>
          </Box>
          <RFICreationForm
            projectId={numericProjectId}
            onSuccess={() => setShowForm(false)}
          />
        </Box>
      ) : (
        <RFIList
          projectId={numericProjectId}
          onAddNew={() => setShowForm(true)}
        />
      )}
    </Box>
  );
};

export default RfiTab;
