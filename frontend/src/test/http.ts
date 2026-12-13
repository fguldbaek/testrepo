import { vi } from 'vitest';

export type HttpRoute = {
  method: string;
  path: string;
  handle: (request: Request) => Response | Promise<Response>;
};

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

// Opret et nyt routesæt og en ny mock i hver test. path omfatter querystrengen.
// Request og Response er native; ingen global erstatning af disse typer.
export function mockHttp(routes: HttpRoute[]) {
  const fetchMock = vi.fn<typeof fetch>(async (
    input: RequestInfo | URL,
    _init?: RequestInit
  ): Promise<Response> => {
    const source = input instanceof Request
      ? input
      : new URL(String(input), window.location.origin).href;
    const request = new Request(source, _init);
    const url = new URL(request.url);
    const path = url.pathname + url.search;
    const route = routes.find((candidate) =>
      candidate.method.toUpperCase() === request.method && candidate.path === path
    );
    if (!route) throw new Error(`Uventet HTTP-kald: ${request.method} ${path}`);
    return route.handle(request);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}
