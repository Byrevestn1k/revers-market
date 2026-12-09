CREATE TABLE product_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id uuid NOT NULL REFERENCES categories(id),
    country_codes text[] NOT NULL DEFAULT '{}',
    regions text[] NOT NULL DEFAULT '{}',
    settlement_codes text[] NOT NULL DEFAULT '{}',
    district_name text,
    district_region text,
    center_latitude numeric,
    center_longitude numeric,
    radius_km numeric,
    active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((center_latitude IS NULL AND center_longitude IS NULL AND radius_km IS NULL) OR (center_latitude IS NOT NULL AND center_longitude IS NOT NULL AND radius_km IS NOT NULL AND center_latitude BETWEEN -90 AND 90 AND center_longitude BETWEEN -180 AND 180 AND radius_km BETWEEN 1 AND 200)),
    CHECK ((district_name IS NULL) = (district_region IS NULL))
);
CREATE INDEX product_subscriptions_owner_idx ON product_subscriptions(user_id, created_at DESC, id DESC);
CREATE INDEX product_subscriptions_category_idx ON product_subscriptions(category_id) WHERE active;
ALTER TABLE notifications ADD COLUMN product_id uuid REFERENCES products(id) ON DELETE SET NULL;
ALTER TABLE notifications ADD COLUMN product_subscription_id uuid REFERENCES product_subscriptions(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX notifications_product_subscription_unique ON notifications (product_subscription_id, product_id) WHERE product_subscription_id IS NOT NULL AND product_id IS NOT NULL;
