type Metric = { id: string; label: string; description: string; value: number | null; unit?: string };
export function compareMetrics(current: Metric[], previous: Metric[]) {
  const byId = new Map(previous.map(metric => [metric.id, metric.value]));
  return current.map(metric => {
    const before = byId.get(metric.id) ?? null;
    const change = metric.value === null || before === null ? null : metric.value - before;
    return { id: metric.id, label: metric.label, unit: metric.unit, current: metric.value, previous: before,
      change, percentChange: change === null || before === 0 || before === null ? null : 100 * change / Math.abs(before) };
  });
}
