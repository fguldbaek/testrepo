import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { module } from './module';

const saved = {
  id: '4311c1fe-7d51-49ed-9804-20810484afba',
  copyNumber: 'B-1', title: 'Havet', author: 'Anna',
};
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status: number) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json' },
});
type Handler = (init: RequestInit) => Response | Promise<Response>;

function route(handler: Handler, get?: (url: URL) => Response | Promise<Response>) {
  fetchMock.mockImplementation((input: RequestInfo | URL, _init?: RequestInit) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input), 'http://localhost');
    const method = (_init?.method ?? request?.method ?? 'GET').toUpperCase();
    if (url.pathname === '/api/books' && method === 'GET' && get) {
      return Promise.resolve(get(url));
    }
    if (url.pathname !== '/api/books' || method !== 'POST') {
      throw new Error(`Uventet request: ${method} ${url.pathname}`);
    }
    return Promise.resolve(handler(_init ?? {}));
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

async function setup() {
  const user = userEvent.setup();
  render(<module.Component />);
  await user.type(screen.getByLabelText('Eksemplarnummer'), 'B-1');
  await user.type(screen.getByLabelText('Titel'), 'Havet');
  await user.type(screen.getByLabelText('Forfatter'), 'Anna');
  return user;
}
const submit = () => screen.getByRole('button', { name: 'Registrér bogeksemplar' });

