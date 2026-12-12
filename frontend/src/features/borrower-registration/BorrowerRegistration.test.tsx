import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BorrowerRegistration from './BorrowerRegistration';
import { module } from './module';

const fetchMock = vi.fn<typeof fetch>();

function fill(studentNumber = ' E1 ', name = ' Anna Jensen ') {
  fireEvent.change(screen.getByLabelText('Elevnummer'), { target: { value: studentNumber } });
  fireEvent.change(screen.getByLabelText('Navn'), { target: { value: name } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: 'Registrer elev' }));
}

describe('Elevregistrering', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('eksporterer det aftalte navigationsmodul', () => {
    expect(module.path).toBe('/borrowers/new');
    expect(module.Component).toBe(BorrowerRegistration);
  });

  it('sender trimmede værdier og viser den registrerede elev', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({
      id: '90b94388-0493-4f76-8448-8ba876266306', studentNumber: 'E1', name: 'Anna Jensen',
    }), { status: 201 }));
    render(<BorrowerRegistration />);
    fill();
    submit();
    expect((await screen.findByRole('status')).textContent).toContain('Anna Jensen (E1)');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('/api/borrowers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentNumber: 'E1', name: 'Anna Jensen' }),
    });
    expect((screen.getByLabelText('Elevnummer') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Navn') as HTMLInputElement).value).toBe('');
  });

  it.each([['', 'Anna'], ['E1', ''], ['   ', 'Anna'], ['E1', '   ']])(
    'afviser tomme felter (%s, %s)', async (number, name) => {
      render(<BorrowerRegistration />);
      fill(number, name);
      submit();
      expect((await screen.findByRole('alert')).textContent).toContain('Elevnummer og navn skal udfyldes.');
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it.each([
    [400, 'validation_error', 'Elevnummer og navn skal udfyldes.'],
    [409, 'duplicate_student_number', 'Elevnummeret er allerede registreret.'],
  ])('viser API-fejl %s og bevarer indtastningen', async (status, code, message) => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ code, message }), { status }));
    render(<BorrowerRegistration />);
    fill('E1', 'Anna');
    submit();
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect((screen.getByLabelText('Elevnummer') as HTMLInputElement).value).toBe('E1');
    expect((screen.getByLabelText('Navn') as HTMLInputElement).value).toBe('Anna');
    expect(screen.queryByRole('status')).toBeNull();
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
  });

  it('viser netværksfejl og tillader et nyt forsøg', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network unavailable'));
    render(<BorrowerRegistration />);
    fill('E1', 'Anna');
    submit();
    expect((await screen.findByRole('alert')).textContent).toContain('Kunne ikke kontakte serveren');
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false);
  });

  it('forhindrer ekstra indsendelse mens registreringen behandles', async () => {
    let complete!: (response: Response) => void;
    fetchMock.mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; }));
    render(<BorrowerRegistration />);
    fill('E1', 'Anna');
    submit();
    const button = screen.getByRole('button', { name: 'Registrerer…' }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    complete(new Response(JSON.stringify({ id: 'id', studentNumber: 'E1', name: 'Anna' }), { status: 201 }));
    await screen.findByRole('status');
  });
});
