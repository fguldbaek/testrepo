import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';
import App from '../../App';

const bookId = '11111111-1111-4111-8111-111111111111';
const borrowerId = '22222222-2222-4222-8222-222222222222';
const loanIds = [
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
];

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

it('registrerer bog og elev, udlåner, afleverer og genudlåner samme bog gennem App', async () => {
  const books: BookDto[] = [];
  const borrowers: BorrowerDto[] = [];
  const loans: LoanDto[] = [];
  const respond = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
  const api = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const post = init?.method === 'POST';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    if (url === '/api/books') {
      if (!post) return respond(books);
      const book: BookDto = { ...body, id: bookId };
      books.push(book);
      return respond(book, 201);
    }
    if (url === '/api/borrowers') {
      if (!post) return respond(borrowers);
      const borrower: BorrowerDto = { ...body, id: borrowerId };
      borrowers.push(borrower);
      return respond(borrower, 201);
    }
    if (url === '/api/loans?active=true' && !post) {
      return respond(loans.filter(loan => loan.returnedAt === null));
    }
    if (url === '/api/loans' && post) {
      if (loans.some(loan => loan.bookId === body.bookId && loan.returnedAt === null)) {
        return respond({ code: 'active_loan', message: 'Bogen er udlånt.' }, 409);
      }
      if (!books.some(book => book.id === body.bookId) || !borrowers.some(borrower => borrower.id === body.borrowerId)) {
        return respond({ code: 'not_found', message: 'Bog eller elev findes ikke.' }, 404);
      }
      const loan: LoanDto = {
        ...body,
        id: loanIds[loans.length],
        borrowedAt: '2026-01-01T10:00:00Z',
        returnedAt: null,
      };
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
  });
  vi.stubGlobal('fetch', api);

  function navigate(label: string, path: string) {
    const link = screen.getByRole('link', { name: label });
    expect(link.getAttribute('href')).toBe(`#${path}`);
    fireEvent.click(link);
    // jsdom does not synchronously perform browser hash navigation.
    act(() => {
      window.history.replaceState(null, '', `/#${path}`);
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(link.getAttribute('aria-current')).toBe('page');
  }

  async function checkout() {
    navigate('Udlån bog', '/loans/new');
    await screen.findByRole('option', { name: 'B1 – Flowbogen – Forfatter' });
    await screen.findByRole('option', { name: 'E1 – Anna' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Bogeksemplar' }), { target: { value: bookId } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Elev' }), { target: { value: borrowerId } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrer udlån' }));
    await screen.findByText('Udlånet er registreret.');
    expect(screen.getByText('B1 – Flowbogen til Anna.')).toBeTruthy();
  }

  window.history.replaceState(null, '', '/#/books/new');
  render(<App />);
  expect(screen.getByRole('link', { name: 'Aflevering' }).getAttribute('href')).toBe('#/returns');
  expect(screen.getByRole('heading', { name: 'Registrer et bogeksemplar' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Eksemplarnummer'), { target: { value: 'B1' } });
  fireEvent.change(screen.getByLabelText('Titel'), { target: { value: 'Flowbogen' } });
  fireEvent.change(screen.getByLabelText('Forfatter'), { target: { value: 'Forfatter' } });
  fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
  await screen.findByRole('heading', { name: 'Bogen er gemt' });
  expect(books).toEqual([{ id: bookId, copyNumber: 'B1', title: 'Flowbogen', author: 'Forfatter' }]);

  navigate('Registrer elev', '/borrowers/new');
  fireEvent.change(screen.getByLabelText('Elevnummer'), { target: { value: 'E1' } });
  fireEvent.change(screen.getByLabelText('Navn'), { target: { value: 'Anna' } });
  fireEvent.click(screen.getByRole('button', { name: 'Registrer elev' }));
  await screen.findByText('Eleven Anna (E1) er registreret.');
  expect(borrowers).toEqual([{ id: borrowerId, studentNumber: 'E1', name: 'Anna' }]);

  await checkout();
  expect(loans).toHaveLength(1);
  const loan = { ...loans[0] };
  expect(loan.bookId).toBe(bookId);
  expect(loan.borrowerId).toBe(borrowerId);
  expect(loan.returnedAt).toBeNull();

  navigate('Aflevering', '/returns');
  expect(await screen.findByText('Anna (E1)')).toBeTruthy();
  const returnButton = screen.getByRole('button', { name: 'Registrer aflevering: Flowbogen (B1)' });
  const row = returnButton.closest('tr')!;
  expect(within(row).getByText(/Flowbogen \(B1\)/)).toBeTruthy();
  expect(within(row).getByText(/Forfatter/)).toBeTruthy();
  expect(within(row).getByText('Anna (E1)')).toBeTruthy();
  fireEvent.click(returnButton);
  await screen.findByText('Ingen aktive udlån.');
  expect(screen.queryByText('Anna (E1)')).toBeNull();
  expect(screen.queryByRole('button', { name: /Registrer aflevering:/ })).toBeNull();
  expect(screen.getByText('Afleveringen er registreret. Bogen kan udlånes igen.')).toBeTruthy();
  expect(api).toHaveBeenCalledWith(`/api/loans/${loan.id}/return`, { method: 'POST' });

  const firstTime = loans[0].returnedAt;
  expect(firstTime).not.toBeNull();
  // Exercise an explicit repeated request separately from the user flow.
  const repeatResponse = await fetch(`/api/loans/${loan.id}/return`, { method: 'POST' });
  expect(repeatResponse.status).toBe(200);
  const repeated = await repeatResponse.json() as LoanDto;
  expect(repeated.returnedAt).toBe(firstTime);

  await checkout();
  expect(loans).toHaveLength(2);
  const next = loans[1];
  expect(next.id).not.toBe(loan.id);
  expect(next.bookId).toBe(bookId);
  expect(next.borrowerId).toBe(borrowerId);
  expect(next.returnedAt).toBeNull();
  expect(loans[0].returnedAt).toBe(firstTime);

  navigate('Aflevering', '/returns');
  expect(await screen.findByText('Anna (E1)')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: /Registrer aflevering: Flowbogen/ })).toHaveLength(1);
  expect(screen.getAllByRole('row')).toHaveLength(2);
});
