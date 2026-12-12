import { useEffect, useState } from 'react';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';

async function read<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) throw new Error('Anmodningen mislykkedes. Prøv igen.');
  return response.json() as Promise<T>;
}

type Data = { loans: LoanDto[]; books: BookDto[]; borrowers: BorrowerDto[] };

export default function Returns() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<string[]>([]);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let mounted = true;
    setError('');
    Promise.all([
      read<LoanDto[]>('/api/loans?active=true'),
      read<BookDto[]>('/api/books'),
      read<BorrowerDto[]>('/api/borrowers'),
    ]).then(([loans, books, borrowers]) => {
      if (mounted) setData({ loans: loans.filter(loan => loan.returnedAt === null), books, borrowers });
    }).catch(() => {
      if (mounted) setError('Aktive udlån kunne ikke hentes.');
    });
    return () => { mounted = false; };
  }, [attempt]);

  async function returnLoan(id: string) {
    setPending(previous => [...previous, id]);
    setError('');
    setNotice('');
    try {
      const returned = await read<LoanDto>(`/api/loans/${encodeURIComponent(id)}/return`, { method: 'POST' });
      if (returned.id !== id || !returned.returnedAt) throw new Error('Aflevering blev ikke bekræftet.');
      // Et idempotent svar om det gamle lån siger ikke, om bogen er genudlånt.
      // Vis først en oversigt igen, når alle kilder er genhentet.
      setData(null);
      setNotice('Afleveringen er registreret.');
      setAttempt(value => value + 1);
    } catch {
      setError('Afleveringen kunne ikke registreres. Prøv igen.');
    } finally {
      setPending(previous => previous.filter(value => value !== id));
    }
  }

  return <section aria-labelledby="returns-heading">
    <h1 id="returns-heading">Registrer aflevering</h1>
    {error && <div role="alert">{error} {!data && <button onClick={() => setAttempt(value => value + 1)}>Prøv igen</button>}</div>}
    {notice && <p role="status">{notice}</p>}
    {!data && !error && <p role="status">Henter aktive udlån…</p>}
    {data && (data.loans.length === 0 ? <p>Ingen aktive udlån.</p> : <table>
      <caption>Aktive udlån til aflevering</caption>
      <thead><tr><th scope="col">Bog</th><th scope="col">Eksemplar</th><th scope="col">Elev</th><th scope="col">Elevnummer</th><th scope="col">Udlånt</th><th scope="col">Handling</th></tr></thead>
      <tbody>{data.loans.map(loan => {
        const book = data.books.find(item => item.id === loan.bookId);
        const borrower = data.borrowers.find(item => item.id === loan.borrowerId);
        const title = book?.title ?? `Ukendt bog (${loan.bookId})`;
        return <tr key={loan.id}>
          <td>{title}</td><td>{book?.copyNumber ?? '—'}</td>
          <td>{borrower?.name ?? `Ukendt elev (${loan.borrowerId})`}</td><td>{borrower?.studentNumber ?? '—'}</td>
          <td><time dateTime={loan.borrowedAt}>{new Date(loan.borrowedAt).toLocaleString('da-DK')}</time></td>
          <td><button disabled={pending.includes(loan.id)} aria-label={`Aflever ${title}`} onClick={() => void returnLoan(loan.id)}>{pending.includes(loan.id) ? 'Registrerer…' : 'Aflever'}</button></td>
        </tr>;
      })}</tbody>
    </table>)}
  </section>;
}
