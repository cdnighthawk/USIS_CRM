export type SortOrder = 'asc' | 'desc';

export interface SortConfig {
  field: string;
  type?: 'string' | 'number' | 'date' | 'boolean';
  order: SortOrder;
}

/**
 * Generic sorting utility function for table data
 * @param data - Array of objects to sort
 * @param field - Field name to sort by
 * @param order - Sort order ('asc' or 'desc')
 * @param type - Data type for appropriate comparison
 * @returns Sorted array
 */
export const sortTableData = <T extends Record<string, any>>(
  data: T[],
  field: keyof T,
  order: SortOrder = 'asc',
  type: 'string' | 'number' | 'date' | 'boolean' = 'string'
): T[] => {
  return [...data].sort((a, b) => {
    const aValue = a[field];
    const bValue = b[field];

    // Handle null/undefined values
    if (aValue == null && bValue == null) return 0;
    if (aValue == null) return order === 'asc' ? 1 : -1;
    if (bValue == null) return order === 'asc' ? -1 : 1;

    // Type-specific comparisons
    let aCompareValue: any;
    let bCompareValue: any;

    switch (type) {
      case 'number':
        aCompareValue = Number(aValue) || 0;
        bCompareValue = Number(bValue) || 0;
        break;
      
      case 'date':
        aCompareValue = new Date(aValue).getTime();
        bCompareValue = new Date(bValue).getTime();
        break;
      
      case 'boolean':
        aCompareValue = Boolean(aValue);
        bCompareValue = Boolean(bValue);
        break;
      
      case 'string':
      default:
        aCompareValue = String(aValue).toLowerCase();
        bCompareValue = String(bValue).toLowerCase();
        break;
    }

    // Perform comparison
    let comparison = 0;
    if (aCompareValue < bCompareValue) {
      comparison = -1;
    } else if (aCompareValue > bCompareValue) {
      comparison = 1;
    }

    return order === 'desc' ? -comparison : comparison;
  });
};

/**
 * Multi-field sorting utility
 * @param data - Array of objects to sort
 * @param sortConfigs - Array of sort configurations
 * @returns Sorted array
 */
export const multiSortTableData = <T extends Record<string, any>>(
  data: T[],
  sortConfigs: Array<{ field: keyof T; order: SortOrder; type?: 'string' | 'number' | 'date' | 'boolean' }>
): T[] => {
  return [...data].sort((a, b) => {
    for (const config of sortConfigs) {
      const { field, order, type = 'string' } = config;
      
      const aValue = a[field];
      const bValue = b[field];

      // Handle null/undefined values
      if (aValue == null && bValue == null) continue;
      if (aValue == null) return order === 'asc' ? 1 : -1;
      if (bValue == null) return order === 'asc' ? -1 : 1;

      // Type-specific comparisons
      let aCompareValue: any;
      let bCompareValue: any;

      switch (type) {
        case 'number':
          aCompareValue = Number(aValue) || 0;
          bCompareValue = Number(bValue) || 0;
          break;
        
        case 'date':
          aCompareValue = new Date(aValue).getTime();
          bCompareValue = new Date(bValue).getTime();
          break;
        
        case 'boolean':
          aCompareValue = Boolean(aValue);
          bCompareValue = Boolean(bValue);
          break;
        
        case 'string':
        default:
          aCompareValue = String(aValue).toLowerCase();
          bCompareValue = String(bValue).toLowerCase();
          break;
      }

      // Perform comparison
      if (aCompareValue < bCompareValue) {
        return order === 'desc' ? 1 : -1;
      } else if (aCompareValue > bCompareValue) {
        return order === 'desc' ? -1 : 1;
      }
      // If equal, continue to next sort config
    }
    
    return 0; // All sort fields are equal
  });
};

/**
 * Get the appropriate data type for a field based on sample values
 * @param data - Array of objects
 * @param field - Field name to analyze
 * @returns Detected data type
 */
export const detectFieldType = <T extends Record<string, any>>(
  data: T[],
  field: keyof T
): 'string' | 'number' | 'date' | 'boolean' => {
  if (data.length === 0) return 'string';
  
  // Get a sample of non-null values
  const sampleValues = data
    .map(item => item[field])
    .filter(value => value != null)
    .slice(0, 10);
  
  if (sampleValues.length === 0) return 'string';
  
  // Check if all values are booleans
  if (sampleValues.every(value => typeof value === 'boolean')) {
    return 'boolean';
  }
  
  // Check if all values are numbers
  if (sampleValues.every(value => typeof value === 'number' || !isNaN(Number(value)))) {
    return 'number';
  }
  
  // Check if all values are valid dates
  if (sampleValues.every(value => {
    const date = new Date(value);
    return !isNaN(date.getTime()) && (
      typeof value === 'string' && (
        value.includes('-') || value.includes('/') || value.includes('T')
      )
    );
  })) {
    return 'date';
  }
  
  return 'string';
};
