import { csvCell } from './category-csv.js';
import { dashboard } from './metrics.js';
export function dashboardCsv(report: Awaited<ReturnType<typeof dashboard>>): string {
  const rows: (string | number | null)[][] = [['type', 'metric', 'label', 'date_utc', 'value', 'unit']];
  for (const metric of report.metrics) rows.push(['metric', metric.id, metric.label, null, metric.value, metric.unit ?? null]);
  for (const row of report.series) for (const key of ['users', 'products', 'requests', 'offers', 'deals', 'completedDeals', 'cancelledDeals']) {
    rows.push(['daily', key, key === 'users' && report.categoryId ? 'Усі категорії' : null, String(row.date), typeof row[key] === 'number' ? row[key] : null, null]);
  }
  return '\uFEFF' + rows.map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
