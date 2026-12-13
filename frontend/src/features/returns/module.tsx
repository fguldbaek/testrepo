import { useEffect, useRef, useState } from 'react';
import type { Book, Borrower, Loan, FeatureModule } from '../../contracts';

type Snapshot = { loans: Loan[]; books: Book[]; borrowers: Borrower[] };
const empty: Snapshot = { loans: [], books: [], borrowers: [] };

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Oplysningerne kunne ikke hentes.');
  return response.json() as Promise<T>;
}

export function Returns() {
  const [data, setData] = useState<Snapshot>(empty);
  const [loading, setLoading] = useState(true);
  const [safe, setSafe] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState<Loan | null>(null);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState('');
  const generation = useRef(0);
  const mounted = useRef(false);
  const writing = useRef(false);
  const returned = useRef(new Set<string>());

  async function refresh() {
    const request = ++generation.current;
    setLoading(true);
    setSafe(false);
    setError('');
    try {
      const [loans, books, borrowers] = await Promise.all([
        read<Loan[]>('/api/loans?active=true'), read<Book[]>('/api/books'), read<Borrower[]>('/api/borrowers'),
      ]);
      if (!mounted.current || request !== generation.current) return;
      const active = loans.filter(x => x.returnedAt === null && !returned.current.has(x.id));
      setData({ loans: active, books, borrowers });
      setUncertain(previous => previous && active.some(loan => loan.id === previous.id) ? previous : null);
      setSafe(true);
    } catch {
      if (mounted.current && request === generation.current)
        setError('Listen kunne ikke opdateres. Hent oplysningerne igen.');
    } finally {
      if (mounted.current && request === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    mounted.current = true;
    void refresh();
    return () => { mounted.current = false; generation.current++; };
  }, []);

  async function submit(loan: Loan) {
    if (writing.current || loading || missing || (uncertain ? uncertain.id !== loan.id : !safe)) return;
    writing.current = true;
    generation.current++;
    setLoading(false);
    setBusy(loan.id);
    setError('');
    setReceipt('');
    try {
      const response = await fetch(`/api/loans/${loan.id}/return`, { method: 'POST' });
      if (!mounted.current) return;
      if (response.status >= 400 && response.status < 500) {
        setUncertain(null);
        setError(response.status === 404 ? 'Udlånet findes ikke. Opdatér listen.' : 'Afleveringen blev afvist. Opdatér listen og prøv igen.');
        setSafe(false);
        return;
      }
      if (!response.ok) throw new Error();
      const saved = await response.json() as Loan;
      if (saved.id !== loan.id || !saved.returnedAt) throw new Error();
      if (!mounted.current) return;
      returned.current.add(saved.id);
      setData(previous => ({ ...previous, loans: previous.loans.filter(x => x.id !== saved.id) }));
      setUncertain(null);
      setReceipt('Afleveringen er registreret.');
      await refresh();
    } catch {
      if (mounted.current) {
        setUncertain(loan);
        setSafe(false);
        setError('Svaret mangler. Afleveringen kan være gemt. Gentag sikkert for at få status.');
      }
    } finally {
      writing.current = false;
      if (mounted.current) setBusy(null);
    }
  }

  const missing = data.loans.some(loan => !data.books.some(b => b.id === loan.bookId) || !data.borrowers.some(b => b.id === loan.borrowerId));
  return <section className="feature feature--returns" aria-labelledby="title">
    <header className="feature-heading"><h1 id="title">Aflevering</h1><p className="subtitle">Find udlånet og registrér afleveringen.</p></header>
    {receipt && <p className="message--success" role="status">{receipt}</p>}
    {error && <p className="message--error" role="alert">{error}</p>}
    {loading && <p className="loading" role="status">Henter udlån…</p>}
    {missing && <p className="message--error" role="alert">Bog- eller elevoplysninger mangler. Opdatér listen før aflevering.</p>}
    {(!safe || missing) && !loading && <button className="button" type="button" disabled={busy !== null} onClick={() => void refresh()}>Prøv igen</button>}
    {uncertain && <form className="form" onSubmit={event => { event.preventDefault(); void submit(uncertain); }}>
      <p className="help">Udlån {uncertain.id}: Gentagelse bevarer første afleveringstid.</p>
      <button className="button button--primary" disabled={busy !== null || loading || missing} type="submit">Gentag aflevering sikkert</button>
    </form>}
    {safe && !loading && data.loans.length === 0 && <div className="empty">
      <svg className="illustration" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h8v15H3ZM13 5h8v15h-8ZM6 9h2M16 9h2" /></svg>
      <p>Ingen aktive udlån.</p><a href="/loans/new">Registrér udlån</a>
    </div>}
    <ul className="records">{data.loans.map(loan => {
      const book = data.books.find(x => x.id === loan.bookId);
      const borrower = data.borrowers.find(x => x.id === loan.borrowerId);
      return <li className="record" key={loan.id}>
        <p className="record-id">{book?.copyNumber ?? loan.bookId}</p>
        <h2 className="record-title">{book?.title ?? 'Bogoplysninger mangler'}</h2>
        <p className="record-meta">{book?.author}</p>
        <p className="record-meta">{borrower ? `${borrower.studentNumber} · ${borrower.name}` : `Elevoplysninger mangler: ${loan.borrowerId}`}</p>
        <p className="record-meta">Udlånt <time dateTime={loan.borrowedAt}>{new Intl.DateTimeFormat('da-DK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(loan.borrowedAt))} UTC</time></p>
        <form className="form" onSubmit={event => { event.preventDefault(); void submit(loan); }}>
          <button className="button button--primary" type="submit" disabled={!safe || missing || busy !== null || uncertain !== null} aria-label={`Registrér aflevering: ${book?.copyNumber ?? loan.bookId}`}>{busy === loan.id ? 'Registrerer…' : 'Registrér aflevering'}</button>
        </form>
      </li>;
    })}</ul>
  </section>;
}

export const module: FeatureModule = { path: '/returns', label: 'Aflevering', Component: Returns };
