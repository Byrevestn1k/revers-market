import { describe, expect, it } from 'vitest';
import { validateFooter, type FooterSettings } from './information-footer.js';
const valid = (): FooterSettings => ({ slogan: 'Поруч', infoText: '', groups: [{ title: 'Про нас', items: [] }, { title: 'Правова інформація', items: ['terms', 'privacy', 'listing-rules'].map(slug => ({ kind: 'page', slug, label: slug, visible: true })) }, { title: 'Допомога', items: [{ kind: 'help', label: 'Допомога', visible: true }, { kind: 'install', label: 'Застосунок', visible: true }, { kind: 'feedback', label: 'Звернення', visible: true }] }] });
describe('footer validation', () => {
  it('accepts the required visible destinations', () => expect(validateFooter(valid())).toBe(true));
  it('rejects hiding or deleting a mandatory legal link', () => { const value = valid(); value.groups[1].items[0].visible = false; expect(validateFooter(value)).toBe(false); value.groups[1].items.shift(); expect(validateFooter(value)).toBe(false); });
  it('rejects hiding the help entry', () => { const value = valid(); value.groups[2].items[0].visible = false; expect(validateFooter(value)).toBe(false); });
  it('allows moving and renaming the system feedback entry but not hiding or duplicating it', () => { const value = valid(); const item = value.groups[2].items.pop()!; item.label = 'Зв’язатися'; value.groups[0].items.push(item); expect(validateFooter(value)).toBe(true); item.visible = false; expect(validateFooter(value)).toBe(false); item.visible = true; value.groups[2].items.push({...item}); expect(validateFooter(value)).toBe(false); });
});
