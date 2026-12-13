import { useEffect, useRef, useState } from 'react';
import type { Book, Borrower, Loan, FeatureModule } from '../../contracts';

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Valgmulighederne kunne ikke hentes.');
  return response.json() as Promise<T>;
}
const bookLabel = (book: Book) => `${book.copyNumber} · ${book.title} · ${book.author}`;
const borrowerLabel = (borrower: Borrower) => `${borrower.studentNumber} · ${borrower.name}`;

export function Checkout() {
  const [books, setBooks] = useState<Book[]>([]);
  const [borrowers, setBorrowers] = useState<Borrower[]>([]);
  const [bookId, setBookId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [receipt, setReceipt] = useState('');
  const generation = useRef(0);
  const writing = useRef(false);

  async function refresh(preserveError = false) {
    const version = ++generation.current;
    setLoading(true);
    setReady(false);
    setLoadError('');
    try {
      const [allBooks, allBorrowers, loans] = await Promise.all([
        read<Book[]>('/api/books'), read<Borrower[]>('/api/borrowers'),
        read<Loan[]>('/api/loans?active=true'),
      ]);
      if (version !== generation.current) return;
      setBooks(allBooks.filter(book => !loans.some(loan => loan.bookId === book.id && loan.returnedAt === null)));
      setBorrowers(allBorrowers);
      setReady(true);
      setUnknown(false);
      if (!preserveError) setError('');
    } catch {
      if (version === generation.current)
        setLoadError('Valgmulighederne kunne ikke hentes. Prøv igen.');
    } finally {
      if (version === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
    return () => { generation.current++; };
  }, []);

  const book = books.find(item => item.id === bookId);
  const borrower = borrowers.find(item => item.id === borrowerId);
  function changed() {
    if (!ready || unknown) return;
    setError('');
    setReceipt('');
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || !ready || !book || !borrower || unknown) return;
    writing.current = true;
    setSaving(true);
    setError('');
    setReceipt('');
    const description = `${bookLabel(book)} til ${borrowerLabel(borrower)}`;
    try {
      const response = await fetch('/api/loans', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, borrowerId }),
      });
      if (response.status >= 400 && response.status < 500) {
        let message = response.status === 404 ? 'Bogen eller eleven findes ikke.' :
          response.status === 409 ? 'Bogeksemplaret er allerede udlånt.' : 'Valget blev afvist. Kontrollér bog og elev.';
        try {
          const body: unknown = await response.json();
          if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string') message = body.message;
        } catch { /* Statuskoden er en entydig afvisning. */ }
        setError(message);
        await refresh(true);
        return;
      }
      if (response.status !== 201) throw new Error('unknown');
      const loan = await response.json() as Loan;
      if (!loan.id || loan.bookId !== bookId || loan.borrowerId !== borrowerId) throw new Error('unknown');
      setReceipt(`Udlån registreret: ${description}.`);
      setBooks(previous => previous.filter(item => item.id !== loan.bookId));
      setBookId('');
      await refresh();
    } catch {
      setUnknown(true);
      setReady(false);
      setError('');
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }

  return <section className="feature feature--checkout" aria-labelledby="title">
    <header className="feature-heading"><h1 id="title">Udlån</h1><p className="subtitle">Vælg bog og elev.</p></header>
    {loading && <p className="loading" role="status">Henter valgmuligheder…</p>}
    {(unknown || error || loadError) && <p className="message--error" role="alert">
      {unknown ? 'Resultatet er ukendt. Genhent valgmulighederne før et nyt forsøg. Et eventuelt gemt udlån ses under aktive udlån.' : error}
      {loadError && ` ${loadError}`}
    </p>}
    {receipt && <p className="message--success" role="status">{receipt}</p>}
    <form className="form" onSubmit={submit}>
      <div className="field"><label htmlFor="checkout-book">Bogeksemplar</label>
        <select id="checkout-book" name="bookId" value={bookId} disabled={saving || unknown} onChange={event => { setBookId(event.target.value); changed(); }} aria-describedby="book-help" required>
          <option value="">Vælg bogeksemplar</option>
          {bookId && !book && <option value={bookId} disabled>{bookId} · Ikke tilgængeligt i de hentede valg</option>}
          {books.map(item => <option key={item.id} value={item.id}>{bookLabel(item)}</option>)}
        </select><p className="help" id="book-help">Kun ledige eksemplarer kan udlånes.</p></div>
      <div className="field"><label htmlFor="checkout-borrower">Elev</label>
        <select id="checkout-borrower" name="borrowerId" value={borrowerId} disabled={saving || unknown} onChange={event => { setBorrowerId(event.target.value); changed(); }} aria-describedby="borrower-help" required>
          <option value="">Vælg elev</option>
          {borrowerId && !borrower && <option value={borrowerId} disabled>{borrowerId} · Ikke tilgængelig i de hentede valg</option>}
          {borrowers.map(item => <option key={item.id} value={item.id}>{borrowerLabel(item)}</option>)}
        </select><p className="help" id="borrower-help">Vælg elevnummer og navn.</p></div>
      <dl className="selection"><dt>Bogeksemplar</dt><dd>{book ? bookLabel(book) : bookId || 'Ingen bog valgt'}</dd><dt>Elev</dt><dd>{borrower ? borrowerLabel(borrower) : borrowerId || 'Ingen elev valgt'}</dd></dl>
      <button className="button button--primary" type="submit" disabled={saving || loading || !ready || unknown || !book || !borrower}>{saving ? 'Registrerer…' : 'Registrér udlån'}</button>
    </form>
    <button className="button" type="button" disabled={saving || loading} onClick={() => void refresh()}>Prøv igen</button>
    {ready && (!books.length || !borrowers.length) && <div className="empty"><p>{!books.length ? 'Ingen ledige bogeksemplarer.' : 'Ingen registrerede elever.'}</p></div>}
    <p><a href="/books">Bogkatalog</a> · <a href="/books/new">Registrér bog</a> · <a href="/borrowers/new">Registrér elev</a> · <a href="/loans">Aktive udlån</a> · <a href="/returns">Aflevering</a></p>
  </section>;
}
export const module: FeatureModule = { path: '/loans/new', label: 'Udlån', Component: Checkout };
