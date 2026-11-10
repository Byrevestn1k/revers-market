import { pool } from '../db/client.js';

type Period = { from: string; to: string };
type CategoryRow = { category: string; products: number; requests: number; unanswered: number; answered: number; withDeal: number; sellers: number; responseRate: number | null; dealRate: number | null; daily: { date: string; products: number; requests: number }[] };
const cache = new Map<string, { expires: number; rows: CategoryRow[] }>();

// Only top-level branches are returned: each listing belongs to one branch.
export async function categoryAnalytics(period: Period, categoryId: string | null = null): Promise<CategoryRow[]> {
  const key = JSON.stringify([period, categoryId]);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.rows;
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SET LOCAL statement_timeout='5000ms'");
    // This report's high estimated cost otherwise triggers expensive JIT compilation
    // even for small cohorts; limit the setting to this read-only transaction.
    await db.query('SET LOCAL jit=off');
    const result = await db.query(`WITH RECURSIVE tree AS (
      SELECT id, id AS root_id FROM categories WHERE ($3::uuid IS NULL AND parent_id IS NULL) OR id=$3::uuid
      UNION ALL SELECT c.id, t.root_id FROM categories c JOIN tree t ON c.parent_id=t.id
    ), events AS (
      SELECT t.root_id, p.created_at, 'product' AS kind, p.owner_id AS actor,
        false AS answered, false AS has_deal
      FROM products p JOIN tree t ON t.id=p.category_id WHERE p.created_at >= $1 AND p.created_at < $2
      UNION ALL
      SELECT t.root_id, r.created_at, 'request', r.buyer_id,
        EXISTS(SELECT 1 FROM offers o WHERE o.buy_request_id=r.id AND o.status <> 'draft'),
        EXISTS(SELECT 1 FROM orders d WHERE d.buy_request_id=r.id)
      FROM buy_requests r JOIN tree t ON t.id=r.category_id WHERE r.created_at >= $1 AND r.created_at < $2
    ), totals AS (
      SELECT root_id, count(*) FILTER (WHERE kind='product')::int AS products,
        count(*) FILTER (WHERE kind='request')::int AS requests,
        count(*) FILTER (WHERE kind='request' AND NOT answered)::int AS unanswered,
        count(*) FILTER (WHERE kind='request' AND answered)::int AS answered,
        count(*) FILTER (WHERE kind='request' AND has_deal)::int AS with_deal,
        count(DISTINCT actor) FILTER (WHERE kind='product')::int AS sellers
      FROM events GROUP BY root_id
    ), daily AS (
      SELECT root_id, to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS day,
        count(*) FILTER (WHERE kind='product')::int AS products,
        count(*) FILTER (WHERE kind='request')::int AS requests
      FROM events GROUP BY root_id, 2
    ) SELECT c.name AS category, totals.*,
      COALESCE((SELECT json_agg(json_build_object('date', day, 'products', products, 'requests', requests) ORDER BY day)
        FROM daily d WHERE d.root_id=totals.root_id), '[]'::json) AS daily
      FROM totals JOIN categories c ON c.id=totals.root_id ORDER BY totals.requests DESC, c.name`, [period.from, period.to, categoryId]);
    await db.query('COMMIT');
    const rows: CategoryRow[] = result.rows.map(r => ({ category: r.category, products: r.products, requests: r.requests,
      unanswered: r.unanswered, answered: r.answered, withDeal: r.with_deal, sellers: r.sellers,
      responseRate: r.requests ? 100 * r.answered / r.requests : null,
      dealRate: r.requests ? 100 * r.with_deal / r.requests : null, daily: r.daily }));
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 60_000, rows });
    return rows;
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
