import { Component, type ErrorInfo, type ReactNode, useEffect } from 'react';
import { modules } from './modules';

type BoundaryState = { failed: boolean };

class ContentBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Vis ingen fejlobjekter eller eventuelle elevoplysninger i grænsefladen.
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="feature" aria-labelledby="page-error-title">
          <header className="feature-heading">
            <h1 id="page-error-title">Siden kunne ikke vises</h1>
            <p className="subtitle">Genindlæs siden for at prøve igen.</p>
          </header>
          <p className="message message--error" role="alert">
            Hvis du netop registrerede noget, skal du kontrollere oversigten, før du gentager handlingen.
          </p>
          <a className="button button--primary" href={window.location.href}>Prøv igen</a>
        </section>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const path = window.location.pathname;
  const featurePath = path === '/' ? '/loans/new' : path;
  const feature = modules.find((entry) => entry.path === featurePath);
  const Feature = feature?.Component;

  useEffect(() => {
    document.title = `${feature?.label ?? 'Siden findes ikke'} – Bogmærket`;
  }, [feature]);

  return (
    <>
      <a className="skip" href="#main">Spring til indhold</a>
      <header className="shell-header">
        <a className="brand" href="/" aria-label="Bogmærket – udlån">
          <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 3h14v18l-7-4-7 4Z" />
          </svg>
          <span>Bogmærket</span>
        </a>
        <nav className="nav" aria-label="Hovednavigation">
          {modules.map((entry) => (
            <a
              className="nav-link"
              href={entry.path}
              key={entry.path}
              aria-current={entry.path === featurePath ? 'page' : undefined}
            >
              {entry.label}
            </a>
          ))}
        </nav>
      </header>
      <main className="shell-main" id="main">
        <ContentBoundary>
          {Feature ? <Feature /> : (
            <section className="feature" aria-labelledby="page-title">
              <header className="feature-heading">
                <h1 id="page-title">Siden findes ikke</h1>
                <p className="subtitle">Brug navigationen til at finde din arbejdsgang.</p>
              </header>
              <a className="button button--primary" href="/">Gå til udlån</a>
            </section>
          )}
        </ContentBoundary>
      </main>
    </>
  );
}
