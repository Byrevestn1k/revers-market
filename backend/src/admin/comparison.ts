import { dashboard } from './metrics.js';
import { csvCell } from './category-csv.js';
import { compareMetrics } from './comparison-math.js';

type Period = { from: string; to: string };
export async function comparison(period: Period, categoryId: string | null = null) {
  const start = new Date(period.from).getTime(), end = new Date(period.to).getTime();
  const previousPeriod = { from: new Date(start - (end - start)).toISOString(), to: period.from };
  const [current, previous] = await Promise.all([dashboard(period, categoryId), dashboard(previousPeriod, categoryId)]);
  return { period, categoryId, previousPeriod, currentGeneratedAt: current.generatedAt, previousGeneratedAt: previous.generatedAt,
    metrics: compareMetrics(current.metrics, previous.metrics) };
}
export function comparisonCsv(report: Awaited<ReturnType<typeof comparison>>) {
  const header = ['metric', 'unit', 'current', 'previous', 'absolute_change', 'relative_change_percent'];
  return '\uFEFF' + [header.map(csvCell).join(','), ...report.metrics.map(m => [m.label, m.unit ?? null, m.current, m.previous, m.change, m.percentChange].map(csvCell).join(','))].join('\r\n') + '\r\n';
}
