import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import BookRegistration from './BookRegistration';
import { module } from './module';

const savedBook = {
  id: '56feea54-23ee-463c-b70b-80fe260ee9f0',
  copyNumber: 'B-1', title: 'Bogen', author: 'Forfatteren',
};

function fillForm() {
  fireEvent.change(screen.getByLabelText('Eksemplarnummer'), { target: { value: ' B-1 ' } });
  fireEvent.change(screen.getByLabelText('Titel'), { target: { value: ' Bogen ' } });
  fireEvent.change(screen.getByLabelText('Forfatter'), { target: { value: ' Forfatteren ' } });
}

function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Gem bog' }));
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Registrering af bogeksemplar', () => {
  it('eksporterer det selvstændige modul på /books/new', () => {
    expect(module.path).toBe('/books/new');
    expect(module.Component).toBe(BookRegistration);
  });

  it('sender trimmede oplysninger og viser den gemte bog', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(savedBook), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    save();
    const result = await screen.findByRole('status');
    expect(result.textContent).toContain('Bogen er gemt');
    for (const value of Object.values(savedBook)) expect(result.textContent).toContain(value);
    expect(fetchMock).toHaveBeenCalledWith('/api/books', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ copyNumber: 'B-1', title: 'Bogen', author: 'Forfatteren' }),
    });
    expect((screen.getByLabelText('Eksemplarnummer') as HTMLInputElement).value).toBe('');
  });

  it.each(['Eksemplarnummer', 'Titel', 'Forfatter'])('afviser tomt felt: %s', async label => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    fireEvent.change(screen.getByLabelText(label), { target: { value: '   ' } });
    save();
    expect((await screen.findByRole('alert')).textContent).toContain('skal udfyldes');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it.each([
    [400, 'validation_error', 'Oplysningerne er ugyldige.'],
    [409, 'duplicate_copy_number', 'Eksemplarnummeret findes allerede.'],
  ])('viser API-fejl %s og bevarer formularen', async (status, code, message) => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code, message }), { status }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    save();
    expect((await screen.findByRole('alert')).textContent).toBe(message);
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByLabelText('Eksemplarnummer') as HTMLInputElement).value).toBe(' B-1 ');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
  });

  it('viser forbindelsesfejl og tillader et nyt forsøg', async () => {
    const fetchMock = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(new Response(JSON.stringify(savedBook), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    save();
    expect((await screen.findByRole('alert')).textContent).toContain('forbindelse');
    await waitFor(() => expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false));
    save();
    await screen.findByRole('status');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('forhindrer dobbelte indsendelser mens oprettelsen afventer', async () => {
    let complete!: (response: Response) => void;
    const fetchMock = vi.fn().mockImplementation(() => new Promise<Response>(resolve => { complete = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    render(<BookRegistration />);
    fillForm();
    save();
    const pendingButton = screen.getByRole('button', { name: 'Gemmer…' });
    expect((pendingButton as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(pendingButton.closest('form')!);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    complete(new Response(JSON.stringify(savedBook), { status: 201 }));
    await screen.findByRole('status');
  });
});
