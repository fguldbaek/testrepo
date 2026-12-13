import { useEffect, useRef, useState } from 'react';
import type { ApiError, Borrower, FeatureModule } from '../../contracts';

async function rejection(response: Response): Promise<string> {
  try {
    const error = await response.json() as ApiError;
    if (typeof error.message === 'string') return error.message;
  } catch { /* Bevar en tydelig fejl ved ugyldigt fejlsvar. */ }
  return 'Registreringen blev afvist. Kontrollér felterne og prøv igen.';
}

export function BorrowerRegistration() {
  const [studentNumber, setNumber] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [saved, setSaved] = useState<Borrower | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);
  useEffect(() => () => { generation.current++; }, []);

  function changed() {
    setError('');
    setNotice('');
    setSaved(null);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || unknown) return;
    changed();
    if (!studentNumber.trim() || !name.trim()) {
      setError('Udfyld elevnummer og navn.');
      return;
    }
    busy.current = true;
    setPending(true);
    const current = ++generation.current;
    try {
      const response = await fetch('/api/borrowers', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ studentNumber: studentNumber.trim(), name: name.trim() }),
      });
      if (current !== generation.current) return;
      if (response.status >= 400 && response.status < 500) {
        const message = await rejection(response);
        if (current === generation.current) setError(message);
        return;
      }
      if (response.status !== 201) throw new Error('Ukendt resultat');
      const borrower = await response.json() as Borrower;
      if (typeof borrower.id !== 'string' || typeof borrower.studentNumber !== 'string' || typeof borrower.name !== 'string')
        throw new Error('Ugyldigt svar');
      if (current === generation.current) setSaved(borrower);
    } catch {
      if (current === generation.current) {
        setUnknown(true);
        setError('Svaret mangler. Registreringen kan være gemt. Kontrollér status før du fortsætter.');
      }
    } finally {
      if (current === generation.current) { busy.current = false; setPending(false); }
    }
  }

  async function reconcile() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError('');
    const current = ++generation.current;
    try {
      const response = await fetch('/api/borrowers');
      if (!response.ok) throw new Error('Hentning fejlede');
      const rows = await response.json() as Borrower[];
      if (!Array.isArray(rows) || rows.some(row => !row || typeof row.id !== 'string' || typeof row.studentNumber !== 'string' || typeof row.name !== 'string'))
        throw new Error('Ugyldigt svar');
      if (current !== generation.current) return;
      const found = rows.find(row => row.studentNumber === studentNumber.trim());
      setNotice(found
        ? `Elevnummeret er registreret: ${found.studentNumber} – ${found.name}. Kontrollér oplysningerne før udlån.`
        : 'Elevnummeret blev ikke fundet. Du kan gentage registreringen.');
      setUnknown(false);
    } catch {
      if (current === generation.current) setError('Status kunne ikke hentes. Prøv igen.');
    } finally {
      if (current === generation.current) { busy.current = false; setPending(false); }
    }
  }

  return <section className="feature feature--borrower-registration" aria-labelledby="title">
    <header className="feature-heading">
      <h1 id="title">Registrér elev</h1><p className="subtitle">Opret en låner med elevnummer og navn.</p>
    </header>
    <form className="form" onSubmit={submit} noValidate aria-busy={pending}>
      <div className="field">
        <label htmlFor="student-number">Elevnummer</label>
        <input id="student-number" name="studentNumber" value={studentNumber} required disabled={pending || unknown}
          aria-describedby="student-number-help" onChange={event => { changed(); setNumber(event.target.value); }} />
        <p className="help" id="student-number-help">Brug skolens unikke elevnummer.</p>
      </div>
      <div className="field">
        <label htmlFor="borrower-name">Navn</label>
        <input id="borrower-name" name="name" autoComplete="name" value={name} required disabled={pending || unknown}
          aria-describedby="borrower-name-help" onChange={event => { changed(); setName(event.target.value); }} />
        <p className="help" id="borrower-name-help">Skriv elevens fulde navn.</p>
      </div>
      <button className="button button--primary" type="submit" disabled={pending || unknown}>Registrér elev</button>
    </form>
    {pending && <p className="loading" role="status">Afventer svar …</p>}
    {error && <p className="message--error" role="alert">{error}</p>}
    {unknown && <button className="button" type="button" disabled={pending} onClick={reconcile}>Prøv igen: kontrollér status</button>}
    {notice && <p className="help" role="status">{notice}</p>}
    {saved && <p className="message--success" role="status">Eleven blev registreret: {saved.studentNumber} – {saved.name}.</p>}
    <a className="nav-link" href="/loans/new">Gå til udlån</a>
  </section>;
}

export const module: FeatureModule = { path: '/borrowers/new', label: 'Registrér elev', Component: BorrowerRegistration };
