import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  CircularProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import api from '../services/api';

interface TaxRateRow {
  location: string;
  rate: number;
  rate_percent: number;
  county: string;
  type: string;
  notes: string;
}

const TaxRatesPage: React.FC = () => {
  const [rows, setRows] = useState<TaxRateRow[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const loadRates = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get('/tax/ca-rates');
        const tableRows = Array.isArray(res?.data?.rows) ? res.data.rows : [];
        setRows(tableRows);
      } catch (e: any) {
        setError(e?.response?.data?.error || e?.message || 'Failed to load tax rates.');
      } finally {
        setLoading(false);
      }
    };

    void loadRates();
  }, []);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      [row.location, row.county, row.type, row.notes]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [rows, search]);

  return (
    <Box sx={{ maxWidth: 900, mx: 'auto', p: { xs: 1, md: 2 } }}>
      <Paper variant="outlined" sx={{ p: { xs: 2, md: 3 } }}>
        <Stack spacing={2.5}>
          <Box>
            <Typography variant="h5" sx={{ fontWeight: 700 }}>
              California Tax Rate Lookup
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              CDTFA city/county tax rates table.
            </Typography>
          </Box>

          <TextField
            label="Filter table"
            placeholder="Type location, county, type, or notes"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            fullWidth
          />

          {error ? <Alert severity="error">{error}</Alert> : null}

          {loading ? <CircularProgress size={24} /> : null}

          {!loading ? (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Location</TableCell>
                    <TableCell>County</TableCell>
                    <TableCell>Type</TableCell>
                    <TableCell align="right">Rate %</TableCell>
                    <TableCell align="right">Rate Decimal</TableCell>
                    <TableCell>Notes</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredRows.map((row) => (
                    <TableRow key={`${row.location}-${row.type}`} hover>
                      <TableCell>{row.location}</TableCell>
                      <TableCell>{row.county || '-'}</TableCell>
                      <TableCell>{row.type || '-'}</TableCell>
                      <TableCell align="right">{row.rate_percent.toFixed(3)}%</TableCell>
                      <TableCell align="right">{row.rate.toFixed(6)}</TableCell>
                      <TableCell>{row.notes || '-'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ) : null}

          {!loading && filteredRows.length === 0 ? (
            <Alert severity="info">No matching tax rows found.</Alert>
          ) : null}

          <Typography variant="caption" color="text.secondary">
            Showing {filteredRows.length} of {rows.length} rows.
          </Typography>
        </Stack>
      </Paper>
    </Box>
  );
};

export default TaxRatesPage;
