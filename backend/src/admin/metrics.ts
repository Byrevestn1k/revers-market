import { pool } from '../db/client.js';

export const metricDefinitions = [
  { id: 'users', label: 'Нові реєстрації', description: 'Наявні користувачі, створені в обраному періоді.' },
  { id: 'products', label: 'Створені товари', description: 'Наявні товари, створені в обраному періоді. Товар не дорівнює угоді.' },
  { id: 'requests', label: 'Створені запити', description: 'Наявні Buy Request, створені в обраному періоді.' },
  { id: 'offers', label: 'Створені пропозиції', description: 'Наявні Seller Offer, створені в обраному періоді.' },
  { id: 'deals', label: 'Створені угоди', description: 'Наявні Deal, створені в обраному періоді; часткові угоди рахуються окремо.' },
  { id: 'completedDeals', label: 'Завершені угоди зі створених', description: 'Угоди, створені в обраному періоді, які на момент звіту мають статус завершених; це не дата завершення. Часткові угоди рахуються окремо.' },
  { id: 'cancelledDeals', label: 'Скасовані угоди зі створених', description: 'Угоди, створені в обраному періоді, які на момент звіту мають статус скасованих; це не дата скасування.' },
  { id: 'requestResponseRate', label: 'Запити з відповіддю, %', unit: '%', description: '100 × запити періоду з хоча б однією нечернетковою пропозицією на момент звіту / усі запити періоду. Один запит рахується один раз.' },
  { id: 'offerAcceptanceRate', label: 'Пропозиції з прийняттям, %', unit: '%', description: '100 × пропозиції періоду з accepted_quantity > 0 / нечернеткові пропозиції періоду. Часткове прийняття рахується один раз.' },
  { id: 'dau', label: 'DAU', description: 'Даних поки немає: last_seen_at не є історією активності.' },
  { id: 'unansweredRequests', label: 'Запити без пропозицій', description: 'Запити періоду без нечернеткової пропозиції на момент звіту.' },
  { id: 'answeredRequests', label: 'Запити з пропозиціями', description: 'Запити періоду з принаймні однією нечернетковою пропозицією на момент звіту.' },
  { id: 'requestsWithAcceptedOffer', label: 'Запити з прийнятою пропозицією', description: 'Запити періоду з принаймні однією пропозицією, яка зараз має прийняту кількість понад нуль.' },
  { id: 'meanOffers', label: 'Середня кількість пропозицій', description: 'Нечернеткові пропозиції на запит періоду, включно із запитами без пропозицій.' },
  { id: 'medianOffers', label: 'Медіанна кількість пропозицій', description: 'Медіана пропозицій на запит періоду, включно з нульовими значеннями.' },
  { id: 'firstOfferHours', label: 'Час до першої пропозиції', unit: 'год', description: 'Недоступний: час відправлення не зберігається для всіх пропозицій.' },
  { id: 'requestsWithDeal', label: 'Запити з угодою', description: 'Запити періоду з принаймні однією угодою; кожен запит рахується один раз.' },
  { id: 'requestsWithCompletedDeal', label: 'Запити із завершеною угодою', description: 'Запити періоду з принаймні однією завершеною угодою; часткове завершення не означає повного виконання запиту.' },
] as const;

type Dashboard = { period: { from: string; to: string }; categoryId: string | null; metrics: { id: string; label: string; description: string; value: number | null; unit?: string }[]; series: Record<string, unknown>[]; generatedAt: string };
const cache = new Map<string, { expires: number; data: Dashboard }>();

export function parsePeriod(from: unknown, to: unknown) {
  const end = to === undefined ? new Date() : typeof to === 'string' ? new Date(to) : new Date(NaN);
  const start = from === undefined ? new Date(end.getTime() - 30 * 86400_000) : typeof from === 'string' ? new Date(from) : new Date(NaN);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end || end.getTime() - start.getTime() > 93 * 86400_000 || end.getTime() > Date.now() + 86400_000) return null;
  return { from: start.toISOString(), to: end.toISOString() };
}

