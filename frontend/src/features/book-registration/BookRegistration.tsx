import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ApiError, BookDto, CreateBookRequest } from '../../contracts';

export default function BookRegistration() {
  const [copyNumber, setCopyNumber] = useState('');
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [saved, setSaved] = useState<BookDto | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setSaved(null);
    setError('');
    const request: CreateBookRequest = {
      copyNumber: copyNumber.trim(), title: title.trim(), author: author.trim(),
    };
    if (!request.copyNumber || !request.title || !request.author) {
      setError('Eksemplarnummer, titel og forfatter skal udfyldes.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    try {
      const response = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        const fallback = response.status === 409
          ? 'Eksemplarnummeret findes allerede.'
          : response.status === 400
            ? 'Kontrollér eksemplarnummer, titel og forfatter.'
            : 'Bogen kunne ikke gemmes. Prøv igen.';
        const problem = await response.json().catch(() => null) as ApiError | null;
        setError(typeof problem?.message === 'string' && problem.message ? problem.message : fallback);
        return;
      }
      const book = await response.json() as BookDto;
      setSaved(book);
      setCopyNumber('');
      setTitle('');
      setAuthor('');
    } catch {
      setError('Kunne ikke kontakte serveren. Prøv igen.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="book-registration-heading">
      <h1 id="book-registration-heading">Registrer bogeksemplar</h1>
      <form onSubmit={submit} noValidate aria-busy={busy}>
        <fieldset disabled={busy}>
          <legend>Bogens oplysninger</legend>
          <label htmlFor="book-copy-number">Eksemplarnummer</label>
          <input id="book-copy-number" value={copyNumber} onChange={event => setCopyNumber(event.target.value)} required />
          <label htmlFor="book-title">Titel</label>
          <input id="book-title" value={title} onChange={event => setTitle(event.target.value)} required />
          <label htmlFor="book-author">Forfatter</label>
          <input id="book-author" value={author} onChange={event => setAuthor(event.target.value)} required />
          <button type="submit">{busy ? 'Gemmer…' : 'Gem bog'}</button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      {saved && <div role="status">
        <h2>Bogen er registreret</h2>
        <dl>
          <dt>Eksemplarnummer</dt><dd>{saved.copyNumber}</dd>
          <dt>Titel</dt><dd>{saved.title}</dd>
          <dt>Forfatter</dt><dd>{saved.author}</dd>
        </dl>
      </div>}
    </section>
  );
}
