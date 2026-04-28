import React, { useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import DownloadIcon from '@mui/icons-material/Download';
import ReceiptLongIcon from '@mui/icons-material/ReceiptLong';
import { useParams } from 'react-router-dom';
import ReportBlockRenderer from '../components/reports/ReportBlockRenderer';
import { reportsApi } from '../services/api';

interface SharedReportPayload {
  report_type: string;
  reference_id: number;
  template_id: string;
  context: Record<string, any>;
  layout_config: Record<string, any>;
  share?: {
    expires_at?: string | null;
    shared_by_name?: string;
    shared_by_email?: string;
    view_count?: number;
    is_password_protected?: boolean;
  };
}

const SharedReportPage: React.FC = () => {
  const { token = '' } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [payload, setPayload] = useState<SharedReportPayload | null>(null);

  const isExpired = useMemo(() => {
    const raw = payload?.share?.expires_at;
    if (!raw) return false;
    const expires = new Date(raw).getTime();
    return Number.isFinite(expires) && expires <= Date.now();
  }, [payload?.share?.expires_at]);

  const loadSharedReport = async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await reportsApi.getSharedReport(token, password ? { password } : {});
      const data = response?.data?.data || response?.data;
      setPayload(data || null);
      setRequiresPassword(false);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Unable to load shared report.';
      setError(message);
      setRequiresPassword(Boolean(err?.response?.data?.requires_password));
      setPayload(null);
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!token || isExpired) return;
    try {
      const response = await reportsApi.downloadSharedReportPdf(token, password ? { password } : {});
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${payload?.report_type || 'report'}-${payload?.reference_id || 'shared'}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to download PDF.');
    }
  };

  const handleDownloadExcel = async () => {
    if (!token || isExpired) return;
    try {
      const response = await reportsApi.downloadSharedReportExcel(token, password ? { password } : {});
      const blob = new Blob([response.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${payload?.report_type || 'report'}-${payload?.reference_id || 'shared'}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Unable to download Excel.');
    }
  };

  React.useEffect(() => {
    void loadSharedReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Card variant="outlined" sx={{ borderRadius: 2, mb: 2 }}>
        <CardContent>
          <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
                <ReceiptLongIcon sx={{ color: 'primary.main' }} />
                <Typography variant="h5" fontWeight={700}>USIS CRM Shared Report</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {payload?.share?.shared_by_name
                  ? `This report was shared by ${payload.share.shared_by_name}${payload?.share?.shared_by_email ? ` (${payload.share.shared_by_email})` : ''}.`
                  : 'Shared report viewer'}
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={handleDownloadExcel} disabled={!payload || isExpired}>
                Download Excel
              </Button>
              <Button
                variant="contained"
                sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
                startIcon={<DownloadIcon />}
                onClick={handleDownloadPdf}
                disabled={!payload || isExpired}
              >
                Download PDF
              </Button>
            </Stack>
          </Stack>

          {requiresPassword ? (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: 2 }}>
              <TextField
                type="password"
                label="Password"
                size="small"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
              <Button
                variant="outlined"
                onClick={() => void loadSharedReport()}
                disabled={loading || !password.trim()}
              >
                Unlock
              </Button>
            </Stack>
          ) : null}

          {isExpired ? <Alert severity="warning" sx={{ mt: 2 }}>This shared link has expired.</Alert> : null}
          {error ? <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert> : null}
        </CardContent>
      </Card>

      <Card variant="outlined" sx={{ borderRadius: 2 }}>
        <CardContent>
          {loading ? (
            <Box sx={{ py: 8, display: 'flex', justifyContent: 'center' }}>
              <CircularProgress />
            </Box>
          ) : payload?.layout_config?.blocks?.length ? (
            <Stack spacing={1.25}>
              {(payload.layout_config.blocks as Array<Record<string, any>>).map((block, index) => (
                <ReportBlockRenderer
                  key={String(block.id || `${block.type}-${index}`)}
                  block={block as any}
                  contextData={payload.context || {}}
                />
              ))}
            </Stack>
          ) : (
            <Typography variant="body2" color="text.secondary">
              No shared report content is available.
            </Typography>
          )}
        </CardContent>
      </Card>
    </Container>
  );
};

export default SharedReportPage;

