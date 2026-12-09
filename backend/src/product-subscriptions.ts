import type { PoolClient } from 'pg';
import type { AuthUser } from './auth.js';
import { pool } from './db/client.js';
import { validateDemandSubscription } from './demand-subscriptions.js';
import { matchesDemandCriteria, RECEIPT_METHODS, type DemandCriteria, type MatchRequest } from './demand-matching.js';
import { verifiedSubscriptionCenter } from './delivery-geography.js';
import { listingPublicLocationSql } from './request-public-location.js';
import { getSettlement } from './settlements.js';
import { categoryFilterSql } from './category-filter.js';
import { MapService } from './map-service.js';

type Queryable = Pick<PoolClient, 'query'>;
type Subscription = DemandCriteria & { id: string; category: { id: string; name: string }; active: boolean; createdAt: Date };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const missing = () => ({ status: 404, body: { error: 'SUBSCRIPTION_NOT_FOUND', message: 'Підписку не знайдено' } });
const invalid = (fields: string[]) => ({ status: 400, body: { error: 'VALIDATION_ERROR', fields, message: 'Перевірте критерії підписки: ' + fields.join(', ') } });
const select = `SELECT s.id, json_build_object('id', c.id, 'name', c.name) AS category,
  'simple' AS "criteriaMode", s.country_codes AS "countryCodes", s.regions, s.settlement_codes AS "settlementCodes",
  s.district_name AS "districtName", s.district_region AS "districtRegion",
  CASE WHEN s.radius_km IS NOT NULL THEN json_build_object('latitude', s.center_latitude::float8, 'longitude', s.center_longitude::float8) END AS center,
  s.radius_km::float8 AS "radiusKm", s.active, s.created_at AS "createdAt"
  FROM product_subscriptions s JOIN categories c ON c.id = s.category_id`;
