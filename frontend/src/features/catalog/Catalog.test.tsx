import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book } from '../../contracts';
import { module } from './module';

const books: Book[] = [
  { id: '917aa722-63f1-426a-b6c1-8c8417b2c930', copyNumber: 'EX-101', title: 'Øens historie', author: 'Anne Jensen' },
  { id: '0d045388-f401-4dcf-a2df-493ca62c3fd4', copyNumber: 'EX-202', title: 'Tal og mønstre', author: 'Bo Hansen' },
];
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});

function route(input: RequestInfo | URL, init?: RequestInit) {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
  if (method !== 'GET' || url.pathname !== '/api/books') throw new Error('Uventet request');
  return url;
}

function catalogApi(input: RequestInfo | URL, _init?: RequestInit): Promise<Response> {
  const query = (route(input, _init).searchParams.get('q') ?? '').trim().toLocaleLowerCase('da');
  return Promise.resolve(json(books.filter(book =>
    [book.copyNumber, book.title, book.author].some(value => value.toLocaleLowerCase('da').includes(query)))));
}

function setup() {
  const user = userEvent.setup();
  render(<module.Component />);
  return user;
}

async function search(user: ReturnType<typeof userEvent.setup>, query: string) {
  const input = screen.getByRole('searchbox', { name: 'Søg i kataloget' });
  await user.clear(input);
  await user.type(input, query);
  await user.click(screen.getByRole('button', { name: 'Søg' }));
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(catalogApi);
  vi.stubGlobal('fetch', fetchMock);
});

describe('Bogkatalog', () => {
  it('viser eksemplarnummer, titel og forfatter', async () => {
    setup();
    const list = await screen.findByRole('list', { name: 'Bogeksemplarer' });
    expect(within(list).getByText('EX-101')).toBeVisible();
    expect(within(list).getByRole('heading', { name: 'Øens historie' })).toBeVisible();
    expect(within(list).getByText('Anne Jensen')).toBeVisible();
    expect(module.path).toBe('/books');
  });

  it('søger efter titel, forfatter og nummer med tastatur og bevarer input', async () => {
    const user = setup();
    await screen.findByText('EX-101');
    await search(user, '  ØENS  ');
    await waitFor(() => expect(screen.queryByText('EX-202')).not.toBeInTheDocument());
    expect(screen.getByRole('searchbox')).toHaveValue('  ØENS  ');
    await search(user, 'hAnSeN');
    expect(await screen.findByText('EX-202')).toBeVisible();
    await search(user, 'ex-101');
    expect(await screen.findByText('EX-101')).toBeVisible();
    await user.clear(screen.getByRole('searchbox'));
    await user.keyboard('{Enter}');
    expect(await screen.findByText('EX-202')).toBeVisible();
  });

  it('viser tom database og link til registrering', async () => {
    fetchMock.mockImplementation((input, _init) => {
      route(input, _init);
      return Promise.resolve(json([]));
    });
    setup();
    expect(await screen.findByText('Der er endnu ingen bøger i kataloget.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Registrér en bog' })).toHaveAttribute('href', '/books/new');
  });

  it('viser en tydelig tom søgning og kan søge igen', async () => {
    const user = setup();
    await screen.findByText('EX-101');
    await search(user, 'findes-ikke');
    expect(await screen.findByText('Ingen bøger matcher søgningen.')).toBeVisible();
    await search(user, 'EX-101');
    expect(await screen.findByText('EX-101')).toBeVisible();
  });

  it('håndterer serverfejl og netværksfejl og gentager samme søgning', async () => {
    let attempts = 0;
    fetchMock.mockImplementation((input, _init) => {
      route(input, _init);
      attempts += 1;
      if (attempts === 1) return Promise.resolve(json({ code: 'server_error', message: 'Fejl' }, 500));
      if (attempts === 2) return Promise.reject(new TypeError('Network error'));
      return catalogApi(input, _init);
    });
    const user = setup();
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await screen.findByRole('alert');
    await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(await screen.findByText('EX-101')).toBeVisible();
  });

  it.each([false, true])('bevarer fejl ved indtastning uden indsendelse efter tidligere resultater: %s', async (hasPreviousResults) => {
    if (!hasPreviousResults) {
      fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
    }
    const user = setup();
    if (hasPreviousResults) {
      await screen.findByText('EX-101');
      fetchMock.mockRejectedValueOnce(new TypeError('Network error'));
      await search(user, 'EX-202');
    }
    await screen.findByRole('alert');
    const requestCount = fetchMock.mock.calls.length;
    await user.type(screen.getByRole('searchbox'), 'ny søgning');
    expect(screen.getByRole('alert')).toHaveTextContent('Bogkataloget kunne ikke hentes. Prøv igen.');
    expect(screen.getByRole('button', { name: 'Prøv igen' })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(requestCount);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Bogeksemplarer' })).not.toBeInTheDocument();
    expect(screen.queryByText('EX-101')).not.toBeInTheDocument();
    expect(screen.queryByText('EX-202')).not.toBeInTheDocument();
    expect(screen.queryByText('Der er endnu ingen bøger i kataloget.')).not.toBeInTheDocument();
    expect(screen.queryByText('Ingen bøger matcher søgningen.')).not.toBeInTheDocument();
  });

  it('ignorerer et gammelt svar selv hvis transporten ignorerer abort', async () => {
    let resolveOld!: (response: Response) => void;
    const old = new Promise<Response>(resolve => { resolveOld = resolve; });
    fetchMock.mockImplementation((input, _init) => {
      const url = route(input, _init);
      return url.searchParams.get('q') === '' ? old : catalogApi(input, _init);
    });
    const user = setup();
    expect(screen.getByRole('status')).toHaveTextContent('Henter bogkatalog');
    await search(user, 'EX-202');
    expect(await screen.findByText('EX-202')).toBeVisible();
    await act(async () => { resolveOld(json([books[0]])); await old; });
    expect(screen.queryByText('EX-101')).not.toBeInTheDocument();
    expect(screen.getByText('EX-202')).toBeVisible();
  });
});
