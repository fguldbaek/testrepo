import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { module as bookModule } from '../book-registration/module';
import { module as borrowerModule } from '../borrower-registration/module';
import { module as checkoutModule } from '../checkout/module';
import { module as activeLoansModule } from '../active-loans/module';
import { module as returnsModule } from './module';
import { server } from './testServer';

it('registrerer bog og elev, udlåner, afleverer og udlåner samme bog igen', async () => {
  const api = server();
  const user = userEvent.setup();
  const view = render(<bookModule.Component />);
  await user.type(screen.getByRole('textbox', { name: /eksemplar/i }), 'B1');
  await user.type(screen.getByRole('textbox', { name: /titel/i }), 'Bogen');
  await user.type(screen.getByRole('textbox', { name: /forfatter/i }), 'Forfatter');
  await user.click(screen.getByRole('button', { name: /registrér bog/i }));
  await waitFor(() => expect(api.books).toHaveLength(1));
  view.rerender(<borrowerModule.Component />);
  await user.type(screen.getByRole('textbox', { name: /elevnummer/i }), 'E1');
  await user.type(screen.getByRole('textbox', { name: /navn/i }), 'Eleven');
  await user.click(screen.getByRole('button', { name: /registrér elev/i }));
  await waitFor(() => expect(api.borrowers).toHaveLength(1));

  async function borrow() {
    view.rerender(<checkoutModule.Component />);
    await screen.findByRole('option', { name: /B1/ });
    await user.selectOptions(screen.getByRole('combobox', { name: /bog/i }), api.books[0].id);
    await user.selectOptions(screen.getByRole('combobox', { name: /elev/i }), api.borrowers[0].id);
    await user.click(screen.getByRole('button', { name: 'Registrér udlån' }));
  }
  await borrow();
  await waitFor(() => expect(api.loans).toHaveLength(1));
  view.rerender(<activeLoansModule.Component />);
  expect(await screen.findByText('1 aktivt udlån')).toBeVisible();
  const row = within(screen.getByRole('listitem'));
  expect(row.getByText('B1')).toBeVisible();
  expect(row.getByRole('heading', { name: 'Bogen' })).toBeVisible();
  expect(row.getByText('E1 · Eleven')).toBeVisible();
  view.rerender(<returnsModule.Component />);
  await user.click(await screen.findByRole('button', { name: 'Registrér aflevering: B1' }));
  expect(await screen.findByText('Ingen aktive udlån.')).toBeVisible();
  await borrow();
  await waitFor(() => expect(api.loans).toHaveLength(2));
  expect(api.loans[0].returnedAt).not.toBeNull();
  expect(api.loans[1].returnedAt).toBeNull();
  expect(api.loans[1].bookId).toBe(api.loans[0].bookId);
});
