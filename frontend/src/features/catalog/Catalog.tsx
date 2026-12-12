import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import type { BookDto } from '../../contracts';

type CatalogState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'ready'; books: BookDto[] };

export default function Catalog() {
  const [input, setInput] = useState('');
  const [search, setSearch] = useState({ query: '', revision: 0 });
  const [state, setState] = useState<CatalogState>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    let current = true;
    setState({ status: 'loading' });

    async function load() {
      try {
        const response = await fetch(`/api/books?q=${encodeURIComponent(search.query)}`, {
          signal: controller.signal,
        });
        if (!response.ok) throw new Error('Catalog request failed');
        const books: BookDto[] = await response.json();
        if (current) setState({ status: 'ready', books });
      } catch {
        if (current) setState({ status: 'error' });
      }
    }

    void load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [search]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(previous => ({ query: input.trim(), revision: previous.revision + 1 }));
  }

  return (
    <section aria-labelledby="catalog-heading">
      <h1 id="catalog-heading">Bogkatalog</h1>
      <form onSubmit={submit} role="search" aria-label="Søg i bogkataloget">
        <label htmlFor="catalog-query">Søg efter titel, forfatter eller eksemplarnummer</label>
        <input
          id="catalog-query"
          type="search"
          value={input}
          onChange={event => setInput(event.target.value)}
        />
        <button type="submit">Søg</button>
      </form>
      {state.status === 'loading' && <p role="status">Henter bøger…</p>}
      {state.status === 'error' && (
        <p role="alert">Bogkataloget kunne ikke hentes. Tryk Søg for at prøve igen.</p>
      )}
      {state.status === 'ready' && (
        state.books.length === 0 ? (
          <p role="status">
            {search.query ? 'Ingen bøger matcher din søgning.' : 'Der er endnu ingen bøger i kataloget.'}
          </p>
        ) : (
          <>
            <p role="status">{state.books.length} bogeksemplarer fundet.</p>
            <table>
              <caption>Bogeksemplarer</caption>
              <thead>
                <tr>
                  <th scope="col">Eksemplarnummer</th>
                  <th scope="col">Titel</th>
                  <th scope="col">Forfatter</th>
                </tr>
              </thead>
              <tbody>
                {state.books.map(book => (
                  <tr key={book.id}>
                    <td>{book.copyNumber}</td>
                    <td>{book.title}</td>
                    <td>{book.author}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )
      )}
    </section>
  );
}