const dto = (row: Subscription) => ({ ...row, settlements: row.settlementCodes.map(getSettlement).filter(Boolean) });
const criteria = (row: Subscription): DemandCriteria => ({ ...row, criteriaMode: 'simple', countryCode: null, region: null, minQuantity: null, maxQuantity: null, unit: null, minPrice: null, maxPrice: null, currency: null, receiptMethods: [...RECEIPT_METHODS], deliveryOptions: null });
const publicProduct = (row: any): MatchRequest => {
  const place = getSettlement(row.settlement_code);
  return { countryCode: place ? 'UA' : null, region: place?.region ?? null, district: place?.district ?? null, settlementCode: place?.code ?? null,
    publicPoint: row.latitude == null || row.longitude == null ? null : { latitude: row.latitude, longitude: row.longitude }, verifiedPoint: Boolean(row.confirmation),
    quantity: null, unit: null, minPrice: null, maxPrice: null, currency: null, receiptMethod: null };
};
async function matching(row: Subscription, user: AuthUser, queryable: Queryable = pool) {
  const products = await queryable.query(`SELECT p.id, p.title, public_point.geo_zone, public_point.settlement_code, public_point.latitude::float8, public_point.longitude::float8, public_point.confirmation
    FROM products p JOIN users u ON u.id=p.owner_id JOIN categories c ON c.id=p.category_id AND c.is_active ${listingPublicLocationSql('p', 'geo_zone')}
    WHERE p.status='active' AND NOT p.moderation_hidden AND p.quantity > p.reserved_quantity AND p.owner_id <> $1 AND ${categoryFilterSql('p.category_id', 2)}
    ORDER BY p.created_at DESC, p.id DESC`, [user.id, row.category.id]);
  return products.rows.filter(product => matchesDemandCriteria(criteria(row), publicProduct(product)));
}
async function counted(row: Subscription, user: AuthUser, queryable?: Queryable) { return { ...dto(row), matchCount: (await matching(row, user, queryable)).length }; }
export async function listProductSubscriptions(user: AuthUser) {
  const result = await pool.query<Subscription>(`${select} WHERE s.user_id=$1 ORDER BY s.created_at DESC, s.id DESC`, [user.id]);
  return { status: 200, body: { subscriptions: await Promise.all(result.rows.map(row => counted(row, user))) } };
}
export async function getProductSubscription(user: AuthUser, id: string) {
  if (!uuid.test(id)) return missing();
  const result = await pool.query<Subscription>(`${select} WHERE s.id=$1 AND s.user_id=$2`, [id, user.id]);
  return result.rowCount ? { status: 200, body: { subscription: await counted(result.rows[0], user) } } : missing();
}
export async function saveProductSubscription(user: AuthUser, input: Record<string, unknown>, id?: string) {
  if (id && !uuid.test(id)) return missing();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = id ? (await client.query<Subscription>(`${select} WHERE s.id=$1 AND s.user_id=$2 FOR UPDATE OF s`, [id, user.id])).rows[0] : null;
    if (id && !current) { await client.query('ROLLBACK'); return missing(); }
    const merged = { criteriaMode: 'simple', categoryId: current?.category.id, countryCodes: current?.countryCodes ?? [], regions: current?.regions ?? [], settlementCodes: current?.settlementCodes ?? [], districtName: current?.districtName ?? null, districtRegion: current?.districtRegion ?? null, center: current?.center ?? null, radiusKm: current?.radiusKm ?? null, active: current?.active ?? true, ...input };
    const errors = validateDemandSubscription(merged);
    if (input.countryCode != null || input.region != null) errors.push('geography');
    if (merged.criteriaMode !== 'simple') errors.push('criteriaMode');
    if (errors.length) { await client.query('ROLLBACK'); return invalid(errors); }
    if (!(await client.query('SELECT 1 FROM categories WHERE id=$1 AND is_active', [merged.categoryId])).rowCount) { await client.query('ROLLBACK'); return invalid(['categoryId']); }
    if ((!current || ['center', 'countryCodes', 'regions', 'settlementCodes'].some(key => key in input)) && !await verifiedSubscriptionCenter(merged.center as Subscription['center'], merged.settlementCodes as string[], merged.regions as string[], merged.countryCodes as string[], true)) { await client.query('ROLLBACK'); return invalid(['center']); }
    const point = merged.center as Subscription['center'];
    const args = [merged.categoryId, merged.countryCodes, merged.regions, merged.settlementCodes, merged.districtName, merged.districtRegion, point?.latitude ?? null, point?.longitude ?? null, merged.radiusKm, merged.active, user.id];
    const result = id ? await client.query<{ id: string }>(`UPDATE product_subscriptions SET category_id=$1, country_codes=$2, regions=$3, settlement_codes=$4, district_name=$5, district_region=$6, center_latitude=$7, center_longitude=$8, radius_km=$9, active=$10, updated_at=now() WHERE user_id=$11 AND id=$12 RETURNING id`, [...args, id])
      : await client.query<{ id: string }>(`INSERT INTO product_subscriptions (category_id,country_codes,regions,settlement_codes,district_name,district_region,center_latitude,center_longitude,radius_km,active,user_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`, args);
    const row = (await client.query<Subscription>(`${select} WHERE s.id=$1`, [result.rows[0].id])).rows[0];
    const subscription = await counted(row, user, client);
    await client.query('COMMIT');
    return { status: id ? 200 : 201, body: { subscription } };
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export async function deleteProductSubscription(user: AuthUser, id: string) {
  if (!uuid.test(id)) return missing();
  const result = await pool.query('DELETE FROM product_subscriptions WHERE id=$1 AND user_id=$2', [id, user.id]);
  return result.rowCount ? { status: 204 } : missing();
}
export async function productSubscriptionMatches(user: AuthUser, id: string) {
  if (!uuid.test(id)) return missing();
  const result = await pool.query<Subscription>(`${select} WHERE s.id=$1 AND s.user_id=$2`, [id, user.id]);
  if (!result.rowCount) return missing();
  const rows = await matching(result.rows[0], user);
  const markers = rows.length ? await new MapService().findMarkers({ latitude: 49, longitude: 31 }, { nationwide: true, showProducts: true, showBuyRequests: false, productIds: rows.map(row => row.id) }) : [];
  const located = new Set(markers.map(item => item.id));
  return { status: 200, body: { subscription: dto(result.rows[0]), count: rows.length, markers, unmappedRequests: rows.filter(row => !located.has(row.id)).map(row => ({ id: row.id, title: row.title, geoArea: row.geo_zone, settlement: getSettlement(row.settlement_code) })) } };
}
export async function notifyProductSubscriptions(queryable: Queryable, productId: string) {
  const result = await queryable.query(`SELECT p.id,p.category_id,p.owner_id,p.created_at,public_point.settlement_code,public_point.latitude::float8,public_point.longitude::float8,public_point.confirmation
    FROM products p JOIN users u ON u.id=p.owner_id ${listingPublicLocationSql('p','geo_zone')}
    WHERE p.id=$1 AND p.status='active' AND NOT p.moderation_hidden AND p.quantity > p.reserved_quantity`, [productId]);
  if (!result.rowCount) return;
  const product = result.rows[0];
  const candidates = await queryable.query<Subscription>(`WITH RECURSIVE product_categories AS (SELECT id,parent_id FROM categories WHERE id=$1 AND is_active UNION SELECT c.id,c.parent_id FROM categories c JOIN product_categories child ON child.parent_id=c.id WHERE c.is_active) ${select} WHERE s.active AND s.user_id <> $2 AND s.category_id IN (SELECT id FROM product_categories) FOR SHARE OF s`, [product.category_id, product.owner_id]);
  const ids = candidates.rows.filter(subscription => matchesDemandCriteria(criteria(subscription), publicProduct(product))).map(subscription => subscription.id);
  if (!ids.length) return;
  await queryable.query(`INSERT INTO notifications(user_id,type,title,body,context,product_id,product_subscription_id)
    SELECT s.user_id,'system','Новий товар за вашою підпискою','Перегляньте новий товар.','buying',$1,s.id FROM product_subscriptions s WHERE s.id=ANY($2::uuid[])
    ON CONFLICT (product_subscription_id,product_id) WHERE product_subscription_id IS NOT NULL AND product_id IS NOT NULL DO NOTHING`, [productId, ids]);
}
