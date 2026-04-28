import express from 'express';
import { query } from '../config/database.js';

const router = express.Router();

// Mock data for estimates when database is not available
const mockEstimates = [
  {
    id: 1,
    projectId: 1,
    projectNumber: 'EST-2025-001',
    projectName: 'Downtown Office Building Renovation',
    estimateNumber: 'EST-2025-001',
    title: 'Downtown Office Building Renovation',
    clientName: 'Acme Construction',
    status: 'draft',
    submissionState: 'WILL_SUBMIT',
    outcomeState: 'UNKNOWN',
    priority: 'HIGH',
    dueDate: '2025-08-30',
    totalAmount: 2500000,
    estimatedValue: 2500000,
    finalValue: null,
    winProbability: 75,
    location: 'Los Angeles, CA',
    locationCity: 'Los Angeles',
    locationState: 'CA',
    trade: 'General Contractor',
    marketSector: 'Commercial',
    architect: 'ABC Architects',
    engineer: 'XYZ Engineering',
    propertyOwner: 'Building Owner LLC',
    projectInformation: 'Complete renovation of 10-story office building including HVAC, electrical, and interior finishes.',
    laborCost: 1000000,
    materialCost: 875000,
    equipmentCost: 250000,
    overhead: 250000,
    profit: 125000,
    profitMargin: 5,
    createdAt: '2025-08-01T09:00:00Z',
    updatedAt: '2025-08-13T14:30:00Z'
  },
  {
    id: 2,
    projectId: 2,
    projectNumber: 'EST-2025-002',
    projectName: 'Hospital Emergency Wing Addition',
    estimateNumber: 'EST-2025-002',
    title: 'Hospital Emergency Wing Addition',
    clientName: 'HealthCare Partners',
    status: 'pending',
    submissionState: 'CONSIDERING',
    outcomeState: 'UNKNOWN',
    priority: 'URGENT',
    dueDate: '2025-08-25',
    totalAmount: 4200000,
    estimatedValue: 4200000,
    finalValue: null,
    winProbability: 60,
    location: 'San Diego, CA',
    locationCity: 'San Diego',
    locationState: 'CA',
    trade: 'Medical Construction',
    marketSector: 'Healthcare',
    architect: 'Medical Design Group',
    engineer: 'Hospital Systems Engineering',
    propertyOwner: 'Regional Medical Center',
    projectInformation: 'New 3-story emergency wing addition with specialized medical equipment and systems.',
    laborCost: 1680000,
    materialCost: 1470000,
    equipmentCost: 420000,
    overhead: 420000,
    profit: 210000,
    profitMargin: 5,
    createdAt: '2025-08-05T10:15:00Z',
    updatedAt: '2025-08-13T16:45:00Z'
  },
  {
    id: 3,
    projectId: 3,
    projectNumber: 'EST-2025-003',
    projectName: 'Luxury Residential Complex',
    estimateNumber: 'EST-2025-003',
    title: 'Luxury Residential Complex',
    clientName: 'Premier Developers',
    status: 'submitted',
    submissionState: 'WILL_SUBMIT',
    outcomeState: 'UNKNOWN',
    priority: 'MEDIUM',
    dueDate: '2025-09-15',
    totalAmount: 8500000,
    estimatedValue: 8500000,
    finalValue: null,
    winProbability: 85,
    location: 'Beverly Hills, CA',
    locationCity: 'Beverly Hills',
    locationState: 'CA',
    trade: 'Luxury Construction',
    marketSector: 'Residential',
    architect: 'Elite Residential Design',
    engineer: 'Structural Excellence Inc',
    propertyOwner: 'Premium Living LLC',
    projectInformation: '50-unit luxury residential complex with high-end finishes, pool, and amenities.',
    laborCost: 3400000,
    materialCost: 2975000,
    equipmentCost: 850000,
    overhead: 850000,
    profit: 425000,
    profitMargin: 5,
    createdAt: '2025-07-20T08:30:00Z',
    updatedAt: '2025-08-13T11:20:00Z'
  }
];

