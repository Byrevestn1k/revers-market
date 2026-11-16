-- The owner-selected public landmark is the only public listing point.
-- Keep original private coordinates and all commercial records unchanged.
DROP FUNCTION IF EXISTS update_listing_approximate_location();
DROP FUNCTION IF EXISTS owner_approximate_location(uuid, numeric, numeric);
DROP FUNCTION IF EXISTS listing_approximate_location(numeric, numeric);
DROP TABLE IF EXISTS owner_public_locations;
ALTER TABLE products DROP COLUMN IF EXISTS approximate_location, DROP COLUMN IF EXISTS show_exact_location;
ALTER TABLE buy_requests DROP COLUMN IF EXISTS approximate_location, DROP COLUMN IF EXISTS show_exact_location;
