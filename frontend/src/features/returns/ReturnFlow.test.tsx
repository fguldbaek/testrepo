import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';
import Returns from './Returns';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('registrerer bog og elev via API, viser lånet, afleverer og udlåner samme bog igen', async () => {
  const books: BookDto[] = [];
  const borrowers: BorrowerDto[] = [];
  const loans: LoanDto[] = [];
  const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const post = init?.method === 'POST';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/books') {
      if (!post) return respond(books);
      const book: BookDto = { id: 'book-1', ...body };
      books.push(book);
      return respond(book, 201);
    }
    if (url === '/api/borrowers') {
      if (!post) return respond(borrowers);
      const borrower: BorrowerDto = { id: 'borrower-1', ...body };
      borrowers.push(borrower);
      return respond(borrower, 201);
    }
    if (url === '/api/loans?active=true' && !post) return respond(loans.filter(loan => loan.returnedAt === null));
    if (url === '/api/loans' && post) {
      if (loans.some(loan => loan.bookId === body.bookId && loan.returnedAt === null)) return respond({ code: 'active_loan', message: 'Bogen er udlånt.' }, 409);
      const loan: LoanDto = { id: `loan-${loans.length + 1}`, ...body, borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };
      loans.push(loan);
      return respond(loan, 201);
    }
    const match = url.match(/^\/api\/loans\/([^/]+)\/return$/);
    if (match && post) {
      const loan = loans.find(item => item.id === match[1]);
      if (!loan) return respond({ code: 'loan_not_found', message: 'Ukendt lån.' }, 404);
      loan.returnedAt ??= '2026-01-02T10:00:00Z';
      return respond(loan);
    }
    throw new Error(`Unexpected request: ${url}`);
  }));

  async function post<T>(url: string, body?: unknown): Promise<T> {
    const response = await fetch(url, { method: 'POST', ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
    expect(response.ok).toBe(true);
    return response.json() as Promise<T>;
  }

  const book = await post<BookDto>('/api/books', { copyNumber: 'B1', title: 'Flowbogen', author: 'Forfatter' });
  const borrower = await post<BorrowerDto>('/api/borrowers', { studentNumber: 'E1', name: 'Anna' });
  const loan = await post<LoanDto>('/api/loans', { bookId: book.id, borrowerId: borrower.id });
  render(<Returns />);
  expect(await screen.findByText('Anna (E1)')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: /Registrer aflevering: Flowbogen/ }));
  await screen.findByText('Ingen aktive udlån.');
  const firstTime = loans[0].returnedAt;
  expect(firstTime).not.toBeNull();
  const repeated = await post<LoanDto>(`/api/loans/${loan.id}/return`);
  expect(repeated.returnedAt).toBe(firstTime);
  const next = await post<LoanDto>('/api/loans', { bookId: book.id, borrowerId: borrower.id });
  expect(next.id).not.toBe(loan.id);
  expect(next.bookId).toBe(book.id);
  expect(next.returnedAt).toBeNull();
  cleanup();
  render(<Returns />);
  expect(await screen.findByText('Anna (E1)')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /Registrer aflevering: Flowbogen/ })).toHaveLength(1);
});
