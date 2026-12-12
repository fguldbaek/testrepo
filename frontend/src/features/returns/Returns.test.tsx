import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Returns from './Returns';
import { module } from './module';

const loan = { id: 'loan-1', bookId: 'book-1', borrowerId: 'borrower-1', borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };
const book = { id: 'book-1', title: 'Skolebogen', copyNumber: 'B1', author: 'Forfatter' };
const borrower = { id: 'borrower-1', name: 'Anna', studentNumber: 'E1' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Aflevering', () => {
  it('registrerer modulet på /returns', () => {
    expect(module.path).toBe('/returns');
    expect(module.Component).toBe(Returns);
  });

  it('viser bog og elev og beholder rækken ved fejl, indtil et nyt forsøg lykkes', async () => {
    let posts = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/books') return json([book]);
      if (path === '/api/borrowers') return json([borrower]);
      if (path === '/api/loans?active=true') return json(posts >= 2 ? [] : [loan]);
      if (path === '/api/loans/loan-1/return' && init?.method === 'POST') {
        posts++;
        return posts === 1 ? json({ code: 'not_found', message: 'Ukendt lån' }, 404) : json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' });
      }
      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Returns />);
    const button = await screen.findByRole('button', { name: 'Aflever Skolebogen' });
    expect(screen.getByText('Anna')).toBeTruthy();
    expect(screen.getByText('B1')).toBeTruthy();
    expect(screen.getByText('E1')).toBeTruthy();
    fireEvent.click(button);
    await screen.findByRole('alert');
    expect(screen.getByText('Skolebogen')).toBeTruthy();
    await waitFor(() => expect(button).not.toBeDisabled());
    fireEvent.click(button);
    await screen.findByText('Ingen aktive udlån.');
    expect(screen.queryByText('Skolebogen')).toBeNull();
    expect(posts).toBe(2);
    expect(fetchMock).toHaveBeenCalledWith('/api/loans/loan-1/return', { method: 'POST' });
  });

  it('viser indlæsningsfejl og kan hente igen', async () => {
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async () => {
      if (fail) throw new Error('offline');
      return json([]);
    }));
    render(<Returns />);
    await screen.findByRole('alert');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await screen.findByText('Ingen aktive udlån.');
  });

  it('forhindrer gentagne klik under aflevering', async () => {
    let finish!: (response: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    let posts = 0;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.endsWith('/return')) { posts++; return pending; }
      if (path === '/api/books') return json([book]);
      if (path === '/api/borrowers') return json([borrower]);
      return json(posts > 0 ? [] : [loan]);
    }));
    render(<Returns />);
    const button = await screen.findByRole('button', { name: 'Aflever Skolebogen' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(button).toBeDisabled();
    expect(posts).toBe(1);
    finish(json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' }));
    await screen.findByText('Ingen aktive udlån.');
  });

  it('genhenter et nyt aktivt lån efter gentagen aflevering af det gamle lån', async () => {
    const nextBorrower = { id: 'borrower-2', name: 'Bo', studentNumber: 'E2' };
    const nextLoan = { ...loan, id: 'loan-2', borrowerId: nextBorrower.id, borrowedAt: '2026-01-03T10:00:00Z' };
    const oldReturned = { ...loan, returnedAt: '2026-01-02T10:00:00Z' };
    let otherEmployeeFinished = false;
    let reads = 0;
    let finishRefresh!: (response: Response) => void;
    const refresh = new Promise<Response>(resolve => { finishRefresh = resolve; });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      if (path === '/api/books') return json([book]);
      if (path === '/api/borrowers') return json(otherEmployeeFinished ? [borrower, nextBorrower] : [borrower]);
      if (path === '/api/loans?active=true') {
        reads++;
        return reads === 1 ? json([loan]) : refresh;
      }
      if (path === '/api/loans/loan-1/return' && init?.method === 'POST') {
        expect(otherEmployeeFinished).toBe(true);
        return json(oldReturned);
      }
      throw new Error(`Unexpected request ${path}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Returns />);
    const button = await screen.findByRole('button', { name: 'Aflever Skolebogen' });
    expect(screen.getByText('Anna')).toBeVisible();
    // En anden medarbejder afleverer og genudlåner eksemplaret, mens visningen står åben.
    otherEmployeeFinished = true;
    fireEvent.click(button);
    await waitFor(() => expect(reads).toBe(2));
    expect(screen.getByText('Henter aktive udlån…')).toBeVisible();
    expect(screen.queryByText('Ingen aktive udlån.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Bogen kan udlånes igen/)).not.toBeInTheDocument();
    finishRefresh(json([nextLoan]));
    expect(await screen.findByText('Bo')).toBeVisible();
    expect(screen.getByText('E2')).toBeVisible();
    expect(screen.getByText('Skolebogen')).toBeVisible();
    expect(screen.getByText('B1')).toBeVisible();
    expect(screen.queryByText('Anna')).not.toBeInTheDocument();
    expect(screen.queryByText('Ingen aktive udlån.')).not.toBeInTheDocument();
    expect(screen.getByText('Afleveringen er registreret.')).toBeVisible();
    expect(screen.getAllByRole('button', { name: 'Aflever Skolebogen' })).toHaveLength(1);
    const time = screen.getByRole('table').querySelector('time');
    expect(time).toHaveAttribute('datetime', nextLoan.borrowedAt);
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/books')).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(([path]) => path === '/api/borrowers')).toHaveLength(2);
  });

  it('viser ikke en tom oversigt når genhentning efter aflevering fejler og kan prøve igen', async () => {
    let returned = false;
    let failRefresh = true;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
      const path = String(input);
      if (path.endsWith('/return')) {
        returned = true;
        return json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' });
      }
      if (path === '/api/books') return json([book]);
      if (path === '/api/borrowers') return json([borrower]);
      if (path === '/api/loans?active=true') {
        if (returned && failRefresh) return json({ message: 'Unavailable' }, 503);
        return json(returned ? [] : [loan]);
      }
      throw new Error(`Unexpected request ${path}`);
    }));
    render(<Returns />);
    fireEvent.click(await screen.findByRole('button', { name: 'Aflever Skolebogen' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Aktive udlån kunne ikke hentes.');
    expect(screen.queryByText('Ingen aktive udlån.')).not.toBeInTheDocument();
    expect(screen.queryByText(/Bogen kan udlånes igen/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    failRefresh = false;
    fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
