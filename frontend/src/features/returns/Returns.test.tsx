import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Returns } from './module';
import { server } from './testServer';

const action = () => screen.findByRole('button', { name: 'Registrér aflevering: B1' });

describe('Aflevering', () => {
  it('viser oplysninger og bevarer kvittering ved fejlet genhentning', async () => {
    const api = server(); api.seed();
    render(<Returns />);
    const button = await action();
    expect(screen.getByText('E1 · Eleven')).toBeVisible();
    api.state.failReads = true;
    await userEvent.click(button);
    expect(await screen.findByText('Afleveringen er registreret.')).toBeVisible();
    expect(await screen.findByRole('alert')).toHaveTextContent('Listen kunne ikke opdateres');
    expect(screen.queryByRole('button', { name: 'Registrér aflevering: B1' })).not.toBeInTheDocument();
  });

  async function lost(saveLost: boolean) {
    const api = server(); api.seed(); api.state.loseReturn = true; api.state.saveLost = saveLost;
    render(<Returns />);
    await userEvent.click(await action());
    expect(await screen.findByRole('alert')).toHaveTextContent('kan være gemt');
    expect(screen.queryByText('Afleveringen er registreret.')).not.toBeInTheDocument();
    const timestamp = api.loans[0].returnedAt;
    await userEvent.click(screen.getByRole('button', { name: 'Gentag aflevering sikkert' }));
    expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
    expect(api.loans[0].returnedAt).toBe(timestamp ?? '2026-01-02T12:00:00Z');
  }
  it('gentager sikkert efter gemt handling med mistet svar', async () => { await lost(true); });
  it('gentager sikkert når intet blev gemt', async () => { await lost(false); });

  it.each([
    { saveLost: true, failReads: false },
    { saveLost: false, failReads: false },
    { saveLost: true, failReads: true },
  ])('afstemmer mistet svar ved genhentning: %j', async ({ saveLost, failReads }) => {
    const api = server(); api.seed();
    api.books.push({ ...api.books[0], id: 'book-2', copyNumber: 'B2' });
    api.loans.push({ ...api.loans[0], id: 'loan-2', bookId: 'book-2' });
    api.state.loseReturn = true;
    api.state.saveLost = saveLost;
    render(<Returns />);
    await userEvent.click(await action());
    expect(await screen.findByRole('alert')).toHaveTextContent('kan være gemt');
    const second = () => screen.getByRole('button', { name: 'Registrér aflevering: B2' });
    expect(second()).toBeDisabled();

    const implementation = api.fetchMock.getMockImplementation()!;
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    api.fetchMock.mockImplementation(async (input, init) => {
      if (!init?.method || init.method === 'GET') await gate;
      return implementation(input, init);
    });
    api.state.failReads = failReads;
    await userEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(screen.getByRole('button', { name: 'Gentag aflevering sikkert' })).toBeDisabled();
    expect(second()).toBeDisabled();
    release();
    await waitFor(() => expect(screen.queryByText('Henter udlån…')).not.toBeInTheDocument());
    expect(screen.queryByText('Afleveringen er registreret.')).not.toBeInTheDocument();
    const posts = () => api.fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
    expect(posts()).toHaveLength(1);

    if (saveLost && !failReads) {
      expect(screen.queryByRole('button', { name: 'Gentag aflevering sikkert' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Registrér aflevering: B1' })).not.toBeInTheDocument();
      expect(second()).toBeEnabled();
      await userEvent.click(second());
      expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
      expect(posts().map(([url]) => url)).toEqual([
        `/api/loans/${api.loans[0].id}/return`, '/api/loans/loan-2/return',
      ]);
    } else {
      expect(second()).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Gentag aflevering sikkert' })).toBeEnabled();
      if (failReads) expect(screen.getByRole('alert')).toHaveTextContent('Listen kunne ikke opdateres');
      else expect(api.loans[0].returnedAt).toBeNull();
      await userEvent.click(screen.getByRole('button', { name: 'Gentag aflevering sikkert' }));
      expect(await screen.findByText('Afleveringen er registreret.')).toBeVisible();
      expect(posts()).toHaveLength(2);
    }
  });

  it('blokerer sikker gentagelse når genhentningen mangler relationer', async () => {
    const api = server(); api.seed();
    api.state.loseReturn = true; api.state.saveLost = false;
    render(<Returns />);
    await userEvent.click(await action());
    await screen.findByRole('button', { name: 'Gentag aflevering sikkert' });
    api.borrowers.splice(0);
    await userEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(await screen.findByText('Bog- eller elevoplysninger mangler. Opdatér listen før aflevering.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Gentag aflevering sikkert' })).toBeDisabled();
    expect(await action()).toBeDisabled();
    expect(api.fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  async function rejected(status: number) {
    const api = server(); api.seed(); api.state.reject = status;
    render(<Returns />);
    await userEvent.click(await action());
    expect(await screen.findByRole('alert')).toHaveTextContent(status === 404 ? 'findes ikke' : 'afvist');
    expect(api.loans[0].returnedAt).toBeNull();
    api.state.reject = 0;
    await userEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Registrér aflevering: B1' })).toBeEnabled());
  }
  it('håndterer ukendt udlån', async () => { await rejected(404); });
  it('håndterer ugyldigt udlån', async () => { await rejected(400); });

  it('blokerer manglende relationer og genhenter efter fejl', async () => {
    const api = server(); api.seed(); api.state.failReads = true;
    render(<Returns />);
    await screen.findByRole('alert');
    api.state.failReads = false; api.borrowers.splice(0);
    await userEvent.click(screen.getByRole('button', { name: 'Prøv igen' }));
    expect(await action()).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('elevoplysninger mangler');
  });
});
