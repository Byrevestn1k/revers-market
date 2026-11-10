import { describe, expect, it } from 'vitest';
import { compareMetrics } from './comparison-math.js';
const metric = (id: string, value: number | null) => ({ id, value, label: id, description: '' });
describe('period comparisons', () => {
  it('calculates absolute and relative changes and handles zero or missing bases', () => {
    const rows = compareMetrics([metric('up', 15), metric('zero', 5), metric('missing', null), metric('new', 1)], [metric('up', 10), metric('zero', 0), metric('missing', 3)]);
    expect(rows).toMatchObject([{ change: 5, percentChange: 50 }, { change: 5, percentChange: null }, { change: null, percentChange: null }, { change: null, percentChange: null }]);
  });
});
