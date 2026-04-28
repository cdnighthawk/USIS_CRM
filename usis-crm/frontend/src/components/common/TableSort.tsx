import React from 'react';
import { TableSortLabel } from '@mui/material';

export type SortOrder = 'asc' | 'desc';

export interface SortState {
  field: string;
  order: SortOrder;
}

interface TableSortProps {
  field: string;
  label: string;
  currentSort: SortState;
  onSort: (field: string, order: SortOrder) => void;
  sx?: any;
}

const TableSort: React.FC<TableSortProps> = ({
  field,
  label,
  currentSort,
  onSort,
  sx = {},
}) => {
  const isActive = currentSort.field === field;
  const direction = isActive ? currentSort.order : 'asc';

  const handleSort = () => {
    const newOrder: SortOrder = isActive && currentSort.order === 'asc' ? 'desc' : 'asc';
    onSort(field, newOrder);
  };

  return (
    <TableSortLabel
      active={isActive}
      direction={direction}
      onClick={handleSort}
      sx={{
        color: 'primary.main',
        fontWeight: 600,
        '&.Mui-active': {
          color: 'primary.main',
        },
        '& .MuiTableSortLabel-icon': {
          color: 'primary.main !important',
        },
        ...sx,
      }}
    >
      {label}
    </TableSortLabel>
  );
};

export default TableSort;

