import React from 'react';
import { Box } from '@mui/material';
import { DataGrid, type GridColDef } from '@mui/x-data-grid';

interface ReportDataGridProps<T extends { id: number | string }> {
  rows: T[];
  columns: GridColDef<T>[];
  height?: number | string;
}

const ReportDataGrid = <T extends { id: number | string }>({ rows, columns, height = 'auto' }: ReportDataGridProps<T>) => {
  return (
    <Box sx={{ width: '100%' }}>
      <DataGrid
        autoHeight={height === 'auto'}
        sx={{
          height: height === 'auto' ? undefined : height,
          borderRadius: 2,
          borderColor: 'divider',
          '& .MuiDataGrid-columnHeaders': { bgcolor: 'grey.50' },
        }}
        rows={rows}
        columns={columns}
        disableRowSelectionOnClick
        hideFooterSelectedRowCount
        pageSizeOptions={[5, 10, 25, 50]}
        initialState={{ pagination: { paginationModel: { pageSize: 10, page: 0 } } }}
      />
    </Box>
  );
};

export default ReportDataGrid;
