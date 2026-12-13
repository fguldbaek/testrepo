import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';

// Isoler skallen med testmoduler; funktionernes egne UI-komponenter mockes ikke.
vi.mock('../modules', () => ({
  modules: [
    { path: '/books', label: 'Bogkatalog', Component: () => <h1>Katalogmodul</h1> },
    { path: '/loans/new', label: 'Udlån', Component: () => <h1>Udlånsmodul</h1> }
  ]
}));

describe('Fælles skal', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
  });

  function expectRoute(path: string) {
    const catalog = path === '/books';
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('heading')).toHaveLength(1);
    expect(main.getByRole('heading', {
      name: catalog ? 'Katalogmodul' : 'Udlånsmodul'
    })).toBeVisible();
    expect(document.title).toBe(`${catalog ? 'Bogkatalog' : 'Udlån'} – Bogmærket`);
    const navigation = screen.getByRole('navigation', { name: 'Hovednavigation' });
    const active = within(navigation).getAllByRole('link', { current: 'page' });
    expect(active).toHaveLength(1);
    expect(active[0]).toHaveAttribute('href', path === '/' ? '/loans/new' : path);
    expect(active[0]).toHaveAccessibleName(catalog ? 'Bogkatalog' : 'Udlån');
  }

  it.each(['/loans/new', '/books'])('viser det rette modul ved direkte adgang til %s', (path) => {
    window.history.replaceState(null, '', path);
    render(<App />);
    expectRoute(path);
  });

  it('viser korrekt indhold, titel og aktivt link ved gentagen sidenavigation', () => {
    let page = render(<App />);
    expectRoute('/');

    for (const path of ['/books', '/loans/new', '/books', '/loans/new']) {
      const navigation = screen.getByRole('navigation', { name: 'Hovednavigation' });
      const link = within(navigation).getByRole('link', {
        name: path === '/books' ? 'Bogkatalog' : 'Udlån'
      });
      expect(link).toHaveAttribute('href', path);
      window.history.pushState(null, '', link.getAttribute('href')!);
      page.unmount();
      page = render(<App />);
      expectRoute(path);
    }
  });

  it('viser en ukendt adresse uden aktivt navigationslink', () => {
    window.history.replaceState(null, '', '/ukendt');
    render(<App />);
    const main = within(screen.getByRole('main'));
    expect(main.getAllByRole('heading')).toHaveLength(1);
    expect(main.getByRole('heading', { name: 'Siden findes ikke' })).toBeVisible();
    expect(main.getByText('Brug navigationen til at finde din arbejdsgang.')).toBeVisible();
    expect(main.getByRole('link', { name: 'Gå til udlån' })).toHaveAttribute('href', '/');
    expect(document.title).toBe('Siden findes ikke – Bogmærket');
    const navigation = screen.getByRole('navigation', { name: 'Hovednavigation' });
    expect(within(navigation).getAllByRole('link')).toHaveLength(2);
    for (const link of within(navigation).getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });
  it('viser udlån på forsiden og markerer den eksakte modulsti', () => {
    render(<App />);
    expectRoute('/');
    expect(screen.getByRole('heading', { name: 'Udlånsmodul' })).toBeVisible();
    const navigation = screen.getByRole('navigation', { name: 'Hovednavigation' });
    const checkout = within(navigation).getByRole('link', { name: 'Udlån' });
    expect(checkout).toHaveAttribute('href', '/loans/new');
    expect(checkout).toHaveAttribute('aria-current', 'page');
    expect(within(navigation).getByRole('link', { name: 'Bogkatalog' }))
      .not.toHaveAttribute('aria-current');
  });

  it('har logo, springlink og ét hovedindhold', () => {
    render(<App />);
    expect(screen.getByRole('link', { name: 'Bogmærket – udlån' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Spring til indhold' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(document.title).toBe('Udlån – Bogmærket');
  });
});
