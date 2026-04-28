/**
 * Wh347ReportPreview
 * Lightweight report action card for preview/download affordances.
 * The backend generates the actual PDF.
 */
import React from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';

interface Props {
  periodId: number;
  weekEnding: string;
}

const Wh347ReportPreview: React.FC<Props> = ({ periodId, weekEnding }) => {
  const downloadPdf = async () => {
    const token = localStorage.getItem('token');
    const res = await fetch(`/api/payroll/periods/${periodId}/wh347.pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `WH347_Period${periodId}_${weekEnding}.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <Paper elevation={0} sx={{ p: 2, borderRadius: 2, border: '1px solid #E2E8F0', bgcolor: '#FFFFFF' }}>
      <Stack direction="row" spacing={2} alignItems="center">
        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: 2,
            bgcolor: '#FEE2E2',
            color: '#DC2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <PictureAsPdfIcon />
        </Box>
        <Box flex={1}>
          <Typography variant="subtitle2" fontWeight={700}>WH-347 Certified Payroll Report</Typography>
          <Typography variant="body2" color="text.secondary">
            Federal payroll form for week ending {weekEnding}
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<DownloadIcon />} onClick={downloadPdf}>
          Download PDF
        </Button>
      </Stack>
    </Paper>
  );
};

export default Wh347ReportPreview;
