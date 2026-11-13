-- Store one randomly displaced point per listing. The original point is untouched.
ALTER TABLE products ADD COLUMN show_exact_location boolean NOT NULL DEFAULT false,
    ADD COLUMN approximate_location geography(Point, 4326);
ALTER TABLE buy_requests ADD COLUMN show_exact_location boolean NOT NULL DEFAULT false,
    ADD COLUMN approximate_location geography(Point, 4326);

CREATE FUNCTION listing_approximate_location(lat numeric, lon numeric)
RETURNS geography LANGUAGE plpgsql VOLATILE AS $$
DECLARE
    entropy bytea;
    bearing double precision;
    distance_m double precision;
BEGIN
    IF lat IS NULL OR lon IS NULL THEN RETURN NULL; END IF;
    entropy := gen_random_bytes(8);
    bearing := (get_byte(entropy, 0)::bigint * 16777216 + get_byte(entropy, 1) * 65536 + get_byte(entropy, 2) * 256 + get_byte(entropy, 3))::double precision / 4294967296 * 2 * pi();
    distance_m := 30 + (get_byte(entropy, 4)::bigint * 16777216 + get_byte(entropy, 5) * 65536 + get_byte(entropy, 6) * 256 + get_byte(entropy, 7))::double precision / 4294967296 * 70;
    RETURN ST_Project(ST_SetSRID(ST_MakePoint(lon::double precision, lat::double precision), 4326)::geography, distance_m, bearing);
END $$;

CREATE FUNCTION update_listing_approximate_location() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        NEW.approximate_location := listing_approximate_location(NEW.latitude, NEW.longitude);
    ELSIF NEW.latitude IS DISTINCT FROM OLD.latitude OR NEW.longitude IS DISTINCT FROM OLD.longitude THEN
        NEW.approximate_location := listing_approximate_location(NEW.latitude, NEW.longitude);
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER products_approximate_location BEFORE INSERT OR UPDATE OF latitude, longitude ON products
    FOR EACH ROW EXECUTE FUNCTION update_listing_approximate_location();
CREATE TRIGGER buy_requests_approximate_location BEFORE INSERT OR UPDATE OF latitude, longitude ON buy_requests
    FOR EACH ROW EXECUTE FUNCTION update_listing_approximate_location();

UPDATE products SET approximate_location = listing_approximate_location(latitude, longitude)
    WHERE approximate_location IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL;
UPDATE buy_requests SET approximate_location = listing_approximate_location(latitude, longitude)
    WHERE approximate_location IS NULL AND latitude IS NOT NULL AND longitude IS NOT NULL;

-- Some older profile-based listings had no coordinates of their own. Preserve
-- their discoverability without changing private fields or publishing the
-- profile point as the listing point.
UPDATE products p SET approximate_location = listing_approximate_location(u.public_latitude, u.public_longitude)
    FROM users u WHERE u.id = p.owner_id AND p.approximate_location IS NULL
      AND p.map_location_mode = 'profile' AND u.map_location_mode <> 'approximate'
      AND p.settlement_code IS NOT DISTINCT FROM u.settlement_code
      AND (NULLIF(p.geo_zone, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(p.geo_zone) = lower(u.location_display)))
      AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL;
UPDATE buy_requests r SET approximate_location = listing_approximate_location(u.public_latitude, u.public_longitude)
    FROM users u WHERE u.id = r.buyer_id AND r.approximate_location IS NULL
      AND r.map_location_mode = 'profile' AND u.map_location_mode <> 'approximate'
      AND r.settlement_code IS NOT DISTINCT FROM u.settlement_code
      AND (NULLIF(r.geo_area, '') IS NULL OR (NULLIF(u.location_display, '') IS NOT NULL AND lower(r.geo_area) = lower(u.location_display)))
      AND u.public_latitude IS NOT NULL AND u.public_longitude IS NOT NULL;
