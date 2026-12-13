import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { Book, FeatureModule } from '../../contracts';

export function Catalog() {
  const [input, setInput] = useState('');
  const [request, setRequest] = useState({ query: '', revision: 0 });
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const sequence = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const current = ++sequence.current;
    setLoading(true);
    setError('');
    async function read() {
      try {
        const response = await fetch('/api/books?q=' + encodeURIComponent(request.query), {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('request_failed');
        const result = await response.json() as Book[];
        if (controller.signal.aborted || current !== sequence.current) return;
        setBooks(result);
      } catch {
        if (controller.signal.aborted || current !== sequence.current) return;
        setError('Bogkataloget kunne ikke hentes. Prøv igen.');
      } finally {
        if (!controller.signal.aborted && current === sequence.current) setLoading(false);
      }
    }
    void read();
    return () => controller.abort();
  }, [request]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    sequence.current += 1;
    setError('');
    setLoading(true);
    setRequest(previous => ({ query: input.trim(), revision: previous.revision + 1 }));
  }

  function retry() {
    sequence.current += 1;
    setError('');
    setLoading(true);
    setRequest(previous => ({ ...previous, revision: previous.revision + 1 }));
  }

  return (
    <section className="feature feature--catalog" aria-labelledby="title">
      <header className="feature-heading">
        <h1 id="title">Bogkatalog</h1>
        <p className="subtitle">Find et eksemplar efter nummer, titel eller forfatter.</p>
      </header>
      <form className="search" role="search" onSubmit={search}>
        <div className="field">
          <label htmlFor="catalog-q">Søg i kataloget</label>
          <input id="catalog-q" name="q" type="search" value={input}
            aria-describedby="catalog-help"
            onChange={event => setInput(event.target.value)} />
          <p className="help" id="catalog-help">Søg på hele eller dele af eksemplarnummer, titel eller forfatter.</p>
        </div>
        <button className="button" type="submit">Søg</button>
      </form>
      {loading ? <p className="loading" role="status">Henter bogkatalog…</p> : error ? (
        <div className="message--error" role="alert">
          <p>{error}</p>
          <button className="button" type="button" onClick={retry}>Prøv igen</button>
        </div>
      ) : books.length > 0 ? (
        <ul className="records" aria-label="Bogeksemplarer">
          {books.map(book => (
            <li className="record" key={book.id}>
              <span className="record-id">{book.copyNumber}</span>
              <h2 className="record-title">{book.title}</h2>
              <p className="record-meta">{book.author}</p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty" role="status">
          <svg className="illustration" viewBox="0 0 96 96" aria-hidden="true">
            <path d="M16 20h18v56H16Z M40 20h18v56H40Z M64 20h16v56H64Z M16 32h18 M40 64h18 M64 32h16" />
          </svg>
          <p>{request.query ? 'Ingen bøger matcher søgningen.' : 'Der er endnu ingen bøger i kataloget.'}</p>
          <a className="nav-link" href="/books/new">Registrér en bog</a>
        </div>
      )}
    </section>
  );
}

export const module: FeatureModule = { path: '/books', label: 'Bogkatalog', Component: Catalog };
