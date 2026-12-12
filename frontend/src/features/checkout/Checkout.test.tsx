import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Checkout from './Checkout';
import { module } from './module';

const book = { id: '00000000-0000-0000-0000-000000000001', copyNumber: 'B1', title: 'Skolebogen', author: 'Forfatter' };
const borrower = { id: '00000000-0000-0000-0000-000000000002', studentNumber: 'E1', name: 'Anna' };
const loan = { id: '00000000-0000-0000-0000-000000000003', bookId: book.id, borrowerId: borrower.id, borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function mockApi(status = 201, books = [book], borrowers = [borrower]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    if (String(input) === '/api/books') return json(books);
    if (String(input) === '/api/borrowers') return json(borrowers);
    if (String(input) === '/api/loans') return json(status === 201 ? loan : { code: 'error', message: 'Rejected' }, status);
    throw new Error(`Unexpected request: ${String(input)}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

async function choose(selectedBookId = book.id) {
  await screen.findByRole('option', { name: /Skolebogen/ });
  fireEvent.change(screen.getByLabelText('Bogeksemplar'), { target: { value: selectedBookId } });
  fireEvent.change(screen.getByLabelText('Elev'), { target: { value: borrower.id } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Checkout', () => {
  it('exports the agreed module route', () => {
    expect(module.path).toBe('/loans/new');
    expect(module.Component).toBe(Checkout);
  });

  it('loads choices, posts only IDs and confirms the saved loan', async () => {
    const fetchMock = mockApi();
    render(<Checkout />);
    await choose();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Udlånet er registreret: Skolebogen (B1) til Anna.');
    const post = fetchMock.mock.calls.find(([url]) => url === '/api/loans');
    expect(post?.[1]).toEqual({
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId: book.id, borrowerId: borrower.id }),
    });
    expect(screen.getByLabelText('Bogeksemplar')).toHaveValue('');
    expect(screen.getByLabelText('Elev')).toHaveValue('');
  });

  it('requires both selections without posting', async () => {
    const fetchMock = mockApi();
    render(<Checkout />);
    await screen.findByRole('option', { name: /Skolebogen/ });
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Vælg både et bogeksemplar og en elev.');
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/loans')).toHaveLength(0);
  });

  it('shows a 400 response for an invalid UUID without confirming success', async () => {
    mockApi(400, [{ ...book, id: 'invalid' }]);
    render(<Checkout />);
    await choose('invalid');
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Valget er ugyldigt');
    expect(screen.queryByText(/Udlånet er registreret:/)).not.toBeInTheDocument();
  });

  it.each([
    [404, 'Bogeksemplaret eller eleven findes ikke længere.'],
    [409, 'Bogeksemplaret er allerede udlånt.'],
    [500, 'Udlånet kunne ikke registreres.'],
  ])('shows a useful error for status %s', async (status, message) => {
    mockApi(status);
    render(<Checkout />);
    await choose();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.queryByText(/Udlånet er registreret:/)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrer udlån' })).toBeEnabled());
  });

  it('prevents duplicate submissions while a request is pending', async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      if (String(input) === '/api/books') return Promise.resolve(json([book]));
      if (String(input) === '/api/borrowers') return Promise.resolve(json([borrower]));
      return pending;
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Checkout />);
    await choose();
    const button = screen.getByRole('button', { name: 'Registrer udlån' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(screen.getByRole('button', { name: 'Registrerer…' })).toBeDisabled();
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/loans')).toHaveLength(1);
    finish(json(loan, 201));
    expect(await screen.findByRole('status')).toHaveTextContent('Udlånet er registreret');
  });

  it('can retry loading options after a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<Checkout />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Valgmulighederne kunne ikke hentes');
    mockApi();
    fireEvent.click(screen.getByRole('button', { name: 'Opdater valgmuligheder' }));
    await screen.findByRole('option', { name: /Skolebogen/ });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it.each(['/api/books', '/api/borrowers'])(
    'does not report missing records when initial loading of %s fails', async failedPath => {
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const path = String(input);
        if (path === failedPath) return json({ message: 'Unavailable' }, 503);
        return json(path === '/api/books' ? [book] : [borrower]);
      });
      vi.stubGlobal('fetch', fetchMock);
      render(<Checkout />);
      expect(await screen.findByRole('alert')).toHaveTextContent('Valgmulighederne kunne ikke hentes');
      expect(screen.queryByText('Registrer et bogeksemplar, før du opretter et udlån.')).not.toBeInTheDocument();
      expect(screen.queryByText('Registrer en elev, før du opretter et udlån.')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
      expect(screen.getByLabelText('Elev')).toBeDisabled();
      const button = screen.getByRole('button', { name: 'Registrer udlån' });
      expect(button).toBeDisabled();
      fireEvent.submit(button.closest('form')!);
      expect(fetchMock.mock.calls.filter(([path]) => path === '/api/loans')).toHaveLength(0);
      expect(screen.getByRole('alert')).toHaveTextContent('Valgmulighederne kunne ikke hentes');
    },
  );

  it.each(['/api/books', '/api/borrowers'])(
    'clears stale options and stays disabled after a failed reload of %s', async failedPath => {
      mockApi();
      render(<Checkout />);
      await choose();
      let finish!: (response: Response) => void;
      const failedReload = new Promise<Response>(resolve => { finish = resolve; });
      const fetchMock = vi.fn((input: RequestInfo | URL) => {
        if (String(input) === failedPath) return failedReload;
        return Promise.resolve(json(String(input) === '/api/books' ? [book] : [borrower]));
      });
      vi.stubGlobal('fetch', fetchMock);
      fireEvent.click(screen.getByRole('button', { name: 'Opdater valgmuligheder' }));
      const submit = screen.getByRole('button', { name: 'Registrer udlån' });
      expect(submit).toBeDisabled();
      expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
      expect(screen.getByLabelText('Elev')).toBeDisabled();
      expect(screen.queryByRole('option', { name: /Skolebogen/ })).not.toBeInTheDocument();
      expect(screen.queryByRole('option', { name: /Anna/ })).not.toBeInTheDocument();
      finish(json({ message: 'Unavailable' }, 503));
      expect(await screen.findByRole('alert')).toHaveTextContent('Valgmulighederne kunne ikke hentes');
      expect(submit).toBeDisabled();
      expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
      expect(screen.getByLabelText('Elev')).toBeDisabled();
      expect(screen.getByLabelText('Bogeksemplar')).toHaveValue('');
      expect(screen.getByLabelText('Elev')).toHaveValue('');
      expect(screen.queryByText(/Registrer et bogeksemplar, før/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Registrer en elev, før/)).not.toBeInTheDocument();
      fireEvent.submit(submit.closest('form')!);
      expect(fetchMock.mock.calls.filter(([path]) => path === '/api/loans')).toHaveLength(0);
      mockApi();
      fireEvent.click(screen.getByRole('button', { name: 'Opdater valgmuligheder' }));
      await choose();
      expect(submit).toBeEnabled();
      fireEvent.click(submit);
      expect(await screen.findByRole('status')).toHaveTextContent('Udlånet er registreret');
    },
  );

  it('keeps unknown lists distinct from empty lists after a network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<Checkout />);
    await screen.findByRole('alert');
    expect(screen.queryByText(/Registrer et bogeksemplar, før/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Registrer en elev, før/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrer udlån' })).toBeDisabled();
    expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
    expect(screen.getByLabelText('Elev')).toBeDisabled();
  });

  it('explains empty lists and disables creation', async () => {
    mockApi(201, [], []);
    render(<Checkout />);
    await screen.findByText('Registrer en elev, før du opretter et udlån.');
    expect(screen.getByText('Registrer et bogeksemplar, før du opretter et udlån.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Registrer udlån' })).toBeDisabled();
  });
});
