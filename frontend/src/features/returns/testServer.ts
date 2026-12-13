import { vi } from 'vitest';
import type { Book, Borrower, Loan } from '../../contracts';

export function server() {
  const books: Book[] = [];
  const borrowers: Borrower[] = [];
  const loans: Loan[] = [];
  let sequence = 0;
  const id = () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, '0')}`;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const state = { failReads: false, loseReturn: false, saveLost: true, reject: 0 };
  const fetchMock = vi.fn<typeof fetch>(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input), 'http://localhost');
    const method = (_init?.method ?? request?.method ?? 'GET').toUpperCase();
    const path = url.pathname;
    if (method === 'GET') {
      if (state.failReads) return json({}, 503);
      if (path === '/api/books') return json(books);
      if (path === '/api/borrowers') return json(borrowers);
      if (path === '/api/loans' && url.searchParams.get('active') === 'true') return json(loans.filter(x => !x.returnedAt));
    }
    if (method === 'POST' && path.endsWith('/return')) {
      if (state.reject) return json({ code: 'validation', message: 'Afvist' }, state.reject);
      const loan = loans.find(x => `/api/loans/${x.id}/return` === path);
      if (!loan) return json({ code: 'not_found', message: 'Ukendt udlån' }, 404);
      if (!state.loseReturn || state.saveLost) loan.returnedAt ??= '2026-01-02T12:00:00Z';
      if (state.loseReturn) { state.loseReturn = false; throw new TypeError('Mistet svar'); }
      return json(loan);
    }
    if (method === 'POST') {
      const body = JSON.parse(String(_init?.body ?? await request?.text())) as Record<string, string>;
      if (path === '/api/books') { const book = { ...body, id: id() } as Book; books.push(book); return json(book, 201); }
      if (path === '/api/borrowers') { const borrower = { ...body, id: id() } as Borrower; borrowers.push(borrower); return json(borrower, 201); }
      if (path === '/api/loans') {
        if (loans.some(x => x.bookId === body.bookId && !x.returnedAt)) return json({ code: 'book_unavailable', message: 'Bogen er udlånt.' }, 409);
        const loan = { ...body, id: id(), borrowedAt: '2026-01-01T12:00:00Z', returnedAt: null } as Loan;
        loans.push(loan); return json(loan, 201);
      }
    }
    throw new Error(`Uventet request: ${method} ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  function seed() {
    books.push({ id: id(), copyNumber: 'B1', title: 'Bogen', author: 'Forfatter' });
    borrowers.push({ id: id(), studentNumber: 'E1', name: 'Eleven' });
    loans.push({ id: id(), bookId: books[0].id, borrowerId: borrowers[0].id, borrowedAt: '2026-01-01T12:00:00Z', returnedAt: null });
  }
  return { books, borrowers, loans, state, fetchMock, seed };
}