// Get all estimates (with mock data fallback)
router.get('/', async (req, res) => {
  try {
    // Query database for estimates we are bidding (will_bid status and not archived)
    const result = await query(
      `SELECT 
        project_id,
        project_number,
        name,
        client,
        status,
        submission_state,
        outcome_state,
        priority,
        due_date,
        due_at,
        rom,
        win_probability,
        location,
        location_city,
        location_state,
        trade_name,
        market_sector,
        architect,
        engineer,
        property_owner,
        project_information,
        created_at,
        updated_at,
        invited_at,
        expected_start_at,
        expected_finish_at,
        contract_start_at,
        contract_duration,
        average_crew_size,
        estimating_hours,
        fee_percentage,
        profit_margin,
        final_value,
        follow_up_at,
        job_walk_at,
        rfis_due_at,
        project_size,
        is_nda_required,
        project_is_public,
        is_sealed_bidding,
        request_type,
        source,
        default_currency,
        owning_office_id
       FROM projects 
       WHERE (is_archived = false OR is_archived IS NULL)
       AND submission_state = 'WILL_SUBMIT'
       ORDER BY due_date ASC, created_at DESC`
    );

    const estimates = result.rows.map(row => ({
      id: row.project_id,
      projectId: row.project_id,
      projectNumber: row.project_number,
      projectName: row.name,
      estimateNumber: row.project_number || `EST-${row.project_id}`,
      title: row.name,
      clientName: row.client,
      status: row.outcome_state || 'pending',
      submissionState: row.submission_state,
      outcomeState: row.outcome_state,
      priority: row.priority,
      dueDate: row.due_at || row.due_date,
      totalAmount: parseFloat(row.rom || row.final_value || 0),
      estimatedValue: parseFloat(row.rom || 0),
      finalValue: parseFloat(row.final_value || 0),
      winProbability: parseFloat(row.win_probability || 0),
      location: row.location,
      locationCity: row.location_city,
      locationState: row.location_state,
      trade: row.trade_name,
      marketSector: row.market_sector,
      architect: row.architect,
      engineer: row.engineer,
      propertyOwner: row.property_owner,
      projectInformation: row.project_information,
      laborCost: parseFloat(row.rom || 0) * 0.4,
      materialCost: parseFloat(row.rom || 0) * 0.35,
      equipmentCost: parseFloat(row.rom || 0) * 0.1,
      overhead: parseFloat(row.rom || 0) * 0.1,
      profit: parseFloat(row.rom || 0) * (parseFloat(row.profit_margin || 0) / 100),
      profitMargin: parseFloat(row.profit_margin || 0),
      feePercentage: parseFloat(row.fee_percentage || 0),
      estimatingHours: parseFloat(row.estimating_hours || 0),
      contractDuration: row.contract_duration,
      averageCrewSize: row.average_crew_size,
      projectSize: parseFloat(row.project_size || 0),
      isNdaRequired: row.is_nda_required,
      projectIsPublic: row.project_is_public,
      isSealedBidding: row.is_sealed_bidding,
      requestType: row.request_type,
      source: row.source,
      defaultCurrency: row.default_currency,
      owningOffice: row.owning_office_id,
      version: 1,
      notes: row.project_information,
      createdBy: 1,
      approvedBy: null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      invitedAt: row.invited_at,
      expectedStartAt: row.expected_start_at,
      expectedFinishAt: row.expected_finish_at,
      contractStartAt: row.contract_start_at,
      followUpAt: row.follow_up_at,
      jobWalkAt: row.job_walk_at,
      rfisDueAt: row.rfis_due_at,
    }));

    res.json({
      success: true,
      data: estimates,
      message: `Retrieved ${estimates.length} estimates we are bidding from database (WILL_SUBMIT status, not archived)`
    });
  } catch (error) {
    console.error('Get estimates error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve estimates',
      error: error.message,
    });
  }
});

// Create estimate
router.post('/', async (req, res) => {
  try {
    const {
      projectId,
      estimateNumber,
      title,
      totalAmount = 0,
      laborCost = 0,
      materialCost = 0,
      equipmentCost = 0,
      overhead = 0,
      profit = 0,
      notes,
    } = req.body;

    // For now, return a mock response
    const newEstimate = {
      id: Date.now(), // Simple ID generation
      projectId,
      estimateNumber,
      title,
      totalAmount,
      laborCost,
      materialCost,
      equipmentCost,
      overhead,
      profit,
      notes,
      status: 'draft',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: req.user?.id || 1
    };

    res.status(201).json({
      success: true,
      data: newEstimate,
      message: 'Estimate created (demo mode)'
    });
  } catch (error) {
    console.error('Create estimate error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create estimate',
    });
  }
});

export default router;
