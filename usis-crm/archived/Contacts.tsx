import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  Paper,
  Tabs,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Button,
  Typography,
  Chip,
  IconButton,
  Tooltip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  Snackbar,
  Card,
  CardContent,
  Grid,
  TablePagination,
  OutlinedInput,
  ListItemText,
  Checkbox,
  Divider,
  FormLabel,
  RadioGroup,
  FormControlLabel,
  Radio
} from '@mui/material';
import {
  Edit as EditIcon,
  Delete as DeleteIcon,
  Add as AddIcon,
  Business as ClientIcon,
  LocalShipping as VendorIcon,
  Person as ContactIcon,
  Email as EmailIcon,
  Phone as PhoneIcon,
  LocationOn as LocationIcon,
  Inventory as ProductIcon,
  Public as GlobalIcon
} from '@mui/icons-material';
import { useCrmStore } from '../store/crmStore';

interface TabPanelProps {
  children?: React.ReactNode;
  index: number;
  value: number;
}

function TabPanel(props: TabPanelProps) {
  const { children, value, index, ...other } = props;

  return (
    <div
      role="tabpanel"
      hidden={value !== index}
      id={`contacts-tabpanel-${index}`}
      aria-labelledby={`contacts-tab-${index}`}
      {...other}
    >
      {value === index && <Box sx={{ py: 3 }}>{children}</Box>}
    </div>
  );
}

interface Client {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  status: 'Active' | 'Inactive';
  projectsCount: number;
}

interface Vendor {
  id: string;
  companyName: string;
  contactName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  zipCode: string;
  category: string;
  status: 'Active' | 'Inactive';
  rating: number;
  productAssignment?: VendorProductAssignment;
}

interface VendorProductAssignment {
  manufacturers: string[];
  products: string[];
  salesArea: string[] | 'National';
}

interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  mobile: string;
  type: 'Client' | 'Vendor' | 'Subcontractor' | 'Other';
  status: 'Active' | 'Inactive';
  productAssignment?: VendorProductAssignment;
}

// Default form data to prevent React error #310
const defaultFormData: any = {};

