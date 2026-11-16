-- No existing private or previously displaced point is treated as a newly
-- confirmed public landmark. Owners can publish one explicitly afterwards.
ALTER TABLE products ADD COLUMN public_location geography(Point, 4326);
ALTER TABLE buy_requests ADD COLUMN public_location geography(Point, 4326);

-- New public locations are selected by the owner, never randomly displaced.
DROP TRIGGER products_approximate_location ON products;
DROP TRIGGER buy_requests_approximate_location ON buy_requests;
