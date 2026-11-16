-- Private lookup: one stable public point for each owner's exact stored point.
CREATE TABLE owner_public_locations (
    owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    latitude numeric(9, 6) NOT NULL,
    longitude numeric(9, 6) NOT NULL,
    approximate_location geography(Point, 4326) NOT NULL,
    PRIMARY KEY (owner_id, latitude, longitude)
);

-- Preserve one of the existing random points for each historical key.
-- Profile-only legacy rows qualify only when their existing point still lies
-- within the expected displacement of the explicitly public profile point.
WITH candidates AS (
    SELECT p.owner_id, p.latitude, p.longitude, p.approximate_location, 0 AS priority, p.id
      FROM products p WHERE p.latitude IS NOT NULL AND p.longitude IS NOT NULL AND p.approximate_location IS NOT NULL
        AND ST_Distance(p.approximate_location, ST_SetSRID(ST_MakePoint(p.longitude::float8, p.latitude::float8), 4326)::geography) BETWEEN 29 AND 101
    UNION ALL
    SELECT r.buyer_id, r.latitude, r.longitude, r.approximate_location, 0, r.id
      FROM buy_requests r WHERE r.latitude IS NOT NULL AND r.longitude IS NOT NULL AND r.approximate_location IS NOT NULL
        AND ST_Distance(r.approximate_location, ST_SetSRID(ST_MakePoint(r.longitude::float8, r.latitude::float8), 4326)::geography) BETWEEN 29 AND 101
    UNION ALL
    SELECT p.owner_id, u.public_latitude, u.public_longitude, p.approximate_location, 1, p.id
      FROM products p JOIN users u ON u.id = p.owner_id
      WHERE (p.latitude IS NULL OR p.longitude IS NULL) AND p.map_location_mode = 'profile'
        AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
        AND p.settlement_code IS NOT DISTINCT FROM u.settlement_code
        AND (NULLIF(p.geo_zone, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(p.geo_zone) = lower(u.location_display)))
        AND p.approximate_location IS NOT NULL AND ST_Distance(p.approximate_location, ST_SetSRID(ST_MakePoint(u.public_longitude::float8, u.public_latitude::float8), 4326)::geography) BETWEEN 29 AND 101
    UNION ALL
    SELECT r.buyer_id, u.public_latitude, u.public_longitude, r.approximate_location, 1, r.id
      FROM buy_requests r JOIN users u ON u.id = r.buyer_id
      WHERE (r.latitude IS NULL OR r.longitude IS NULL) AND r.map_location_mode = 'profile'
        AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
        AND r.settlement_code IS NOT DISTINCT FROM u.settlement_code
        AND (NULLIF(r.geo_area, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(r.geo_area) = lower(u.location_display)))
        AND r.approximate_location IS NOT NULL AND ST_Distance(r.approximate_location, ST_SetSRID(ST_MakePoint(u.public_longitude::float8, u.public_latitude::float8), 4326)::geography) BETWEEN 29 AND 101
)
INSERT INTO owner_public_locations (owner_id, latitude, longitude, approximate_location)
SELECT DISTINCT ON (owner_id, latitude, longitude) owner_id, latitude, longitude, approximate_location
FROM candidates ORDER BY owner_id, latitude, longitude, priority, id;

INSERT INTO owner_public_locations (owner_id, latitude, longitude, approximate_location)
SELECT owner_id, latitude, longitude, listing_approximate_location(latitude, longitude)
FROM (
    SELECT owner_id, latitude, longitude FROM products WHERE latitude IS NOT NULL AND longitude IS NOT NULL
    UNION SELECT buyer_id, latitude, longitude FROM buy_requests WHERE latitude IS NOT NULL AND longitude IS NOT NULL
    UNION SELECT p.owner_id, u.public_latitude, u.public_longitude FROM products p JOIN users u ON u.id = p.owner_id
      WHERE (p.latitude IS NULL OR p.longitude IS NULL) AND p.approximate_location IS NOT NULL AND p.map_location_mode = 'profile'
        AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
        AND p.settlement_code IS NOT DISTINCT FROM u.settlement_code
        AND (NULLIF(p.geo_zone, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(p.geo_zone) = lower(u.location_display)))
    UNION SELECT r.buyer_id, u.public_latitude, u.public_longitude FROM buy_requests r JOIN users u ON u.id = r.buyer_id
      WHERE (r.latitude IS NULL OR r.longitude IS NULL) AND r.approximate_location IS NOT NULL AND r.map_location_mode = 'profile'
        AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
        AND r.settlement_code IS NOT DISTINCT FROM u.settlement_code
        AND (NULLIF(r.geo_area, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(r.geo_area) = lower(u.location_display)))
) points
ON CONFLICT (owner_id, latitude, longitude) DO NOTHING;

UPDATE products p SET approximate_location = x.approximate_location FROM owner_public_locations x
 WHERE x.owner_id = p.owner_id AND x.latitude = p.latitude AND x.longitude = p.longitude;
