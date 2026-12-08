ALTER TABLE demand_subscriptions ADD COLUMN IF NOT EXISTS criteria_mode text NOT NULL DEFAULT 'legacy';
ALTER TABLE demand_subscriptions DROP CONSTRAINT IF EXISTS demand_subscriptions_criteria_mode_check;
ALTER TABLE demand_subscriptions ADD CONSTRAINT demand_subscriptions_criteria_mode_check CHECK (criteria_mode IN ('legacy', 'simple'));
ALTER TABLE demand_subscriptions ADD COLUMN IF NOT EXISTS district_name text;
ALTER TABLE demand_subscriptions ADD COLUMN IF NOT EXISTS district_region text;
ALTER TABLE demand_subscriptions DROP CONSTRAINT IF EXISTS subscription_geography_required;
ALTER TABLE demand_subscriptions ADD CONSTRAINT subscription_geography_required CHECK (
  country_code IS NOT NULL OR region IS NOT NULL OR cardinality(settlement_codes) > 0
  OR (criteria_mode = 'simple' AND center_latitude IS NOT NULL AND center_longitude IS NOT NULL AND radius_km IS NOT NULL)
  OR (criteria_mode = 'simple' AND district_name IS NOT NULL AND district_region IS NOT NULL)
);
