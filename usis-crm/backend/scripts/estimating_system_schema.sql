-- =====================================================
-- SAGE SCM-INSPIRED ESTIMATING SYSTEM DATABASE SCHEMA
-- =====================================================
-- Comprehensive estimating system with CSI MasterFormat integration
-- and digital takeoff capabilities for USIS Construction CRM
-- =====================================================

-- CSI MasterFormat Cost Codes Table
-- Stores all CSI MasterFormat specifications as the exclusive source for cost codes
CREATE TABLE IF NOT EXISTS csi_cost_codes (
    id SERIAL PRIMARY KEY,
    code VARCHAR(10) NOT NULL UNIQUE, -- e.g., '033000'
    division VARCHAR(50) NOT NULL,    -- e.g., '03 Concrete'
    title VARCHAR(255) NOT NULL,      -- e.g., 'Cast-in-Place Concrete'
    description TEXT,                 -- Detailed description
    notes TEXT,                       -- Optional admin notes
    is_active BOOLEAN DEFAULT true,   -- For enabling/disabling codes
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for fast lookups
CREATE INDEX IF NOT EXISTS idx_csi_codes_code ON csi_cost_codes(code);
CREATE INDEX IF NOT EXISTS idx_csi_codes_division ON csi_cost_codes(division);
CREATE INDEX IF NOT EXISTS idx_csi_codes_active ON csi_cost_codes(is_active);

-- Enhanced Estimates Table
-- Builds on existing estimates functionality with SCM-inspired features
CREATE TABLE IF NOT EXISTS estimates (
    id SERIAL PRIMARY KEY,
    estimate_number VARCHAR(50) UNIQUE, -- Auto-generated estimate number
    project_id INTEGER REFERENCES projects(project_id),
    lead_id INTEGER,                  -- For estimates from leads
    name VARCHAR(255) NOT NULL,       -- Estimate name/title
    description TEXT,                 -- Estimate description
    status VARCHAR(20) DEFAULT 'draft', -- draft, pending, approved, rejected
    total_cost DECIMAL(12,2) DEFAULT 0.00,
    total_sell DECIMAL(12,2) DEFAULT 0.00,
    markup_percentage DECIMAL(5,2) DEFAULT 0.00,
    markup_amount DECIMAL(12,2) DEFAULT 0.00,
    created_by INTEGER REFERENCES users(id),
    approved_by INTEGER REFERENCES users(id),
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for estimates
CREATE INDEX IF NOT EXISTS idx_estimates_project ON estimates(project_id);
CREATE INDEX IF NOT EXISTS idx_estimates_status ON estimates(status);
CREATE INDEX IF NOT EXISTS idx_estimates_created_by ON estimates(created_by);

-- Estimate Line Items Table
-- Individual line items within estimates, linked to CSI cost codes
CREATE TABLE IF NOT EXISTS estimate_items (
    id SERIAL PRIMARY KEY,
    estimate_id INTEGER NOT NULL REFERENCES estimates(id) ON DELETE CASCADE,
    csi_code_id INTEGER NOT NULL REFERENCES csi_cost_codes(id),
    line_number INTEGER NOT NULL, -- Order within estimate
    description TEXT,             -- Custom description for this line
    quantity DECIMAL(12,3) NOT NULL DEFAULT 0,
    unit VARCHAR(20) NOT NULL,    -- SF, LF, EA, CY, etc.
    cost_rate DECIMAL(10,4) NOT NULL DEFAULT 0.00,
    sell_rate DECIMAL(10,4) NOT NULL DEFAULT 0.00,
    waste_percentage DECIMAL(5,2) DEFAULT 0.00,
    total_cost DECIMAL(12,2) GENERATED ALWAYS AS (quantity * cost_rate * (1 + waste_percentage/100)) STORED,
    total_sell DECIMAL(12,2) GENERATED ALWAYS AS (quantity * sell_rate * (1 + waste_percentage/100)) STORED,
    wbs_code VARCHAR(50),         -- Work Breakdown Structure code
    phase VARCHAR(100),           -- Project phase
    location VARCHAR(100),        -- Project location/area
    notes TEXT,                   -- Line item notes
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(estimate_id, line_number)
);

-- Create indexes for estimate items
CREATE INDEX IF NOT EXISTS idx_estimate_items_estimate ON estimate_items(estimate_id);
CREATE INDEX IF NOT EXISTS idx_estimate_items_csi_code ON estimate_items(csi_code_id);
CREATE INDEX IF NOT EXISTS idx_estimate_items_line_number ON estimate_items(estimate_id, line_number);

-- Estimate Templates Table
-- Reusable estimate templates for common project types
CREATE TABLE IF NOT EXISTS estimate_templates (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    category VARCHAR(100),        -- e.g., 'Residential', 'Commercial'
    created_by INTEGER NOT NULL REFERENCES users(id),
    is_public BOOLEAN DEFAULT false, -- Available to all users or just creator
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Template Line Items
-- Line items within templates
CREATE TABLE IF NOT EXISTS estimate_template_items (
    id SERIAL PRIMARY KEY,
    template_id INTEGER NOT NULL REFERENCES estimate_templates(id) ON DELETE CASCADE,
    csi_code_id INTEGER NOT NULL REFERENCES csi_cost_codes(id),
    line_number INTEGER NOT NULL,
    description TEXT,
    quantity DECIMAL(12,3) DEFAULT 1,
    unit VARCHAR(20) NOT NULL,
    cost_rate DECIMAL(10,4) DEFAULT 0.00,
    sell_rate DECIMAL(10,4) DEFAULT 0.00,
    waste_percentage DECIMAL(5,2) DEFAULT 0.00,
    wbs_code VARCHAR(50),
    phase VARCHAR(100),
    location VARCHAR(100),
    notes TEXT,
    
    UNIQUE(template_id, line_number)
);

-- Estimate Attachments Table
-- File attachments for estimates (specs, photos, etc.)
CREATE TABLE IF NOT EXISTS estimate_attachments (
    id SERIAL PRIMARY KEY,
    estimate_id INTEGER REFERENCES estimates(id) ON DELETE CASCADE,
    estimate_item_id INTEGER REFERENCES estimate_items(id) ON DELETE CASCADE, -- Optional: item-specific
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    file_size INTEGER,
    file_type VARCHAR(100),
    description TEXT,
    uploaded_by INTEGER NOT NULL REFERENCES users(id),
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Digital Takeoffs Table
-- Canvas-based quantity takeoff sessions
CREATE TABLE IF NOT EXISTS takeoffs (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    project_id INTEGER REFERENCES projects(project_id),
    lead_id INTEGER,
    estimate_id INTEGER REFERENCES estimates(id),
    drawing_file_id INTEGER REFERENCES estimate_attachments(id), -- Reference to uploaded drawing
    scale_factor DECIMAL(10,4) DEFAULT 1.0, -- e.g., 1 inch = 10 feet = 120.0
    scale_unit VARCHAR(20) DEFAULT 'feet',   -- feet, meters, etc.
    annotations JSONB,                       -- Canvas annotations and measurements
    created_by INTEGER NOT NULL REFERENCES users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for takeoffs
CREATE INDEX IF NOT EXISTS idx_takeoffs_project ON takeoffs(project_id);
CREATE INDEX IF NOT EXISTS idx_takeoffs_estimate ON takeoffs(estimate_id);
CREATE INDEX IF NOT EXISTS idx_takeoffs_created_by ON takeoffs(created_by);

-- Takeoff Items Table
-- Measured quantities from takeoff sessions
CREATE TABLE IF NOT EXISTS takeoff_items (
    id SERIAL PRIMARY KEY,
    takeoff_id INTEGER NOT NULL REFERENCES takeoffs(id) ON DELETE CASCADE,
    csi_code_id INTEGER NOT NULL REFERENCES csi_cost_codes(id),
    measurement_type VARCHAR(20) NOT NULL, -- 'area', 'length', 'count', 'volume'
    quantity DECIMAL(12,3) NOT NULL,
    unit VARCHAR(20) NOT NULL,              -- SF, LF, EA, CY, etc.
    annotation_id VARCHAR(50),              -- Reference to specific annotation in JSONB
    description TEXT,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for takeoff items
CREATE INDEX IF NOT EXISTS idx_takeoff_items_takeoff ON takeoff_items(takeoff_id);
CREATE INDEX IF NOT EXISTS idx_takeoff_items_csi_code ON takeoff_items(csi_code_id);

-- Takeoff to Estimate Mappings Table
-- Tracks relationships between takeoff items and estimate items
CREATE TABLE IF NOT EXISTS takeoff_estimate_mappings (
    id SERIAL PRIMARY KEY,
    takeoff_item_id INTEGER NOT NULL REFERENCES takeoff_items(id),
    estimate_item_id INTEGER NOT NULL REFERENCES estimate_items(id),
    quantity_used DECIMAL(12,3), -- Portion of takeoff quantity used
    mapping_notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(takeoff_item_id, estimate_item_id)
);

-- Estimate Versions Table
-- Track estimate changes for audit trail
CREATE TABLE IF NOT EXISTS estimate_versions (
    id SERIAL PRIMARY KEY,
    estimate_id INTEGER NOT NULL REFERENCES estimates(id),
    version_number INTEGER NOT NULL,
    data JSONB NOT NULL,          -- Complete estimate data snapshot
    changes_summary TEXT,         -- Summary of what changed
    modified_by INTEGER NOT NULL REFERENCES users(id),
    modified_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    
    UNIQUE(estimate_id, version_number)
);

-- =====================================================
-- FUNCTIONS AND TRIGGERS
-- =====================================================

-- Function to update estimate totals when items change
CREATE OR REPLACE FUNCTION update_estimate_totals()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE estimates 
    SET 
        total_cost = (
            SELECT COALESCE(SUM(total_cost), 0) 
            FROM estimate_items 
            WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
        ),
        total_sell = (
            SELECT COALESCE(SUM(total_sell), 0) 
            FROM estimate_items 
            WHERE estimate_id = COALESCE(NEW.estimate_id, OLD.estimate_id)
        ),
        updated_at = NOW()
    WHERE id = COALESCE(NEW.estimate_id, OLD.estimate_id);
    
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

-- Trigger to update estimate totals
DROP TRIGGER IF EXISTS trigger_update_estimate_totals ON estimate_items;
CREATE TRIGGER trigger_update_estimate_totals
    AFTER INSERT OR UPDATE OR DELETE ON estimate_items
    FOR EACH ROW
    EXECUTE FUNCTION update_estimate_totals();

-- Function to auto-generate estimate numbers
CREATE OR REPLACE FUNCTION generate_estimate_number()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.estimate_number IS NULL THEN
        NEW.estimate_number := 'EST-' || TO_CHAR(NOW(), 'YYYY') || '-' || 
                              LPAD(NEXTVAL('estimates_id_seq')::TEXT, 4, '0');
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-generate estimate numbers
DROP TRIGGER IF EXISTS trigger_generate_estimate_number ON estimates;
CREATE TRIGGER trigger_generate_estimate_number
    BEFORE INSERT ON estimates
    FOR EACH ROW
    EXECUTE FUNCTION generate_estimate_number();

-- Function to create estimate version on changes
CREATE OR REPLACE FUNCTION create_estimate_version()
RETURNS TRIGGER AS $$
DECLARE
    version_num INTEGER;
BEGIN
    -- Get next version number
    SELECT COALESCE(MAX(version_number), 0) + 1 
    INTO version_num
    FROM estimate_versions 
    WHERE estimate_id = NEW.id;
    
    -- Create version snapshot
    INSERT INTO estimate_versions (estimate_id, version_number, data, modified_by)
    VALUES (
        NEW.id,
        version_num,
        jsonb_build_object(
            'estimate', row_to_json(NEW),
            'timestamp', NOW()
        ),
        NEW.created_by
    );
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to create versions on estimate updates
DROP TRIGGER IF EXISTS trigger_create_estimate_version ON estimates;
CREATE TRIGGER trigger_create_estimate_version
    AFTER UPDATE ON estimates
    FOR EACH ROW
    EXECUTE FUNCTION create_estimate_version();

-- =====================================================
-- POPULATE CSI MASTERFORMAT CODES (SAMPLE)
-- =====================================================

-- Insert sample CSI MasterFormat divisions and common codes
INSERT INTO csi_cost_codes (code, division, title, description) VALUES
-- Division 01 - General Requirements
('010000', '01 General Requirements', 'General Requirements', 'Administrative and procedural requirements'),
('011000', '01 General Requirements', 'Summary', 'Project summary and requirements'),
('012000', '01 General Requirements', 'Price and Payment Procedures', 'Pricing and payment methodologies'),
('013000', '01 General Requirements', 'Administrative Requirements', 'Administrative and coordination requirements'),

-- Division 02 - Existing Conditions  
('020000', '02 Existing Conditions', 'Existing Conditions', 'Assessment and modification of existing conditions'),
('021000', '02 Existing Conditions', 'Selective Demolition', 'Selective removal of existing construction'),
('022000', '02 Existing Conditions', 'Site Preparation', 'Site clearing and preparation'),

-- Division 03 - Concrete
('030000', '03 Concrete', 'Concrete', 'Cast-in-place and precast concrete'),
('031000', '03 Concrete', 'Concrete Forming and Accessories', 'Forms, reinforcement, and accessories'),
('032000', '03 Concrete', 'Concrete Reinforcing', 'Reinforcing steel and accessories'),
('033000', '03 Concrete', 'Cast-in-Place Concrete', 'Site-cast concrete construction'),
('034000', '03 Concrete', 'Precast Concrete', 'Plant-cast concrete units'),

-- Division 04 - Masonry
('040000', '04 Masonry', 'Masonry', 'Brick, block, and stone construction'),
('041000', '04 Masonry', 'Masonry Accessories', 'Anchors, ties, and reinforcement'),
('042000', '04 Masonry', 'Unit Masonry', 'Brick, block, and tile construction'),

-- Division 05 - Metals
('050000', '05 Metals', 'Metals', 'Structural and miscellaneous metals'),
('051000', '05 Metals', 'Structural Metal Framing', 'Steel frame construction'),
('052000', '05 Metals', 'Metal Joists', 'Open web steel joists'),
('053000', '05 Metals', 'Metal Decking', 'Steel floor and roof decking'),

-- Division 06 - Wood, Plastics, and Composites
('060000', '06 Wood, Plastics, and Composites', 'Wood, Plastics, and Composites', 'Wood framing and finish carpentry'),
('061000', '06 Wood, Plastics, and Composites', 'Rough Carpentry', 'Structural wood framing'),
('062000', '06 Wood, Plastics, and Composites', 'Finish Carpentry', 'Architectural woodwork'),

-- Division 07 - Thermal and Moisture Protection
('070000', '07 Thermal and Moisture Protection', 'Thermal and Moisture Protection', 'Insulation, roofing, and waterproofing'),
('071000', '07 Thermal and Moisture Protection', 'Dampproofing and Waterproofing', 'Moisture protection systems'),
('072000', '07 Thermal and Moisture Protection', 'Thermal Protection', 'Insulation systems'),
('073000', '07 Thermal and Moisture Protection', 'Steep Slope Roofing', 'Shingle and tile roofing'),
('074000', '07 Thermal and Moisture Protection', 'Low Slope Roofing', 'Membrane roofing systems'),

-- Division 08 - Openings
('080000', '08 Openings', 'Openings', 'Doors, windows, and glazing'),
('081000', '08 Openings', 'Doors and Frames', 'Door systems and hardware'),
('082000', '08 Openings', 'Windows', 'Window systems and glazing'),
('083000', '08 Openings', 'Glazing', 'Glass and glazing systems'),

-- Division 09 - Finishes
('090000', '09 Finishes', 'Finishes', 'Interior and exterior finishes'),
('091000', '09 Finishes', 'Plaster and Gypsum Board', 'Wall and ceiling systems'),
('092000', '09 Finishes', 'Flooring', 'Floor covering systems'),
('093000', '09 Finishes', 'Tiling', 'Ceramic and stone tile'),
('094000', '09 Finishes', 'Painting and Coating', 'Paint and protective coatings'),

-- Division 10 - Specialties
('100000', '10 Specialties', 'Specialties', 'Manufactured specialties'),
('101000', '10 Specialties', 'Information Specialties', 'Signs and displays'),
('102000', '10 Specialties', 'Interior Specialties', 'Compartments and accessories'),

-- Division 11 - Equipment
('110000', '11 Equipment', 'Equipment', 'Specialized equipment'),
('111000', '11 Equipment', 'Commercial Equipment', 'Food service and retail equipment'),
('112000', '11 Equipment', 'Residential Equipment', 'Residential appliances'),

-- Division 12 - Furnishings
('120000', '12 Furnishings', 'Furnishings', 'Furniture and fixtures'),
('121000', '12 Furnishings', 'Furniture', 'Built-in and moveable furniture'),
('122000', '12 Furnishings', 'Window Treatments', 'Blinds, shades, and curtains')

ON CONFLICT (code) DO NOTHING;

-- =====================================================
-- VIEWS FOR REPORTING
-- =====================================================

-- View for estimate summary with CSI division totals
CREATE OR REPLACE VIEW estimate_summary AS
SELECT 
    e.id,
    e.estimate_number,
    e.name,
    e.status,
    e.total_cost,
    e.total_sell,
    e.markup_percentage,
    p.name as project_name,
    u.first_name || ' ' || u.last_name as created_by_name,
    COUNT(ei.id) as line_item_count,
    array_agg(DISTINCT c.division) as divisions_used
FROM estimates e
LEFT JOIN projects p ON e.project_id = p.project_id
LEFT JOIN users u ON e.created_by = u.id
LEFT JOIN estimate_items ei ON e.id = ei.estimate_id
LEFT JOIN csi_cost_codes c ON ei.csi_code_id = c.id
GROUP BY e.id, e.estimate_number, e.name, e.status, e.total_cost, e.total_sell, 
         e.markup_percentage, p.name, u.first_name, u.last_name;

-- View for takeoff summary
CREATE OR REPLACE VIEW takeoff_summary AS
SELECT 
    t.id,
    t.name,
    p.name as project_name,
    COUNT(ti.id) as item_count,
    SUM(CASE WHEN ti.measurement_type = 'area' THEN ti.quantity ELSE 0 END) as total_area,
    SUM(CASE WHEN ti.measurement_type = 'length' THEN ti.quantity ELSE 0 END) as total_length,
    SUM(CASE WHEN ti.measurement_type = 'count' THEN ti.quantity ELSE 0 END) as total_count,
    t.created_at
FROM takeoffs t
LEFT JOIN projects p ON t.project_id = p.project_id
LEFT JOIN takeoff_items ti ON t.id = ti.takeoff_id
GROUP BY t.id, t.name, p.name, t.created_at;

-- =====================================================
-- COMMENTS FOR DOCUMENTATION
-- =====================================================

COMMENT ON TABLE csi_cost_codes IS 'CSI MasterFormat specifications - exclusive source for cost codes';
COMMENT ON TABLE estimates IS 'Main estimates table with SCM-inspired functionality';
COMMENT ON TABLE estimate_items IS 'Line items within estimates, linked to CSI codes';
COMMENT ON TABLE estimate_templates IS 'Reusable estimate templates for common project types';
COMMENT ON TABLE takeoffs IS 'Digital quantity takeoff sessions with canvas annotations';
COMMENT ON TABLE takeoff_items IS 'Measured quantities from takeoff sessions';
COMMENT ON TABLE takeoff_estimate_mappings IS 'Links takeoff quantities to estimate line items';

COMMENT ON COLUMN estimate_items.total_cost IS 'Calculated as quantity * cost_rate * (1 + waste_percentage/100)';
COMMENT ON COLUMN estimate_items.total_sell IS 'Calculated as quantity * sell_rate * (1 + waste_percentage/100)';
COMMENT ON COLUMN takeoffs.annotations IS 'JSON storage for canvas annotations and measurements';
COMMENT ON COLUMN takeoffs.scale_factor IS 'Scale conversion factor (e.g., 1 inch = 120 for 1"=10'')';
