import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAdminSession, getAdminSession, seedDemoAdminSession } from "../services/authApi";
import { DashboardApiError, getAdminDashboardSummary } from "../services/dashboardApi";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(...responses: Array<Response | Error>) {
  const fn = vi.fn();
  for (const r of responses) {
    if (r instanceof Error) fn.mockRejectedValueOnce(r);
    else fn.mockResolvedValueOnce(r);
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function captureError(promise: Promise<unknown>): Promise<DashboardApiError> {
  try {
    await promise;
  } catch (error) {
    return error as DashboardApiError;
  }
  throw new Error("Era esperado um DashboardApiError.");
}

describe("Serviço de dashboard administrativo — dashboardApi (Task #293 / PBI #290)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAdminSession();
  });

  it("envia Authorization Bearer token para GET /api/admin/dashboard e normaliza o resumo", async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        generatedAt: "2026-12-10T20:00:00.000Z",
        timezone: "America/Sao_Paulo",
        lowStockThreshold: 2,
        kpis: {
          pendingOrdersCount: "3",
          pendingOrdersTotal: "349.7",
          confirmedTodayCount: 2,
          confirmedTodayTotal: 199.8,
          confirmedMonthCount: 14,
          confirmedMonthTotal: "1890.5",
          outOfStockVariantsCount: 1,
          lowStockVariantsCount: 2,
          criticalStockAlertsCount: 3,
          activeProductsCount: 18,
          totalProductsCount: 20,
        },
        recentPendingOrders: [
          {
            id: "ord-10",
            orderNumber: 10,
            customerName: null,
            customerPhone: null,
            totalAmount: "119.9",
            itemsCount: 1,
            previewText: "1x Sutiã Renda Noir (M / Preto)",
            createdAt: "2026-12-10T19:30:00.000Z",
          },
        ],
        criticalStockVariants: [
          {
            variantId: "var-1",
            productId: "prod-1",
            productName: "Sutiã Renda Noir",
            categoryName: null,
            size: "M",
            color: "Preto",
            stock: "0",
            availabilityStatus: "OUT_OF_STOCK",
            availabilityLabel: "esgotado",
            available: false,
          },
        ],
      })
    );

    const controller = new AbortController();
    const summary = await getAdminDashboardSummary(controller.signal);

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/dashboard",
      expect.objectContaining({
        signal: controller.signal,
        headers: expect.objectContaining({
          Authorization: "Bearer demo-jwt-token-menina-mulher",
        }),
      })
    );

    expect(summary.timezone).toBe("America/Sao_Paulo");
    expect(summary.lowStockThreshold).toBe(2);
    expect(summary.kpis.pendingOrdersCount).toBe(3);
    expect(summary.kpis.pendingOrdersTotal).toBe(349.7);
    expect(summary.kpis.confirmedMonthTotal).toBe(1890.5);
    expect(summary.recentPendingOrders).toHaveLength(1);
    expect(summary.recentPendingOrders[0]).toMatchObject({
      id: "ord-10",
      orderNumber: 10,
      customerName: null,
      customerPhone: null,
      totalAmount: 119.9,
    });
    expect(summary.criticalStockVariants).toHaveLength(1);
    expect(summary.criticalStockVariants[0]).toMatchObject({
      variantId: "var-1",
      stock: 0,
      availabilityStatus: "OUT_OF_STOCK",
      available: false,
    });
  });

  it("limpa a sessão e lança UNAUTHORIZED quando a API retorna 401 ou 403", async () => {
    mockFetch(jsonResponse({ error: "Token inválido" }, 401));
    const err401 = await captureError(getAdminDashboardSummary());
    expect(err401).toBeInstanceOf(DashboardApiError);
    expect(err401.code).toBe("UNAUTHORIZED");
    expect(err401.status).toBe(401);
    expect(getAdminSession()).toBeNull();

    seedDemoAdminSession();
    mockFetch(jsonResponse({ error: "Acesso negado" }, 403));
    const err403 = await captureError(getAdminDashboardSummary());
    expect(err403.code).toBe("UNAUTHORIZED");
    expect(err403.status).toBe(403);
    expect(getAdminSession()).toBeNull();
  });

  it("lança OFFLINE em falha de rede ou erro 5xx", async () => {
    mockFetch(new TypeError("Failed to fetch"));
    const networkErr = await captureError(getAdminDashboardSummary());
    expect(networkErr.code).toBe("OFFLINE");
    expect(networkErr.status).toBeNull();

    mockFetch(jsonResponse({ error: "Erro interno" }, 500));
    const serverErr = await captureError(getAdminDashboardSummary());
    expect(serverErr.code).toBe("OFFLINE");
    expect(serverErr.status).toBe(500);
  });

  it("lança UNKNOWN quando o payload retornado é inválido", async () => {
    mockFetch(jsonResponse({ ok: true }));
    const err = await captureError(getAdminDashboardSummary());
    expect(err.code).toBe("UNKNOWN");
    expect(err.status).toBe(200);
  });

  it("propaga AbortError quando o sinal é cancelado sem converter em OFFLINE", async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException("The operation was aborted.", "AbortError");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(abortError));

    await expect(getAdminDashboardSummary(controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
  });
});
