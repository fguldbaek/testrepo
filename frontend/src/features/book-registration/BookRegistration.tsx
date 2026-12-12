import { useRef, useState, type FormEvent } from 'react';
import type { ApiError, BookDto, CreateBookRequest } from '../../contracts';

export default function BookRegistration() {
  const [copyNumber, setCopyNumber] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<BookDto | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError(null);
    setSaved(null);
    const request: CreateBookRequest = {
      copyNumber: copyNumber.trim(), title: title.trim(), author: author.trim(),
    };
    if (!request.copyNumber || !request.title || !request.author) {
      setError('Eksemplarnummer, titel og forfatter skal udfyldes.');
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (response.status !== 201) {
        let message = response.status === 409
          ? 'Eksemplarnummeret findes allerede.'
          : 'Bogen kunne ikke gemmes. Prøv igen.';
        try {
          const detail = await response.json() as ApiError;
          if (typeof detail.message === 'string' && detail.message.trim()) message = detail.message;
        } catch { /* Bevar en læsbar fejl ved et svar uden JSON. */ }
        setError(message);
        return;
      }
      setSaved(await response.json() as BookDto);
      setCopyNumber('');
      setTitle('');
      setAuthor('');
    } catch {
      setError('Der kunne ikke oprettes forbindelse. Prøv igen.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="book-registration-heading">
      <h1 id="book-registration-heading">Registrer et bogeksemplar</h1>
      <form onSubmit={submit} noValidate aria-busy={pending}>
        <p>
          <label htmlFor="book-copy-number">Eksemplarnummer</label>
          <input id="book-copy-number" value={copyNumber} onChange={event => setCopyNumber(event.target.value)} required disabled={pending} />
        </p>
        <p>
          <label htmlFor="book-title">Titel</label>
          <input id="book-title" value={title} onChange={event => setTitle(event.target.value)} required disabled={pending} />
        </p>
        <p>
          <label htmlFor="book-author">Forfatter</label>
          <input id="book-author" value={author} onChange={event => setAuthor(event.target.value)} required disabled={pending} />
        </p>
        <button type="submit" disabled={pending}>{pending ? 'Gemmer…' : 'Gem bog'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {saved && (
        <div role="status" aria-live="polite">
          <h2>Bogen er gemt</h2>
          <dl>
            <dt>Eksemplarnummer</dt><dd>{saved.copyNumber}</dd>
            <dt>Titel</dt><dd>{saved.title}</dd>
            <dt>Forfatter</dt><dd>{saved.author}</dd>
            <dt>Bog-ID</dt><dd>{saved.id}</dd>
          </dl>
        </div>
      )}
    </section>
  );
}
