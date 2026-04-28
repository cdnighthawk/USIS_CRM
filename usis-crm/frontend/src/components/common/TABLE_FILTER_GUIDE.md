# TableFilter Component Usage Guide

The `TableFilter` component provides advanced filtering and sorting capabilities for any table in the application.

## Features

- **Advanced Filtering**: Multiple filter types (select, text, number, date)
- **Sortable Columns**: Click-to-sort with visual indicators
- **Saved Filters**: Save and reload filter configurations
- **Search Integration**: Works with existing search functionality
- **Pagination**: Compatible with Material-UI TablePagination
- **Type-safe**: Full TypeScript support

## Basic Implementation

### 1. Import Required Components

```tsx
import TableFilter, { FilterConfig } from './common/TableFilter';
import TableSort, { SortState } from './common/TableSort';
import { sortTableData } from '../utils/tableUtils';
```

### 2. Add State Management

```tsx
const [data, setData] = useState<YourDataType[]>([]);
const [filteredData, setFilteredData] = useState<YourDataType[]>([]);
const [displayedData, setDisplayedData] = useState<YourDataType[]>([]);

// Sorting state
const [sortState, setSortState] = useState<SortState>({
  field: 'defaultField',
  order: 'asc',
});

// Pagination state
const [page, setPage] = useState(0);
const [rowsPerPage, setRowsPerPage] = useState(25);
```

### 3. Configure Filter Options

```tsx
const filterConfigs: FilterConfig[] = [
  {
    field: 'status',
    label: 'Status',
    type: 'multiselect',  // Allow multiple selections
    options: [
      { value: 'active', label: 'Active' },
      { value: 'inactive', label: 'Inactive' },
      { value: 'pending', label: 'Pending' },
    ],
  },
  {
    field: 'category',
    label: 'Category',
    type: 'multiselect',
    extractOptions: (data: YourDataType[]) => 
      Array.from(new Set(data.map(item => item.category).filter(Boolean))) as string[],
  },
  {
    field: 'name',
    label: 'Name',
    type: 'text',
  },
  {
    field: 'singleSelect',
    label: 'Single Selection',
    type: 'select',  // Single selection only
    options: [
      { value: 'option1', label: 'Option 1' },
      { value: 'option2', label: 'Option 2' },
    ],
  },
  {
    field: 'createdDate',
    label: 'Created Date',
    type: 'date',
  },
  {
    field: 'amount',
    label: 'Amount (Min)',
    type: 'number',
  },
];
```

### 4. Add Effect Hooks for Data Processing

```tsx
useEffect(() => {
  // Apply sorting to the filtered data
  const sorted = sortTableData(
    filteredData,
    sortState.field as keyof YourDataType,
    sortState.order,
    getFieldType(sortState.field)
  );
  setDisplayedData(sorted);
}, [filteredData, sortState]);

const getFieldType = (field: string): 'string' | 'number' | 'date' | 'boolean' => {
  const numberFields = ['amount', 'count', 'value'];
  const dateFields = ['createdDate', 'updatedDate', 'dueDate'];
  
  if (numberFields.includes(field)) return 'number';
  if (dateFields.includes(field)) return 'date';
  return 'string';
};
```

### 5. Add Handler Functions

```tsx
// Handle advanced filtering from TableFilter component
const handleAdvancedFilter = (filtered: YourDataType[]) => {
  setFilteredData(filtered);
  setPage(0); // Reset to first page when filters change
};

// Handle sorting
const handleSort = (field: string, order: 'asc' | 'desc') => {
  setSortState({ field, order });
};

// Pagination handlers
const handleChangePage = (_event: unknown, newPage: number) => {
  setPage(newPage);
};

const handleChangeRowsPerPage = (event: React.ChangeEvent<HTMLInputElement>) => {
  setRowsPerPage(parseInt(event.target.value, 10));
  setPage(0);
};
```

### 6. Add Components to JSX

