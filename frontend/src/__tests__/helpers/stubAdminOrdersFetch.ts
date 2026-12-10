import { vi } from "vitest";

export const SUMMARY_URL = "/api/admin/orders/summary";

/**
 * Instala um `fetch` falso para a tela de pedidos: a chamada do resumo do painel (Task #352)
 * é respondida à parte, com `summary` (ou 404, que esconde o resumo), e as demais chamadas
 * seguem para `listFetch` na ordem em que os testes antigos já esperavam.
 */
export function stubAdminOrdersFetch(
  listFetch: (...args: never[]) => unknown,
  summary?: unknown
): void {
  vi.stubGlobal(
    "fetch",
    vi.fn((input: unknown, init?: unknown) => {
      if (String(input) === SUMMARY_URL) {
        return Promise.resolve(
          new Response(JSON.stringify(summary ?? { error: "sem resumo no teste" }), {
            status: summary ? 200 : 404,
            headers: { "Content-Type": "application/json" },
          })
        );
      }
      return listFetch(input as never, init as never);
    })
  );
}
