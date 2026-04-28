/**
 * QuickBooks Online Payroll field mapping.
 * Maps CRM profile section + field key → QB field label / API key.
 * Used to display QB field name tooltips in the HR employee profile editor
 * and for future QB export/sync operations.
 */

export interface QBFieldEntry {
  /** QB-facing display label */
  qbLabel: string;
  /** QB Payroll API JSON field name (if applicable) */
  qbApiKey?: string;
  /** Human-readable note about the QB form location */
  qbNote?: string;
}

/** personal_info section */
export const QB_PERSONAL_INFO: Record<string, QBFieldEntry> = {
  preferred_name: { qbLabel: 'Preferred Name', qbApiKey: 'preferredName', qbNote: 'Employee record > Personal Info' },
  ssn_last4: { qbLabel: 'SSN (last 4)', qbApiKey: 'ssnLast4', qbNote: 'Payroll > Employee Setup > Tax Info' },
  date_of_birth: { qbLabel: 'Date of Birth', qbApiKey: 'birthDate', qbNote: 'Employee record > Personal Info' },
  home_address: { qbLabel: 'Home Address', qbApiKey: 'homeAddress', qbNote: 'Employee record > Personal Info > Address' },
  emergency_contact: { qbLabel: 'Emergency Contact', qbApiKey: 'emergencyContact', qbNote: 'Employee record > Personal Info' },
};

/** employment_details section */
export const QB_EMPLOYMENT_DETAILS: Record<string, QBFieldEntry> = {
  position_title: { qbLabel: 'Job Title', qbApiKey: 'title', qbNote: 'Employee record > Employment > Job Title' },
  department: { qbLabel: 'Department', qbApiKey: 'department', qbNote: 'Employee record > Employment > Department' },
  hire_date: { qbLabel: 'Hire Date', qbApiKey: 'hireDate', qbNote: 'Employee record > Employment > Hire Date' },
  start_date: { qbLabel: 'Effective Date', qbApiKey: 'effectiveDate', qbNote: 'Employee record > Employment' },
  termination_date: { qbLabel: 'Release Date', qbApiKey: 'releaseDate', qbNote: 'Employee record > Employment > Release Date' },
  employment_status: { qbLabel: 'Employment Status', qbApiKey: 'employmentStatus', qbNote: 'Employee record > Employment' },
  work_location: { qbLabel: 'Work Location', qbApiKey: 'workLocationId', qbNote: 'Payroll Settings > Work Locations' },
};

/** payroll_info section */
export const QB_PAYROLL_INFO: Record<string, QBFieldEntry> = {
  pay_type: { qbLabel: 'Pay Type', qbApiKey: 'payType', qbNote: 'Employee record > Payroll > Pay Method' },
  base_pay_rate: { qbLabel: 'Hourly Rate / Wage', qbApiKey: 'wage', qbNote: 'Employee record > Payroll > How much do you pay…?' },
  annual_salary: { qbLabel: 'Annual Salary', qbApiKey: 'annualSalary', qbNote: 'Employee record > Payroll > Salary' },
  pay_schedule: { qbLabel: 'Pay Schedule', qbApiKey: 'payScheduleId', qbNote: 'Payroll Settings > Pay Schedules' },
  default_hours_per_period: { qbLabel: 'Default Hours/Pay Period', qbApiKey: 'defaultHours', qbNote: 'Employee record > Payroll' },
  overtime_rules: { qbLabel: 'Overtime Rules', qbApiKey: 'overtimePolicy', qbNote: 'Payroll Settings > Overtime Policies' },
  deductions: { qbLabel: 'Deductions & Contributions', qbApiKey: 'deductions', qbNote: 'Employee record > Payroll > Deductions/Contributions' },
  direct_deposit: { qbLabel: 'Direct Deposit / Bank Info', qbApiKey: 'directDeposit', qbNote: 'Employee record > Payroll > Direct Deposit' },
};

/** tax_withholding section */
export const QB_TAX_WITHHOLDING: Record<string, QBFieldEntry> = {
  federal_filing_status: { qbLabel: 'Federal Filing Status (W-4)', qbApiKey: 'filingStatusCode', qbNote: 'Employee record > Taxes > Federal W-4' },
  dependents: { qbLabel: 'Dependents (W-4 Step 3)', qbApiKey: 'dependentAmount', qbNote: 'Employee record > Taxes > Federal W-4' },
  extra_withholding: { qbLabel: 'Extra Withholding (W-4 Step 4c)', qbApiKey: 'additionalWithholding', qbNote: 'Employee record > Taxes > Federal W-4' },
  state_withholding: { qbLabel: 'State Withholding Form', qbApiKey: 'stateWithholding', qbNote: 'Employee record > Taxes > State' },
  local_taxes: { qbLabel: 'Local Taxes / Exemptions', qbApiKey: 'localTax', qbNote: 'Employee record > Taxes > Local' },
  // CA DE 4 specific
  ca_filing_status: { qbLabel: 'CA DE 4 Filing Status', qbApiKey: 'caFilingStatus', qbNote: 'CA Employee record > Taxes > CA DE 4' },
  ca_allowances: { qbLabel: 'CA DE 4 Allowances', qbApiKey: 'caAllowances', qbNote: 'CA Employee record > Taxes > CA DE 4 Line 1' },
  ca_additional_withholding: { qbLabel: 'CA Additional Withholding', qbApiKey: 'caAdditionalWithholding', qbNote: 'CA DE 4 > Additional Amount to Withhold' },
  ca_exempt: { qbLabel: 'CA Withholding Exemption', qbApiKey: 'caExempt', qbNote: 'CA DE 4 > Exemption from Withholding' },
};

/** Flat helper used for tooltip lookups by section and key */
export const QB_FIELD_MAP: Record<string, Record<string, QBFieldEntry>> = {
  personal_info: QB_PERSONAL_INFO,
  employment_details: QB_EMPLOYMENT_DETAILS,
  payroll_info: QB_PAYROLL_INFO,
  tax_withholding: QB_TAX_WITHHOLDING,
};

/** Returns the QB label string for a given section.field, or undefined */
export function getQBLabel(section: string, field: string): string | undefined {
  return QB_FIELD_MAP[section]?.[field]?.qbLabel;
}

/** Returns the full QB entry for a given section.field, or undefined */
export function getQBEntry(section: string, field: string): QBFieldEntry | undefined {
  return QB_FIELD_MAP[section]?.[field];
}
