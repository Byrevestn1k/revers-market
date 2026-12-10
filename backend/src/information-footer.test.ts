import { describe, expect, it } from 'vitest';
import { validateFooter } from './information-footer.js';
const valid = () => ({ slogan: 'Поруч', infoText: '', groups: [{ title: 'Про нас', items: [] }, { title: 'Правова інформація', items: ['terms', 'privacy', 'listing-rules'].map(slug => ({ kind: 'page', slug, label: slug, visible: true })) }, { title: 'Допомога', items: [{ kind: 'help', label: 'Допомога', visible: true }, { kind: 'install', label: 'Застосунок', visible: true }] }] });
describe('footer validation', () => {
  it('accepts the required visible destinations', () => expect(validateFooter(valid())).toBe(true));
  it('rejects hiding or deleting a mandatory legal link', () => { const value = valid(); value.groups[1].items[0].visible = false; expect(validateFooter(value)).toBe(false); value.groups[1].items.shift(); expect(validateFooter(value)).toBe(false); });
  it('rejects hiding the help entry', () => { const value = valid(); value.groups[2].items[0].visible = false; expect(validateFooter(value)).toBe(false); });
});
