import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';
import Returns from './Returns';

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('viser et registreret udlån, afleverer og tillader genudlån i et sammenhængende UI-flow', async () => {
  // Stateful API boundary: other tickets own registration and checkout components.
  const books: BookDto[] = [];
  const borrowers: BorrowerDto[] = [];
  const loans: LoanDto[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (path === '/api/books') {
      if (method === 'POST') { const book = { ...body, id: 'book-1' }; books.push(book); return json(book, 201); }
      return json(books);
    }
    if (path === '/api/borrowers') {
      if (method === 'POST') { const borrower = { ...body, id: 'borrower-1' }; borrowers.push(borrower); return json(borrower, 201); }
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

  async function post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    expect(response.status).toBe(201);
    return response.json() as Promise<T>;
  }
  const book = await post<BookDto>('/api/books', { copyNumber: 'B1', title: 'Flowbogen', author: 'Forfatter' });
  const borrower = await post<BorrowerDto>('/api/borrowers', { studentNumber: 'E1', name: 'Anna' });
  const first = await post<LoanDto>('/api/loans', { bookId: book.id, borrowerId: borrower.id });
  const view = render(<Returns />);
  const returnButton = await screen.findByRole('button', { name: 'Aflever Flowbogen' });
  expect(screen.getByText('Anna')).toBeTruthy();
  fireEvent.click(returnButton);
  await screen.findByText('Ingen aktive udlån.');
  expect(screen.queryByRole('button', { name: 'Aflever Flowbogen' })).toBeNull();
  expect(loans[0].returnedAt).not.toBeNull();
  const second = await post<LoanDto>('/api/loans', { bookId: book.id, borrowerId: borrower.id });
  expect(second.id).not.toBe(first.id);
  expect(second.returnedAt).toBeNull();
  view.unmount();
  render(<Returns />);
  await screen.findByRole('button', { name: 'Aflever Flowbogen' });
  expect(screen.getAllByRole('button', { name: 'Aflever Flowbogen' })).toHaveLength(1);
  expect(screen.getByText('Anna')).toBeTruthy();
});
