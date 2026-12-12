import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Catalog from './Catalog';

const books = [
  { id: '00000000-0000-0000-0000-000000000001', copyNumber: 'EX-101', title: 'Øens historie', author: 'Anna Jensen' },
  { id: '00000000-0000-0000-0000-000000000002', copyNumber: 'EX-202', title: 'Matematik', author: 'Bo Hansen' },
];

function response(data: unknown, ok = true): Response {
  return { ok, json: async () => data } as Response;
}

function mockCatalog() {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://localhost');
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    return response(books.filter(book =>
      [book.copyNumber, book.title, book.author].some(value => value.toLowerCase().includes(q))));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Catalog', () => {
  it('shows copy number, title and author for every book', async () => {
    mockCatalog();
    render(<Catalog />);
    expect(await screen.findByText('Øens historie')).toBeTruthy();
    for (const book of books) {
      expect(screen.getByText(book.copyNumber)).toBeTruthy();
      expect(screen.getByText(book.title)).toBeTruthy();
      expect(screen.getByText(book.author)).toBeTruthy();
    }
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  });

  it.each(['øENS', 'jensen', 'ex-101'])('searches using %s and can clear the filter', async query => {
    const fetchMock = mockCatalog();
    render(<Catalog />);
    await screen.findByText('Matematik');
    const search = screen.getByRole('searchbox');
    fireEvent.change(search, { target: { value: '  ' + query + '  ' } });
    await waitFor(() => {
      expect(screen.queryByText('Matematik')).toBeNull();
      expect(screen.getByText('Øens historie')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenLastCalledWith('/api/books?q=' + encodeURIComponent(query), expect.objectContaining({ signal: expect.anything() }));
    fireEvent.change(search, { target: { value: '' } });
    expect(await screen.findByText('Matematik')).toBeTruthy();
  });

  it('shows a clear empty search result', async () => {
    mockCatalog();
    render(<Catalog />);
    await screen.findByText('Matematik');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ukendt' } });
    expect(await screen.findByText('Ingen bøger matcher din søgning.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('shows an empty catalog', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response([])));
    render(<Catalog />);
    expect(await screen.findByText('Der er endnu ingen bøger i kataloget.')).toBeTruthy();
  });

  it('shows a request error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => response(null, false)));
    render(<Catalog />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('ignores a stale response after a newer search completes', async () => {
    let resolveInitial!: (value: Response) => void;
    const initial = new Promise<Response>(resolve => { resolveInitial = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockReturnValueOnce(initial)
      .mockResolvedValueOnce(response([books[1]])));
    render(<Catalog />);
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'matematik' } });
    await screen.findByText('Matematik');
    resolveInitial(response([books[0]]));
    await waitFor(() => {
      expect(screen.queryByText('Øens historie')).toBeNull();
      expect(screen.getByText('Matematik')).toBeTruthy();
    });
  });
});
