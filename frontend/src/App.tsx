import { useEffect, useState } from "react";
import { modules } from "./modules";

export default function App() {
  const [path, setPath] = useState(() => window.location.hash.slice(1));

  useEffect(() => {
    const onHashChange = () => setPath(window.location.hash.slice(1));
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const selected = modules.find(module => module.path === path)
    ?? (path === "" ? modules[0] : undefined);
  const Component = selected?.Component;

  return (
    <>
      <header>
        <h1>Skolens bogudlån</h1>
        {modules.length > 0 && (
          <nav aria-label="Hovednavigation">
            <ul>
              {modules.map(module => (
                <li key={module.path}>
                  <a
                    href={`#${module.path}`}
                    aria-current={module.path === selected?.path ? "page" : undefined}
                  >
                    {module.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </header>
      <main>
        {Component ? <Component /> : (
          <p>{modules.length === 0
            ? "Der er endnu ingen funktioner tilgængelige."
            : "Siden blev ikke fundet. Vælg en funktion i navigationen."}</p>
        )}
      </main>
    </>
  );
}
