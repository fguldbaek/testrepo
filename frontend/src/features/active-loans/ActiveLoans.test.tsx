import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Book, Borrower, Loan } from '../../contracts';
import { ActiveLoans, module } from './module';

const book: Book = {
  id: '00000000-0000-4000-8000-000000000001', copyNumber: 'B-17',
  title: 'En meget lang bogtitel om skolens fælles bibliotek', author: 'Forfatter',
};
const borrower: Borrower = {
  id: '00000000-0000-4000-8000-000000000002', studentNumber: 'E-12', name: 'Elev Navn',
};
const active: Loan = {
  id: '00000000-0000-4000-8000-000000000003', bookId: book.id,
  borrowerId: borrower.id, borrowedAt: '2026-01-02T10:15:00Z', returnedAt: null,
};
const returned: Loan = {
  ...active, id: '00000000-0000-4000-8000-000000000004', returnedAt: '2026-01-03T10:15:00Z',
};
const fetchMock = vi.fn<typeof fetch>();
let loans: Loan[];
let books: Book[];
let borrowers: Borrower[];
let failingPath: string | undefined;

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), {
    status, headers: { 'Content-Type': 'application/json' },
  });
}

async function route(input: RequestInfo | URL, _init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
  const method = (_init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
  if (method !== 'GET') throw new Error(`Uventet metode: ${method}`);
  if (url.pathname === failingPath) return json({ code: 'unavailable', message: 'Fejl' }, 503);
  if (url.pathname === '/api/loans' && url.search === '?active=true') return json(loans);
  if (url.pathname === '/api/books' && !url.search) return json(books);
  if (url.pathname === '/api/borrowers' && !url.search) return json(borrowers);
  throw new Error(`Uventet URL: ${url}`);
}

beforeEach(() => {
  loans = [active, returned];
  books = [book];
  borrowers = [borrower];
  failingPath = undefined;
  fetchMock.mockReset().mockImplementation(route);
  vi.stubGlobal('fetch', fetchMock);
});

describe('Aktive udlån', () => {
  it('registrerer den aftalte sti og viser kun aktive lån med fulde relationer', async () => {
    expect(module.path).toBe('/loans');
    render(<module.Component />);
    const list = await screen.findByRole('list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByText('B-17')).toBeVisible();
    expect(within(list).getByRole('heading', { name: book.title })).toBeVisible();
    expect(within(list).getByText('E-12 · Elev Navn')).toBeVisible();
    expect(within(list).getByText('2026-01-02 10:15:00 UTC')).toHaveAttribute('dateTime', active.borrowedAt);
    expect(screen.getByRole('link', { name: 'Registrér aflevering' })).toHaveAttribute('href', '/returns');
  });

  it('viser tom tilstand, også når svaret kun indeholder afleverede lån', async () => {
    loans = [returned];
    render(<ActiveLoans />);
    expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Registrér udlån' })).toHaveAttribute('href', '/loans/new');
  });

  it('håndterer en helt tom database', async () => {
    loans = []; books = []; borrowers = [];
    render(<ActiveLoans />);
    expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
  });

  it('viser hentefejl og genhenter alle relationer ved tastaturbetjent gentagelse', async () => {
    const user = userEvent.setup();
    failingPath = '/api/borrowers';
    render(<ActiveLoans />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Aktive udlån kunne ikke hentes.');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    failingPath = undefined;
    await user.tab();
    expect(screen.getByRole('button', { name: 'Prøv igen' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('list')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('blokerer ufuldstændige relationer og bruger friske data ved gentagelse', async () => {
    const user = userEvent.setup();
    borrowers = [];
    render(<ActiveLoans />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bog- eller elevoplysninger mangler.');
    expect(screen.queryByRole('link', { name: 'Registrér aflevering' })).not.toBeInTheDocument();
    borrowers = [borrower];
    await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(await screen.findByRole('list')).toBeVisible();
  });

  it('viser loading og ignorerer svar fra en afmonteret visning', async () => {
    let resolveOld!: (response: Response) => void;
    fetchMock.mockImplementation((input: RequestInfo | URL, _init?: RequestInit) => {
      if (String(input) === '/api/loans?active=true')
        return new Promise<Response>(resolve => { resolveOld = resolve; });
      return route(input, _init);
    });
    const old = render(<ActiveLoans />);
    expect(screen.getByRole('status')).toHaveTextContent('Henter aktive udlån');
    old.unmount();
    fetchMock.mockImplementation(route);
    render(<ActiveLoans />);
    expect(await screen.findByRole('list')).toBeVisible();
    resolveOld(json([]));
    expect(await screen.findByText('1 aktivt udlån')).toBeVisible();
  });
});
