ALTER TABLE products ADD COLUMN public_settlement_confirmation text;
ALTER TABLE buy_requests ADD COLUMN public_settlement_confirmation text;

-- Migration 072 accepted only points checked against a trusted polygon.
UPDATE products SET public_settlement_confirmation = 'polygon' WHERE public_settlement_code IS NOT NULL;
UPDATE buy_requests SET public_settlement_confirmation = 'polygon' WHERE public_settlement_code IS NOT NULL;

ALTER TABLE products ADD CONSTRAINT products_public_settlement_confirmation_check CHECK (public_settlement_confirmation IS NULL OR public_settlement_confirmation IN ('polygon', 'reverse', 'owner'));
ALTER TABLE buy_requests ADD CONSTRAINT buy_requests_public_settlement_confirmation_check CHECK (public_settlement_confirmation IS NULL OR public_settlement_confirmation IN ('polygon', 'reverse', 'owner'));
