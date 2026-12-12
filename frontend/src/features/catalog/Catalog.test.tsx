import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BookDto } from '../../contracts';
import Catalog from './Catalog';
import { module as catalogModule } from './module';

const book: BookDto = {
  id: 'ce3dbf27-33bf-4436-ae60-e624ee9c2a16',
  copyNumber: 'A-01',
  title: 'Astronomi',
  author: 'Sofie Jensen',
};

function response(books: BookDto[]): Response {
  return { ok: true, json: async () => books } as Response;
}

function search(query: string) {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: query } });
  fireEvent.click(screen.getByRole('button', { name: 'Søg' }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Catalog', () => {
  it('exports the agreed module route', () => {
    expect(catalogModule.path).toBe('/books');
    expect(catalogModule.Component).toBe(Catalog);
  });

  it('shows copy number, title and author for every physical copy', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response([
      book,
      { ...book, id: 'fc69e591-31ec-40b5-bb8b-5624469d0664', copyNumber: 'A-02' },
    ]));
    vi.stubGlobal('fetch', fetchMock);
    render(<Catalog />);

    expect(await screen.findByText('A-01')).toBeTruthy();
    expect(screen.getByText('A-02')).toBeTruthy();
    expect(screen.getAllByText('Astronomi')).toHaveLength(2);
    expect(screen.getAllByText('Sofie Jensen')).toHaveLength(2);
    expect(screen.getByRole('columnheader', { name: 'Eksemplarnummer' })).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toBe('/api/books?q=');
  });

  it('submits a trimmed encoded query and replaces the displayed results', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response([book]))
      .mockResolvedValueOnce(response([{ ...book, copyNumber: 'B-02', title: 'Ørn & hav' }]));
    vi.stubGlobal('fetch', fetchMock);
    render(<Catalog />);
    await screen.findByText('A-01');

    search('  Ørn & hav  ');

    await screen.findByText('B-02');
    expect(fetchMock.mock.calls[1][0]).toBe('/api/books?q=%C3%98rn%20%26%20hav');
    expect(screen.queryByText('A-01')).toBeNull();
  });

  it('shows a clear message when no books match', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response([book]))
      .mockResolvedValueOnce(response([])));
    render(<Catalog />);
    await screen.findByText('A-01');

    search('findes ikke');

    expect(await screen.findByText('Ingen bøger matcher din søgning.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('explains an initially empty catalog', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response([])));
    render(<Catalog />);
    expect(await screen.findByText('Der er endnu ingen bøger i kataloget.')).toBeTruthy();
  });

  it('shows request errors and allows retrying the same search', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false } as Response)
      .mockResolvedValueOnce(response([book]));
    vi.stubGlobal('fetch', fetchMock);
    render(<Catalog />);
    expect(await screen.findByRole('alert')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Søg' }));

    expect(await screen.findByText('A-01')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('does not replace a newer search with an older response', async () => {
    let resolveOld!: (value: Response) => void;
    const oldRequest = new Promise<Response>(resolve => { resolveOld = resolve; });
    const fetchMock = vi.fn()
      .mockReturnValueOnce(oldRequest)
      .mockResolvedValueOnce(response([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<Catalog />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    search('ingen');
    await screen.findByText('Ingen bøger matcher din søgning.');
    await act(async () => { resolveOld(response([book])); });

    expect(screen.queryByText('A-01')).toBeNull();
    expect(screen.getByText('Ingen bøger matcher din søgning.')).toBeTruthy();
  });
});