it('gemmer og viser kvitteringen uden en efterfølgende hentning', async () => {
  route(init => {
    expect(JSON.parse(String(init.body))).toEqual({ copyNumber: 'B-1', title: 'Havet', author: 'Anna' });
    return json(saved, 201);
  });
  const user = await setup();
  await user.click(submit());
  expect(await screen.findByRole('status')).toHaveTextContent('Bogeksemplaret blev registreret.');
  expect(screen.getByRole('heading', { name: 'Havet' })).toBeVisible();
  expect(screen.getByText('B-1')).toBeVisible();
  expect(screen.getByText('Anna')).toBeVisible();
  expect(screen.getByLabelText('Titel')).toHaveValue('');
  expect(screen.getByRole('link', { name: 'Registrér udlån' })).toHaveAttribute('href', '/loans/new');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('blokerer tomme og blanke felter uden at sende en request', async () => {
  const user = userEvent.setup();
  render(<module.Component />);
  await user.click(submit());
  expect(screen.getByLabelText('Eksemplarnummer')).toBeInvalid();
  await user.type(screen.getByLabelText('Eksemplarnummer'), ' ');
  await user.type(screen.getByLabelText('Titel'), 'Havet');
  await user.type(screen.getByLabelText('Forfatter'), 'Anna');
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Udfyld eksemplarnummer');
  expect(fetchMock).not.toHaveBeenCalled();
});

async function rejected(status: number, code: string, message: string) {
  route(() => json({ code, message }, status));
  const user = await setup();
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(screen.getByLabelText('Eksemplarnummer')).toHaveValue('B-1');
  expect(screen.getByLabelText('Titel')).toHaveValue('Havet');
  expect(screen.getByLabelText('Forfatter')).toHaveValue('Anna');
  expect(submit()).toBeEnabled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  return user;
}

it('bevarer input efter 400 og fjerner gammel fejl ved ændring', async () => {
  const user = await rejected(400, 'validation', 'Kontrollér oplysningerne.');
  await user.type(screen.getByLabelText('Titel'), ' igen');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('tillader rettelse efter dublet og viser kun den bekræftede oprettelse', async () => {
  const user = await rejected(409, 'duplicate_copy_number', 'Eksemplarnummeret findes allerede.');
  await user.clear(screen.getByLabelText('Eksemplarnummer'));
  await user.type(screen.getByLabelText('Eksemplarnummer'), 'B-2');
  route(() => json({ ...saved, copyNumber: 'B-2' }, 201));
  await user.click(submit());
  expect(await screen.findByRole('status')).toHaveTextContent('blev registreret');
  expect(screen.getByText('B-2')).toBeVisible();
});

it('låser formularen mens skrivningen afventes og undgår dobbelt oprettelse', async () => {
  let finish!: (response: Response) => void;
  route(() => new Promise<Response>(resolve => { finish = resolve; }));
  const user = await setup();
  await user.dblClick(submit());
  expect(fetchMock).toHaveBeenCalledTimes(1);
  for (const label of ['Eksemplarnummer', 'Titel', 'Forfatter']) {
    expect(screen.getByLabelText(label)).toBeDisabled();
  }
  expect(submit()).toBeDisabled();
  finish(json(saved, 201));
  await waitFor(() => expect(submit()).toBeEnabled());
  expect(screen.getByRole('status')).toHaveTextContent('blev registreret');
});

it('låser ukendt resultat og tillader først ny POST efter afstemning uden eksakt fund', async () => {
  let posts = 0;
  route(() => {
    posts++;
    return posts === 1 ? Promise.reject(new TypeError('Netværksfejl')) : json(saved, 201);
  }, url => {
    expect(url.search).toBe('?q=B-1');
    return json([
      { ...saved, copyNumber: 'b-1' },
      { ...saved, copyNumber: 'B-10' },
    ], 200);
  });
  const user = await setup();
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Bogen kan være gemt');
  for (const label of ['Eksemplarnummer', 'Titel', 'Forfatter']) {
    expect(screen.getByLabelText(label)).toBeDisabled();
    await user.type(screen.getByLabelText(label), 'ændring');
  }
  await user.click(submit());
  expect(posts).toBe(1);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Eksemplarnummer')).toHaveValue('B-1');
  expect(screen.getByLabelText('Titel')).toHaveValue('Havet');
  expect(screen.getByLabelText('Forfatter')).toHaveValue('Anna');
  expect(screen.getByRole('alert')).toHaveTextContent('Bogen kan være gemt');
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('blev ikke fundet');
  expect(submit()).toBeEnabled();
  expect(screen.getByLabelText('Eksemplarnummer')).toHaveValue('B-1');
  expect(screen.getByLabelText('Titel')).toHaveValue('Havet');
  expect(screen.getByLabelText('Forfatter')).toHaveValue('Anna');
  expect(posts).toBe(1);
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  await user.click(submit());
  expect(await screen.findByRole('status')).toHaveTextContent('blev registreret');
  expect(posts).toBe(2);
});

it('finder eksisterende bog med URL-kodet trimmet nummer uden ny POST eller oprettelseskvittering', async () => {
  const existing = { ...saved, copyNumber: 'B /&1', title: 'Eksisterende titel' };
  route(() => new Response(null, { status: 500 }), url => {
    expect(url.search).toBe('?q=B%20%2F%261');
    return json([existing], 200);
  });
  const user = await setup();
  await user.clear(screen.getByLabelText('Eksemplarnummer'));
  await user.type(screen.getByLabelText('Eksemplarnummer'), ' B /&1 ');
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Bogen kan være gemt');
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Bogeksemplaret findes i kataloget.');
  expect(screen.getByRole('status')).not.toHaveTextContent('blev registreret');
  expect(screen.getByRole('heading', { name: existing.title })).toBeVisible();
  expect(screen.getByText(existing.copyNumber)).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(submit()).toBeEnabled();
});

it('bevarer lås og advarsel efter hentefejl og kan afstemme igen', async () => {
  let gets = 0;
  route(() => Promise.reject(new TypeError('Mistet svar')), () => {
    gets++;
    return gets === 1 ? json({}, 503) : json([saved], 200);
  });
  const user = await setup();
  await user.click(submit());
  expect(await screen.findByRole('alert')).toHaveTextContent('Bogen kan være gemt');
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Kataloget kunne ikke hentes');
  expect(screen.getByRole('alert')).toHaveTextContent('Bogen kan være gemt');
  for (const label of ['Eksemplarnummer', 'Titel', 'Forfatter']) {
    expect(screen.getByLabelText(label)).toBeDisabled();
  }
  expect(screen.getByLabelText('Eksemplarnummer')).toHaveValue('B-1');
  expect(screen.getByLabelText('Titel')).toHaveValue('Havet');
  expect(screen.getByLabelText('Forfatter')).toHaveValue('Anna');
  expect(submit()).toBeDisabled();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Prøv igen' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Prøv igen' }));
  expect(await screen.findByRole('status')).toHaveTextContent('findes i kataloget');
  expect(fetchMock).toHaveBeenCalledTimes(3);
});
