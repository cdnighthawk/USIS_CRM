-- Sample CRM Leads Data
-- This file contains sample lead projects for testing

INSERT INTO projects (
  project_id, name, client, status, submission_state, 
  created_at, updated_at
) VALUES
  (91352, 'Publix Deerwood Village', 'Benning Construction', 'undecided', 'DECLINED', NOW(), NOW()),
  (96029, 'Big Lots - Sallisaw, OK', 'Mooring USA', 'undecided', 'UNDECIDED', NOW(), NOW()),
  (96031, 'Crush Yard Orlando - Kissimmee (T.I.)', 'MEC General Contractors', 'undecided', 'UNDECIDED', NOW(), NOW()),
  (96030, 'Crush Yard Orlando - Kissimmee (T.I.)', 'MEC General Contractors', 'undecided', 'UNDECIDED', NOW(), NOW()),
  (96028, 'Ferguson Enterprise Inc- Renovation - Bid Date Moved to 1/18/24', 'Duffey Southeast', 'undecided', 'UNDECIDED', NOW(), NOW());

-- Summary: 5 sample leads loaded
-- - 1 DECLINED (Publix)
-- - 4 UNDECIDED (Big Lots, Crush Yard x2, Ferguson)
