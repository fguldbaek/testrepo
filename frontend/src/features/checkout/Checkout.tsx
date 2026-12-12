import { useEffect, useState, type FormEvent } from 'react';
import type { ApiError, BookDto, BorrowerDto, CreateLoanRequest, LoanDto } from '../../contracts';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emptyId = '00000000-0000-0000-0000-000000000000';
const validId = (value: string) => uuid.test(value) && value !== emptyId;

async function getOptions<T>(url: string): Promise<T[]> {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Bøger og elever kunne ikke hentes. Prøv igen.');
  return response.json() as Promise<T[]>;
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const error = await response.json() as Partial<ApiError>;
    if (typeof error.message === 'string' && error.message.trim()) return error.message;
  } catch {
    // A proxy or network service can return an empty or non-JSON error body.
  }
  if (response.status === 400) return 'Vælg en gyldig bog og elev.';
  if (response.status === 404) return 'Bogeksemplaret eller eleven findes ikke længere.';
  if (response.status === 409) return 'Bogeksemplaret er allerede udlånt.';
  return 'Udlånet kunne ikke registreres. Prøv igen.';
}

export default function Checkout() {
  const [books, setBooks] = useState<BookDto[]>([]);
  const [borrowers, setBorrowers] = useState<BorrowerDto[]>([]);
  const [bookId, setBookId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadVersion, setLoadVersion] = useState(0);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [loan, setLoan] = useState<LoanDto | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadFailed(false);
    setError('');
    Promise.all([getOptions<BookDto>('/api/books'), getOptions<BorrowerDto>('/api/borrowers')])
      .then(([nextBooks, nextBorrowers]) => {
        if (!active) return;
        setBooks(nextBooks);
        setBorrowers(nextBorrowers);
      })
      .catch(() => {
        if (!active) return;
        setLoadFailed(true);
        setError('Bøger og elever kunne ikke hentes. Prøv igen.');
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loadVersion]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setError('');
    setLoan(null);
    if (!validId(bookId) || !validId(borrowerId)) {
      setError('Vælg en gyldig bog og elev.');
      return;
    }
    setSaving(true);
    try {
      const request: CreateLoanRequest = { bookId, borrowerId };
      const response = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (response.status !== 201) {
        setError(await errorMessage(response));
        return;
      }
      setLoan(await response.json() as LoanDto);
      setBookId('');
      setBorrowerId('');
    } catch {
      setError('Udlånet kunne ikke registreres. Prøv igen.');
    } finally {
      setSaving(false);
    }
  }

  const selectedBook = loan ? books.find(book => book.id === loan.bookId) : undefined;
  const selectedBorrower = loan ? borrowers.find(borrower => borrower.id === loan.borrowerId) : undefined;

  return (
    <section aria-labelledby="checkout-heading">
      <h1 id="checkout-heading">Udlån bog</h1>
      {loading && <p role="status">Henter bøger og elever…</p>}
      {error && <p role="alert">{error}</p>}
      {loadFailed && <button type="button" onClick={() => setLoadVersion(value => value + 1)}>Prøv igen</button>}
      {!loading && !loadFailed && (books.length === 0 || borrowers.length === 0) && (
        <p>Registrer mindst ét bogeksemplar og én elev, før du opretter et udlån.</p>
      )}
      <form onSubmit={submit} noValidate>
        <fieldset disabled={loading || loadFailed || saving}>
          <legend>Vælg bog og elev</legend>
          <label htmlFor="checkout-book">Bogeksemplar</label>
          <select id="checkout-book" value={bookId} onChange={event => { setBookId(event.target.value); setLoan(null); }} required>
            <option value="">Vælg bogeksemplar</option>
            {books.map(book => <option key={book.id} value={book.id}>{book.copyNumber} – {book.title} – {book.author}</option>)}
          </select>
          <label htmlFor="checkout-borrower">Elev</label>
          <select id="checkout-borrower" value={borrowerId} onChange={event => { setBorrowerId(event.target.value); setLoan(null); }} required>
            <option value="">Vælg elev</option>
            {borrowers.map(borrower => <option key={borrower.id} value={borrower.id}>{borrower.studentNumber} – {borrower.name}</option>)}
          </select>
          <button type="submit" disabled={books.length === 0 || borrowers.length === 0}>
            {saving ? 'Registrerer…' : 'Registrer udlån'}
          </button>
        </fieldset>
      </form>
      {loan && (
        <div role="status">
          <p>Udlånet er registreret.</p>
          <p>{selectedBook?.copyNumber ?? loan.bookId} – {selectedBook?.title} til {selectedBorrower?.name ?? loan.borrowerId}.</p>
          <p>Udlånt: <time dateTime={loan.borrowedAt}>{new Date(loan.borrowedAt).toLocaleString('da-DK')}</time></p>
        </div>
      )}
    </section>
  );
}
