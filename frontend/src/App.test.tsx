import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { FeatureModule } from "./modules";

const registry = vi.hoisted(() => ({ modules: [] as FeatureModule[] }));
vi.mock("./modules", () => registry);
import App from "./App";

beforeEach(() => {
  registry.modules.length = 0;
  window.history.replaceState(null, "", "/");
});

describe("application foundation", () => {
  it("renders an accessible shell without feature modules", () => {
    render(<App />);
    expect(screen.getByRole("heading", { name: "Skolens bogudlån", level: 1 }))
      .toBeInTheDocument();
    expect(screen.getByRole("main"))
      .toHaveTextContent("Der er endnu ingen funktioner tilgængelige.");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("renders registered modules and responds to navigation", () => {
    registry.modules.push(
      { path: "/a", label: "Første", Component: () => <p>Første indhold</p> },
      { path: "/b", label: "Anden", Component: () => <p>Andet indhold</p> }
    );
    const view = render(<App />);
    expect(screen.getByText("Første indhold")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Første" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Anden" })).toHaveAttribute("href", "#/b");
    act(() => {
      window.history.replaceState(null, "", "/#/b");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByText("Andet indhold")).toBeInTheDocument();
    expect(screen.queryByText("Første indhold")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Anden" })).toHaveAttribute("aria-current", "page");
    view.unmount();
  });

  it("shows navigation recovery for an unknown path", () => {
    registry.modules.push({ path: "/a", label: "Første", Component: () => <p>Indhold</p> });
    window.history.replaceState(null, "", "/#/ukendt");
    render(<App />);
    expect(screen.getByRole("main")).toHaveTextContent("Siden blev ikke fundet.");
    expect(screen.getByRole("link", { name: "Første" })).toBeInTheDocument();
  });
});
