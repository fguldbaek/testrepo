import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import Checkout from './Checkout';

const bookId = '11111111-1111-1111-1111-111111111111';
const borrowerId = '22222222-2222-2222-2222-222222222222';
const books = [{ id: bookId, copyNumber: 'B-1', title: 'Skolebogen', author: 'Forfatter' }];
const borrowers = [{ id: borrowerId, studentNumber: 'E-1', name: 'Anna' }];
const loan = {
  id: '33333333-3333-3333-3333-333333333333', bookId, borrowerId,
  borrowedAt: '2026-01-02T10:00:00Z', returnedAt: null,
};

function response(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function setup(postResponse = response(loan, 201), selectedBooks = books) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
    if (url === '/api/books') return response(selectedBooks);
    if (url === '/api/borrowers') return response(borrowers);
    if (url === '/api/loans' && init?.method === 'POST') return postResponse;
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<Checkout />);
  return fetchMock;
}

async function selectOptions() {
  await screen.findByRole('option', { name: /B-1.*Skolebogen/ });
  await screen.findByRole('option', { name: /E-1.*Anna/ });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Registrer udlån' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.change(screen.getByLabelText('Bogeksemplar'), { target: { value: bookId } });
  fireEvent.change(screen.getByLabelText('Elev'), { target: { value: borrowerId } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Checkout', () => {
  it('loads choices and confirms the loan returned by the API', async () => {
    const fetchMock = setup();
    await selectOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(await screen.findByText('Udlånet er registreret.')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Skolebogen til Anna');
    expect(fetchMock).toHaveBeenCalledWith('/api/loans', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookId, borrowerId }),
    });
  });

  it('requires both selections before sending a request', async () => {
    const fetchMock = setup();
    await selectOptions();
    fireEvent.change(screen.getByLabelText('Elev'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Vælg en gyldig bog og elev.');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/loans')).toBe(false);
  });

  it('rejects a malformed UUID from an option without posting', async () => {
    const fetchMock = setup(response(loan, 201), [{ ...books[0], id: 'invalid' }]);
    await screen.findByRole('option', { name: /B-1.*Skolebogen/ });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Registrer udlån' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText('Bogeksemplar'), { target: { value: 'invalid' } });
    fireEvent.change(screen.getByLabelText('Elev'), { target: { value: borrowerId } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Vælg en gyldig bog og elev.');
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/loans')).toBe(false);
  });

  it.each([
    [400, 'invalid_loan', 'Vælg en gyldig bog og elev.'],
    [404, 'book_not_found', 'Bogeksemplaret findes ikke.'],
    [404, 'borrower_not_found', 'Eleven findes ikke.'],
    [409, 'book_already_on_loan', 'Bogeksemplaret er allerede udlånt.'],
  ])('shows API error %s (%s) and keeps the selected values', async (status, code, message) => {
    setup(response({ code, message }, status));
    await selectOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByText('Udlånet er registreret.')).toBeNull();
    expect((screen.getByLabelText('Bogeksemplar') as HTMLSelectElement).value).toBe(bookId);
    expect((screen.getByLabelText('Elev') as HTMLSelectElement).value).toBe(borrowerId);
  });

  it('offers retry after loading fails', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    render(<Checkout />);
    expect((await screen.findByRole('alert')).textContent).toContain('kunne ikke hentes');
    fetchMock.mockImplementation(async (url: string) => response(url === '/api/books' ? books : borrowers));
    fireEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await screen.findByRole('option', { name: /B-1.*Skolebogen/ });
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('prevents a second submit while the first request is pending', async () => {
    let finish!: (value: Response) => void;
    const pending = new Promise<Response>(resolve => { finish = resolve; });
    const fetchMock = vi.fn((url: string) => {
      if (url === '/api/books') return Promise.resolve(response(books));
      if (url === '/api/borrowers') return Promise.resolve(response(borrowers));
      return pending;
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<Checkout />);
    await selectOptions();
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    const savingButton = screen.getByRole('button', { name: 'Registrerer…' });
    fireEvent.click(savingButton);
    expect((savingButton.closest('fieldset') as HTMLFieldSetElement).disabled).toBe(true);
    expect(fetchMock.mock.calls.filter(([url]) => url === '/api/loans')).toHaveLength(1);
    finish(response(loan, 201));
    await screen.findByText('Udlånet er registreret.');
  });
});
