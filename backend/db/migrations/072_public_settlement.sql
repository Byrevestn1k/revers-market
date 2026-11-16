-- Existing 071 landmarks have no independently verified settlement binding.
-- Keep them for owner confirmation, but never infer it from delivery fields.
ALTER TABLE products ADD COLUMN public_settlement_code text;
ALTER TABLE buy_requests ADD COLUMN public_settlement_code text;
ALTER TABLE products ADD COLUMN public_settlement_name text;
ALTER TABLE buy_requests ADD COLUMN public_settlement_name text;
