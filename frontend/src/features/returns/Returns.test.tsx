import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Returns from './Returns';

const loan = { id: 'loan-1', bookId: 'book-1', borrowerId: 'student-1', borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

function install(returnResponse: () => Response | Promise<Response> = () => json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' })) {
  const mock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/loans/loan-1/return' && init?.method === 'POST') return returnResponse();
    if (url === '/api/loans?active=true') return json([loan]);
    if (url === '/api/books') return json([{ id: 'book-1', copyNumber: 'B1', title: 'Skolebogen', author: 'Forfatter' }]);
    if (url === '/api/borrowers') return json([{ id: 'student-1', studentNumber: 'E1', name: 'Anna' }]);
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', mock);
  return mock;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Aflevering', () => {
  it('viser bog og elev og fjerner lånet efter serverens bekræftelse', async () => {
    let complete!: (response: Response) => void;
    const mock = install(() => new Promise<Response>(resolve => { complete = resolve; }));
    render(<Returns />);
    const button = await screen.findByRole('button', { name: /Registrer aflevering: Skolebogen/ });
    expect(screen.getByText('Anna (E1)')).toBeTruthy();
    fireEvent.click(button);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText('Anna (E1)')).toBeTruthy();
    complete(json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' }));
    await screen.findByText('Ingen aktive udlån.');
    expect(screen.queryByText('Anna (E1)')).toBeNull();
    expect(mock).toHaveBeenCalledWith('/api/loans/loan-1/return', { method: 'POST' });
  });

  it.each([404, 500])('bevarer rækken ved HTTP %s og tillader et nyt forsøg', async status => {
    const response = vi.fn().mockReturnValueOnce(json({ code: 'error', message: 'Fejl' }, status))
      .mockImplementation(() => json({ ...loan, returnedAt: '2026-01-02T10:00:00Z' }));
    install(response);
    render(<Returns />);
    fireEvent.click(await screen.findByRole('button', { name: /Registrer aflevering: Skolebogen/ }));
    await screen.findByRole('alert');
    expect(screen.getByText('Anna (E1)')).toBeTruthy();
    const button = screen.getByRole('button', { name: /Registrer aflevering: Skolebogen/ });
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button);
    await screen.findByText('Ingen aktive udlån.');
  });

  it('viser hentefejl og kan hente listen igen', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<Returns />);
    await screen.findByRole('alert');
    expect(screen.queryByText('Ingen aktive udlån.')).toBeNull();
    install();
    fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await screen.findByText('Anna (E1)');
  });
});
