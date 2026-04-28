import React from 'react';
import { Card, CardContent, Stack, Typography, Box } from '@mui/material';

interface ReportCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  accentColor?: string;
}

const ReportCard: React.FC<ReportCardProps> = ({ title, value, subtitle, icon, accentColor = '#7C3AED' }) => {
  return (
    <Card variant="outlined" sx={{ borderRadius: 3, height: '100%' }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {title}
            </Typography>
            <Typography variant="h5" fontWeight={900} sx={{ mt: 0.5 }}>
              {value}
            </Typography>
            {subtitle ? (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {subtitle}
              </Typography>
            ) : null}
          </Box>
          {icon ? (
            <Box sx={{ color: accentColor, opacity: 0.95 }}>
              {icon}
            </Box>
          ) : null}
        </Stack>
      </CardContent>
    </Card>
  );
};

export default ReportCard;
