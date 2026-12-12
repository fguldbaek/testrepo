import { useEffect, useState } from "react";
import { modules, type FeatureModule } from "./modules";

interface AppProps {
  featureModules?: readonly FeatureModule[];
}

export default function App({ featureModules = modules }: AppProps) {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const updatePath = () => setPath(window.location.pathname);
    window.addEventListener("popstate", updatePath);
    return () => window.removeEventListener("popstate", updatePath);
  }, []);

  const available = [...featureModules].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const current = available.find(module => module.path === path)
    ?? (path === "/" ? available[0] : undefined);
  const Component = current?.Component;

  return (
    <>
      <header>
        <h1>Bogudlån</h1>
        {available.length > 0 && (
          <nav aria-label="Hovednavigation">
            {available.map(module => (
              <a
                key={module.path}
                href={module.path}
                aria-current={current?.path === module.path ? "page" : undefined}
                style={{ marginRight: "1rem" }}
                onClick={event => {
                  if (event.button !== 0 || event.ctrlKey || event.metaKey
                    || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  window.history.pushState(null, "", module.path);
                  setPath(module.path);
                }}
              >
                {module.label}
              </a>
            ))}
          </nav>
        )}
      </header>
      <main>
        {Component ? <Component /> : (
          <p>{available.length === 0
            ? "Ingen funktioner er tilføjet endnu."
            : "Siden blev ikke fundet. Vælg en funktion i navigationen."}</p>
        )}
      </main>
    </>
  );
}
