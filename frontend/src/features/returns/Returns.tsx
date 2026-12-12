import { useEffect, useState } from 'react';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';

async function read<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Aktive udlån kunne ikke hentes.');
  return response.json() as Promise<T>;
}

export default function Returns() {
  const [loans, setLoans] = useState<LoanDto[]>([]);
  const [books, setBooks] = useState<BookDto[]>([]);
  const [borrowers, setBorrowers] = useState<BorrowerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    Promise.all([
      read<LoanDto[]>('/api/loans?active=true', controller.signal),
      read<BookDto[]>('/api/books', controller.signal),
      read<BorrowerDto[]>('/api/borrowers', controller.signal),
    ]).then(([active, allBooks, allBorrowers]) => {
      if (controller.signal.aborted) return;
      setLoans(active.filter(loan => loan.returnedAt === null));
      setBooks(allBooks);
      setBorrowers(allBorrowers);
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError('Aktive udlån kunne ikke hentes. Prøv igen.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  async function returnLoan(loan: LoanDto) {
    setPending(loan.id);
    setError('');
    setNotice('');
    try {
      const response = await fetch(`/api/loans/${encodeURIComponent(loan.id)}/return`, { method: 'POST' });
      if (!response.ok) throw new Error();
      const returned = await response.json() as LoanDto;
      if (returned.id !== loan.id || !returned.returnedAt) throw new Error();
      setLoans(current => current.filter(item => item.id !== loan.id));
      setNotice('Afleveringen er registreret. Bogen kan udlånes igen.');
    } catch {
      setError('Afleveringen kunne ikke registreres. Prøv igen.');
    } finally {
      setPending(null);
    }
  }

  return <section aria-labelledby="returns-title">
    <h1 id="returns-title">Registrer aflevering</h1>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {loading ? <p role="status">Henter aktive udlån…</p> : loadError ? <div>
      <p role="alert">{loadError}</p>
      <button onClick={() => setAttempt(value => value + 1)}>Prøv igen</button>
    </div> : loans.length === 0 ? <p>Ingen aktive udlån.</p> : <table>
      <caption>Aktive udlån til aflevering</caption>
      <thead><tr><th>Bog</th><th>Elev</th><th>Udlånt</th><th>Handling</th></tr></thead>
      <tbody>{loans.map(loan => {
        const book = books.find(item => item.id === loan.bookId);
        const borrower = borrowers.find(item => item.id === loan.borrowerId);
        const bookLabel = book ? `${book.title} (${book.copyNumber})` : `Ukendt bog (${loan.bookId})`;
        return <tr key={loan.id}>
          <td>{bookLabel}{book && <span> · {book.author}</span>}</td>
          <td>{borrower ? `${borrower.name} (${borrower.studentNumber})` : `Ukendt elev (${loan.borrowerId})`}</td>
          <td><time dateTime={loan.borrowedAt}>{new Date(loan.borrowedAt).toLocaleString('da-DK')}</time></td>
          <td><button disabled={pending !== null} aria-label={`Registrer aflevering: ${bookLabel}`} onClick={() => void returnLoan(loan)}>
            {pending === loan.id ? 'Registrerer…' : 'Registrer aflevering'}
          </button></td>
        </tr>;
      })}</tbody>
    </table>}
  </section>;
}
