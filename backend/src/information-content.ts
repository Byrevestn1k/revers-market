// The server stores structured text, never untrusted HTML. Unknown keys and
// element types are rejected so rendering cannot accidentally introduce markup.
export type Inline = { text: string; bold?: boolean; italic?: boolean; href?: string };
export type ContentBlock =
  | { type: 'paragraph' | 'heading'; text: Inline[]; level?: number; id?: string }
  | { type: 'list'; ordered: boolean; items: Inline[][] }
  | { type: 'table'; rows: Inline[][][] }
  | { type: 'image'; src: string; alt: string };

const record = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const keys = (value: Record<string, unknown>, allowed: string[]) => Object.keys(value).every(key => allowed.includes(key));
export const safeContentUrl = (value: unknown): value is string => {
  if (typeof value !== 'string' || value.length > 2048 || /[\u0000-\u0020\u007f\\]/.test(value)) return false;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
};
const inline = (value: unknown): value is Inline[] => Array.isArray(value) && value.length <= 500 && value.every(item =>
  record(item) && keys(item, ['text', 'bold', 'italic', 'href']) && typeof item.text === 'string' && item.text.length <= 10000 &&
  (item.bold === undefined || typeof item.bold === 'boolean') && (item.italic === undefined || typeof item.italic === 'boolean') &&
  (item.href === undefined || safeContentUrl(item.href)));
export function validateInformationContent(value: unknown): value is ContentBlock[] {
  if (!Array.isArray(value) || value.length > 500 || JSON.stringify(value).length > 500000) return false;
  return value.every(block => {
    if (!record(block)) return false;
    switch (block.type) {
      case 'paragraph': return keys(block, ['type', 'text']) && inline(block.text);
      case 'heading': return keys(block, ['type', 'text', 'level', 'id']) && [2, 3, 4].includes(block.level as number) && (block.id === undefined || (typeof block.id === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(block.id))) && inline(block.text);
      case 'list': return keys(block, ['type', 'ordered', 'items']) && typeof block.ordered === 'boolean' && Array.isArray(block.items) && block.items.length <= 100 && block.items.every(inline);
      case 'table': return keys(block, ['type', 'rows']) && Array.isArray(block.rows) && block.rows.length <= 100 && block.rows.every(row => Array.isArray(row) && row.length <= 20 && row.every(inline));
      case 'image': return keys(block, ['type', 'src', 'alt']) && safeContentUrl(block.src) && typeof block.alt === 'string' && block.alt.length <= 500;
      default: return false;
    }
  });
}
