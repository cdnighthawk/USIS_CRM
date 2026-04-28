import React from 'react';
import {
  Box,
  Card,
  CardContent,
  Divider,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
  useTheme,
} from '@mui/material';
import { alpha } from '@mui/material/styles';

export interface PreviewBlockConfig {
  id: string;
  type: 'kpi_cards' | 'table' | 'chart' | 'text' | 'image' | 'section_header' | 'divider';
  title?: string;
  description?: string;
  data_source?: string;
  visible?: boolean;
  options?: Record<string, any>;
}

interface ReportBlockRendererProps {
  block: PreviewBlockConfig;
  contextData: Record<string, any>;
}

const SOURCE_ALIAS: Record<string, string> = {
  rfp_quotes: 'comparison.vendor_quotes',
  rfp_line_items: 'comparison.line_items',
  comparison_matrix: 'comparison.comparison_matrix',
  winning_bids: 'comparison.winning_bids',
  takeoff_items: 'takeoff.items',
  project_job_cost_codes: 'takeoff.grouped_by_job_cost_code',
  onboarding_documents: 'onboarding.documents',
  job_cost_variance: 'job_cost_variance.rows',
};

const resolveDataSource = (payload: Record<string, any>, source?: string) => {
  if (!source) return payload;
  const path = SOURCE_ALIAS[source] || source;
  return path.split('.').reduce((acc: any, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), payload);
};

const KPIBlock: React.FC<{ title?: string; rows: any[] }> = ({ title, rows }) => (
  <Card variant="outlined" sx={{ borderRadius: 2 }}>
    <CardContent>
      {title && (
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
          {title}
        </Typography>
      )}
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
        {(rows || []).slice(0, 6).map((row, index) => (
          <Box
            key={`${title || 'kpi'}-${index}`}
            sx={{
              p: 1.5,
              borderRadius: 1,
              border: '1px solid #e5e7eb',
              minWidth: 140,
              flex: 1,
              backgroundColor: '#fff',
            }}
          >
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
              {row?.label || row?.vendor_name || row?.name || `Metric ${index + 1}`}
            </Typography>
            <Typography variant="h6" sx={{ fontWeight: 700, color: '#1f2937' }}>
              {row?.value ?? row?.total_price ?? row?.count ?? 0}
            </Typography>
          </Box>
        ))}
      </Stack>
      {(!rows || rows.length === 0) && (
        <Typography variant="body2" color="text.secondary">
          No KPI data available.
        </Typography>
      )}
    </CardContent>
  </Card>
);

const DataTableBlock: React.FC<{ title?: string; rows: any[] }> = ({ title, rows }) => {
  const theme = useTheme();
  const columns = rows?.length > 0 && typeof rows[0] === 'object' ? Object.keys(rows[0]).slice(0, 8) : [];
  return (
    <Card variant="outlined" sx={{ borderRadius: 2 }}>
      <CardContent>
        {title && (
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {title}
          </Typography>
        )}
        {columns.length > 0 ? (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {columns.map((column) => (
                    <TableCell key={column} sx={{ fontWeight: 700, textTransform: 'uppercase', fontSize: 11 }}>
                      {column.replace(/_/g, ' ')}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {rows.slice(0, 50).map((row, rowIndex) => (
                  <TableRow key={`row-${rowIndex}`} sx={row?.is_winner ? { backgroundColor: alpha(theme.palette.success.main, 0.12) } : undefined}>
                    {columns.map((column) => (
                      <TableCell key={`${rowIndex}-${column}`}>{String(row?.[column] ?? '')}</TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary">
            No table data available.
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};

const SimpleChartBlock: React.FC<{ title?: string; rows: any[] }> = ({ title, rows }) => {
  const maxValue = Math.max(1, ...rows.map((row) => Number(row?.value ?? row?.total_price ?? row?.count ?? 0)));
  return (
    <Card variant="outlined" sx={{ borderRadius: 2 }}>
      <CardContent>
        {title && (
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {title}
          </Typography>
        )}
        <Stack spacing={1}>
          {(rows || []).slice(0, 8).map((row, idx) => {
            const label = row?.label || row?.vendor_name || row?.name || `Series ${idx + 1}`;
            const value = Number(row?.value ?? row?.total_price ?? row?.count ?? 0);
            const widthPercent = Math.max(2, Math.min(100, Math.round((value / maxValue) * 100)));
            return (
              <Box key={`${label}-${idx}`}>
                <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                  <Typography variant="caption" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography variant="caption" sx={{ fontWeight: 600 }}>
                    {value}
                  </Typography>
                </Stack>
                <Box sx={{ width: '100%', height: 10, borderRadius: 2, backgroundColor: '#e5e7eb' }}>
                  <Box sx={{ width: `${widthPercent}%`, height: '100%', borderRadius: 2, backgroundColor: 'primary.main' }} />
                </Box>
              </Box>
            );
          })}
        </Stack>
        {(!rows || rows.length === 0) && (
          <Typography variant="body2" color="text.secondary">
            No chart data available.
          </Typography>
        )}
      </CardContent>
    </Card>
  );
};

const ReportBlockRenderer: React.FC<ReportBlockRendererProps> = ({ block, contextData }) => {
  if (block.visible === false) return null;

  const resolvedData = resolveDataSource(contextData || {}, block.data_source);
  const rows = Array.isArray(resolvedData) ? resolvedData : [];

  if (block.type === 'section_header') {
    return (
      <Typography variant="subtitle1" sx={{ fontWeight: 700, borderLeft: '4px solid #191970', pl: 1, py: 0.25 }}>
        {block.title || 'Section'}
      </Typography>
    );
  }

  if (block.type === 'divider') {
    return <Divider sx={{ my: 1 }} />;
  }

  if (block.type === 'text') {
    return (
      <Card variant="outlined" sx={{ borderRadius: 2 }}>
        <CardContent>
          {block.title && (
            <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 0.5 }}>
              {block.title}
            </Typography>
          )}
          <Typography variant="body2" color="text.secondary">
            {block.description || 'Text block'}
          </Typography>
        </CardContent>
      </Card>
    );
  }

  if (block.type === 'image') {
    return (
      <Card variant="outlined" sx={{ borderRadius: 2 }}>
        <CardContent>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            {block.title || 'Image'}
          </Typography>
          <Box sx={{ border: '1px dashed #cbd5e1', borderRadius: 1, p: 2, textAlign: 'center', color: '#64748b' }}>
            Image placeholder
          </Box>
        </CardContent>
      </Card>
    );
  }

  if (block.type === 'kpi_cards') return <KPIBlock title={block.title} rows={rows} />;
  if (block.type === 'chart') return <SimpleChartBlock title={block.title} rows={rows} />;
  return <DataTableBlock title={block.title} rows={rows} />;
};

export default ReportBlockRenderer;

