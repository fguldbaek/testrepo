import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { BorrowerRegistration } from './module';
import type { Borrower } from '../../contracts';

const borrower: Borrower = { id: '550e8400-e29b-41d4-a716-446655440000', studentNumber: '42', name: 'Ada Jensen' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let rows: Borrower[];
let posts: number;
let loseReply: boolean;
let saveBeforeLoss: boolean;
let failGet: boolean;
let release: (() => void) | undefined;
let gate: Promise<void> | undefined;

beforeEach(() => {
  rows = []; posts = 0; loseReply = false; saveBeforeLoss = false; failGet = false; gate = undefined; release = undefined;
  vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
    const method = (_init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    if (url.pathname === '/api/borrowers' && method === 'GET') {
      if (failGet) throw new TypeError('Offline');
      return json(rows);
    }
    if (url.pathname === '/api/borrowers' && method === 'POST') {
      posts++;
      if (gate) await gate;
      const body = JSON.parse(String(_init?.body)) as { studentNumber: string; name: string };
      if (loseReply) {
        if (saveBeforeLoss) rows.push({ ...borrower, ...body });
        throw new TypeError('Mistet svar');
      }
      if (rows.some(row => row.studentNumber === body.studentNumber))
        return json({ code: 'duplicate_student_number', message: 'Elevnummeret findes allerede.' }, 409);
      const saved = { ...borrower, ...body };
      rows.push(saved);
      return json(saved, 201);
    }
    throw new Error(`Uventet request: ${method} ${url.pathname}`);
  }));
});

async function form() {
  const user = userEvent.setup();
  render(<BorrowerRegistration />);
  await user.type(screen.getByLabelText('Elevnummer'), '42');
  await user.type(screen.getByLabelText('Navn'), 'Ada Jensen');
  return user;
}
const submit = () => screen.getByRole('button', { name: 'Registrér elev' });
const retry = () => screen.getByRole('button', { name: 'Prøv igen: kontrollér status' });

it('registrerer, låser under skrivning og viser gemte oplysninger', async () => {
  gate = new Promise<void>(resolve => { release = resolve; });
  const user = await form();
  await user.click(submit());
  expect(screen.getByLabelText('Navn')).toBeDisabled();
  await user.click(submit());
  expect(posts).toBe(1);
  release!();
  expect(await screen.findByText('Eleven blev registreret: 42 – Ada Jensen.')).toBeVisible();
  expect(rows).toEqual([borrower]);
  expect(screen.getByRole('link', { name: 'Gå til udlån' })).toHaveAttribute('href', '/loans/new');
});

it('afviser tomme felter uden at sende og fjerner gammel fejl ved ændring', async () => {
  const user = userEvent.setup();
  render(<BorrowerRegistration />);
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Udfyld elevnummer og navn.');
  expect(posts).toBe(0);
  await user.type(screen.getByLabelText('Elevnummer'), '42');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await user.click(submit());
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(posts).toBe(0);
});

it('bevarer input efter gentagne dubletter og tillader rettelse', async () => {
  rows = [borrower]; failGet = true;
  const user = await form();
  for (let attempt = 0; attempt < 2; attempt++) {
    await user.click(submit());
    expect(await screen.findByRole('alert')).toHaveTextContent('Elevnummeret findes allerede.');
    expect(screen.getByLabelText('Navn')).toBeEnabled();
    expect(screen.getByLabelText('Navn')).toHaveValue('Ada Jensen');
  }
  expect(rows).toHaveLength(1);
  await user.clear(screen.getByLabelText('Elevnummer'));
  await user.type(screen.getByLabelText('Elevnummer'), '43');
  await user.click(submit());
  expect(await screen.findByText('Eleven blev registreret: 43 – Ada Jensen.')).toBeVisible();
});

async function lostResponse(saved: boolean) {
  loseReply = true; saveBeforeLoss = saved;
  const user = await form();
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Svaret mangler');
  expect(submit()).toBeDisabled();
  failGet = true;
  await user.click(retry());
  expect(await screen.findByRole('alert')).toHaveTextContent('Status kunne ikke hentes');
  expect(submit()).toBeDisabled();
  failGet = false; loseReply = false;
  await user.click(retry());
  await waitFor(() => expect(submit()).toBeEnabled());
  expect(screen.queryByText(/Eleven blev registreret:/)).not.toBeInTheDocument();
  return user;
}

it('genoptager når intet blev gemt', async () => {
  const user = await lostResponse(false);
  expect(screen.getByRole('status')).toHaveTextContent('Elevnummeret blev ikke fundet');
  await user.click(submit());
  expect(await screen.findByText('Eleven blev registreret: 42 – Ada Jensen.')).toBeVisible();
  expect(rows).toHaveLength(1);
});

it('afstemmer gemt elev uden falsk kvittering og forhindrer ekstra post', async () => {
  const user = await lostResponse(true);
  expect(screen.getByRole('status')).toHaveTextContent('42 – Ada Jensen');
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Elevnummeret findes allerede.');
  expect(rows).toHaveLength(1);
  expect(screen.getByLabelText('Elevnummer')).toBeEnabled();
});
