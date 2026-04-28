import React, { useState, useEffect } from 'react';
import {
  Box,
  Typography,
  Tabs,
  Tab,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  MenuItem,
  FormControl,
  InputLabel,
  Select,
  Chip,
  Alert,
  CircularProgress,
  IconButton,
  Tooltip,
  Grid,
  Card,
  CardContent,
} from '@mui/material';
import {
  Add as AddIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Person as PersonIcon,
  Work as WorkIcon,
  Phone as PhoneIcon,
  Email as EmailIcon,
  LocationOn as LocationIcon,
  CalendarToday as CalendarIcon,
} from '@mui/icons-material';
import axios from 'axios';

// USISConstruction management Theme Colors
const USIS_COLORS = {
  gold: '#B8860B',
  black: '#1C1C1C',
};

interface Employee {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  hire_date: string;
  termination_date: string | null;
  department: string;
  employee_status: string;
  phone_number: string;
  address: string;
  emergency_contact: string;
  position_id: number;
  position_title: string;
  position_description: string;
  created_at: string;
  updated_at: string;
}

interface Position {
  id: number;
  title: string;
  description: string;
  access_permissions: {
    [module: string]: string[];
  };
  created_at: string;
  updated_at: string;
}

interface EmployeeFormData {
  username: string;
  email: string;
  password?: string;
  first_name: string;
  last_name: string;
  role: string;
  hire_date: string;
  department: string;
  employee_status: string;
  phone_number: string;
  address: string;
  emergency_contact: string;
  position_id: number | null;
}

interface PositionFormData {
  title: string;
  description: string;
  access_permissions: {
    [module: string]: string[];
  };
}

