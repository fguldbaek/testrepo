import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ActiveLoans from './ActiveLoans';
import { module as featureModule } from './module';

const borrowedAt = '2026-01-15T10:30:00Z';
const books = [
  { id: 'book-returned', title: 'Afleveret bog', copyNumber: 'B-2', author: 'Bo' },
  { id: 'book-active', title: 'Aktiv bog', copyNumber: 'B-1', author: 'Anne' },
];
const borrowers = [
  { id: 'student-returned', name: 'Bo Hansen', studentNumber: 'E-2' },
  { id: 'student-active', name: 'Anna Jensen', studentNumber: 'E-1' },
];
const active = {
  id: 'loan-active', bookId: 'book-active', borrowerId: 'student-active',
  borrowedAt, returnedAt: null,
};
const returned = {
  id: 'loan-returned', bookId: 'book-returned', borrowerId: 'student-returned',
  borrowedAt, returnedAt: '2026-01-16T10:30:00Z',
};

function mockApi(loans: unknown[], failure?: string) {
  const responses: Record<string, unknown> = {
    '/api/loans?active=true': loans,
    '/api/books': books,
    '/api/borrowers': borrowers,
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = String(input);
    if (!(path in responses)) throw new Error(`Unexpected request: ${path}`);
    return {
      ok: path !== failure,
      json: async () => responses[path],
    } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Aktive udlån', () => {
  it('registrerer oversigten på /loans', () => {
    expect(featureModule.path).toBe('/loans');
    expect(featureModule.Component).toBe(ActiveLoans);
  });

  it('viser korrekte bog- og elevdata samt tidspunkt for aktive udlån', async () => {
    const fetchMock = mockApi([returned, active]);
    render(<ActiveLoans />);
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    for (const value of ['Aktiv bog', 'B-1', 'Anna Jensen', 'E-1']) {
      expect(within(table).getByText(value)).toBeTruthy();
    }
    expect(screen.queryByText('Afleveret bog')).toBeNull();
    expect(screen.queryByText('Bo Hansen')).toBeNull();
    expect(table.querySelector('time')?.getAttribute('datetime')).toBe(borrowedAt);
    expect(table.querySelector('time')?.textContent).toBe(new Date(borrowedAt).toLocaleString('da-DK'));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it.each([[], [returned]])('viser tom tilstand uden aktive udlån: %j', async (...args) => {
    // Each case supplies either no loan or one returned loan.
    mockApi(args.filter(value => value != null));
    render(<ActiveLoans />);
    expect(await screen.findByText('Der er ingen aktive udlån.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it.each(['/api/loans?active=true', '/api/books', '/api/borrowers'])(
    'viser en fejl når %s fejler', async path => {
      mockApi([active], path);
      render(<ActiveLoans />);
      expect((await screen.findByRole('alert')).textContent).toContain('kunne ikke hentes');
      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.queryByText('Der er ingen aktive udlån.')).toBeNull();
    },
  );

  it('viser fejl ved netværksfejl', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Offline')));
    render(<ActiveLoans />);
    expect(await screen.findByRole('alert')).toBeTruthy();
  });
});
