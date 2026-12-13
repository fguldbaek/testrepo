import { useEffect, useRef, useState } from 'react';
import type { Book, Borrower, FeatureModule, Loan } from '../../contracts';

type Row = { loan: Loan; book: Book; borrower: Borrower };
type State =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; rows: Row[] };

async function get<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Aktive udlån kunne ikke hentes.');
  return response.json() as Promise<T>;
}

function timestamp(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error('Et udlån har et ugyldigt tidspunkt.');
  return date.toISOString().replace('T', ' ').replace('.000Z', ' UTC');
}

export function ActiveLoans() {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const sequence = useRef(0);

  useEffect(() => {
    const request = ++sequence.current;
    const controller = new AbortController();
    setState({ kind: 'loading' });
    async function load() {
      try {
        const [loans, books, borrowers] = await Promise.all([
          get<Loan[]>('/api/loans?active=true', controller.signal),
          get<Book[]>('/api/books', controller.signal),
          get<Borrower[]>('/api/borrowers', controller.signal),
        ]);
        const bookMap = new Map(books.map(book => [book.id, book]));
        const borrowerMap = new Map(borrowers.map(borrower => [borrower.id, borrower]));
        const rows = loans.filter(loan => loan.returnedAt === null).map(loan => {
          const book = bookMap.get(loan.bookId);
          const borrower = borrowerMap.get(loan.borrowerId);
          if (!book || !borrower)
            throw new Error('Bog- eller elevoplysninger mangler. Hent oversigten igen.');
          timestamp(loan.borrowedAt);
          return { loan, book, borrower };
        });
        rows.sort((a, b) => Date.parse(a.loan.borrowedAt) - Date.parse(b.loan.borrowedAt)
          || a.loan.id.localeCompare(b.loan.id));
        if (!controller.signal.aborted && request === sequence.current)
          setState({ kind: 'ready', rows });
      } catch (error) {
        if (!controller.signal.aborted && request === sequence.current)
          setState({ kind: 'error', message: error instanceof Error
            ? error.message : 'Aktive udlån kunne ikke hentes.' });
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return (
    <section className="feature feature--active-loans" aria-labelledby="title">
      <header className="feature-heading">
        <h1 id="title">Aktive udlån</h1>
        <p className="subtitle">Se, hvem der har skolens bøger. Tidspunkter vises i UTC.</p>
      </header>
      {state.kind === 'loading' && <p className="loading" role="status">Henter aktive udlån…</p>}
      {state.kind === 'error' && <>
        <p className="message--error" role="alert">{state.message}</p>
        <button className="button" type="button" onClick={() => setAttempt(value => value + 1)}>Prøv igen</button>
      </>}
      {state.kind === 'ready' && (state.rows.length === 0 ?
        <div className="empty">
          <svg className="illustration" viewBox="0 0 96 96" aria-hidden="true">
            <path d="M16 20h24v56H16Zm28 0h16v56H44Zm20 4 14-4 14 54-14 4Z" />
          </svg>
          <p>Ingen aktive udlån.</p>
          <a className="button button--primary" href="/loans/new">Registrér udlån</a>
        </div> : <>
          <p>{state.rows.length === 1 ? '1 aktivt udlån' : `${state.rows.length} aktive udlån`}</p>
          <ul className="records">
            {state.rows.map(({ loan, book, borrower }) => <li className="record" key={loan.id}>
              <p className="record-id">{book.copyNumber}</p>
              <h2 className="record-title">{book.title}</h2>
              <p className="record-meta">{borrower.studentNumber} · {borrower.name}</p>
              <p className="record-meta">Udlånt <time dateTime={loan.borrowedAt}>{timestamp(loan.borrowedAt)}</time></p>
            </li>)}
          </ul>
          <a className="button" href="/returns">Registrér aflevering</a>
        </>)}
    </section>
  );
}

export const module: FeatureModule = {
  path: '/loans', label: 'Aktive udlån', Component: ActiveLoans,
};
