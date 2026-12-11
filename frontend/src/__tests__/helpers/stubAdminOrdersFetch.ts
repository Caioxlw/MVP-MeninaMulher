import { vi } from "vitest";
import type { DashboardKpis } from "../../services/dashboardApi";

/** Os números do painel (cartões e abas) vêm do dashboard (Task #294). */
export const SUMMARY_URL = "/api/admin/dashboard";

/** Corpo de `GET /api/admin/dashboard` com KPIs zerados, sobrescritos por `kpis`. */
export function dashboardBody(kpis: Partial<DashboardKpis> = {}) {
  return {
    generatedAt: "2026-12-10T15:00:00.000Z",
    timezone: "America/Sao_Paulo",
    lowStockThreshold: 2,
    kpis: {
      pendingOrdersCount: 0,
      pendingOrdersTotal: 0,
      confirmedTodayCount: 0,
      confirmedTodayTotal: 0,
      confirmedMonthCount: 0,
      confirmedMonthTotal: 0,
      confirmedOrdersCount: 0,
      cancelledOrdersCount: 0,
      outOfStockVariantsCount: 0,
      lowStockVariantsCount: 0,
      criticalStockAlertsCount: 0,
      activeProductsCount: 0,
      totalProductsCount: 0,
      ...kpis,
    },
    recentPendingOrders: [],
    criticalStockVariants: [],
  };
}

/**
 * Instala um `fetch` falso para a tela de pedidos: a chamada do resumo do painel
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
