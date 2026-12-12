import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { BookDto, BorrowerDto, LoanDto } from "../../contracts";
import ActiveLoans from "./ActiveLoans";
import { module } from "./module";

const books: BookDto[] = [
  { id: "book-2", copyNumber: "COPY-2", title: "Afleveret bog", author: "B" },
  { id: "book-1", copyNumber: "COPY-1", title: "Skolens bog", author: "A" },
];
const borrowers: BorrowerDto[] = [
  { id: "student-2", studentNumber: "E-2", name: "Bo" },
  { id: "student-1", studentNumber: "E-1", name: "Anna Andersen" },
];
const active: LoanDto = {
  id: "loan-1", bookId: "book-1", borrowerId: "student-1",
  borrowedAt: "2026-01-02T10:30:00Z", returnedAt: null,
};
const returned: LoanDto = {
  id: "loan-2", bookId: "book-2", borrowerId: "student-2",
  borrowedAt: "2026-01-01T10:30:00Z", returnedAt: "2026-01-02T09:00:00Z",
};

function mockApi(loans: LoanDto[], failedUrl?: string, reject = false) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === failedUrl && reject) throw new Error("Offline");
    const data: Record<string, unknown> = {
      "/api/loans?active=true": loans,
      "/api/books": books,
      "/api/borrowers": borrowers,
    };
    if (!(url in data)) throw new Error(`Unexpected request: ${url}`);
    return {
      ok: url !== failedUrl,
      status: url === failedUrl ? 500 : 200,
      json: async () => data[url],
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ActiveLoans", () => {
  it("joins book and borrower by ID, displays the timestamp and excludes returned loans", async () => {
    const fetchMock = mockApi([returned, active]);
    render(<ActiveLoans />);
    const row = (await screen.findByText("Skolens bog")).closest("tr")!;
    expect(within(row).getByText("COPY-1")).toBeTruthy();
    expect(within(row).getByText("Anna Andersen")).toBeTruthy();
    expect(within(row).getByText("E-1")).toBeTruthy();
    const time = row.querySelector("time")!;
    expect(time.getAttribute("datetime")).toBe(active.borrowedAt);
    expect(time.textContent).toBe(new Date(active.borrowedAt).toLocaleString("da-DK"));
    expect(screen.queryByText("Afleveret bog")).toBeNull();
    expect(screen.queryByText("E-2")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/loans?active=true", "/api/books", "/api/borrowers",
    ]);
  });

  it.each([[], [returned]])("shows an empty state when no loans are active: %j", async (...args) => {
    const loans = args[0] as LoanDto[] | undefined;
    // Each case explicitly supplies its response below via the parameterized wrapper.
    mockApi(Array.isArray(loans) ? loans : []);
    render(<ActiveLoans />);
    expect(await screen.findByText("Der er ingen aktive udlån.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows an empty state for a response containing only returned loans", async () => {
    mockApi([returned]);
    render(<ActiveLoans />);
    expect(await screen.findByText("Der er ingen aktive udlån.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it.each(["/api/loans?active=true", "/api/books", "/api/borrowers"])(
    "shows an error when %s fails", async (url) => {
      mockApi([active], url);
      render(<ActiveLoans />);
      expect((await screen.findByRole("alert")).textContent).toContain("Kunne ikke hente");
      expect(screen.queryByText("Der er ingen aktive udlån.")).toBeNull();
      expect(screen.queryByRole("table")).toBeNull();
    },
  );

  it("supports retry after a network failure", async () => {
    mockApi([active], "/api/loans?active=true", true);
    render(<ActiveLoans />);
    await screen.findByRole("alert");
    mockApi([active]);
    fireEvent.click(screen.getByRole("button", { name: "Prøv igen" }));
    expect(await screen.findByText("Skolens bog")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("exports the automatically discovered /loans module", () => {
    expect(module.path).toBe("/loans");
    expect(module.label).toBe("Aktive udlån");
    expect(module.Component).toBe(ActiveLoans);
  });
});
