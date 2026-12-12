import { useEffect, useState } from 'react';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';

type Overview = {
  loans: LoanDto[];
  books: BookDto[];
  borrowers: BorrowerDto[];
};

type State =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; data: Overview };

async function get<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error('Hentning mislykkedes');
  return response.json() as Promise<T>;
}

export default function ActiveLoans() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    Promise.all([
      get<LoanDto[]>('/api/loans?active=true', controller.signal),
      get<BookDto[]>('/api/books', controller.signal),
      get<BorrowerDto[]>('/api/borrowers', controller.signal),
    ])
      .then(([loans, books, borrowers]) => {
        if (mounted) {
          setState({
            status: 'ready',
            data: { loans: loans.filter(loan => loan.returnedAt === null), books, borrowers },
          });
        }
      })
      .catch(() => {
        if (mounted) setState({ status: 'error' });
      });
    return () => {
      mounted = false;
      controller.abort();
    };
  }, []);

  if (state.status === 'loading') {
    return <section aria-label="Aktive udlån"><h1>Aktive udlån</h1><p role="status">Henter aktive udlån…</p></section>;
  }
  if (state.status === 'error') {
    return <section aria-label="Aktive udlån"><h1>Aktive udlån</h1><p role="alert">Aktive udlån kunne ikke hentes. Prøv at genindlæse siden.</p></section>;
  }

  const { loans, books, borrowers } = state.data;
  const booksById = new Map(books.map(book => [book.id, book]));
  const borrowersById = new Map(borrowers.map(borrower => [borrower.id, borrower]));

  return (
    <section aria-label="Aktive udlån">
      <h1>Aktive udlån</h1>
      {loans.length === 0 ? <p>Der er ingen aktive udlån.</p> : (
        <table>
          <caption>Bøger udlånt til elever</caption>
          <thead>
            <tr>
              <th scope="col">Titel</th>
              <th scope="col">Eksemplarnummer</th>
              <th scope="col">Elevnavn</th>
              <th scope="col">Elevnummer</th>
              <th scope="col">Udlånt</th>
            </tr>
          </thead>
          <tbody>
            {loans.map(loan => {
              const book = booksById.get(loan.bookId);
              const borrower = borrowersById.get(loan.borrowerId);
              return (
                <tr key={loan.id}>
                  <td>{book?.title ?? 'Ukendt bog'}</td>
                  <td>{book?.copyNumber ?? 'Ukendt eksemplarnummer'}</td>
                  <td>{borrower?.name ?? 'Ukendt elev'}</td>
                  <td>{borrower?.studentNumber ?? 'Ukendt elevnummer'}</td>
                  <td><time dateTime={loan.borrowedAt}>{new Date(loan.borrowedAt).toLocaleString('da-DK')}</time></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
