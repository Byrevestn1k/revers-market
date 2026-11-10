type Row = { category: string; products: number; requests: number; unanswered: number; answered: number; withDeal: number; sellers: number; responseRate: number | null; dealRate: number | null };
export function csvCell(value: string | number | null): string {
  let text = value === null ? '' : String(value);
  if (typeof value === 'string' && /^[\s\u0000-\u001f]*[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
export function categoryCsv(rows: Row[]): string {
  const headings = ['category', 'products', 'requests', 'unanswered', 'answered', 'with_deal', 'product_sellers', 'response_rate_percent', 'deal_rate_percent'];
  return '\uFEFF' + [headings.map(csvCell).join(','), ...rows.map(r => [r.category, r.products, r.requests, r.unanswered, r.answered, r.withDeal, r.sellers, r.responseRate, r.dealRate].map(csvCell).join(','))].join('\r\n') + '\r\n';
}
