ALTER TABLE products ADD COLUMN IF NOT EXISTS delivery_location_archive jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE buy_requests ADD COLUMN IF NOT EXISTS delivery_location_archive jsonb NOT NULL DEFAULT '[]'::jsonb;
