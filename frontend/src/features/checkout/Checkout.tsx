import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { BookDto, BorrowerDto, LoanDto } from '../../contracts';

async function getOptions<T>(url: string, signal: AbortSignal): Promise<T[]> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Valgmulighederne kunne ikke hentes. Prøv igen.');
  return response.json() as Promise<T[]>;
}

export default function Checkout() {
  const [books, setBooks] = useState<BookDto[]>([]);
  const [borrowers, setBorrowers] = useState<BorrowerDto[]>([]);
  const [bookId, setBookId] = useState('');
  const [borrowerId, setBorrowerId] = useState('');
  const [loading, setLoading] = useState(true);
  const [optionsReady, setOptionsReady] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [attempt, setAttempt] = useState(0);
  const submitting = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setOptionsReady(false);
    setBooks([]);
    setBorrowers([]);
    setBookId('');
    setBorrowerId('');
    setError('');
    Promise.all([
      getOptions<BookDto>('/api/books', controller.signal),
      getOptions<BorrowerDto>('/api/borrowers', controller.signal),
    ]).then(([nextBooks, nextBorrowers]) => {
      if (controller.signal.aborted) return;
      setBooks(nextBooks);
      setBorrowers(nextBorrowers);
      setOptionsReady(true);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Valgmulighederne kunne ikke hentes. Prøv igen.');
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || loading || !optionsReady) return;
    setError('');
    setConfirmation('');
    if (!bookId || !borrowerId) {
      setError('Vælg både et bogeksemplar og en elev.');
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch('/api/loans', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bookId, borrowerId }),
      });
      if (response.status !== 201) {
        const messages: Record<number, string> = {
          400: 'Valget er ugyldigt. Vælg et bogeksemplar og en elev igen.',
          404: 'Bogeksemplaret eller eleven findes ikke længere. Opdater valgmulighederne.',
          409: 'Bogeksemplaret er allerede udlånt. Vælg et andet eksemplar.',
        };
        throw new Error(messages[response.status] ?? 'Udlånet kunne ikke registreres. Prøv igen.');
      }
      const loan = await response.json() as LoanDto;
      const book = books.find(item => item.id === loan.bookId);
      const borrower = borrowers.find(item => item.id === loan.borrowerId);
      setConfirmation(`Udlånet er registreret: ${book?.title ?? loan.bookId} (${book?.copyNumber ?? loan.bookId}) til ${borrower?.name ?? loan.borrowerId}.`);
      setBookId('');
      setBorrowerId('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Udlånet kunne ikke registreres. Prøv igen.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="checkout-heading">
      <h1 id="checkout-heading">Registrer udlån</h1>
      {loading && <p role="status">Henter bøger og elever…</p>}
      {error && <p role="alert">{error}</p>}
      {confirmation && <p role="status">{confirmation}</p>}
      <button type="button" disabled={loading || pending} onClick={() => {
        setOptionsReady(false);
        setLoading(true);
        setBooks([]);
        setBorrowers([]);
        setBookId('');
        setBorrowerId('');
        setConfirmation('');
        setAttempt(value => value + 1);
      }}>Opdater valgmuligheder</button>
      {optionsReady && !loading && books.length === 0 && <p>Registrer et bogeksemplar, før du opretter et udlån.</p>}
      {optionsReady && !loading && borrowers.length === 0 && <p>Registrer en elev, før du opretter et udlån.</p>}
      <form onSubmit={submit}>
        <label htmlFor="checkout-book">Bogeksemplar</label>
        <select id="checkout-book" value={bookId} disabled={loading || pending || !optionsReady} onChange={event => {
          setBookId(event.target.value);
          setConfirmation('');
        }}>
          <option value="">Vælg bogeksemplar</option>
          {books.map(book => <option key={book.id} value={book.id}>{book.title} — {book.copyNumber} — {book.author}</option>)}
        </select>
        <label htmlFor="checkout-borrower">Elev</label>
        <select id="checkout-borrower" value={borrowerId} disabled={loading || pending || !optionsReady} onChange={event => {
          setBorrowerId(event.target.value);
          setConfirmation('');
        }}>
          <option value="">Vælg elev</option>
          {borrowers.map(borrower => <option key={borrower.id} value={borrower.id}>{borrower.name} — {borrower.studentNumber}</option>)}
        </select>
        <button type="submit" disabled={loading || pending || !optionsReady || books.length === 0 || borrowers.length === 0}>
          {pending ? 'Registrerer…' : 'Registrer udlån'}
        </button>
      </form>
    </section>
  );
}
