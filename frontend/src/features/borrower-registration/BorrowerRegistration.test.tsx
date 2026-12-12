import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BorrowerRegistration from './BorrowerRegistration';
import { module } from './module';

function fill(number = ' 001 ', name = ' Ada Jensen ') {
  fireEvent.change(screen.getByLabelText('Elevnummer'), { target: { value: number } });
  fireEvent.change(screen.getByLabelText('Navn'), { target: { value: name } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Registrer elev' }));
}

function reply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Elevregistrering', () => {
  it('eksporterer det automatisk opdagede modul', () => {
    expect(module.path).toBe('/borrowers/new');
    expect(module.Component).toBe(BorrowerRegistration);
  });

  it('registrerer trimmede værdier og viser den oprettede elev', async () => {
    const fetchMock = vi.fn().mockResolvedValue(reply(201, {
      id: 'bca098af-8900-43a8-919e-1d3cb37a137e', studentNumber: '001', name: 'Ada Jensen',
    }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BorrowerRegistration />);
    fill();
    submit();
    expect((await screen.findByRole('status')).textContent).toContain('Ada Jensen (001)');
    expect(fetchMock).toHaveBeenCalledWith('/api/borrowers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentNumber: '001', name: 'Ada Jensen' }),
    });
    expect((screen.getByLabelText('Elevnummer') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Navn') as HTMLInputElement).value).toBe('');
  });

  it.each([['', 'Ada'], ['  ', 'Ada'], ['001', ''], ['001', '  ']])(
    'viser fejl for tomme felter (%s, %s)', async (number, name) => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      render(<BorrowerRegistration />);
      fill(number, name);
      submit();
      expect((await screen.findByRole('alert')).textContent).toContain('Elevnummer og navn skal udfyldes.');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    [400, 'validation_error', 'Elevnummer og navn skal udfyldes.'],
    [409, 'conflict', 'Der findes allerede en elev med dette elevnummer.'],
  ])('viser API-fejl %s og bevarer indtastningen', async (status, code, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(status, { code, message })));
    render(<BorrowerRegistration />);
    fill('001', 'Ada');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect((screen.getByLabelText('Elevnummer') as HTMLInputElement).value).toBe('001');
    expect(screen.queryByRole('status')).toBeNull();
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
  });

  it('viser netværksfejl og tillader et nyt forsøg', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(reply(201, { id: 'id', studentNumber: '001', name: 'Ada' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BorrowerRegistration />);
    fill('001', 'Ada');
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('Forbindelsen mislykkedes');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
    submit();
    expect((await screen.findByRole('status')).textContent).toContain('Ada (001)');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('forhindrer gentagen afsendelse mens registreringen behandles', async () => {
    let complete!: (response: Response) => void;
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BorrowerRegistration />);
    fill('001', 'Ada');
    submit();
    const button = screen.getByRole('button', { name: 'Registrerer…' });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(button.closest('form')!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    complete(reply(201, { id: 'id', studentNumber: '001', name: 'Ada' }));
    await screen.findByRole('status');
  });
});
