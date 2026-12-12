import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import App from "./App";
import type { FeatureModule } from "./modules";

afterEach(() => window.history.replaceState(null, "", "/"));

describe("fælles app", () => {
  it("viser et kørbart fundament uden featuremoduler", () => {
    render(<App featureModules={[]} />);
    expect(screen.getByRole("heading", { name: "Bogudlån" })).toBeVisible();
    expect(screen.getByText("Ingen funktioner er tilføjet endnu.")).toBeVisible();
  });

  it("sorterer navigation og skifter modul samt understøtter popstate", () => {
    const features: FeatureModule[] = [
      { path: "/z", label: "Sidste", Component: () => <h2>Sidste modul</h2> },
      { path: "/a", label: "Første", Component: () => <h2>Første modul</h2> }
    ];
    render(<App featureModules={features} />);
    expect(screen.getAllByRole("link").map(link => link.textContent))
      .toEqual(["Første", "Sidste"]);
    expect(screen.getByRole("heading", { name: "Første modul" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Sidste" }));
    expect(window.location.pathname).toBe("/z");
    expect(screen.getByRole("heading", { name: "Sidste modul" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Sidste" })).toHaveAttribute("aria-current", "page");
    window.history.replaceState(null, "", "/a");
    fireEvent(window, new PopStateEvent("popstate"));
    expect(screen.getByRole("heading", { name: "Første modul" })).toBeVisible();
  });

  it("viser ukendt sti uden at skjule navigationen", () => {
    window.history.replaceState(null, "", "/ukendt");
    render(<App featureModules={[
      { path: "/a", label: "Første", Component: () => <h2>Modul</h2> }
    ]} />);
    expect(screen.getByText(/Siden blev ikke fundet/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Første" })).toBeVisible();
  });
});
