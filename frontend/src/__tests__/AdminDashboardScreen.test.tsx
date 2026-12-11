import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import { SUMMARY_URL, dashboardBody } from "./helpers/stubAdminOrdersFetch";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const FULL_DASHBOARD = {
  ...dashboardBody({
    pendingOrdersCount: 2,
    pendingOrdersTotal: 239.7,
    confirmedTodayCount: 1,
    confirmedTodayTotal: 89.9,
    confirmedMonthCount: 4,
    confirmedMonthTotal: 459.6,
    outOfStockVariantsCount: 1,
    lowStockVariantsCount: 2,
    criticalStockAlertsCount: 3,
    activeProductsCount: 8,
    totalProductsCount: 10,
  }),
  recentPendingOrders: [
    {
      id: "ord-12",
      orderNumber: 12,
      customerName: "Amanda",
      customerPhone: null,
      totalAmount: 149.8,
      itemsCount: 2,
      previewText: "2x Conjunto Renda Aurora (P / Rubi)",
      createdAt: "2026-12-10T14:00:00.000Z",
    },
  ],
  criticalStockVariants: [
    {
      variantId: "var-out",
      productId: "p-1",
      productName: "Body Noir",
      categoryName: null,
      size: "M",
      color: "Preto",
      stock: 0,
      availabilityStatus: "OUT_OF_STOCK",
      availabilityLabel: "esgotado",
      available: false,
    },
    {
      variantId: "var-low",
      productId: "p-2",
      productName: "Sutiã Aurora",
      categoryName: null,
      size: "P",
      color: "Rubi",
      stock: 1,
      availabilityStatus: "LOW_STOCK",
      availabilityLabel: "últimas unidades",
      available: true,
    },
  ],
};

/** API falsa: o dashboard responde pela fila `dashboardResponses`; o resto abre as telas vazias. */
function stubPanelApi(...dashboardResponses: Response[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown) => {
      const url = String(input);
      calls.push(url);
      if (url === SUMMARY_URL) return dashboardResponses.shift() ?? json(FULL_DASHBOARD);
      return json({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    })
  );
  return calls;
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.admin.root]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

describe("Dashboard do painel (/painel, Task #294/#295)", () => {
  beforeEach(() => seedDemoAdminSession());
  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("mostra os 4 KPIs, os atalhos e as duas listas de atenção", async () => {
    stubPanelApi(json(FULL_DASHBOARD));
    renderDashboard();

    const kpis = await screen.findByTestId("dashboard-kpis");
    expect(within(kpis).getByTestId("kpi-pending").getAttribute("aria-label")).toMatch(
      /^Pendentes: 2, R\$\s239,70 para confirmar$/
    );
    expect(within(kpis).getByTestId("kpi-today").textContent).toContain("1 pedido confirmado");
    expect(within(kpis).getByTestId("kpi-month").textContent).toContain(
      "4 confirmados em dezembro"
    );
    expect(within(kpis).getByTestId("kpi-stock").textContent).toContain(
      "1 esgotadas · 2 com até 2 un."
    );

    const shortcuts = screen.getByRole("navigation", { name: "Atalhos rápidos" });
    expect(
      within(shortcuts)
        .getByRole("link", { name: /Novo Produto/ })
        .getAttribute("href")
    ).toBe(ROUTES.admin.newProduct);
    expect(
      within(shortcuts)
        .getByRole("link", { name: /Ver Pendentes/ })
        .getAttribute("href")
    ).toBe("/painel/pedidos?status=PENDING");
    const catalog = within(shortcuts).getByRole("link", { name: /Ver catálogo/ });
    expect(catalog.getAttribute("href")).toBe(ROUTES.store.catalog);
    expect(catalog.textContent).toContain("8 de 10 produtos na vitrine");

    expect(screen.getByTestId("dashboard-pending-ord-12").textContent).toContain("#0012 · Amanda");
    expect(screen.getByTestId("dashboard-stock-var-out").getAttribute("href")).toBe(
      "/painel/estoque?status=out_of_stock"
    );
    expect(screen.getByTestId("dashboard-stock-var-low").getAttribute("href")).toBe(
      "/painel/estoque?status=low_stock"
    );
  });

  it("o KPI de pendentes abre a lista de pedidos já filtrada em Pendentes", async () => {
    const calls = stubPanelApi(json(FULL_DASHBOARD));
    renderDashboard();

    fireEvent.click(await screen.findByTestId("kpi-pending"));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Gestão de Pedidos" })
    ).toBeDefined();
    expect(calls).toContain("/api/admin/orders?status=PENDING");
  });

  it("o item de estoque esgotado abre o Estoque na aba Esgotadas", async () => {
    stubPanelApi(json(FULL_DASHBOARD));
    renderDashboard();

    fireEvent.click(await screen.findByTestId("dashboard-stock-var-out"));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Controle de Estoque" })
    ).toBeDefined();
    expect(screen.getByRole("button", { name: /^Esgotadas/ }).getAttribute("aria-pressed")).toBe(
      "true"
    );
  });

  it("mostra estados vazios quando não há pendentes nem estoque crítico", async () => {
    stubPanelApi(json(dashboardBody()));
    renderDashboard();

    expect(await screen.findByText("Tudo confirmado")).toBeDefined();
    expect(screen.getByText("Estoque em dia")).toBeDefined();
  });

  it("em erro mostra o aviso e a nova tentativa carrega o resumo", async () => {
    stubPanelApi(json({ error: "Dados inválidos" }, 400), json(FULL_DASHBOARD));
    renderDashboard();

    expect(await screen.findByText("Não foi possível carregar o resumo")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByTestId("dashboard-kpis")).toBeDefined();
  });

  it("com a sessão expirada (401) volta para o login", async () => {
    stubPanelApi(json({ error: "Token expirado" }, 401));
    renderDashboard();

    expect(
      await screen.findByRole("heading", { name: "Boas-vindas ao Painel de Gestão" })
    ).toBeDefined();
  });
});
