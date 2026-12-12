import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../App';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('registrerer, udlåner, afleverer og genudlåner gennem App-navigationen', async () => {
  const books: BookDto[] = [];
  const borrowers: BorrowerDto[] = [];
  const loans: LoanDto[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (path === '/api/books') {
      if (method === 'POST') {
        const book: BookDto = { ...body, id: 'book-1' };
        books.push(book);
        return json(book, 201);
      }
      return json(books);
    }
    if (path === '/api/borrowers') {
      if (method === 'POST') {
        const borrower: BorrowerDto = { ...body, id: 'borrower-1' };
        borrowers.push(borrower);
        return json(borrower, 201);
      }
      return json(borrowers);
    }
    if (path === '/api/loans?active=true') return json(loans.filter(loan => loan.returnedAt === null));
    if (path === '/api/loans' && method === 'POST') {
      if (loans.some(loan => loan.bookId === body.bookId && loan.returnedAt === null)) return json({ code: 'conflict' }, 409);
      const loan: LoanDto = { ...body, id: `loan-${loans.length + 1}`, borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };
      loans.push(loan);
      return json(loan, 201);
    }
    const match = /^\/api\/loans\/([^/]+)\/return$/.exec(path);
    if (match && method === 'POST') {
      const loan = loans.find(item => item.id === match[1]);
      if (!loan) return json({ code: 'not_found' }, 404);
      loan.returnedAt ??= '2026-01-02T10:00:00Z';
      return json(loan);
    }
    throw new Error(`Unexpected request ${method} ${path}`);
  }));

  window.history.replaceState(null, '', '/');
  render(<App />);

  fireEvent.click(screen.getByRole('link', { name: 'Registrer bog' }));
  expect(window.location.pathname).toBe('/books/new');
  fireEvent.change(screen.getByLabelText('Eksemplarnummer'), { target: { value: 'B1' } });
  fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Flowbogen' } });
  fireEvent.change(screen.getByLabelText('Forfatter'), { target: { value: 'Forfatter' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
  await screen.findByRole('heading', { name: 'Bogen er registreret' });
  expect(books).toHaveLength(1);

  fireEvent.click(screen.getByRole('link', { name: 'Registrer elev' }));
  expect(window.location.pathname).toBe('/borrowers/new');
  fireEvent.change(screen.getByLabelText('Elevnummer'), { target: { value: 'E1' } });
  fireEvent.change(screen.getByLabelText('Navn'), { target: { value: 'Anna' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrer elev' }));
  await screen.findByText('Eleven Anna (E1) er registreret.');
  expect(borrowers).toHaveLength(1);

  async function checkoutThroughUi() {
    fireEvent.click(screen.getByRole('link', { name: 'Registrer udlån' }));
    expect(window.location.pathname).toBe('/loans/new');
    await screen.findByRole('option', { name: 'Flowbogen — B1 — Forfatter' });
    await screen.findByRole('option', { name: 'Anna — E1' });
    const bookSelect = screen.getByLabelText('Bogeksemplar');
    const borrowerSelect = screen.getByLabelText('Elev');
    await waitFor(() => {
      expect(bookSelect).not.toBeDisabled();
      expect(borrowerSelect).not.toBeDisabled();
    });
    fireEvent.change(bookSelect, { target: { value: books[0].id } });
    fireEvent.change(borrowerSelect, { target: { value: borrowers[0].id } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    await screen.findByText('Udlånet er registreret: Flowbogen (B1) til Anna.');
  }

  await checkoutThroughUi();
  expect(loans).toHaveLength(1);
  const first = { ...loans[0] };
  expect(first.returnedAt).toBeNull();

  fireEvent.click(screen.getByRole('link', { name: 'Aflevering' }));
  expect(window.location.pathname).toBe('/returns');
  const returnButton = await screen.findByRole('button', { name: 'Aflever Flowbogen' });
  expect(screen.getByText('Flowbogen')).toBeVisible();
  expect(screen.getByText('Anna')).toBeVisible();
  expect(screen.getByText('B1')).toBeVisible();
  expect(screen.getByText('E1')).toBeVisible();
  fireEvent.click(returnButton);
  await screen.findByText('Ingen aktive udlån.');
  expect(screen.queryByRole('button', { name: 'Aflever Flowbogen' })).toBeNull();
  expect(screen.queryByText('Flowbogen')).toBeNull();
  expect(loans[0].returnedAt).not.toBeNull();
  const firstReturnedAt = loans[0].returnedAt;

  await checkoutThroughUi();
  expect(loans).toHaveLength(2);
  const second = loans[1];
  expect(second.id).not.toBe(first.id);
  expect(second.bookId).toBe(first.bookId);
  expect(second.borrowerId).toBe(first.borrowerId);
  expect(second.returnedAt).toBeNull();
  expect(loans[0].returnedAt).toBe(firstReturnedAt);

  fireEvent.click(screen.getByRole('link', { name: 'Aflevering' }));
  expect(window.location.pathname).toBe('/returns');
  await screen.findByRole('button', { name: 'Aflever Flowbogen' });
  expect(screen.getAllByRole('button', { name: 'Aflever Flowbogen' })).toHaveLength(1);
  expect(screen.getByText('Anna')).toBeVisible();
  expect(screen.getByText('B1')).toBeVisible();
});
