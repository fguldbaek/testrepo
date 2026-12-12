import React, { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import type { ApiError, BorrowerDto, CreateBorrowerRequest } from '../../contracts';

export default function BorrowerRegistration() {
  const [studentNumber, setStudentNumber] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [created, setCreated] = useState<BorrowerDto | null>(null);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    setCreated(null);
    const request: CreateBorrowerRequest = { studentNumber: studentNumber.trim(), name: name.trim() };
    if (!request.studentNumber || !request.name) {
      setError('Elevnummer og navn skal udfyldes.');
      return;
    }
    submitting.current = true;
    setPending(true);
    try {
      const response = await fetch('/api/borrowers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        let message = response.status === 409
          ? 'Der findes allerede en elev med dette elevnummer.'
          : 'Eleven kunne ikke registreres. Prøv igen.';
        try {
          const detail = await response.json() as ApiError;
          if (typeof detail.message === 'string' && detail.message.trim()) message = detail.message;
        } catch { /* Bevar en læsbar fejl ved et svar uden JSON. */ }
        setError(message);
        return;
      }
      const borrower = await response.json() as BorrowerDto;
      setCreated(borrower);
      setStudentNumber('');
      setName('');
    } catch {
      setError('Forbindelsen mislykkedes. Prøv igen.');
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <section aria-labelledby="borrower-registration-heading">
      <h1 id="borrower-registration-heading">Registrer elev</h1>
      <form onSubmit={submit} noValidate aria-busy={pending}>
        <p>
          <label htmlFor="borrower-number">Elevnummer</label>
          <input id="borrower-number" value={studentNumber} required disabled={pending}
            onChange={event => setStudentNumber(event.target.value)} />
        </p>
        <p>
          <label htmlFor="borrower-name">Navn</label>
          <input id="borrower-name" value={name} required disabled={pending}
            onChange={event => setName(event.target.value)} />
        </p>
        <button type="submit" disabled={pending}>{pending ? 'Registrerer…' : 'Registrer elev'}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {created && <p role="status">Eleven {created.name} ({created.studentNumber}) er registreret.</p>}
    </section>
  );
}
