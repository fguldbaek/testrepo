import { useRef, useState, type FormEvent } from 'react';
import type { ApiError, Book, CreateBookRequest, FeatureModule } from '../../contracts';

const empty: CreateBookRequest = { copyNumber: '', title: '', author: '' };
const fields = [
  ['copyNumber', 'Eksemplarnummer', 'Unikt nummer på det fysiske eksemplar.'],
  ['title', 'Titel', 'Bogens fulde titel.'],
  ['author', 'Forfatter', 'Forfatterens navn.'],
] as const;

function isBook(value: unknown): value is Book {
  if (!value || typeof value !== 'object') return false;
  const book = value as Book;
  return typeof book.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(book.id) &&
    book.id !== '00000000-0000-0000-0000-000000000000' &&
    typeof book.copyNumber === 'string' && book.copyNumber.trim().length > 0 &&
    typeof book.title === 'string' && book.title.trim().length > 0 &&
    typeof book.author === 'string' && book.author.trim().length > 0;
}

export function BookRegistration() {
  const [values, setValues] = useState<CreateBookRequest>(empty);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Book | null>(null);
  const writing = useRef(false);
  const original = useRef<CreateBookRequest>(empty);
  const [uncertain, setUncertain] = useState(false);
  const [reconciled, setReconciled] = useState(false);

  async function reconcile() {
    if (writing.current || !uncertain) return;
    writing.current = true;
    setPending(true);
    try {
      const response = await fetch(`/api/books?q=${encodeURIComponent(original.current.copyNumber.trim())}`);
      if (!response.ok) throw new Error('Hentning fejlede');
      const books: unknown = await response.json();
      if (!Array.isArray(books) || !books.every(isBook)) throw new Error('Ugyldigt katalog');
      const book = books.find(entry => entry.copyNumber === original.current.copyNumber.trim());
      setSaved(book ?? null);
      setReconciled(Boolean(book));
      setValues(book ? empty : original.current);
      setUncertain(false);
      setError(book ? '' : 'Eksemplarnummeret blev ikke fundet. Du kan prøve registreringen igen.');
    } catch {
      setError('Kataloget kunne ikke hentes. Bogen kan være gemt. Prøv igen for at kontrollere eksemplarnummeret.');
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  function change(name: keyof CreateBookRequest, value: string) {
    if (writing.current || uncertain) return;
    setValues(current => ({ ...current, [name]: value }));
    setError('');
    setSaved(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (writing.current || uncertain) return;
    setError('');
    setSaved(null);
    setReconciled(false);
    if (Object.values(values).some(value => !value.trim())) {
      setError('Udfyld eksemplarnummer, titel og forfatter.');
      return;
    }
    original.current = { ...values };
    writing.current = true;
    setPending(true);
    try {
      const response = await fetch('/api/books', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (response.status >= 400 && response.status < 500) {
        let message = 'Registreringen blev afvist. Kontrollér oplysningerne og prøv igen.';
        try {
          const detail = await response.json() as ApiError;
          if (typeof detail.message === 'string' && detail.message.trim()) message = detail.message;
        } catch { /* En afvisning er entydig, selv uden læsbar fejltekst. */ }
        setError(message);
        return;
      }
      if (response.status !== 201) throw new Error('Ukendt resultat');
      const book = await response.json() as Book;
      if (!book || typeof book.id !== 'string' ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(book.id) ||
          book.id === '00000000-0000-0000-0000-000000000000' ||
          book.copyNumber !== values.copyNumber.trim() ||
          book.title !== values.title.trim() || book.author !== values.author.trim()) {
        throw new Error('Ugyldig kvittering');
      }
      setSaved(book);
      setValues(empty);
    } catch {
      setUncertain(true);
      setError('Svaret kunne ikke bekræftes. Bogen kan være gemt. Prøv igen for at kontrollere eksemplarnummeret i kataloget.');
    } finally {
      writing.current = false;
      setPending(false);
    }
  }

  return (
    <section className="feature feature--book-registration" aria-labelledby="title">
      <header className="feature-heading">
        <h1 id="title">Registrér bogeksemplar</h1>
        <p className="subtitle">Tilføj ét fysisk eksemplar.</p>
      </header>
      <form className="form" onSubmit={submit} aria-busy={pending}>
        {fields.map(([name, label, help]) => (
          <div className="field" key={name}>
            <label htmlFor={`book-${name}`}>{label}</label>
            <input id={`book-${name}`} name={name} required value={values[name]}
              disabled={pending || uncertain} aria-describedby={`book-${name}-help`}
              onChange={event => change(name, event.target.value)} />
            <p className="help" id={`book-${name}-help`}>{help}</p>
          </div>
        ))}
        <button className="button button--primary" type="submit" disabled={pending || uncertain}>
          Registrér bogeksemplar
        </button>
        {pending && <p className="loading" role="status">{uncertain ? 'Kontrollerer kataloget…' : 'Gemmer bogeksemplar…'}</p>}
        {error && <>
          <p className="message--error" role="alert">{error}</p>
          <button className="button" type={uncertain ? 'button' : 'submit'}
            onClick={uncertain ? reconcile : undefined} disabled={pending}>Prøv igen</button>
        </>}
      </form>
      {saved && <>
        <p className="message--success" role="status">{reconciled
          ? 'Bogeksemplaret findes i kataloget.'
          : 'Bogeksemplaret blev registreret.'}</p>
        <ul className="records"><li className="record">
          <p className="record-id">{saved.copyNumber}</p>
          <h2 className="record-title">{saved.title}</h2>
          <p className="record-meta">{saved.author}</p>
        </li></ul>
        <a className="nav-link" href="/loans/new">Registrér udlån</a>
      </>}
      <a className="nav-link" href="/books">Se kataloget</a>
    </section>
  );
}

export const module: FeatureModule = {
  path: '/books/new', label: 'Registrér bog', Component: BookRegistration,
};
