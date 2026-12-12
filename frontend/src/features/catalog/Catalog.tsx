import { useEffect, useState } from 'react';
import type { BookDto } from '../../contracts';

export default function Catalog() {
  const [query, setQuery] = useState('');
  const [books, setBooks] = useState<BookDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setLoading(true);
    setError(null);

    async function load() {
      try {
        const search = query.trim();
        const url = '/api/books' + (search ? '?q=' + encodeURIComponent(search) : '');
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Kataloget kunne ikke hentes.');
        const result: BookDto[] = await response.json();
        if (current) setBooks(result);
      } catch {
        if (current) setError('Kataloget kunne ikke hentes. Prøv igen ved at ændre søgningen.');
      } finally {
        if (current) setLoading(false);
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [query]);

  return (
    <section aria-labelledby="catalog-heading">
      <h1 id="catalog-heading">Bogkatalog</h1>
      <label htmlFor="catalog-search">Søg efter titel, forfatter eller eksemplarnummer</label>
      <input
        id="catalog-search"
        type="search"
        value={query}
        onChange={event => setQuery(event.target.value)}
      />
      {loading && <p role="status">Henter bøger…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && books.length === 0 && (
        <p role="status">{query.trim() ? 'Ingen bøger matcher din søgning.' : 'Der er endnu ingen bøger i kataloget.'}</p>
      )}
      {!loading && !error && books.length > 0 && (
        <table>
          <caption>Skolens bogeksemplarer</caption>
          <thead>
            <tr>
              <th scope="col">Eksemplarnummer</th>
              <th scope="col">Titel</th>
              <th scope="col">Forfatter</th>
            </tr>
          </thead>
          <tbody>
            {books.map(book => (
              <tr key={book.id}>
                <td>{book.copyNumber}</td>
                <td>{book.title}</td>
                <td>{book.author}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