const HR: React.FC = () => {
  const [currentTab, setCurrentTab] = useState(0);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  
  // Employee dialog state
  const [employeeDialogOpen, setEmployeeDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [employeeFormData, setEmployeeFormData] = useState<EmployeeFormData>({
    username: '',
    email: '',
    password: '',
    first_name: '',
    last_name: '',
    role: 'manager',
    hire_date: new Date().toISOString().split('T')[0],
    department: '',
    employee_status: 'Active',
    phone_number: '',
    address: '',
    emergency_contact: '',
    position_id: null,
  });

  // Position dialog state
  const [positionDialogOpen, setPositionDialogOpen] = useState(false);
  const [editingPosition, setEditingPosition] = useState<Position | null>(null);
  const [positionFormData, setPositionFormData] = useState<PositionFormData>({
    title: '',
    description: '',
    access_permissions: {},
  });

  const token = localStorage.getItem('token');

  // Configure axios with base URL and authorization
  useEffect(() => {
    if (token) {
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    }
  }, [token]);

  const fetchEmployees = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await axios.get('/api/hr/employees');
      if (response.data.success) {
        setEmployees(response.data.data);
      } else {
        setError(response.data.error || 'Failed to fetch employees');
      }
    } catch (err: any) {
      console.error('Error fetching employees:', err);
      setError(err.response?.data?.error || 'Failed to fetch employees');
    } finally {
      setLoading(false);
    }
  };

  const fetchPositions = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await axios.get('/api/hr/positions');
      if (response.data.success) {
        setPositions(response.data.data);
      } else {
        setError(response.data.error || 'Failed to fetch positions');
      }
    } catch (err: any) {
      console.error('Error fetching positions:', err);
      setError(err.response?.data?.error || 'Failed to fetch positions');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      fetchEmployees();
      fetchPositions();
    }
  }, [token]);

  const handleTabChange = (_event: React.SyntheticEvent, newValue: number) => {
    setCurrentTab(newValue);
  };

  const handleCreateEmployee = () => {
    setEditingEmployee(null);
    setEmployeeFormData({
      username: '',
      email: '',
      password: '',
      first_name: '',
      last_name: '',
      role: 'manager',
      hire_date: new Date().toISOString().split('T')[0],
      department: '',
      employee_status: 'Active',
      phone_number: '',
      address: '',
      emergency_contact: '',
      position_id: null,
    });
    setEmployeeDialogOpen(true);
  };

  const handleEditEmployee = (employee: Employee) => {
    setEditingEmployee(employee);
    setEmployeeFormData({
      username: employee.username,
      email: employee.email,
      first_name: employee.first_name,
      last_name: employee.last_name,
      role: employee.role,
      hire_date: employee.hire_date ? employee.hire_date.split('T')[0] : '',
      department: employee.department,
      employee_status: employee.employee_status,
      phone_number: employee.phone_number,
      address: employee.address,
      emergency_contact: employee.emergency_contact,
      position_id: employee.position_id,
    });
    setEmployeeDialogOpen(true);
  };

  const handleSaveEmployee = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const url = editingEmployee 
        ? `/api/hr/employees/${editingEmployee.id}`
        : '/api/hr/employees';
      
      const method = editingEmployee ? 'put' : 'post';
      
      const response = await axios[method](url, employeeFormData);

      if (response.data.success) {
        setSuccess(editingEmployee ? 'Employee updated successfully' : 'Employee created successfully');
        setEmployeeDialogOpen(false);
        fetchEmployees();
      } else {
        setError(response.data.error || 'Failed to save employee');
      }
    } catch (err: any) {
      console.error('Error saving employee:', err);
      setError(err.response?.data?.error || 'Failed to save employee');
    } finally {
      setLoading(false);
    }
  };

  const handleCreatePosition = () => {
    setEditingPosition(null);
    setPositionFormData({
      title: '',
      description: '',
      access_permissions: {},
    });
    setPositionDialogOpen(true);
  };

  const handleEditPosition = (position: Position) => {
    setEditingPosition(position);
    setPositionFormData({
      title: position.title,
      description: position.description,
      access_permissions: position.access_permissions,
    });
    setPositionDialogOpen(true);
  };

  const handleSavePosition = async () => {
    try {
      setLoading(true);
      setError(null);
      
      const url = editingPosition 
        ? `/api/hr/positions/${editingPosition.id}`
        : '/api/hr/positions';
      
      const method = editingPosition ? 'put' : 'post';
      
      const response = await axios[method](url, positionFormData);

      if (response.data.success) {
        setSuccess(editingPosition ? 'Position updated successfully' : 'Position created successfully');
        setPositionDialogOpen(false);
        fetchPositions();
      } else {
        setError(response.data.error || 'Failed to save position');
      }
    } catch (err: any) {
      console.error('Error saving position:', err);
      setError(err.response?.data?.error || 'Failed to save position');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteEmployee = async (employee: Employee) => {
    if (window.confirm(`Are you sure you want to delete employee ${employee.first_name} ${employee.last_name}? This action cannot be undone.`)) {
      try {
        setLoading(true);
        setError(null);
        
        const response = await axios.delete(`/api/hr/employees/${employee.id}`);

        if (response.data.success) {
          setSuccess(response.data.message || 'Employee deleted successfully');
          fetchEmployees();
        } else {
          setError(response.data.error || 'Failed to delete employee');
        }
      } catch (err: any) {
        console.error('Error deleting employee:', err);
        setError(err.response?.data?.error || 'Failed to delete employee');
      } finally {
        setLoading(false);
      }
    }
  };

  const handleDeletePosition = async (position: Position) => {
    if (window.confirm(`Are you sure you want to delete position "${position.title}"? This action cannot be undone.`)) {
      try {
        setLoading(true);
        setError(null);
        
        const response = await axios.delete(`/api/hr/positions/${position.id}`);

        if (response.data.success) {
          setSuccess(response.data.message || 'Position deleted successfully');
          fetchPositions();
        } else {
          setError(response.data.error || 'Failed to delete position');
        }
      } catch (err: any) {
        console.error('Error deleting position:', err);
        setError(err.response?.data?.error || 'Failed to delete position');
      } finally {
        setLoading(false);
      }
    }
  };

  const formatPermissions = (permissions: { [module: string]: string[] }) => {
    if (!permissions || typeof permissions !== 'object') return 'None';
    return Object.entries(permissions)
      .map(([module, actions]) => `${module}: ${actions.join(', ')}`)
      .join('; ');
  };

  const handlePermissionChange = (module: string, actions: string[]) => {
    setPositionFormData(prev => ({
      ...prev,
      access_permissions: {
        ...prev.access_permissions,
        [module]: actions,
      },
    }));
  };

  const availableModules = ['projects', 'hr', 'bidding', 'reports', 'materials'];
  const availableActions = ['view', 'edit', 'create', 'delete'];

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'Active': return 'success';
      case 'On Leave': return 'warning';
      case 'Terminated': return 'error';
      default: return 'default';
    }
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, color: USIS_COLORS.black, fontWeight: 'bold' }}>
        Human Resources Management
      </Typography>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {success && (
        <Alert severity="success" sx={{ mb: 2 }} onClose={() => setSuccess(null)}>
          {success}
        </Alert>
      )}

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <PersonIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {employees.length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Total Employees
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <WorkIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {positions.length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Positions
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <CalendarIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {employees.filter(emp => emp.employee_status === 'Active').length}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Active Employees
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} sm={6} md={3}>
          <Card sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <LocationIcon sx={{ color: USIS_COLORS.gold, mr: 1 }} />
                <Box>
                  <Typography variant="h6" sx={{ color: USIS_COLORS.black }}>
                    {new Set(employees.map(emp => emp.department).filter(Boolean)).size}
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Departments
                  </Typography>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Paper sx={{ borderTop: `3px solid ${USIS_COLORS.gold}` }}>
        <Tabs 
          value={currentTab} 
          onChange={handleTabChange}
          sx={{
            borderBottom: 1,
            borderColor: 'divider',
            '& .MuiTab-root': {
              color: USIS_COLORS.black,
            },
            '& .Mui-selected': {
              color: `${USIS_COLORS.gold} !important`,
            },
            '& .MuiTabs-indicator': {
              backgroundColor: USIS_COLORS.gold,
            },
          }}
        >
          <Tab 
            icon={<PersonIcon />} 
            label="Employees" 
            iconPosition="start"
          />
          <Tab 
            icon={<WorkIcon />} 
            label="Positions" 
            iconPosition="start"
          />
        </Tabs>

        {/* Employees Tab */}
        {currentTab === 0 && (
          <Box sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
              <Typography variant="h6">Employee Management</Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={handleCreateEmployee}
                sx={{
                  backgroundColor: USIS_COLORS.gold,
                  color: USIS_COLORS.black,
                  '&:hover': {
                    backgroundColor: USIS_COLORS.black,
                    color: USIS_COLORS.gold,
                  },
                }}
              >
                Add Employee
              </Button>
            </Box>

            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
                <CircularProgress sx={{ color: USIS_COLORS.gold }} />
              </Box>
            ) : (
              <TableContainer component={Paper}>
                <Table>
                  <TableHead sx={{ backgroundColor: USIS_COLORS.black }}>
                    <TableRow>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Name</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Email</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Position</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Department</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Status</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Hire Date</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Contact</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {employees.map((employee) => (
                      <TableRow key={employee.id} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            <PersonIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                            {employee.first_name} {employee.last_name}
                          </Box>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            <EmailIcon sx={{ mr: 1, color: 'gray', fontSize: 16 }} />
                            {employee.email}
                          </Box>
                        </TableCell>
                        <TableCell>{employee.position_title || 'Not Assigned'}</TableCell>
                        <TableCell>{employee.department || 'N/A'}</TableCell>
                        <TableCell>
                          <Chip
                            label={employee.employee_status}
                            color={getStatusColor(employee.employee_status) as any}
                            size="small"
                          />
                        </TableCell>
                        <TableCell>
                          {employee.hire_date ? new Date(employee.hire_date).toLocaleDateString() : 'N/A'}
                        </TableCell>
                        <TableCell>
                          {employee.phone_number && (
                            <Box sx={{ display: 'flex', alignItems: 'center' }}>
                              <PhoneIcon sx={{ mr: 1, color: 'gray', fontSize: 16 }} />
                              {employee.phone_number}
                            </Box>
                          )}
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', gap: 1 }}>
                            <Tooltip title="Edit Employee">
                              <IconButton
                                onClick={() => handleEditEmployee(employee)}
                                sx={{ color: USIS_COLORS.gold }}
                              >
                                <EditIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Delete Employee">
                              <IconButton
                                onClick={() => handleDeleteEmployee(employee)}
                                sx={{ color: '#f44336' }}
                              >
                                <DeleteIcon />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}

            {employees.length === 0 && !loading && (
              <Box sx={{ textAlign: 'center', py: 5 }}>
                <PersonIcon sx={{ fontSize: 64, color: 'gray', mb: 2 }} />
                <Typography variant="h6" color="textSecondary">
                  No employees found
                </Typography>
                <Typography variant="body2" color="textSecondary">
                  Click "Add Employee" to get started
                </Typography>
              </Box>
            )}
          </Box>
        )}

        {/* Positions Tab */}
        {currentTab === 1 && (
          <Box sx={{ p: 3 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between', mb: 3 }}>
              <Typography variant="h6">Position Management</Typography>
              <Button
                variant="contained"
                startIcon={<AddIcon />}
                onClick={handleCreatePosition}
                sx={{
                  backgroundColor: USIS_COLORS.gold,
                  color: USIS_COLORS.black,
                  '&:hover': {
                    backgroundColor: USIS_COLORS.black,
                    color: USIS_COLORS.gold,
                  },
                }}
              >
                Add Position
              </Button>
            </Box>

            {loading ? (
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 3 }}>
                <CircularProgress sx={{ color: USIS_COLORS.gold }} />
              </Box>
            ) : (
              <TableContainer component={Paper}>
                <Table>
                  <TableHead sx={{ backgroundColor: USIS_COLORS.black }}>
                    <TableRow>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Title</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Description</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Permissions</TableCell>
                      <TableCell sx={{ color: USIS_COLORS.gold, fontWeight: 'bold' }}>Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {positions.map((position) => (
                      <TableRow key={position.id} hover>
                        <TableCell>
                          <Box sx={{ display: 'flex', alignItems: 'center' }}>
                            <WorkIcon sx={{ mr: 1, color: USIS_COLORS.gold }} />
                            {position.title}
                          </Box>
                        </TableCell>
                        <TableCell sx={{ maxWidth: 200 }}>
                          <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                            {position.description}
                          </Typography>
                        </TableCell>
                        <TableCell sx={{ maxWidth: 300 }}>
                          <Typography variant="body2" sx={{ wordBreak: 'break-word' }}>
                            {formatPermissions(position.access_permissions)}
                          </Typography>
                        </TableCell>
                        <TableCell>
                          <Box sx={{ display: 'flex', gap: 1 }}>
                            <Tooltip title="Edit Position">
                              <IconButton
                                onClick={() => handleEditPosition(position)}
                                sx={{ color: USIS_COLORS.gold }}
                              >
                                <EditIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Delete Position">
                              <IconButton
                                onClick={() => handleDeletePosition(position)}
                                sx={{ color: '#f44336' }}
                              >
                                <DeleteIcon />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </Box>
        )}
      </Paper>

      {/* Employee Dialog */}
      <Dialog 
        open={employeeDialogOpen} 
        onClose={() => setEmployeeDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ backgroundColor: USIS_COLORS.black, color: USIS_COLORS.gold }}>
          {editingEmployee ? 'Edit Employee' : 'Add New Employee'}
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2, mt: 1 }}>
            <TextField
              label="Username"
              value={employeeFormData.username}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, username: e.target.value }))}
              required
            />
            <TextField
              label="Email"
              type="email"
              value={employeeFormData.email}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, email: e.target.value }))}
              required
            />
            {!editingEmployee && (
              <TextField
                label="Password"
                type="password"
                value={employeeFormData.password}
                onChange={(e) => setEmployeeFormData(prev => ({ ...prev, password: e.target.value }))}
                required
                sx={{ gridColumn: '1 / -1' }}
              />
            )}
            <TextField
              label="First Name"
              value={employeeFormData.first_name}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, first_name: e.target.value }))}
            />
            <TextField
              label="Last Name"
              value={employeeFormData.last_name}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, last_name: e.target.value }))}
            />
            <TextField
              label="Role"
              select
              value={employeeFormData.role}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, role: e.target.value }))}
            >
              <MenuItem value="admin">Admin</MenuItem>
              <MenuItem value="manager">Manager</MenuItem>
            </TextField>
            <TextField
              label="Department"
              value={employeeFormData.department}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, department: e.target.value }))}
            />
            <TextField
              label="Employee Status"
              select
              value={employeeFormData.employee_status}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, employee_status: e.target.value }))}
            >
              <MenuItem value="Active">Active</MenuItem>
              <MenuItem value="On Leave">On Leave</MenuItem>
              <MenuItem value="Terminated">Terminated</MenuItem>
            </TextField>
            <TextField
              label="Hire Date"
              type="date"
              value={employeeFormData.hire_date}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, hire_date: e.target.value }))}
              InputLabelProps={{ shrink: true }}
            />
            <FormControl fullWidth>
              <InputLabel>Position</InputLabel>
              <Select
                value={employeeFormData.position_id || ''}
                onChange={(e) => setEmployeeFormData(prev => ({ ...prev, position_id: e.target.value as number }))}
              >
                <MenuItem value="">None</MenuItem>
                {positions.map((position) => (
                  <MenuItem key={position.id} value={position.id}>
                    {position.title}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Phone Number"
              value={employeeFormData.phone_number}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, phone_number: e.target.value }))}
            />
            <TextField
              label="Address"
              multiline
              rows={2}
              value={employeeFormData.address}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, address: e.target.value }))}
              sx={{ gridColumn: '1 / -1' }}
            />
            <TextField
              label="Emergency Contact"
              value={employeeFormData.emergency_contact}
              onChange={(e) => setEmployeeFormData(prev => ({ ...prev, emergency_contact: e.target.value }))}
              sx={{ gridColumn: '1 / -1' }}
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setEmployeeDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={handleSaveEmployee}
            variant="contained"
            disabled={loading}
            sx={{
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': {
                backgroundColor: USIS_COLORS.black,
                color: USIS_COLORS.gold,
              },
            }}
          >
            {loading ? <CircularProgress size={20} /> : (editingEmployee ? 'Update' : 'Create')}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Position Dialog */}
      <Dialog 
        open={positionDialogOpen} 
        onClose={() => setPositionDialogOpen(false)}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{ backgroundColor: USIS_COLORS.black, color: USIS_COLORS.gold }}>
          {editingPosition ? 'Edit Position' : 'Add New Position'}
        </DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 1 }}>
            <TextField
              label="Title"
              value={positionFormData.title}
              onChange={(e) => setPositionFormData(prev => ({ ...prev, title: e.target.value }))}
              required
            />
            <TextField
              label="Description"
              multiline
              rows={3}
              value={positionFormData.description}
              onChange={(e) => setPositionFormData(prev => ({ ...prev, description: e.target.value }))}
            />
            
            <Typography variant="h6" sx={{ mt: 2, mb: 1 }}>Access Permissions</Typography>
            {availableModules.map((module) => (
              <FormControl key={module} fullWidth>
                <InputLabel>{module.charAt(0).toUpperCase() + module.slice(1)}</InputLabel>
                <Select
                  multiple
                  value={positionFormData.access_permissions[module] || []}
                  onChange={(e) => handlePermissionChange(module, e.target.value as string[])}
                  renderValue={(selected) => (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                      {(selected as string[]).map((value) => (
                        <Chip key={value} label={value} size="small" />
                      ))}
                    </Box>
                  )}
                >
                  {availableActions.map((action) => (
                    <MenuItem key={action} value={action}>
                      {action}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ))}
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={() => setPositionDialogOpen(false)}>Cancel</Button>
          <Button 
            onClick={handleSavePosition}
            variant="contained"
            disabled={loading}
            sx={{
              backgroundColor: USIS_COLORS.gold,
              color: USIS_COLORS.black,
              '&:hover': {
                backgroundColor: USIS_COLORS.black,
                color: USIS_COLORS.gold,
              },
            }}
          >
            {loading ? <CircularProgress size={20} /> : (editingPosition ? 'Update' : 'Create')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default HR;
