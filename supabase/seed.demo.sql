-- ==============================================================================
-- RentLedger — Clearly Labelled DEMO Seed Data (6 Sample Houses)
-- DO NOT use real tenant names, phone numbers, or real payment records here.
-- Replace with real data via the Admin Dashboard / Onboarding Flow.
-- ==============================================================================

INSERT INTO public.houses (house_number, house_name, monthly_rent, due_day, address, occupancy_status, notes)
VALUES
  ('H-101', 'Sample House 101 (Ground Floor)', 8000.00, 5, 'Demo Lane, Block A - Unit 101', 'occupied', 'Sample record for onboarding'),
  ('H-102', 'Sample House 102 (Ground Floor)', 8500.00, 5, 'Demo Lane, Block A - Unit 102', 'occupied', 'Sample record for onboarding'),
  ('H-201', 'Sample House 201 (First Floor)',  9000.00, 5, 'Demo Lane, Block A - Unit 201', 'occupied', 'Sample record for onboarding'),
  ('H-202', 'Sample House 202 (First Floor)',  8000.00, 7, 'Demo Lane, Block A - Unit 202', 'occupied', 'Sample record for onboarding'),
  ('H-301', 'Sample House 301 (Second Floor)', 7500.00, 10, 'Demo Lane, Block A - Unit 301', 'occupied', 'Sample record for onboarding'),
  ('H-302', 'Sample House 302 (Second Floor)', 9500.00, 5, 'Demo Lane, Block A - Unit 302', 'vacant',   'Sample vacant unit')
ON CONFLICT (house_number) DO NOTHING;

-- Note: Profiles and Auth users must be created via Supabase Auth (Phone OTP)
-- first, then linked in public.profiles and public.tenants. See SETUP_GUIDE.md.
