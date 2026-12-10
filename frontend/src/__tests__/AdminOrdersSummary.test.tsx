import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import { SUMMARY_URL } from "./helpers/stubAdminOrdersFetch";

const PENDING_ORDER = {
  id: "ord-7",
  orderNumber: 7,
  status: "PENDING" as const,
  totalAmount: 89.9,
  createdAt: "2026-12-09T10:00:00.000Z",
  updatedAt: "2026-12-09T10:00:00.000Z",
  items: [
    {
      id: "item-7",
      variantId: "var-7",
      quantity: 1,
      unitPrice: 89.9,
      size: "M",
      color: "Preto",
      productName: "Conjunto Renda Aurora",
    },
  ],
};

function summaryBody(pending: number, confirmed: number) {
  return {
    orders: { PENDING: pending, CONFIRMED: confirmed, CANCELLED: 1, ALL: pending + confirmed + 1 },
    month: {
      start: "2026-12-01T03:00:00.000Z",
      end: "2027-01-01T03:00:00.000Z",
      confirmedCount: confirmed,
      confirmedTotal: confirmed * 89.9,
    },
    lowStock: { variants: 3, maxUnits: 2 },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** API falsa: resumo muda depois da confirmação; lista e confirmação respondem pelo caminho. */
function stubPanelApi() {
  let confirmed = false;
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${url}`);
      if (url === SUMMARY_URL) return json(confirmed ? summaryBody(1, 3) : summaryBody(2, 2));
      if (url.endsWith("/confirm")) {
        confirmed = true;
        return json({ ...PENDING_ORDER, status: "CONFIRMED" });
      }
      if (url.startsWith("/api/admin/orders")) {
        return json({
          data: [PENDING_ORDER],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      }
      // Estoque (produtos do painel): lista vazia basta para abrir a tela
      return json({ data: [], meta: { page: 1, limit: 100, total: 0, totalPages: 0 } });
    })
  );
  return calls;
}

/** Grupo das abas de status (o resumo também tem um bloco "Pendentes"). */
function statusTabs() {
  return screen.getByRole("group", { name: "Filtrar pedidos por status" });
}

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

describe("Painel: resumo e pedidos abrindo em Pendentes (Task #352)", () => {
  beforeEach(() => seedDemoAdminSession());
  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("abre em Pendentes, mostra o resumo do mês e a quantidade de pedidos em cada aba", async () => {
    const calls = stubPanelApi();
    renderPanel();

    const summary = await screen.findByTestId("admin-orders-summary");
    expect(within(summary).getByTestId("summary-pending").textContent).toContain("2");
    const month = within(summary).getByTestId("summary-month");
    expect(month.textContent).toContain("Vendido no mês");
    expect(month.textContent).toMatch(/R\$\s*179,80/);
    expect(month.textContent).toContain("2 confirmados em dezembro");
    expect(within(summary).getByTestId("summary-low-stock").getAttribute("aria-label")).toBe(
      "Acabando: 3, variações com até 2 un."
    );

    expect(
      within(statusTabs())
        .getByRole("button", { name: /^Pendentes/ })
        .getAttribute("aria-pressed")
    ).toBe("true");
    expect(screen.getByTestId("order-filter-count-ALL").textContent).toBe("5");
    expect(screen.getByTestId("order-filter-count-PENDING").textContent).toBe("2");
    expect(screen.getByTestId("order-filter-count-CONFIRMED").textContent).toBe("2");
    expect(screen.getByTestId("order-filter-count-CANCELLED").textContent).toBe("1");
    expect(calls).toContain("GET /api/admin/orders?status=PENDING");
  });

  it("atualiza o resumo e as contagens depois de confirmar um pedido", async () => {
    stubPanelApi();
    renderPanel();
    await screen.findByTestId("admin-orders-summary");

    fireEvent.click(await screen.findByRole("button", { name: "Confirmar pedido #0007" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, Confirmar Pedido" }));

    await waitFor(() => {
      expect(screen.getByTestId("order-filter-count-PENDING").textContent).toBe("1");
    });
    expect(screen.getByTestId("summary-month").textContent).toContain("3 confirmados em dezembro");
  });

  it("o bloco do mês abre os confirmados e o de variações acabando abre o Estoque já filtrado", async () => {
    const calls = stubPanelApi();
    renderPanel();
    await screen.findByTestId("admin-orders-summary");

    fireEvent.click(screen.getByTestId("summary-month"));
    await waitFor(() => {
      expect(calls).toContain("GET /api/admin/orders?status=CONFIRMED");
    });
    expect(
      within(statusTabs())
        .getByRole("button", { name: /^Confirmados/ })
        .getAttribute("aria-pressed")
    ).toBe("true");

    fireEvent.click(screen.getByTestId("summary-low-stock"));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Controle de Estoque" })
    ).toBeDefined();
    expect(
      screen.getByRole("button", { name: /^Baixo Estoque/ }).getAttribute("aria-pressed")
    ).toBe("true");
  });

  it("se o resumo falhar, a lista de pedidos continua funcionando sem os números", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) =>
        String(input) === SUMMARY_URL
          ? json({ error: "falha" }, 500)
          : json({ data: [PENDING_ORDER], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } })
      )
    );
    renderPanel();

    expect(await screen.findByTestId("order-card-ord-7")).toBeDefined();
    expect(screen.queryByTestId("admin-orders-summary")).toBeNull();
    expect(screen.queryByTestId("order-filter-count-PENDING")).toBeNull();
  });
});
