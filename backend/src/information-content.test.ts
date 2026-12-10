import { describe, expect, it } from 'vitest';
import { safeContentUrl, validateInformationContent } from './information-content.js';

describe('information content validation', () => {
  it('accepts structured text, safe links and tables', () => {
    expect(validateInformationContent([{ type: 'heading', level: 2, text: [{ text: 'Заголовок' }] }, { type: 'paragraph', text: [{ text: 'Допомога', href: '/legal/about', bold: true }] }, { type: 'table', rows: [[[ { text: 'Дані' } ]]] }])).toBe(true);
  });
  it.each(['javascript:alert(1)', '//evil.example', '/\\evil.example', 'data:text/html,test', 'https://user:pass@example.com'])('rejects unsafe URL %s', url => {
    expect(safeContentUrl(url)).toBe(false);
    expect(validateInformationContent([{ type: 'paragraph', text: [{ text: 'x', href: url }] }])).toBe(false);
  });
  it('rejects unrecognised HTML-bearing fields and event handlers', () => {
    expect(validateInformationContent([{ type: 'paragraph', text: [{ text: 'x', onClick: 'alert(1)' }] }])).toBe(false);
    expect(validateInformationContent([{ type: 'html', html: '<img src=x onerror=alert(1)>' }])).toBe(false);
  });
});
