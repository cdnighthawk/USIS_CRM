import React, { useState, useEffect } from 'react';
import {
  Box,
  Card,
  CardContent,
  Typography,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  TextField,
  InputAdornment,
  Chip,
  Button,
  Divider,
  Grid,
} from '@mui/material';
import {
  Search as SearchIcon,
  Download as DownloadIcon,
} from '@mui/icons-material';
import api from '../services/api';

interface JobCostCode {
  id: number;
  code: string;
  title: string;
  level: number;
  created_at: string;
}

const JobCostCodes: React.FC = () => {
  const [codes, setCodes] = useState<JobCostCode[]>([]);
  const [filteredCodes, setFilteredCodes] = useState<JobCostCode[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLevel, setSelectedLevel] = useState<number | null>(null);

  useEffect(() => {
    const fetchJobCostCodes = async () => {
      try {
        setLoading(true);
        console.log('Fetching job cost codes from /job-cost-codes');
        const response = await api.get('/job-cost-codes?limit=500');
        console.log('Response received:', response.data);
        const data = Array.isArray(response.data) ? response.data : response.data.data || [];
        console.log('Setting codes with', data.length, 'items');
        setCodes(data);
        setFilteredCodes(data);
      } catch (error: any) {
        console.error('Error fetching job cost codes:', error);
        console.error('Error details:', error.response?.data || error.message);
      } finally {
        setLoading(false);
      }
    };

    fetchJobCostCodes();
  }, []);

  useEffect(() => {
    let filtered = codes;

    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (code) =>
          code.code.toLowerCase().includes(lowerSearch) ||
          code.title.toLowerCase().includes(lowerSearch)
      );
    }

    if (selectedLevel) {
      filtered = filtered.filter((code) => code.level === selectedLevel);
    }

    setFilteredCodes(filtered);
  }, [searchTerm, selectedLevel, codes]);

  const getLevelColor = (level: number) => {
    if (level === 1) return '#E8D5B7';
    if (level === 2) return '#F0E6D2';
    return '#F8F2E8';
  };

  const getLevelLabel = (level: number) => {
    if (level === 1) return 'Division';
    if (level === 2) return 'Subdivision';
    return 'Line Item';
  };

  const stats = [
    { label: 'Total Codes', value: codes.length },
    { label: 'Level 1', value: codes.filter((c) => c.level === 1).length },
    { label: 'Level 2', value: codes.filter((c) => c.level === 2).length },
    { label: 'Level 3', value: codes.filter((c) => c.level === 3).length },
  ];

  const handleExport = () => {
    const csv = [
      ['Code', 'Title', 'Level'],
      ...filteredCodes.map((code) => [code.code, code.title, code.level]),
    ]
      .map((row) => row.join(','))
      .join('\n');

    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(csv));
    element.setAttribute('download', 'job-cost-codes.csv');
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  return (
    <Box sx={{ p: 3, bgcolor: '#fafafa', minHeight: '100vh' }}>
      <Typography variant="h4" sx={{ mb: 3, color: 'text.primary', fontWeight: 600 }}>
        Job Cost Codes
      </Typography>

      {/* Stats Cards */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {stats.map((stat) => (
          <Grid item xs={12} sm={6} md={3} key={stat.label}>
            <Card>
              <CardContent sx={{ textAlign: 'center' }}>
                <Typography color="textSecondary" gutterBottom>
                  {stat.label}
                </Typography>
                <Typography variant="h5" sx={{ color: 'primary.main', fontWeight: 600 }}>
                  {stat.value}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      {/* Filters and Search */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Box sx={{ display: 'flex', gap: 2, mb: 2, flexWrap: 'wrap' }}>
            <TextField
              placeholder="Search by code or title..."
              variant="outlined"
              size="small"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon sx={{ color: 'primary.main' }} />
                  </InputAdornment>
                ),
              }}
              sx={{ flex: 1, minWidth: 250 }}
            />
            <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
              {[1, 2, 3].map((level) => (
                <Chip
                  key={level}
                  label={`Level ${level}`}
                  onClick={() => setSelectedLevel(selectedLevel === level ? null : level)}
                  variant={selectedLevel === level ? 'filled' : 'outlined'}
                  sx={{
                    backgroundColor:
                      selectedLevel === level ? getLevelColor(level) : 'transparent',
                    color: selectedLevel === level ? 'primary.main' : '#666',
                    bordercolor: 'primary.main',
                  }}
                />
              ))}
            </Box>
            <Button
              variant="contained"
              startIcon={<DownloadIcon />}
              onClick={handleExport}
              sx={{
                backgroundColor: 'primary.main',
                color: 'white',
                '&:hover': {
                  backgroundColor: '#8B6914',
                },
              }}
            >
              Export CSV
            </Button>
          </Box>
          <Divider />
          <Typography variant="caption" sx={{ mt: 2, display: 'block', color: '#666' }}>
            Showing {filteredCodes.length} of {codes.length} codes
          </Typography>
        </CardContent>
      </Card>

      {/* Job Cost Codes Table */}
      <TableContainer component={Paper} sx={{ maxHeight: 700 }}>
        {loading ? (
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
            <CircularProgress />
          </Box>
        ) : filteredCodes.length > 0 ? (
          <Table stickyHeader size="small">
            <TableHead>
              <TableRow sx={{ backgroundColor: 'primary.main' }}>
                <TableCell sx={{ color: 'white', fontWeight: 600, width: '15%' }}>
                  Code
                </TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 600, width: '60%' }}>
                  Title
                </TableCell>
                <TableCell sx={{ color: 'white', fontWeight: 600, width: '25%' }} align="center">
                  Level
                </TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filteredCodes.map((code) => (
                <TableRow key={code.id} sx={{ '&:hover': { backgroundColor: '#F8F9FA' } }}>
                  <TableCell sx={{ fontWeight: 600, color: 'text.primary' }}>
                    {code.code}
                  </TableCell>
                  <TableCell sx={{ color: '#333' }}>{code.title}</TableCell>
                  <TableCell align="center">
                    <Chip
                      label={getLevelLabel(code.level)}
                      size="small"
                      sx={{
                        backgroundColor: getLevelColor(code.level),
                        color: 'text.primary',
                        fontWeight: 500,
                      }}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <Box sx={{ p: 3, textAlign: 'center' }}>
            <Typography color="textSecondary">No job cost codes found</Typography>
          </Box>
        )}
      </TableContainer>
    </Box>
  );
};

export default JobCostCodes;