UPDATE buy_requests r SET approximate_location = x.approximate_location FROM owner_public_locations x
 WHERE x.owner_id = r.buyer_id AND x.latitude = r.latitude AND x.longitude = r.longitude;

-- Retain the already approved profile fallback without copying its exact point.
UPDATE products p SET approximate_location = x.approximate_location FROM users u, owner_public_locations x
 WHERE u.id = p.owner_id AND x.owner_id = p.owner_id AND x.latitude = u.public_latitude AND x.longitude = u.public_longitude
   AND (p.latitude IS NULL OR p.longitude IS NULL) AND p.map_location_mode = 'profile' AND u.map_location_mode <> 'approximate'
   AND p.settlement_code IS NOT DISTINCT FROM u.settlement_code
   AND (NULLIF(p.geo_zone, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(p.geo_zone) = lower(u.location_display)))
   AND p.approximate_location IS NOT NULL;
UPDATE buy_requests r SET approximate_location = x.approximate_location FROM users u, owner_public_locations x
 WHERE u.id = r.buyer_id AND x.owner_id = r.buyer_id AND x.latitude = u.public_latitude AND x.longitude = u.public_longitude
   AND (r.latitude IS NULL OR r.longitude IS NULL) AND r.map_location_mode = 'profile' AND u.map_location_mode <> 'approximate'
   AND r.settlement_code IS NOT DISTINCT FROM u.settlement_code
   AND (NULLIF(r.geo_area, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(r.geo_area) = lower(u.location_display)))
   AND r.approximate_location IS NOT NULL;

-- A profile-only point can no longer be verified if profile sharing was
-- revoked or its settlement no longer matches. Fail closed in that case.
UPDATE products p SET approximate_location = NULL
 WHERE (p.latitude IS NULL OR p.longitude IS NULL) AND p.approximate_location IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = p.owner_id AND p.map_location_mode = 'profile'
     AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
     AND p.settlement_code IS NOT DISTINCT FROM u.settlement_code
     AND (NULLIF(p.geo_zone, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(p.geo_zone) = lower(u.location_display))));
UPDATE buy_requests r SET approximate_location = NULL
 WHERE (r.latitude IS NULL OR r.longitude IS NULL) AND r.approximate_location IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = r.buyer_id AND r.map_location_mode = 'profile'
     AND u.map_location_mode <> 'approximate' AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL
     AND r.settlement_code IS NOT DISTINCT FROM u.settlement_code
     AND (NULLIF(r.geo_area, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(r.geo_area) = lower(u.location_display))));

CREATE FUNCTION owner_approximate_location(owner uuid, lat numeric, lon numeric) RETURNS geography LANGUAGE plpgsql AS $$
DECLARE result geography;
BEGIN
    IF lat IS NULL OR lon IS NULL THEN RETURN NULL; END IF;
    SELECT approximate_location INTO result FROM owner_public_locations
      WHERE owner_id = owner AND latitude = lat AND longitude = lon;
    IF FOUND THEN RETURN result; END IF;
    INSERT INTO owner_public_locations (owner_id, latitude, longitude, approximate_location)
      VALUES (owner, lat, lon, listing_approximate_location(lat, lon))
      ON CONFLICT (owner_id, latitude, longitude) DO UPDATE
        SET approximate_location = owner_public_locations.approximate_location
      RETURNING approximate_location INTO result;
    RETURN result;
END $$;

CREATE OR REPLACE FUNCTION update_listing_approximate_location() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE owner uuid; owner_changed boolean := false;
BEGIN
    IF TG_TABLE_NAME = 'products' THEN owner := NEW.owner_id; ELSE owner := NEW.buyer_id; END IF;
    IF TG_OP = 'UPDATE' THEN
        IF TG_TABLE_NAME = 'products' THEN owner_changed := NEW.owner_id IS DISTINCT FROM OLD.owner_id;
        ELSE owner_changed := NEW.buyer_id IS DISTINCT FROM OLD.buyer_id; END IF;
    END IF;
    IF TG_OP = 'INSERT' THEN
        NEW.approximate_location := owner_approximate_location(owner, NEW.latitude, NEW.longitude);
    ELSIF NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude OR owner_changed THEN
        NEW.approximate_location := owner_approximate_location(owner, NEW.latitude, NEW.longitude);
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER products_approximate_location ON products;
CREATE TRIGGER products_approximate_location BEFORE INSERT OR UPDATE OF latitude, longitude, owner_id ON products
 FOR EACH ROW EXECUTE FUNCTION update_listing_approximate_location();
DROP TRIGGER buy_requests_approximate_location ON buy_requests;
CREATE TRIGGER buy_requests_approximate_location BEFORE INSERT OR UPDATE OF latitude, longitude, buyer_id ON buy_requests
 FOR EACH ROW EXECUTE FUNCTION update_listing_approximate_location();
