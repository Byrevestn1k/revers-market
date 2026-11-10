import { pool } from '../db/client.js';
import { csvCell } from './category-csv.js';

type Period = { from: string; to: string };
type Report = { period: Period; categoryId: string | null; created: number; currentlyActive: number; generatedAt: string };
const cache = new Map<string, { expires: number; report: Report }>();
export async function subscriptionAnalytics(period: Period, categoryId: string | null = null): Promise<Report> {
  const key = JSON.stringify([period, categoryId]), hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.report;
  const client = await pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query("SET LOCAL statement_timeout='5000ms'");
    const result = await client.query(`WITH RECURSIVE selected_categories AS (
      SELECT id FROM categories WHERE id=$3::uuid UNION ALL SELECT c.id FROM categories c JOIN selected_categories s ON c.parent_id=s.id
    ) SELECT count(*)::int AS created, count(*) FILTER (WHERE active)::int AS active
      FROM demand_subscriptions WHERE created_at >= $1 AND created_at < $2 AND ($3::uuid IS NULL OR category_id IN (SELECT id FROM selected_categories))`, [period.from, period.to, categoryId]);
    await client.query('COMMIT');
    const report = { period, categoryId, created: result.rows[0].created, currentlyActive: result.rows[0].active, generatedAt: new Date().toISOString() };
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 60_000, report });
    return report;
  } catch (error) { await client.query('ROLLBACK'); throw error; } finally { client.release(); }
}
export function subscriptionCsv(report: Report): string {
  return '\uFEFF' + [['metric', 'value'], ['created_existing', report.created], ['currently_active', report.currentlyActive]].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