export async function dashboard(period: { from: string; to: string }, categoryId: string | null = null): Promise<Dashboard> {
  const key = JSON.stringify([period, categoryId]);
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    await db.query("SET LOCAL statement_timeout='5000ms'");
    const series = await db.query(`WITH RECURSIVE selected_categories AS (
      SELECT id FROM categories WHERE id=$3::uuid UNION ALL SELECT c.id FROM categories c JOIN selected_categories s ON c.parent_id=s.id
    ), events AS (
      SELECT created_at,'users' AS kind,NULL::text AS deal_status FROM users WHERE created_at >= $1 AND created_at < $2
      UNION ALL SELECT created_at,'products',NULL::text FROM products WHERE created_at >= $1 AND created_at < $2 AND ($3::uuid IS NULL OR category_id IN (SELECT id FROM selected_categories))
      UNION ALL SELECT created_at,'requests',NULL::text FROM buy_requests WHERE created_at >= $1 AND created_at < $2 AND ($3::uuid IS NULL OR category_id IN (SELECT id FROM selected_categories))
      UNION ALL SELECT o.created_at,'offers',NULL::text FROM offers o JOIN buy_requests r ON r.id=o.buy_request_id WHERE o.created_at >= $1 AND o.created_at < $2 AND ($3::uuid IS NULL OR r.category_id IN (SELECT id FROM selected_categories))
      UNION ALL SELECT d.created_at,'deals',d.status::text FROM orders d WHERE d.created_at >= $1 AND d.created_at < $2 AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM buy_requests r WHERE r.id=d.buy_request_id AND r.category_id IN (SELECT id FROM selected_categories)) OR (d.buy_request_id IS NULL AND EXISTS (SELECT 1 FROM order_items i JOIN products p ON p.id=i.product_id WHERE i.order_id=d.id AND p.category_id IN (SELECT id FROM selected_categories))))
    ) SELECT to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD') AS date,
      count(*) FILTER(WHERE kind='users')::int AS users,
      count(*) FILTER(WHERE kind='products')::int AS products,
      count(*) FILTER(WHERE kind='requests')::int AS requests,
      count(*) FILTER(WHERE kind='offers')::int AS offers,
      count(*) FILTER(WHERE kind='deals')::int AS deals,
      count(*) FILTER(WHERE kind='deals' AND deal_status='completed')::int AS "completedDeals",
      count(*) FILTER(WHERE kind='deals' AND deal_status='cancelled')::int AS "cancelledDeals"
      FROM events GROUP BY 1 ORDER BY 1`, [period.from, period.to, categoryId]);
    const rates = await db.query(`WITH RECURSIVE selected_categories AS (
      SELECT id FROM categories WHERE id=$3::uuid UNION ALL SELECT c.id FROM categories c JOIN selected_categories s ON c.parent_id=s.id
    ) SELECT
      (SELECT 100.0*count(*) FILTER(WHERE EXISTS(SELECT 1 FROM offers o WHERE o.buy_request_id=r.id AND o.status <> 'draft'))/NULLIF(count(*),0)
        FROM buy_requests r WHERE r.created_at >= $1 AND r.created_at < $2 AND ($3::uuid IS NULL OR r.category_id IN (SELECT id FROM selected_categories))) AS response,
      (SELECT 100.0*count(*) FILTER(WHERE o.accepted_quantity > 0)/NULLIF(count(*),0)
        FROM offers o JOIN buy_requests r ON r.id=o.buy_request_id WHERE o.created_at >= $1 AND o.created_at < $2 AND o.status <> 'draft' AND ($3::uuid IS NULL OR r.category_id IN (SELECT id FROM selected_categories))) AS acceptance`, [period.from, period.to, categoryId]);
    const funnel = await db.query(`WITH RECURSIVE selected_categories AS (
      SELECT id FROM categories WHERE id=$3::uuid UNION ALL SELECT c.id FROM categories c JOIN selected_categories s ON c.parent_id=s.id
    ), cohort AS (
      SELECT id, created_at FROM buy_requests WHERE created_at >= $1 AND created_at < $2 AND ($3::uuid IS NULL OR category_id IN (SELECT id FROM selected_categories))
    ), per_request AS (
      SELECT r.id, count(o.id)::int AS offer_count,
        count(o.id) FILTER (WHERE o.accepted_quantity > 0)::int AS accepted_count,
        EXISTS(SELECT 1 FROM orders d WHERE d.buy_request_id=r.id) AS has_deal,
        EXISTS(SELECT 1 FROM orders d WHERE d.buy_request_id=r.id AND d.status='completed') AS has_completed
      FROM cohort r LEFT JOIN offers o ON o.buy_request_id=r.id AND o.status <> 'draft'
      GROUP BY r.id, r.created_at
    ) SELECT count(*) FILTER (WHERE offer_count=0)::int AS unanswered,
      count(*) FILTER (WHERE offer_count>0)::int AS answered,
      count(*) FILTER (WHERE accepted_count>0)::int AS accepted,
      avg(offer_count) AS mean_offers, percentile_cont(0.5) WITHIN GROUP (ORDER BY offer_count) AS median_offers,
      count(*) FILTER (WHERE has_deal)::int AS with_deal,
      count(*) FILTER (WHERE has_completed)::int AS with_completed FROM per_request`, [period.from, period.to, categoryId]);
    await db.query('COMMIT');
    const totals: Record<string, number | null> = { users: 0, products: 0, requests: 0, offers: 0, deals: 0, completedDeals: 0, cancelledDeals: 0, dau: null,
      requestResponseRate: rates.rows[0].response === null ? null : Number(rates.rows[0].response),
      offerAcceptanceRate: rates.rows[0].acceptance === null ? null : Number(rates.rows[0].acceptance) };
    const f = funnel.rows[0];
    Object.assign(totals, { unansweredRequests: f.unanswered, answeredRequests: f.answered, requestsWithAcceptedOffer: f.accepted, meanOffers: f.mean_offers === null ? null : Number(f.mean_offers), medianOffers: f.median_offers === null ? null : Number(f.median_offers), firstOfferHours: null, requestsWithDeal: f.with_deal, requestsWithCompletedDeal: f.with_completed });
    for (const row of series.rows) for (const id of ['users', 'products', 'requests', 'offers', 'deals', 'completedDeals', 'cancelledDeals']) totals[id] = (totals[id] ?? 0) + row[id];
    const result: Dashboard = { period, categoryId, metrics: metricDefinitions.map(def => ({ ...def, label: def.id === 'users' && categoryId ? 'Нові реєстрації (усі категорії)' : def.label, description: def.id === 'users' && categoryId ? `${def.description} Фільтр категорії до реєстрацій не застосовується.` : def.description, value: totals[def.id] })), series: series.rows, generatedAt: new Date().toISOString() };
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 60_000, data: result });
    return result;
  } catch (error) { await db.query('ROLLBACK'); throw error; } finally { db.release(); }
}
