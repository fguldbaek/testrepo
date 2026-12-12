import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BookRegistration from './BookRegistration';
import { module } from './module';

const savedBook = {
  id: '60c3178c-5f81-47ac-abdc-f6ab19608914',
  copyNumber: 'B1', title: 'Bogen', author: 'Forfatteren',
};

function fillForm() {
  fireEvent.change(screen.getByLabelText('Eksemplarnummer'), { target: { value: ' B1 ' } });
  fireEvent.change(screen.getByLabelText('Titel'), { target: { value: ' Bogen ' } });
  fireEvent.change(screen.getByLabelText('Forfatter'), { target: { value: ' Forfatteren ' } });
}

function response(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Bogregistrering', () => {
  it('registrerer modulet på den aftalte rute', () => {
    expect(module.path).toBe('/books/new');
    expect(module.Component).toBe(BookRegistration);
  });

  it('sender trimmede oplysninger og viser den gemte bog', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(201, savedBook));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
    await screen.findByRole('status');
    expect(fetchMock).toHaveBeenCalledWith('/api/books', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copyNumber: 'B1', title: 'Bogen', author: 'Forfatteren' }),
    });
    expect(screen.getByText('B1')).toBeTruthy();
    expect(screen.getByText('Bogen')).toBeTruthy();
    expect(screen.getByText('Forfatteren')).toBeTruthy();
  });

  it.each(['Eksemplarnummer', 'Titel', 'Forfatter'])('afviser tomt felt: %s', async label => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    fireEvent.change(screen.getByLabelText(label), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
    expect((await screen.findByRole('alert')).textContent).toContain('skal udfyldes');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [400, 'validation_error', 'Felterne skal udfyldes.'],
    [409, 'conflict', 'Eksemplarnummeret findes allerede.'],
  ])('viser API-fejl %s og bevarer indtastningen', async (status, code, message) => {
    const fetchMock = vi.fn().mockResolvedValue(response(status, { code, message }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByLabelText('Eksemplarnummer') as HTMLInputElement).value).toBe(' B1 ');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
  });

  it('viser forbindelsesfejl og tillader et nyt forsøg', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(response(201, savedBook));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
    expect((await screen.findByRole('alert')).textContent).toContain('kontakte serveren');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
    await screen.findByRole('status');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forhindrer ekstra requests mens oprettelsen afventer svar', async () => {
    let complete!: (value: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(resolve => { complete = resolve; })));
    render(<BookRegistration />);
    fillForm();
    const form = screen.getByRole('button', { name: 'Gem bog' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(fetch).toHaveBeenCalledTimes(1);
    complete(response(201, savedBook));
    await screen.findByRole('status');
  });
});
