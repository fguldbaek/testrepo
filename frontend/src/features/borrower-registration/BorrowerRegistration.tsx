import { useState, type FormEvent } from 'react';
import type { ApiError, BorrowerDto, CreateBorrowerRequest } from '../../contracts';

export default function BorrowerRegistration() {
  const [studentNumber, setStudentNumber] = useState('');
  const [name, setName] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [registered, setRegistered] = useState<BorrowerDto | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError('');
    setRegistered(null);
    const request: CreateBorrowerRequest = {
      studentNumber: studentNumber.trim(),
      name: name.trim(),
    };
    if (!request.studentNumber || !request.name) {
      setError('Elevnummer og navn skal udfyldes.');
      return;
    }
    setPending(true);
    try {
      const response = await fetch('/api/borrowers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        let message = 'Eleven kunne ikke registreres. Prøv igen.';
        try {
          const detail: Partial<ApiError> = await response.json();
          if (typeof detail.message === 'string' && detail.message.trim()) message = detail.message;
        } catch {
          // Bevar den læsbare standardfejl ved et svar uden JSON.
        }
        setError(message);
        return;
      }
      const borrower: BorrowerDto = await response.json();
      setRegistered(borrower);
      setStudentNumber('');
      setName('');
    } catch {
      setError('Kunne ikke kontakte serveren. Prøv igen.');
    } finally {
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="borrower-registration-title">
      <h1 id="borrower-registration-title">Registrer elev</h1>
      <form onSubmit={submit} noValidate aria-busy={pending}>
        <p>
          <label htmlFor="borrower-student-number">Elevnummer</label>
          <input id="borrower-student-number" value={studentNumber}
            onChange={event => setStudentNumber(event.target.value)} required disabled={pending} />
        </p>
        <p>
          <label htmlFor="borrower-name">Navn</label>
          <input id="borrower-name" value={name}
            onChange={event => setName(event.target.value)} required disabled={pending} />
        </p>
        <button type="submit" disabled={pending}>{pending ? 'Registrerer…' : 'Registrer elev'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {registered && <p role="status">Eleven {registered.name} ({registered.studentNumber}) er registreret.</p>}
    </section>
  );
}
