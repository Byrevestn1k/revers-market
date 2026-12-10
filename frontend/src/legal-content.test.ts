import { describe, expect, it } from 'vitest';
import { legalDocuments } from './legal-content';

describe('public legal fallback', () => {
  it('does not include unpublished legal text', () => {
    for (const slug of ['terms', 'privacy', 'cookies', 'listing-rules', 'prohibited', 'safety']) {
      const page = legalDocuments.find(item => item.slug === slug);
      expect(page?.sections).toEqual([]);
      expect(page?.summary).toBe('Документ ще не опубліковано.');
    }
  });
});