```tsx
return (
  <Box>
    {/* Your existing search/controls */}
    
    {/* Advanced Filters */}
    <TableFilter
      data={data}
      filterConfigs={filterConfigs}
      onFilter={handleAdvancedFilter}
      storageKey="yourTableFilters"
    />

    {/* Table */}
    <TableContainer>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>
              <TableSort
                field="name"
                label="Name"
                currentSort={sortState}
                onSort={handleSort}
              />
            </TableCell>
            <TableCell>
              <TableSort
                field="status"
                label="Status"
                currentSort={sortState}
                onSort={handleSort}
              />
            </TableCell>
            {/* Add more sortable columns */}
            <TableCell>Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {displayedData
            .slice(page * rowsPerPage, page * rowsPerPage + rowsPerPage)
            .map((item) => (
              <TableRow key={item.id}>
                {/* Your table cells */}
              </TableRow>
            ))}
        </TableBody>
      </Table>
    </TableContainer>

    {/* Pagination */}
    <TablePagination
      rowsPerPageOptions={[10, 25, 50, 100]}
      component="div"
      count={displayedData.length}
      rowsPerPage={rowsPerPage}
      page={page}
      onPageChange={handleChangePage}
      onRowsPerPageChange={handleChangeRowsPerPage}
      sx={{
        borderTop: '1px solid rgba(224, 224, 224, 1)',
        backgroundColor: 'rgba(184, 134, 11, 0.02)',
        '& .MuiTablePagination-toolbar': {
          color: '#1C1C1C',
        },
        '& .MuiTablePagination-selectLabel': {
          color: '#4F4F4F',
        },
        '& .MuiTablePagination-displayedRows': {
          color: '#4F4F4F',
        }
      }}
    />
  </Box>
);
```

## Filter Configuration Options

### FilterConfig Interface

```tsx
interface FilterConfig {
  field: string;                    // Field name in your data
  label: string;                    // Display label
  type: 'select' | 'multiselect' | 'text' | 'date' | 'number';
  options?: string[] | { value: string; label: string }[];  // For select/multiselect type
  extractOptions?: (data: any[]) => string[];               // Dynamic options
}
```

### Filter Types

- **`select`**: Dropdown with single selection
- **`multiselect`**: Dropdown with multiple selections (checkboxes)
- **`text`**: Text input for string matching
- **`number`**: Number input for minimum value filtering
- **`date`**: Date picker for date filtering

### Dynamic Options

For select and multiselect filters, you can either provide static options or extract them from data:

```tsx
// Static options (single select)
{
  field: 'status',
  type: 'select',
  options: [
    { value: 'active', label: 'Active' },
    { value: 'pending', label: 'Pending' }
  ]
}

// Static options (multi-select)
{
  field: 'categories',
  type: 'multiselect',
  options: [
    { value: 'cat1', label: 'Category 1' },
    { value: 'cat2', label: 'Category 2' },
    { value: 'cat3', label: 'Category 3' }
  ]
}

// Dynamic options extracted from data (multi-select)
{
  field: 'tags',
  type: 'multiselect',
  extractOptions: (data) => Array.from(new Set(data.map(item => item.tags).flat()))
}
```

### Multi-Select Features

- **Checkbox Interface**: Each option has a checkbox for selection
- **Chip Display**: Selected values are shown as colored chips
- **Individual Removal**: Click the X on any chip to remove that selection
- **Select All/None**: Use the dropdown to select or deselect all options
- **Filter Chips**: Active multi-selections show as separate chips in the filter bar

## Saved Filters

Users can save filter configurations and reload them later. Filters are stored in localStorage using the provided `storageKey`.

## Styling

The components use the USMA theme colors:
- Primary: `#B8860B` (Gold)
- Secondary: `#1C1C1C` (Dark)
- Background: `rgba(184, 134, 11, 0.02)` (Light Gold)

## Example Implementation

See `src/components/Estimates.tsx` for a complete working example with:
- Multiple filter types
- Sortable columns
- Search integration
- Pagination
- Saved filters

## Integration with Existing Tables

To add filtering to existing tables like `ActiveProjects.tsx`, `SpecsTab.tsx`, or `RfiTab.tsx`:

1. Follow the basic implementation steps above
2. Configure filter options based on your data structure
3. Replace existing table headers with `TableSort` components
4. Add the `TableFilter` component above your table
5. Update pagination to use `displayedData.length`

The components are designed to be drop-in replacements that enhance existing tables without breaking functionality.
