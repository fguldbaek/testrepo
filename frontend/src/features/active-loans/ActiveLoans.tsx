import { useEffect, useState } from "react";
import type { BookDto, BorrowerDto, LoanDto } from "../../contracts";

type LoanData = {
  loans: LoanDto[];
  books: BookDto[];
  borrowers: BorrowerDto[];
};

type LoadState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; data: LoanData };

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<T>;
}

export default function ActiveLoans() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;
    setState({ status: "loading" });
    Promise.all([
      getJson<LoanDto[]>("/api/loans?active=true", controller.signal),
      getJson<BookDto[]>("/api/books", controller.signal),
      getJson<BorrowerDto[]>("/api/borrowers", controller.signal),
    ])
      .then(([loans, books, borrowers]) => {
        if (mounted) {
          setState({
            status: "ready",
            data: { loans: loans.filter((loan) => loan.returnedAt === null), books, borrowers },
          });
        }
      })
      .catch(() => {
        if (mounted) setState({ status: "error" });
      });
    return () => {
      mounted = false;
      controller.abort();
    };
  }, [attempt]);

  if (state.status === "loading") {
    return <section aria-label="Aktive udlån"><h1>Aktive udlån</h1><p role="status">Henter aktive udlån…</p></section>;
  }
  if (state.status === "error") {
    return (
      <section aria-label="Aktive udlån">
        <h1>Aktive udlån</h1>
        <p role="alert">Kunne ikke hente aktive udlån, bøger eller elever. Prøv igen.</p>
        <button type="button" onClick={() => setAttempt((value) => value + 1)}>Prøv igen</button>
      </section>
    );
  }

  const { loans, books, borrowers } = state.data;
  const booksById = new Map(books.map((book) => [book.id, book]));
  const borrowersById = new Map(borrowers.map((borrower) => [borrower.id, borrower]));

  return (
    <section aria-label="Aktive udlån">
      <h1>Aktive udlån</h1>
      {loans.length === 0 ? <p>Der er ingen aktive udlån.</p> : (
        <table>
          <caption>Bøger, der er udlånt til elever</caption>
          <thead>
            <tr>
              <th scope="col">Titel</th>
              <th scope="col">Eksemplarnummer</th>
              <th scope="col">Elevnavn</th>
              <th scope="col">Elevnummer</th>
              <th scope="col">Udlånt</th>
            </tr>
          </thead>
          <tbody>
            {loans.map((loan) => {
              const book = booksById.get(loan.bookId);
              const borrower = borrowersById.get(loan.borrowerId);
              return (
                <tr key={loan.id}>
                  <td>{book?.title ?? "Ukendt bog"}</td>
                  <td>{book?.copyNumber ?? loan.bookId}</td>
                  <td>{borrower?.name ?? "Ukendt elev"}</td>
                  <td>{borrower?.studentNumber ?? loan.borrowerId}</td>
                  <td><time dateTime={loan.borrowedAt}>{new Date(loan.borrowedAt).toLocaleString("da-DK")}</time></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}
