export type FooterItem = { kind: 'page' | 'help' | 'install' | 'how' | 'feedback'; label: string; slug?: string; visible: boolean };
export type FooterGroup = { title: string; items: FooterItem[] };
export type FooterSettings = { slogan: string; infoText: string; groups: FooterGroup[] };
const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const allowedKeys = (v: Record<string, unknown>, keys: string[]) => Object.keys(v).every(key => keys.includes(key));
const title = (v: unknown, max = 120): v is string => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
export function validateFooter(value: unknown): value is FooterSettings {
  if (!object(value) || !allowedKeys(value, ['slogan', 'infoText', 'groups']) || typeof value.slogan !== 'string' || value.slogan.length > 200 || typeof value.infoText !== 'string' || value.infoText.length > 500 || !Array.isArray(value.groups) || value.groups.length !== 3) return false;
  const required = new Map([['page:terms', 0], ['page:privacy', 0], ['page:listing-rules', 0], ['help:', 0], ['install:', 0], ['feedback:', 0]]);
  for (const group of value.groups) {
    if (!object(group) || !allowedKeys(group, ['title', 'items']) || !title(group.title) || !Array.isArray(group.items) || group.items.length > 30) return false;
    for (const item of group.items) {
      if (!object(item) || !allowedKeys(item, ['kind', 'label', 'slug', 'visible']) || !title(item.label) || typeof item.visible !== 'boolean' || !['page', 'help', 'install', 'how', 'feedback'].includes(String(item.kind))) return false;
      if (item.kind === 'page' ? typeof item.slug !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(item.slug) || item.slug.length > 80 : item.slug !== undefined) return false;
      const key = `${item.kind}:${item.slug ?? ''}`;
      if (required.has(key)) { if (!item.visible) return false; required.set(key, required.get(key)! + 1); }
    }
  }
  return [...required.values()].every(count => count === 1);
}
