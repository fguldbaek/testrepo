import { describe, expect, it } from 'vitest';
import { modules } from '../modules';

describe('Automatisk modulregistrering', () => {
  it('finder alle aftalte arbejdsgange i stisorteret rækkefølge', () => {
    expect(modules.map((entry) => entry.path)).toEqual([
      '/books',
      '/books/new',
      '/borrowers/new',
      '/loans',
      '/loans/new',
      '/returns'
    ]);
    for (const entry of modules) {
      expect(entry.label.trim()).not.toBe('');
      expect(entry.Component).toBeDefined();
    }
  });
});
