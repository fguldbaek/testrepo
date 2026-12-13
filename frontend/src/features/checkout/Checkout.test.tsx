import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { Checkout } from './module';

const bookId = '11111111-1111-4111-8111-111111111111';
const borrowerId = '22222222-2222-4222-8222-222222222222';
const loan = { id: '33333333-3333-4333-8333-333333333333', bookId, borrowerId, borrowedAt: '2026-01-01T10:00:00Z', returnedAt: null };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let active = false;
let failRead = false;
let post: () => Promise<Response>;
let writes = 0;
let bodies: unknown[];

beforeEach(() => {
  active = false; failRead = false; writes = 0; bodies = [];
  post = async () => { active = true; return json(loan, 201); };
  const mock = vi.fn<typeof fetch>(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
    const method = _init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (url.pathname === '/api/loans' && method === 'POST') {
      const body = _init?.body ?? (input instanceof Request ? await input.clone().text() : '');
      bodies.push(JSON.parse(String(body)));
      writes++;
      return post();
    }
    if (method !== 'GET' || failRead) return json({}, 503);
    if (url.pathname === '/api/books') return json([{ id: bookId, copyNumber: 'B1', title: 'En lang bogtitel', author: 'Forfatter' }]);
    if (url.pathname === '/api/borrowers') return json([{ id: borrowerId, studentNumber: 'E1', name: 'Elev' }]);
    if (url.pathname === '/api/loans' && url.search === '?active=true') return json(active ? [loan] : []);
    throw new Error(`Uventet route: ${method} ${url}`);
  });
  vi.stubGlobal('fetch', mock);
});
async function select() {
  const user = userEvent.setup();
  render(<Checkout />);
  await screen.findByRole('option', { name: 'B1 · En lang bogtitel · Forfatter' });
  await user.selectOptions(screen.getByLabelText('Bogeksemplar'), bookId);
  await user.selectOptions(screen.getByLabelText('Elev'), borrowerId);
  return user;
}
const submit = () => screen.getByRole('button', { name: 'Registrér udlån' });

test('viser gemt handling selv ved fejlet genhentning', async () => {
  const user = await select();
  post = async () => { failRead = true; return json(loan, 201); };
  await user.click(submit());
  expect(await screen.findByText('Udlån registreret: B1 · En lang bogtitel · Forfatter til E1 · Elev.')).toBeVisible();
  expect(await screen.findByRole('alert')).toHaveTextContent('kunne ikke hentes');
  await user.selectOptions(screen.getByLabelText('Elev'), '');
  expect(screen.getByText('Udlån registreret: B1 · En lang bogtitel · Forfatter til E1 · Elev.')).toBeVisible();
  expect(writes).toBe(1);
  expect(bodies).toEqual([{ bookId, borrowerId }]);
});

async function rejected(status: number) {
  const user = await select();
  post = async () => { failRead = true; return json({ message: 'Valget blev afvist' }, status); };
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Valget blev afvist');
  await waitFor(() => expect(screen.getByLabelText('Elev')).toBeEnabled());
  expect(screen.getByLabelText('Bogeksemplar')).toHaveValue(bookId);
  expect(screen.getByLabelText('Elev')).toHaveValue(borrowerId);
  expect(screen.getByLabelText('Bogeksemplar')).toBeEnabled();
  await user.selectOptions(screen.getByLabelText('Elev'), '');
  expect(screen.getByRole('alert')).toHaveTextContent('Valget blev afvist');
  expect(screen.getByRole('alert')).toHaveTextContent('kunne ikke hentes');
  expect(screen.queryByText(/Udlån registreret:/)).not.toBeInTheDocument();
}
test('400 bevarer input', async () => { await rejected(400); });
test('404 bevarer input', async () => { await rejected(404); });
test('409 bevarer input', async () => { await rejected(409); });

test('mistet svar bevarer advarsel og låste valg gennem hentefejl indtil sikker genoptagelse', async () => {
  const user = await select();
  post = async () => { throw new TypeError('Netværk'); };
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Resultatet er ukendt');
  expect(submit()).toBeDisabled();
  expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
  expect(screen.getByLabelText('Elev')).toBeDisabled();
  failRead = true;
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('kunne ikke hentes'));
  expect(screen.getByRole('alert')).toHaveTextContent('Resultatet er ukendt');
  expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
  expect(screen.getByLabelText('Elev')).toBeDisabled();
  expect(screen.getByLabelText('Bogeksemplar')).toHaveValue(bookId);
  expect(screen.getByLabelText('Elev')).toHaveValue(borrowerId);
  await user.click(submit());
  expect(writes).toBe(1);
  expect(screen.queryByText(/Udlån registreret:/)).not.toBeInTheDocument();
  failRead = false;
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  await waitFor(() => expect(submit()).toBeEnabled());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByLabelText('Bogeksemplar')).toBeEnabled();
  expect(screen.getByLabelText('Elev')).toBeEnabled();
  post = async () => json(loan, 201);
  await user.click(submit());
  expect(await screen.findByText(/Udlån registreret:/)).toBeVisible();
  expect(writes).toBe(2);
  expect(bodies).toEqual([{ bookId, borrowerId }, { bookId, borrowerId }]);
});

test('mistet svar efter gemning og konkurrerende udlån filtreres', async () => {
  const user = await select();
  post = async () => { active = true; throw new TypeError('Mistet svar'); };
  await user.click(submit());
  await screen.findByRole('alert');
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  await screen.findByText('Ingen ledige bogeksemplarer.');
  expect(submit()).toBeDisabled();
  expect(screen.queryByText(/Udlån registreret:/)).not.toBeInTheDocument();
  expect(writes).toBe(1);
});

test('låser under skrivning og ignorerer gentagne klik', async () => {
  const user = await select();
  let finish!: (response: Response) => void;
  post = () => new Promise(resolve => { finish = resolve; });
  await user.dblClick(submit());
  expect(screen.getByLabelText('Bogeksemplar')).toBeDisabled();
  expect(screen.getByLabelText('Elev')).toBeDisabled();
  expect(writes).toBe(1);
  active = true;
  finish(json(loan, 201));
  await screen.findByText(/Udlån registreret:/);
  await screen.findByText('Ingen ledige bogeksemplarer.');
});