const Contacts: React.FC = () => {
  const navigate = useNavigate();
  
  // USMA Colors
  const colors = {
    richBlack: '#1C2526',
    gold: '#D4BF91',
    gray: '#B2B4B3',
    white: '#FFFFFF'
  };

  // Constants for product assignments
  const availableManufacturers = [
    'Bobrick', 'ASI', 'INPRO', 'Bradley', 'Kimberly-Clark', 'Georgia-Pacific',
    'Hadrian', 'Scranton Products', 'Metpar', 'Global Partitions', 'Ampco',
    'Accurate Partitions', 'Santana Products', 'General Partitions'
  ];

  const availableStates = [
    'Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado',
    'Connecticut', 'Delaware', 'Florida', 'Georgia', 'Hawaii', 'Idaho',
    'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana',
    'Maine', 'Maryland', 'Massachusetts', 'Michigan', 'Minnesota',
    'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada',
    'New Hampshire', 'New Jersey', 'New Mexico', 'New York',
    'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon',
    'Pennsylvania', 'Rhode Island', 'South Carolina', 'South Dakota',
    'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington',
    'West Virginia', 'Wisconsin', 'Wyoming'
  ];

  const [activeTab, setActiveTab] = useState(0);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  
  // Dialog states
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogType, setDialogType] = useState<'add' | 'edit'>('add');
  const [selectedItem, setSelectedItem] = useState<any>(null);
  
  // Form data
  const [formData, setFormData] = useState<any>(defaultFormData);
  
  // Notification
  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'warning' | 'error';
  }>({
    open: false,
    message: '',
    severity: 'success'
  });

  // Initialize with empty data
  const [clients, setClients] = useState<Client[]>([]);

  const [vendors, setVendors] = useState<Vendor[]>([]);

  const [contacts, setContacts] = useState<Contact[]>([]);

  const handleTabChange = (event: React.SyntheticEvent, newValue: number) => {
    setActiveTab(newValue);
    setPage(0); // Reset pagination when switching tabs
    setSortConfig(null); // Reset sorting when switching tabs
  };

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortedData = (data: any[]) => {
    if (!sortConfig) return data;
    
    return [...data].sort((a, b) => {
      const aValue = a[sortConfig.key];
      const bValue = b[sortConfig.key];
      
      if (typeof aValue === 'string') {
        return sortConfig.direction === 'asc' 
          ? aValue.localeCompare(bValue)
          : bValue.localeCompare(aValue);
      }
      
      if (typeof aValue === 'number') {
        return sortConfig.direction === 'asc' 
          ? aValue - bValue
          : bValue - aValue;
      }
      
      return 0;
    });
  };

  const handleChangePage = (event: unknown, newPage: number) => {
    setPage(newPage);
  };

  const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
    setRowsPerPage(parseInt(event.target.value, 10));
    setPage(0);
  };

  const handleAdd = () => {
    setDialogType('add');
    setFormData({});
    setDialogOpen(true);
  };

  const handleEdit = (item: any) => {
    setDialogType('edit');
    setSelectedItem(item);
    setFormData(item);
    setDialogOpen(true);
  };

  const handleDelete = (id: string) => {
    // Implementation would depend on the current tab
    if (activeTab === 0) {
      setClients(clients.filter(client => client.id !== id));
    } else if (activeTab === 1) {
      setVendors(vendors.filter(vendor => vendor.id !== id));
    } else {
      setContacts(contacts.filter(contact => contact.id !== id));
    }
    
    setNotification({
      open: true,
      message: 'Item deleted successfully',
      severity: 'success'
    });
  };

  const handleSave = () => {
    // Implementation would depend on the current tab and dialog type
    const newItem = { ...formData, id: dialogType === 'add' ? Date.now().toString() : formData.id };
    
    if (activeTab === 0) {
      if (dialogType === 'add') {
        setClients([...clients, newItem]);
      } else {
        setClients(clients.map(client => client.id === newItem.id ? newItem : client));
      }
    } else if (activeTab === 1) {
      if (dialogType === 'add') {
        setVendors([...vendors, newItem]);
      } else {
        setVendors(vendors.map(vendor => vendor.id === newItem.id ? newItem : vendor));
      }
    } else {
      if (dialogType === 'add') {
        setContacts([...contacts, newItem]);
      } else {
        setContacts(contacts.map(contact => contact.id === newItem.id ? newItem : contact));
      }
    }
    
    setDialogOpen(false);
    setNotification({
      open: true,
      message: `Item ${dialogType === 'add' ? 'added' : 'updated'} successfully`,
      severity: 'success'
    });
  };

  const renderClientsTable = () => {
    const sortedClients = getSortedData(clients);
    const paginatedClients = sortedClients.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

    return (
      <>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
            Clients ({clients.length})
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            sx={{ 
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4a875' }
            }}
          >
            Add Client
          </Button>
        </Box>

        <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <TableContainer>
            <Table>
              <TableHead sx={{ bgcolor: colors.richBlack }}>
                <TableRow>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'companyName'}
                      direction={sortConfig?.key === 'companyName' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('companyName')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Company Name
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'contactName'}
                      direction={sortConfig?.key === 'contactName' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('contactName')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Contact Name
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Email</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Phone</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Location</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Projects</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Status</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {paginatedClients.map((client, index) => (
                  <TableRow 
                    key={client.id}
                    sx={{ 
                      '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                      bgcolor: index % 2 === 0 ? colors.white : 'rgba(178, 180, 179, 0.05)'
                    }}
                  >
                    <TableCell sx={{ color: colors.richBlack, fontWeight: 'medium' }}>
                      {client.companyName}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {client.contactName}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {client.email}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {client.phone}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {client.city}, {client.state}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {client.projectsCount}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={client.status}
                        sx={{
                          bgcolor: client.status === 'Active' ? '#4caf50' : colors.gray,
                          color: 'white',
                          fontWeight: 'bold',
                          fontSize: '0.75rem'
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Tooltip title="Edit Client">
                          <IconButton
                            size="small"
                            onClick={() => handleEdit(client)}
                            sx={{ color: '#2196f3', '&:hover': { bgcolor: 'rgba(33, 150, 243, 0.1)' } }}
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Client">
                          <IconButton
                            size="small"
                            onClick={() => handleDelete(client.id)}
                            sx={{ color: '#f44336', '&:hover': { bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            rowsPerPageOptions={[5, 10, 25]}
            component="div"
            count={clients.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={handleChangePage}
            onRowsPerPageChange={handleChangeRowsPerPage}
            sx={{
              borderTop: '1px solid rgba(224, 224, 224, 1)',
              bgcolor: 'rgba(212, 191, 145, 0.05)'
            }}
          />
        </Paper>
      </>
    );
  };

  const renderVendorsTable = () => {
    const sortedVendors = getSortedData(vendors);
    const paginatedVendors = sortedVendors.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

    return (
      <>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
            Vendors ({vendors.length})
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            sx={{ 
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4a875' }
            }}
          >
            Add Vendor
          </Button>
        </Box>

        <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <TableContainer>
            <Table>
              <TableHead sx={{ bgcolor: colors.richBlack }}>
                <TableRow>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'companyName'}
                      direction={sortConfig?.key === 'companyName' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('companyName')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Company Name
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'contactName'}
                      direction={sortConfig?.key === 'contactName' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('contactName')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Contact Name
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Email</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Phone</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Location</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Category</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Manufacturers</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Sales Area</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Rating</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Status</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {paginatedVendors.map((vendor, index) => (
                  <TableRow 
                    key={vendor.id}
                    sx={{ 
                      '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                      bgcolor: index % 2 === 0 ? colors.white : 'rgba(178, 180, 179, 0.05)'
                    }}
                  >
                    <TableCell sx={{ color: colors.richBlack, fontWeight: 'medium' }}>
                      {vendor.companyName}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.contactName}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.email}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.phone}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.city}, {vendor.state}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.category}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.productAssignment?.manufacturers ? (
                        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                          {vendor.productAssignment.manufacturers.map((manufacturer: string, idx: number) => (
                            <Chip
                              key={idx}
                              label={manufacturer}
                              size="small"
                              sx={{
                                bgcolor: colors.gold,
                                color: colors.richBlack,
                                fontSize: '0.7rem'
                              }}
                            />
                          ))}
                        </Box>
                      ) : (
                        <Typography variant="body2" sx={{ color: colors.gray, fontStyle: 'italic' }}>
                          No manufacturers assigned
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {vendor.productAssignment?.salesArea ? (
                        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                          {vendor.productAssignment.salesArea === 'National' ? (
                            <Chip
                              icon={<GlobalIcon />}
                              label="National"
                              size="small"
                              sx={{
                                bgcolor: '#4caf50',
                                color: 'white',
                                fontSize: '0.7rem'
                              }}
                            />
                          ) : (
                            <Typography variant="body2" sx={{ color: colors.richBlack }}>
                              {Array.isArray(vendor.productAssignment.salesArea) 
                                ? vendor.productAssignment.salesArea.join(', ')
                                : vendor.productAssignment.salesArea}
                            </Typography>
                          )}
                        </Box>
                      ) : (
                        <Typography variant="body2" sx={{ color: colors.gray, fontStyle: 'italic' }}>
                          No sales area defined
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      ⭐ {vendor.rating}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={vendor.status}
                        sx={{
                          bgcolor: vendor.status === 'Active' ? '#4caf50' : colors.gray,
                          color: 'white',
                          fontWeight: 'bold',
                          fontSize: '0.75rem'
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Tooltip title="Edit Vendor">
                          <IconButton
                            size="small"
                            onClick={() => handleEdit(vendor)}
                            sx={{ color: '#2196f3', '&:hover': { bgcolor: 'rgba(33, 150, 243, 0.1)' } }}
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Vendor">
                          <IconButton
                            size="small"
                            onClick={() => handleDelete(vendor.id)}
                            sx={{ color: '#f44336', '&:hover': { bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            rowsPerPageOptions={[5, 10, 25]}
            component="div"
            count={vendors.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={handleChangePage}
            onRowsPerPageChange={handleChangeRowsPerPage}
            sx={{
              borderTop: '1px solid rgba(224, 224, 224, 1)',
              bgcolor: 'rgba(212, 191, 145, 0.05)'
            }}
          />
        </Paper>
      </>
    );
  };

  const renderContactsTable = () => {
    const sortedContacts = getSortedData(contacts);
    const paginatedContacts = sortedContacts.slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage);

    return (
      <>
        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}>
          <Typography variant="h6" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
            Contacts ({contacts.length})
          </Typography>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={handleAdd}
            sx={{ 
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4a875' }
            }}
          >
            Add Contact
          </Button>
        </Box>

        <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
          <TableContainer>
            <Table>
              <TableHead sx={{ bgcolor: colors.richBlack }}>
                <TableRow>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'firstName'}
                      direction={sortConfig?.key === 'firstName' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('firstName')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Name
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Title</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>
                    <TableSortLabel
                      active={sortConfig?.key === 'company'}
                      direction={sortConfig?.key === 'company' ? sortConfig.direction : 'asc'}
                      onClick={() => handleSort('company')}
                      sx={{ 
                        color: colors.white,
                        '&:hover': { color: colors.gold },
                        '&.Mui-active': { color: colors.gold },
                        '& .MuiTableSortLabel-icon': { color: colors.gold }
                      }}
                    >
                      Company
                    </TableSortLabel>
                  </TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Email</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Phone</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Mobile</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Type</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Product Assignment</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Status</TableCell>
                  <TableCell sx={{ color: colors.white, fontWeight: 'bold' }}>Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {paginatedContacts.map((contact, index) => (
                  <TableRow 
                    key={contact.id}
                    sx={{ 
                      '&:hover': { bgcolor: 'rgba(212, 191, 145, 0.05)' },
                      bgcolor: index % 2 === 0 ? colors.white : 'rgba(178, 180, 179, 0.05)'
                    }}
                  >
                    <TableCell sx={{ color: colors.richBlack, fontWeight: 'medium' }}>
                      {contact.firstName} {contact.lastName}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {contact.title}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {contact.company}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {contact.email}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {contact.phone}
                    </TableCell>
                    <TableCell sx={{ color: colors.richBlack }}>
                      {contact.mobile}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={contact.type}
                        sx={{
                          bgcolor: contact.type === 'Client' ? '#4caf50' : 
                                   contact.type === 'Vendor' ? '#2196f3' :
                                   contact.type === 'Subcontractor' ? '#ff9800' : colors.gray,
                          color: 'white',
                          fontWeight: 'bold',
                          fontSize: '0.75rem'
                        }}
                      />
                    </TableCell>
                    <TableCell sx={{ minWidth: 200 }}>
                      {contact.type === 'Vendor' && contact.productAssignment ? (
                        <Box>
                          {contact.productAssignment.manufacturers && contact.productAssignment.manufacturers.length > 0 && (
                            <Box sx={{ mb: 1 }}>
                              <Typography variant="caption" sx={{ color: colors.gray, fontWeight: 'bold' }}>
                                Manufacturers:
                              </Typography>
                              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
                                {contact.productAssignment.manufacturers.slice(0, 2).map((manufacturer: string, idx: number) => (
                                  <Chip
                                    key={idx}
                                    label={manufacturer}
                                    size="small"
                                    sx={{
                                      bgcolor: colors.gold,
                                      color: colors.richBlack,
                                      fontSize: '0.6rem',
                                      height: 20
                                    }}
                                  />
                                ))}
                                {contact.productAssignment.manufacturers.length > 2 && (
                                  <Chip
                                    label={`+${contact.productAssignment.manufacturers.length - 2} more`}
                                    size="small"
                                    sx={{
                                      bgcolor: colors.gray,
                                      color: 'white',
                                      fontSize: '0.6rem',
                                      height: 20
                                    }}
                                  />
                                )}
                              </Box>
                            </Box>
                          )}
                          {contact.productAssignment.salesArea && (
                            <Box>
                              <Typography variant="caption" sx={{ color: colors.gray, fontWeight: 'bold' }}>
                                Sales Area:
                              </Typography>
                              <Typography variant="caption" sx={{ color: colors.richBlack, ml: 0.5 }}>
                                {contact.productAssignment.salesArea === 'National' 
                                  ? '🌍 National'
                                  : Array.isArray(contact.productAssignment.salesArea)
                                    ? contact.productAssignment.salesArea.slice(0, 2).join(', ') +
                                      (contact.productAssignment.salesArea.length > 2 ? ` +${contact.productAssignment.salesArea.length - 2} more` : '')
                                    : contact.productAssignment.salesArea}
                              </Typography>
                            </Box>
                          )}
                        </Box>
                      ) : contact.type === 'Vendor' ? (
                        <Typography variant="body2" sx={{ color: colors.gray, fontStyle: 'italic' }}>
                          No product assignment
                        </Typography>
                      ) : (
                        <Typography variant="body2" sx={{ color: colors.gray, fontStyle: 'italic' }}>
                          N/A
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={contact.status}
                        sx={{
                          bgcolor: contact.status === 'Active' ? '#4caf50' : colors.gray,
                          color: 'white',
                          fontWeight: 'bold',
                          fontSize: '0.75rem'
                        }}
                      />
                    </TableCell>
                    <TableCell>
                      <Box sx={{ display: 'flex', gap: 1 }}>
                        <Tooltip title="Edit Contact">
                          <IconButton
                            size="small"
                            onClick={() => handleEdit(contact)}
                            sx={{ color: '#2196f3', '&:hover': { bgcolor: 'rgba(33, 150, 243, 0.1)' } }}
                          >
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete Contact">
                          <IconButton
                            size="small"
                            onClick={() => handleDelete(contact.id)}
                            sx={{ color: '#f44336', '&:hover': { bgcolor: 'rgba(244, 67, 54, 0.1)' } }}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePagination
            rowsPerPageOptions={[5, 10, 25]}
            component="div"
            count={contacts.length}
            rowsPerPage={rowsPerPage}
            page={page}
            onPageChange={handleChangePage}
            onRowsPerPageChange={handleChangeRowsPerPage}
            sx={{
              borderTop: '1px solid rgba(224, 224, 224, 1)',
              bgcolor: 'rgba(212, 191, 145, 0.05)'
            }}
          />
        </Paper>
      </>
    );
  };

  const renderEditDialog = () => {
    let fields: any[] = [];
    let title = '';
    const isVendorContact = (activeTab === 1) || (activeTab === 2 && (formData.type === 'Vendor' || selectedItem?.type === 'Vendor'));
    
    if (activeTab === 0) { // Clients
      title = dialogType === 'add' ? 'Add Client' : 'Edit Client';
      fields = [
        { key: 'companyName', label: 'Company Name', required: true },
        { key: 'contactName', label: 'Contact Name', required: true },
        { key: 'email', label: 'Email', required: true, type: 'email' },
        { key: 'phone', label: 'Phone', required: true },
        { key: 'address', label: 'Address' },
        { key: 'city', label: 'City', required: true },
        { key: 'state', label: 'State', required: true },
        { key: 'zipCode', label: 'Zip Code' },
        { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
        { key: 'projectsCount', label: 'Projects Count', type: 'number' }
      ];
    } else if (activeTab === 1) { // Vendors
      title = dialogType === 'add' ? 'Add Vendor' : 'Edit Vendor';
      fields = [
        { key: 'companyName', label: 'Company Name', required: true },
        { key: 'contactName', label: 'Contact Name', required: true },
        { key: 'email', label: 'Email', required: true, type: 'email' },
        { key: 'phone', label: 'Phone', required: true },
        { key: 'address', label: 'Address' },
        { key: 'city', label: 'City', required: true },
        { key: 'state', label: 'State', required: true },
        { key: 'zipCode', label: 'Zip Code' },
        { key: 'category', label: 'Category', type: 'select', options: ['Materials', 'Subcontractor', 'Equipment', 'Services'] },
        { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] },
        { key: 'rating', label: 'Rating', type: 'number', inputProps: { min: 0, max: 5, step: 0.1 } }
      ];
    } else { // Contacts
      title = dialogType === 'add' ? 'Add Contact' : 'Edit Contact';
      fields = [
        { key: 'firstName', label: 'First Name', required: true },
        { key: 'lastName', label: 'Last Name', required: true },
        { key: 'title', label: 'Title' },
        { key: 'company', label: 'Company', required: true },
        { key: 'email', label: 'Email', required: true, type: 'email' },
        { key: 'phone', label: 'Phone' },
        { key: 'mobile', label: 'Mobile' },
        { key: 'type', label: 'Type', type: 'select', options: ['Client', 'Vendor', 'Subcontractor', 'Other'] },
        { key: 'status', label: 'Status', type: 'select', options: ['Active', 'Inactive'] }
      ];
    }

    const renderProductAssignmentSection = () => {
      if (!isVendorContact) return null;

      const currentManufacturers = formData.productAssignment?.manufacturers || selectedItem?.productAssignment?.manufacturers || [];
      const currentProducts = formData.productAssignment?.products || selectedItem?.productAssignment?.products || [];
      const currentSalesArea = formData.productAssignment?.salesArea || selectedItem?.productAssignment?.salesArea || [];
      const isNational = currentSalesArea === 'National';

      return (
        <>
          <Grid item xs={12}>
            <Divider sx={{ my: 2 }}>
              <Chip 
                icon={<ProductIcon />}
                label="Product Assignment (Vendor Only)" 
                sx={{ 
                  bgcolor: colors.gold, 
                  color: colors.richBlack,
                  fontWeight: 'bold'
                }}
              />
            </Divider>
          </Grid>

          {/* Manufacturers Multi-Select */}
          <Grid item xs={12} sm={6}>
            <FormControl fullWidth>
              <InputLabel>Manufacturers</InputLabel>
              <Select
                multiple
                value={currentManufacturers}
                onChange={(e) => {
                  const value = e.target.value as string[];
                  setFormData({
                    ...formData,
                    productAssignment: {
                      ...formData.productAssignment,
                      manufacturers: value,
                      products: currentProducts,
                      salesArea: currentSalesArea
                    }
                  });
                }}
                input={<OutlinedInput label="Manufacturers" />}
                renderValue={(selected) => (
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                    {(selected as string[]).map((value) => (
                      <Chip 
                        key={value} 
                        label={value} 
                        size="small"
                        sx={{ bgcolor: colors.gold, color: colors.richBlack }}
                      />
                    ))}
                  </Box>
                )}
              >
                {availableManufacturers.map((manufacturer) => (
                  <MenuItem key={manufacturer} value={manufacturer}>
                    <Checkbox checked={currentManufacturers.indexOf(manufacturer) > -1} />
                    <ListItemText primary={manufacturer} />
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Grid>

          {/* Products Text Field */}
          <Grid item xs={12} sm={6}>
            <TextField
              fullWidth
              label="Products"
              multiline
              rows={2}
              value={Array.isArray(currentProducts) ? currentProducts.join(', ') : currentProducts}
              onChange={(e) => {
                const productsArray = e.target.value.split(',').map(p => p.trim()).filter(p => p);
                setFormData({
                  ...formData,
                  productAssignment: {
                    ...formData.productAssignment,
                    manufacturers: currentManufacturers,
                    products: productsArray,
                    salesArea: currentSalesArea
                  }
                });
              }}
              placeholder="Enter products separated by commas"
            />
          </Grid>

          {/* Sales Area Selection */}
          <Grid item xs={12}>
            <FormControl component="fieldset">
              <FormLabel component="legend" sx={{ color: colors.richBlack, fontWeight: 'bold' }}>
                Sales Area
              </FormLabel>
              <RadioGroup
                row
                value={isNational ? 'national' : 'states'}
                onChange={(e) => {
                  const isNationalSelected = e.target.value === 'national';
                  setFormData({
                    ...formData,
                    productAssignment: {
                      ...formData.productAssignment,
                      manufacturers: currentManufacturers,
                      products: currentProducts,
                      salesArea: isNationalSelected ? 'National' : []
                    }
                  });
                }}
              >
                <FormControlLabel value="national" control={<Radio />} label="National" />
                <FormControlLabel value="states" control={<Radio />} label="Specific States" />
              </RadioGroup>
            </FormControl>
          </Grid>

          {/* States Multi-Select (only if not national) */}
          {!isNational && (
            <Grid item xs={12}>
              <FormControl fullWidth>
                <InputLabel>States</InputLabel>
                <Select
                  multiple
                  value={Array.isArray(currentSalesArea) ? currentSalesArea : []}
                  onChange={(e) => {
                    const value = e.target.value as string[];
                    setFormData({
                      ...formData,
                      productAssignment: {
                        ...formData.productAssignment,
                        manufacturers: currentManufacturers,
                        products: currentProducts,
                        salesArea: value
                      }
                    });
                  }}
                  input={<OutlinedInput label="States" />}
                  renderValue={(selected) => (
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                      {(selected as string[]).map((value) => (
                        <Chip key={value} label={value} size="small" />
                      ))}
                    </Box>
                  )}
                >
                  {availableStates.map((state) => (
                    <MenuItem key={state} value={state}>
                      <Checkbox 
                        checked={Array.isArray(currentSalesArea) && currentSalesArea.indexOf(state) > -1} 
                      />
                      <ListItemText primary={state} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          )}
        </>
      );
    };

    return (
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="lg" fullWidth>
        <DialogTitle sx={{ bgcolor: colors.richBlack, color: colors.white }}>
          {title}
        </DialogTitle>
        <DialogContent sx={{ pt: 3 }}>
          <Grid container spacing={2}>
            {/* Basic Fields */}
            {fields.map((field) => (
              <Grid item xs={12} sm={field.type === 'select' ? 6 : 6} key={field.key}>
                {field.type === 'select' ? (
                  <FormControl fullWidth>
                    <InputLabel>{field.label}</InputLabel>
                    <Select
                      value={formData[field.key] || ''}
                      onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                      label={field.label}
                    >
                      {field.options.map((option: string) => (
                        <MenuItem key={option} value={option}>
                          {option}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                ) : (
                  <TextField
                    fullWidth
                    label={field.label}
                    type={field.type || 'text'}
                    required={field.required}
                    value={formData[field.key] || ''}
                    onChange={(e) => setFormData({ ...formData, [field.key]: e.target.value })}
                    inputProps={field.inputProps}
                  />
                )}
              </Grid>
            ))}
            
            {/* Product Assignment Section for Vendors */}
            {renderProductAssignmentSection()}
          </Grid>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)} sx={{ color: colors.gray }}>
            Cancel
          </Button>
          <Button 
            onClick={handleSave}
            variant="contained"
            sx={{ 
              bgcolor: colors.gold,
              color: colors.richBlack,
              '&:hover': { bgcolor: '#c4a875' }
            }}
          >
            {dialogType === 'add' ? 'Add' : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>
    );
  };

  return (
    <Box sx={{ p: 3 }}>
      <Typography variant="h4" sx={{ mb: 3, fontWeight: 'bold', color: colors.richBlack }}>
        Contacts Management
      </Typography>

      {/* Summary Cards */}
      <Grid container spacing={3} sx={{ mb: 3 }}>
        <Grid item xs={12} sm={4}>
          <Card elevation={2} sx={{ height: '100%' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack, mb: 1 }}>
                    {clients.length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Total Clients
                  </Typography>
                </Box>
                <ClientIcon sx={{ fontSize: 40, color: colors.gold }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={4}>
          <Card elevation={2} sx={{ height: '100%' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack, mb: 1 }}>
                    {vendors.length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Total Vendors
                  </Typography>
                </Box>
                <VendorIcon sx={{ fontSize: 40, color: '#2196f3' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        
        <Grid item xs={12} sm={4}>
          <Card elevation={2} sx={{ height: '100%' }}>
            <CardContent>
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <Box>
                  <Typography variant="h4" sx={{ fontWeight: 'bold', color: colors.richBlack, mb: 1 }}>
                    {contacts.length}
                  </Typography>
                  <Typography variant="body2" sx={{ color: colors.gray }}>
                    Total Contacts
                  </Typography>
                </Box>
                <ContactIcon sx={{ fontSize: 40, color: '#4caf50' }} />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      {/* Tabs */}
      <Paper elevation={2} sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs
            value={activeTab}
            onChange={handleTabChange}
            sx={{
              bgcolor: colors.richBlack,
              '& .MuiTab-root': {
                color: colors.gray,
                textTransform: 'none',
                fontWeight: 'bold',
                '&.Mui-selected': {
                  color: colors.gold
                }
              },
              '& .MuiTabs-indicator': {
                backgroundColor: colors.gold,
                height: 3
              }
            }}
          >
            <Tab 
              label="Clients" 
              icon={<ClientIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
            <Tab 
              label="Vendors" 
              icon={<VendorIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
            <Tab 
              label="Contacts" 
              icon={<ContactIcon />} 
              iconPosition="start" 
              sx={{ minHeight: 64 }} 
            />
          </Tabs>
        </Box>

        {/* Tab Content */}
        <Box sx={{ bgcolor: colors.white }}>
          <TabPanel value={activeTab} index={0}>
            {renderClientsTable()}
          </TabPanel>

          <TabPanel value={activeTab} index={1}>
            {renderVendorsTable()}
          </TabPanel>

          <TabPanel value={activeTab} index={2}>
            {renderContactsTable()}
          </TabPanel>
        </Box>
      </Paper>

      {/* Edit Dialog */}
      {renderEditDialog()}

      {/* Notification Snackbar */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification({ ...notification, open: false })}
      >
        <Alert
          onClose={() => setNotification({ ...notification, open: false })}
          severity={notification.severity}
          sx={{ width: '100%' }}
        >
          {notification.message}
        </Alert>
      </Snackbar>
    </Box>
  );
};

export default Contacts;
