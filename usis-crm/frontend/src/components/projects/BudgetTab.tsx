import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Grid,
  IconButton,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import RestartAltIcon from '@mui/icons-material/RestartAlt';
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import apiService from '../../services/api';
import { budgetsApi } from '../../services/api';

interface BudgetTabProps {
  projectId: number;
}

interface CostCodeRow {
  cost_code: string;
  budgeted: number;
  committed: number;
  actual: number;
  variance: number;
  variance_percent: number;
}

interface BudgetSummary {
  originalBudget: number;
  coAdjustments: number;
  committedAmount: number;
  actualCosts: number;
  forecastAtCompletion: number;
  contingency: number;
  projectedVariancePercent: number;
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value || 0);

const formatPercent = (value: number) => `${(value || 0).toFixed(2)}%`;

const toNumber = (value: any): number => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

const BudgetTab: React.FC<BudgetTabProps> = ({ projectId }) => {
  const [summary, setSummary] = useState<BudgetSummary | null>(null);
  const [costCodes, setCostCodes] = useState<CostCodeRow[]>([]);
  const [hasBudget, setHasBudget] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [initializing, setInitializing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const normalizeSummary = (payload: any): BudgetSummary => {
    const raw = payload?.data ?? payload ?? {};

    const originalBudget = toNumber(raw.original_budget ?? raw.originalBudget ?? raw.budgeted_total ?? raw.total_budget);
    const coAdjustments = toNumber(raw.co_adjustments ?? raw.coAdjustments ?? raw.change_order_adjustments);
    const committedAmount = toNumber(raw.committed_amount ?? raw.committedAmount ?? raw.total_committed);
    const actualCosts = toNumber(raw.actual_costs ?? raw.actualCosts ?? raw.total_actual);
    const contingency = toNumber(raw.contingency ?? raw.contingency_amount ?? raw.contingencyAmount);

    const forecastAtCompletion =
      toNumber(raw.forecast_at_completion ?? raw.forecastAtCompletion) || committedAmount + actualCosts;

    const projectedVariancePercent =
      toNumber(raw.projected_variance_percent ?? raw.projectedVariancePercent) ||
      (forecastAtCompletion > 0
        ? ((originalBudget + coAdjustments - forecastAtCompletion) / forecastAtCompletion) * 100
        : 0);

    return {
      originalBudget,
      coAdjustments,
      committedAmount,
      actualCosts,
      forecastAtCompletion,
      contingency,
      projectedVariancePercent,
    };
  };

  const normalizeCostCodes = (payload: any): CostCodeRow[] => {
    const source = payload?.data ?? payload ?? [];
    const rows = Array.isArray(source) ? source : [];

    return rows.map((row: any) => {
      const budgeted = toNumber(row.budgeted ?? row.budgeted_amount ?? row.budget);
      const committed = toNumber(row.committed ?? row.committed_amount);
      const actual = toNumber(row.actual ?? row.actual_cost ?? row.actual_costs);
      const variance =
        toNumber(row.variance) ||
        (budgeted - committed - actual);
      const variancePercent =
        toNumber(row.variance_percent ?? row.variancePercent) ||
        (budgeted !== 0 ? (variance / budgeted) * 100 : 0);

      return {
        cost_code: row.cost_code ?? row.costCode ?? row.code ?? 'N/A',
        budgeted,
        committed,
        actual,
        variance,
        variance_percent: variancePercent,
      };
    });
  };

  const buildSummaryFromCostCodes = (rows: CostCodeRow[]): BudgetSummary => {
    const originalBudget = rows.reduce((sum, row) => sum + toNumber(row.budgeted), 0);
    const committedAmount = rows.reduce((sum, row) => sum + toNumber(row.committed), 0);
    const actualCosts = rows.reduce((sum, row) => sum + toNumber(row.actual), 0);
    const coAdjustments = 0;
    const contingency = 0;
    const forecastAtCompletion = committedAmount + actualCosts;
    const projectedVariancePercent =
      forecastAtCompletion > 0
        ? ((originalBudget + coAdjustments - forecastAtCompletion) / forecastAtCompletion) * 100
        : 0;

    return {
      originalBudget,
      coAdjustments,
      committedAmount,
      actualCosts,
      forecastAtCompletion,
      contingency,
      projectedVariancePercent,
    };
  };

  const loadFromJobCostCodesFallback = async (): Promise<boolean> => {
    try {
      const selectedResp = await apiService.get(`/job-cost-codes/project/${projectId}/selected`);
      const selectedRows = Array.isArray(selectedResp?.data) ? selectedResp.data : [];

      let sourceRows = selectedRows;
      if (sourceRows.length === 0) {
        const applicableResp = await apiService.get(`/job-cost-codes/applicable/${projectId}`);
        sourceRows = Array.isArray(applicableResp?.data) ? applicableResp.data : [];
      }

      const mappedRows: CostCodeRow[] = sourceRows.map((row: any) => {
        const budgeted = toNumber(row?.budgeted ?? row?.budgeted_amount ?? row?.estimated_value ?? row?.amount);
        const committed = toNumber(row?.committed ?? row?.committed_amount);
        const actual = toNumber(row?.actual ?? row?.actual_cost ?? row?.actual_costs);
        const variance = budgeted - committed - actual;
        const variancePercent = budgeted !== 0 ? (variance / budgeted) * 100 : 0;

        return {
          cost_code: row?.cost_code ?? row?.code ?? row?.job_cost_code ?? 'N/A',
          budgeted,
          committed,
          actual,
          variance,
          variance_percent: variancePercent,
        };
      });

      if (mappedRows.length > 0) {
        setCostCodes(mappedRows);
        setSummary(buildSummaryFromCostCodes(mappedRows));
        setHasBudget(true);
        return true;
      }
    } catch {
      // ignore and continue with normal error handling
    }

    return false;
  };

  const extractErrorMessage = (err: any): string => {
    return (
      err?.response?.data?.message ||
      err?.response?.data?.error ||
      err?.message ||
      'Failed to load budget data'
    );
  };

  const loadBudget = useCallback(
    async (isRefresh = false) => {
      if (!projectId) return;

      try {
        if (isRefresh) {
          setRefreshing(true);
        } else {
          setLoading(true);
        }

        setError(null);

        const loadedFromFallback = await loadFromJobCostCodesFallback();

        try {
          const [summaryResp, costCodeResp] = await Promise.all([
            budgetsApi.getBudgetByProject(projectId),
            budgetsApi.getBudgetByCostCodes(projectId),
          ]);

          setSummary(normalizeSummary(summaryResp));
          setCostCodes(normalizeCostCodes(costCodeResp));
          setHasBudget(true);
        } catch (budgetErr: any) {
          if (!loadedFromFallback) {
            throw budgetErr;
          }
        }
      } catch (err: any) {
        const status = err?.response?.status;
        const message = extractErrorMessage(err);

        if (status === 404) {
          setHasBudget(false);
          setSummary(null);
          setCostCodes([]);
          setError(null);
        } else {
          setError(message);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [projectId]
  );

  useEffect(() => {
    loadBudget(false);
  }, [loadBudget]);

  const handleInitialize = async () => {
    try {
      setInitializing(true);
      setError(null);
      await budgetsApi.initializeBudget(projectId, {});
      await loadBudget(true);
    } catch (err: any) {
      setError(extractErrorMessage(err));
    } finally {
      setInitializing(false);
    }
  };

  const projectedVarianceChip = useMemo(() => {
    const value = summary?.projectedVariancePercent ?? 0;
    const positive = value >= 0;
    return (
      <Chip
        label={formatPercent(value)}
        color={positive ? 'success' : 'error'}
        variant="outlined"
        size="small"
      />
    );
  }, [summary]);

  if (loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 240 }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ p: 3 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
        <Typography variant="h6" sx={{ color: 'text.primary', fontWeight: 600 }}>
          Budget & Financial Dashboard
        </Typography>
        <Box sx={{ display: 'flex', gap: 1 }}>
          <Tooltip title="Refresh budget data">
            <span>
              <IconButton onClick={() => loadBudget(true)} disabled={refreshing || initializing} color="primary">
                <RefreshIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Button
            variant="outlined"
            startIcon={<RestartAltIcon />}
            onClick={() => loadBudget(true)}
            disabled={refreshing || initializing}
            sx={{ bordercolor: 'primary.main', color: 'primary.main' }}
          >
            Recalculate Budget
          </Button>
        </Box>
      </Box>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {!hasBudget && (
        <Card sx={{ mb: 3 }}>
          <CardContent>
            <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1 }}>
              No budget initialized for this project
            </Typography>
            <Button
              variant="contained"
              startIcon={<AddCircleOutlineIcon />}
              onClick={handleInitialize}
              disabled={initializing}
              sx={{ backgroundColor: 'primary.main', '&:hover': { backgroundColor: 'primary.dark' } }}
            >
              {initializing ? 'Initializing...' : 'Initialize Budget'}
            </Button>
          </CardContent>
        </Card>
      )}

      {hasBudget && summary && (
        <>
          <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1.5 }}>
            Overall Project Financial Summary
          </Typography>
          <Grid container spacing={1.5} sx={{ mb: 3 }}>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Original Budget</Typography>
                <Typography variant="h6">{formatCurrency(summary.originalBudget)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">CO Adjustments</Typography>
                <Typography variant="h6">{formatCurrency(summary.coAdjustments)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Committed Amount</Typography>
                <Typography variant="h6">{formatCurrency(summary.committedAmount)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Actual Costs</Typography>
                <Typography variant="h6">{formatCurrency(summary.actualCosts)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Forecast at Completion</Typography>
                <Typography variant="h6">{formatCurrency(summary.forecastAtCompletion)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Contingency</Typography>
                <Typography variant="h6">{formatCurrency(summary.contingency)}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, sm: 6, md: 3 }}>
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Typography variant="caption" color="text.secondary">Projected Variance %</Typography>
                <Box sx={{ mt: 1 }}>{projectedVarianceChip}</Box>
              </Paper>
            </Grid>
          </Grid>

          <Typography variant="subtitle1" sx={{ fontWeight: 600, mb: 1.5 }}>
            Cost Code Breakdown
          </Typography>

          <TableContainer component={Paper}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ backgroundColor: '#F8F9FA' }}>
                  <TableCell><strong>Cost Code</strong></TableCell>
                  <TableCell align="right"><strong>Budgeted</strong></TableCell>
                  <TableCell align="right"><strong>Committed</strong></TableCell>
                  <TableCell align="right"><strong>Actual</strong></TableCell>
                  <TableCell align="right"><strong>Variance</strong></TableCell>
                  <TableCell align="right"><strong>Variance %</strong></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {costCodes.map((row) => (
                  <TableRow key={row.cost_code} hover>
                    <TableCell>{row.cost_code}</TableCell>
                    <TableCell align="right">{formatCurrency(row.budgeted)}</TableCell>
                    <TableCell align="right">{formatCurrency(row.committed)}</TableCell>
                    <TableCell align="right">{formatCurrency(row.actual)}</TableCell>
                    <TableCell align="right" sx={{ color: row.variance >= 0 ? 'success.main' : 'error.main', fontWeight: 600 }}>
                      {formatCurrency(row.variance)}
                    </TableCell>
                    <TableCell align="right" sx={{ color: row.variance_percent >= 0 ? 'success.main' : 'error.main', fontWeight: 600 }}>
                      {formatPercent(row.variance_percent)}
                    </TableCell>
                  </TableRow>
                ))}
                {costCodes.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <Typography variant="body2" color="text.secondary">
                        No cost code budget rows found.
                      </Typography>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </>
      )}
    </Box>
  );
};

export default BudgetTab;

