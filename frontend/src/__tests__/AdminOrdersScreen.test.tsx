import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminOrdersScreen } from "../pages/admin/AdminOrdersScreen";
import { AppRoutes } from "../routes/AppRoutes";
import { ADMIN_ROUTE_DESCRIPTORS, ROUTES } from "../routes/routes.config";
import { clearAdminSession, isAdminAuthenticated, seedDemoAdminSession } from "../services/authApi";
import { formatOrderDateTime } from "../services/ordersApi";
import { stubAdminOrdersFetch } from "./helpers/stubAdminOrdersFetch";

const ORDER_OLDER_PENDING = {
  id: "ord-1",
  orderNumber: 1,
  status: "PENDING" as const,
  totalAmount: "159.8",
  createdAt: "2026-11-18T10:15:00.000Z",
  updatedAt: "2026-11-18T10:15:00.000Z",
  items: [
    {
      id: "item-1",
      variantId: "var-1",
      quantity: 1,
      unitPrice: "119.9",
      size: "M",
      color: "Preto",
      productName: "Sutiã Renda Noir",
    },
    {
      id: "item-2",
      variantId: "var-2",
      quantity: 1,
      unitPrice: 39.9,
      size: "P",
      color: "Nude",
      productName: "Calcinha Algodão Doce",
    },
  ],
};

const ORDER_NEWER_CONFIRMED = {
  id: "ord-42",
  orderNumber: 42,
  status: "CONFIRMED" as const,
  totalAmount: 249.8,
  createdAt: "2026-11-20T14:30:00.000Z",
  updatedAt: "2026-11-20T14:35:00.000Z",
  items: [
    {
      id: "item-3",
      variantId: "var-3",
      quantity: 2,
      unitPrice: "124.9",
      size: "G",
      color: "Vinho",
      productName: "Baby Doll Cetim Vinho",
    },
  ],
};

const ORDER_CANCELLED = {
  id: "ord-19",
  orderNumber: 19,
  status: "CANCELLED" as const,
  totalAmount: 89.9,
  createdAt: "2026-11-19T09:00:00.000Z",
  updatedAt: "2026-11-19T09:20:00.000Z",
  items: [
    {
      id: "item-4",
      variantId: "var-4",
      quantity: 1,
      unitPrice: 89.9,
      size: "P",
      color: "Rosa Pétala",
      productName: "Body Renda Delicada",
    },
  ],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function paginatedBody(orders: unknown[]) {
  return {
    data: orders,
    meta: {
      page: 1,
      limit: 20,
      total: orders.length,
      totalPages: orders.length === 0 ? 0 : 1,
    },
  };
}

function renderAdminOrdersRoute(initialEntries = [ROUTES.admin.orders]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AppRoutes />
    </MemoryRouter>
  );
}

describe("AdminOrdersScreen — Listagem e Filtragem de Pedidos no Painel (Issue #222 / PBI #30)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("redireciona para /painel/login quando não há sessão administrativa válida (RNF05)", () => {
    clearAdminSession();
    const fetchSpy = vi.fn();
    stubAdminOrdersFetch(fetchSpy);

    renderAdminOrdersRoute();

    expect(screen.getByRole("heading", { name: "Boas-vindas ao Painel de Gestão" })).toBeDefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("exibe skeleton de carregamento enquanto busca pedidos e mantém o título da página visível", async () => {
    let resolveFetch!: (res: Response) => void;
    const pendingPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    stubAdminOrdersFetch(vi.fn().mockReturnValue(pendingPromise));

    renderAdminOrdersRoute();

    expect(screen.getByRole("heading", { name: "Gestão de Pedidos" })).toBeDefined();
    expect(screen.getByRole("status", { name: /Carregando pedidos/i })).toBeDefined();

    resolveFetch(jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED])));

    await waitFor(() => {
      expect(screen.getByText("#0042")).toBeDefined();
    });
  });

  it("consome GET /api/admin/orders autenticado (abrindo em Pendentes), ordena do mais recente para o mais antigo e exibe detalhes sem dados pessoais (RF14, RNF06)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(paginatedBody([ORDER_OLDER_PENDING, ORDER_NEWER_CONFIRMED]))
      );
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();

    await waitFor(() => {
      expect(screen.getByText("#0042")).toBeDefined();
      expect(screen.getByText("#0001")).toBeDefined();
    });

    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    // O painel abre no que precisa de ação: os pendentes (Task #352)
    expect(requestUrl).toBe("/api/admin/orders?status=PENDING");
    expect((requestInit.headers as Record<string, string>).Authorization).toMatch(/^Bearer .+/);

    // Ordenação: mais recente (#0042) antes do mais antigo (#0001)
    const cards = screen.getAllByTestId(/^order-card-/);
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByText("#0042")).toBeDefined();
    expect(within(cards[1]).getByText("#0001")).toBeDefined();

    // Dados do pedido #0042: status, data/hora, total e itens
    expect(within(cards[0]).getByText("Confirmado")).toBeDefined();
    expect(
      within(cards[0]).getByText(formatOrderDateTime(ORDER_NEWER_CONFIRMED.createdAt))
    ).toBeDefined();
    expect(within(cards[0]).getAllByText(/R\$\s*249,80/).length).toBeGreaterThanOrEqual(1);
    expect(within(cards[0]).getByText("Baby Doll Cetim Vinho")).toBeDefined();
    expect(within(cards[0]).getByText(/Tam:\s*G/)).toBeDefined();
    expect(within(cards[0]).getByText(/Cor:\s*Vinho/)).toBeDefined();
    expect(within(cards[0]).getByText(/2\s*un\./)).toBeDefined();
    expect(within(cards[0]).getByText(/R\$\s*124,90/)).toBeDefined();

    // Privacidade (RNF06): sem dados pessoais sensíveis do mockup antigo
    expect(screen.queryByText(/Mariana Silva/i)).toBeNull();
    expect(screen.queryByText(/Camila Rocha/i)).toBeNull();
    expect(screen.queryByText(/98765-4321/)).toBeNull();
    expect(screen.queryByText(/Alameda Lorena/i)).toBeNull();
  });

  it("filtra pedidos dinamicamente por status (Todos, Pendentes, Confirmados, Cancelados) com áreas de toque >= 44px (RNF07)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(
        jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED, ORDER_CANCELLED, ORDER_OLDER_PENDING]))
      )
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_CANCELLED])))
      .mockResolvedValueOnce(
        jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED, ORDER_CANCELLED, ORDER_OLDER_PENDING]))
      );
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();

    await waitFor(() => {
      expect(screen.getByText("#0001")).toBeDefined();
    });

    const allTab = screen.getByRole("button", { name: "Todos" });
    const pendingTab = screen.getByRole("button", { name: "Pendentes" });
    const confirmedTab = screen.getByRole("button", { name: "Confirmados" });
    const cancelledTab = screen.getByRole("button", { name: "Cancelados" });

    for (const tab of [allTab, pendingTab, confirmedTab, cancelledTab]) {
      expect(tab.className).toContain("min-h-11");
    }

    // Abre em Pendentes (Task #352)
    expect(pendingTab.getAttribute("aria-pressed")).toBe("true");
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders?status=PENDING", expect.anything());
    expect(screen.queryByText("#0042")).toBeNull();

    // Todos
    fireEvent.click(allTab);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/orders", expect.anything());
      expect(screen.getByText("#0042")).toBeDefined();
      expect(screen.getByText("#0019")).toBeDefined();
    });
    expect(allTab.getAttribute("aria-pressed")).toBe("true");

    // Confirmados
    fireEvent.click(confirmedTab);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/orders?status=CONFIRMED",
        expect.anything()
      );
      expect(screen.getByText("#0042")).toBeDefined();
      expect(screen.queryByText("#0001")).toBeNull();
    });

    // Cancelados
    fireEvent.click(cancelledTab);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/orders?status=CANCELLED",
        expect.anything()
      );
      expect(screen.getByText("#0019")).toBeDefined();
    });

    // Voltar para Todos
    fireEvent.click(allTab);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/orders", expect.anything());
      expect(screen.getByText("#0042")).toBeDefined();
      expect(screen.getByText("#0001")).toBeDefined();
    });
  });

  it("exibe empty state contextualizado quando lista ou filtro está vazio e permite limpar filtro", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();

    await waitFor(() => {
      expect(screen.getByText("#0042")).toBeDefined();
    });

    fireEvent.click(screen.getByRole("button", { name: "Cancelados" }));

    await waitFor(() => {
      expect(screen.getByTestId("empty-state")).toBeDefined();
      expect(screen.getByRole("heading", { name: "Nenhum pedido cancelado" })).toBeDefined();
    });

    const resetBtn = screen.getByRole("button", { name: /Ver todos os pedidos/i });
    expect(resetBtn.className).toContain("touch-target");
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(screen.getByText("#0042")).toBeDefined();
    });
  });

  it("exibe erro amigável com botão de tentar novamente e recupera a listagem no retry", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeDefined();
      expect(screen.getByText(/Não foi possível conectar ao servidor/i)).toBeDefined();
    });

    const retryBtn = screen.getByRole("button", { name: /Tentar novamente/i });
    expect(retryBtn.className).toContain("touch-target");
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByText("#0001")).toBeDefined();
    });
  });

  it("redireciona para /painel/login quando a API retorna 401/403 (sessão expirada)", async () => {
    stubAdminOrdersFetch(
      vi.fn().mockResolvedValueOnce(jsonResponse({ error: "Token inválido" }, 401))
    );

    renderAdminOrdersRoute();

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "Boas-vindas ao Painel de Gestão" })
      ).toBeDefined();
    });
    expect(isAdminAuthenticated()).toBe(false);
  });

  it("renderiza o container de ações em cada pedido e permite substituir as ações padrão via renderOrderActions (PBI #98)", async () => {
    stubAdminOrdersFetch(
      vi.fn().mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
    );

    const ordersDescriptor = ADMIN_ROUTE_DESCRIPTORS.find((d) => d.path === ROUTES.admin.orders)!;

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
        <AdminOrdersScreen
          descriptor={ordersDescriptor}
          renderOrderActions={(order) => (
            <button type="button" data-testid={`custom-action-${order.id}`}>
              Confirmar {order.orderNumber}
            </button>
          )}
        />
      </MemoryRouter>
    );

    const actionsContainer = await screen.findByTestId("order-actions-ord-1");
    expect(actionsContainer).toBeDefined();
    expect(within(actionsContainer).getByTestId("custom-action-ord-1")).toBeDefined();
    expect(
      within(actionsContainer).queryByRole("button", { name: /Confirmar pedido #0001/ })
    ).toBeNull();
  });
});

const ORDER_SECOND_PENDING = {
  ...ORDER_OLDER_PENDING,
  id: "ord-2",
  orderNumber: 2,
  createdAt: "2026-11-17T08:00:00.000Z",
  updatedAt: "2026-11-17T08:00:00.000Z",
  items: [{ ...ORDER_OLDER_PENDING.items[0], id: "item-5" }],
};

function withStatus(order: typeof ORDER_OLDER_PENDING, status: "CONFIRMED" | "CANCELLED") {
  return { ...order, status, updatedAt: "2026-11-18T11:00:00.000Z" };
}

function paginatedBodyWithTotal(orders: unknown[], total: number) {
  return {
    data: orders,
    meta: { page: 1, limit: 20, total, totalPages: Math.ceil(total / 20) },
  };
}

/** Chamadas de fetch feitas até agora, como `[url, method]`. */
function fetchCalls(fetchMock: ReturnType<typeof vi.fn>): Array<[string, string]> {
  return fetchMock.mock.calls.map(([url, init]) => [
    String(url),
    (init as RequestInit | undefined)?.method ?? "GET",
  ]);
}

async function findOrderCard(orderId: string) {
  return screen.findByTestId(`order-card-${orderId}`);
}

function getActionDialog() {
  return screen.getByRole("dialog");
}

describe("AdminOrdersScreen — Confirmação e cancelamento de pedidos (Task #307 / PBI #98)", () => {
  // O jsdom não implementa scrollIntoView; um teste o substitui por um mock
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  it("exibe Confirmar só em PENDING, Editar e Cancelar em PENDING e CONFIRMED e Copiar resumo em todos, com área de toque >= 44px (RNF07, PBI #362)", async () => {
    stubAdminOrdersFetch(
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED, ORDER_CANCELLED, ORDER_OLDER_PENDING]))
        )
    );

    renderAdminOrdersRoute();

    const pendingCard = await findOrderCard("ord-1");
    const confirmBtn = within(pendingCard).getByRole("button", { name: "Confirmar pedido #0001" });
    const cancelBtn = within(pendingCard).getByRole("button", { name: "Cancelar pedido #0001" });

    for (const btn of [confirmBtn, cancelBtn]) {
      expect(btn.className).toContain("touch-target");
      expect(btn.className).toContain("min-h-[44px]");
      expect((btn as HTMLButtonElement).disabled).toBe(false);
    }

    const buttonNames = (orderId: string) =>
      within(screen.getByTestId(`order-actions-${orderId}`))
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label"));
    expect(buttonNames("ord-42")).toEqual([
      "Copiar resumo do pedido #0042",
      "Editar pedido #0042",
      "Cancelar pedido #0042",
    ]);
    expect(buttonNames("ord-19")).toEqual(["Copiar resumo do pedido #0019"]);
  });

  it("confirma em 2 cliques: abre o modal com as peças a debitar, envia o PATCH só no 2º clique e atualiza o card na aba Todos (RNF04, US12)", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CONFIRMED")));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    await findOrderCard("ord-1");
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/orders", expect.anything());
    });

    const card = await findOrderCard("ord-1");

    // 1º clique: abre o modal sem chamar a API
    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));

    const dialog = getActionDialog();
    expect(dialog.getAttribute("aria-label")).toBe("Confirmar Pedido & Baixa no Estoque");
    expect(within(dialog).getByText("CONFIRMAÇÃO • PEDIDO #0001")).toBeDefined();
    expect(within(dialog).getByText("Sutiã Renda Noir (M · Preto)")).toBeDefined();
    expect(within(dialog).getByText("Calcinha Algodão Doce (P · Nude)")).toBeDefined();
    expect(within(dialog).getAllByText("-1 un. do estoque")).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // 2º clique: confirma
    fireEvent.click(within(dialog).getByRole("button", { name: "Sim, Confirmar Pedido" }));

    const feedback = await screen.findByTestId("order-action-feedback");
    expect(fetchCalls(fetchMock)).toEqual([
      ["/api/admin/orders?status=PENDING", "GET"],
      ["/api/admin/orders", "GET"],
      ["/api/admin/orders/ord-1/confirm", "PATCH"],
    ]);
    const [, patchInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect((patchInit.headers as Record<string, string>).Authorization).toMatch(/^Bearer .+/);

    // Modal fechado, card atualizado e sem o botão de confirmar
    expect(screen.queryByRole("dialog")).toBeNull();
    const updatedCard = screen.getByTestId("order-card-ord-1");
    expect(updatedCard.getAttribute("data-order-status")).toBe("CONFIRMED");
    expect(within(updatedCard).getByText("Confirmado")).toBeDefined();
    expect(
      within(screen.getByTestId("order-actions-ord-1")).queryByRole("button", {
        name: "Confirmar pedido #0001",
      })
    ).toBeNull();

    // Alerta de sucesso acessível, sem interromper o leitor de tela, rolado e focado
    const successAlert = within(feedback).getByRole("status");
    expect(within(successAlert).getByText("Pedido #0001 confirmado com sucesso")).toBeDefined();
    expect(within(successAlert).getByText(/debitadas automaticamente do estoque/)).toBeDefined();
    expect(within(feedback).queryByRole("alert")).toBeNull();
    // O foco e a rolagem acontecem num efeito logo depois do alerta aparecer: espera por eles
    await waitFor(() => {
      expect(document.activeElement).toBe(feedback);
    });
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  });

  it("cancela em 2 cliques sem debitar estoque e atualiza o card para Cancelado (RF15)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CANCELLED")));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    await findOrderCard("ord-1");
    fireEvent.click(screen.getByRole("button", { name: "Todos" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/orders", expect.anything());
    });

    const card = await findOrderCard("ord-1");
    fireEvent.click(within(card).getByRole("button", { name: "Cancelar pedido #0001" }));

    const dialog = getActionDialog();
    expect(dialog.getAttribute("aria-label")).toBe("Cancelar Pedido Pendente?");
    expect(within(dialog).getByText("CANCELAMENTO • PEDIDO #0001")).toBeDefined();
    expect(within(dialog).getByText(/nenhuma peça será debitada do estoque/)).toBeDefined();
    expect(within(dialog).getAllByText("1 un.")).toHaveLength(2);
    expect(within(dialog).queryByText(/do estoque$/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(within(dialog).getByRole("button", { name: "Sim, Cancelar Pedido" }));

    const feedback = await screen.findByTestId("order-action-feedback");
    expect(fetchCalls(fetchMock)[2]).toEqual(["/api/admin/orders/ord-1/cancel", "PATCH"]);
    expect(screen.queryByRole("dialog")).toBeNull();

    const updatedCard = screen.getByTestId("order-card-ord-1");
    expect(updatedCard.getAttribute("data-order-status")).toBe("CANCELLED");
    expect(within(updatedCard).getByText("Cancelado")).toBeDefined();
    expect(
      within(screen.getByTestId("order-actions-ord-1"))
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Copiar resumo"]);

    const successAlert = within(feedback).getByRole("status");
    expect(within(successAlert).getByText("Pedido #0001 cancelado")).toBeDefined();
    expect(within(successAlert).getByText(/nenhuma peça foi debitada/)).toBeDefined();
  });

  it("na aba Pendentes remove o pedido confirmado e atualiza o total sem recarregar a lista", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(paginatedBody([ORDER_OLDER_PENDING, ORDER_SECOND_PENDING]))
      )
      .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CONFIRMED")));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders?status=PENDING", expect.anything());
    });
    const card = await findOrderCard("ord-1");
    expect(screen.getByText("2 pedidos")).toBeDefined();

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
    );

    await screen.findByText("Pedido #0001 confirmado com sucesso");
    expect(screen.queryByTestId("order-card-ord-1")).toBeNull();
    expect(screen.getByTestId("order-card-ord-2")).toBeDefined();
    expect(screen.getByText("1 pedido")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("na aba Pendentes mostra o estado vazio quando o último pedido pendente é cancelado", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CANCELLED")));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Cancelar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Cancelar Pedido" })
    );

    await screen.findByText("Pedido #0001 cancelado");
    expect(screen.getByRole("heading", { name: "Nenhum pedido pendente" })).toBeDefined();
    expect(screen.getByText("0 pedidos")).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("na aba Pendentes recarrega em segundo plano quando a página esvazia mas ainda há pendentes, mantendo o alerta de sucesso", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBodyWithTotal([ORDER_OLDER_PENDING], 2)))
      .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CONFIRMED")))
      .mockResolvedValueOnce(jsonResponse(paginatedBodyWithTotal([ORDER_SECOND_PENDING], 1)));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
    );

    await findOrderCard("ord-2");
    expect(fetchCalls(fetchMock)).toEqual([
      ["/api/admin/orders?status=PENDING", "GET"],
      ["/api/admin/orders/ord-1/confirm", "PATCH"],
      ["/api/admin/orders?status=PENDING", "GET"],
    ]);
    expect(screen.queryByTestId("order-card-ord-1")).toBeNull();
    expect(screen.queryByRole("status", { name: /Carregando pedidos/i })).toBeNull();
    expect(screen.getByText("Pedido #0001 confirmado com sucesso")).toBeDefined();
  });

  it("fecha o modal pelo botão Voltar sem chamar a API e mantém o pedido pendente", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    const backBtn = within(getActionDialog()).getByRole("button", { name: "Voltar" });
    expect(backBtn.className).toContain("touch-target");
    fireEvent.click(backBtn);

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(card.getAttribute("data-order-status")).toBe("PENDING");
    expect(within(card).getByRole("button", { name: "Confirmar pedido #0001" })).toBeDefined();
    expect(screen.queryByTestId("order-action-feedback")).toBeNull();
  });

  it("bloqueia cliques duplicados e o fechamento do modal enquanto a requisição está em andamento", async () => {
    let resolvePatch!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(paginatedBody([ORDER_OLDER_PENDING, ORDER_SECOND_PENDING]))
      )
      .mockReturnValueOnce(
        new Promise<Response>((resolve) => {
          resolvePatch = resolve;
        })
      );
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    const dialog = getActionDialog();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sim, Confirmar Pedido" }));

    const loadingBtn = await within(dialog).findByRole("button", { name: /Carregando/ });
    expect((loadingBtn as HTMLButtonElement).disabled).toBe(true);
    expect(loadingBtn.getAttribute("aria-busy")).toBe("true");
    expect(
      (within(dialog).getByRole("button", { name: "Voltar" }) as HTMLButtonElement).disabled
    ).toBe(true);

    // Os botões dos outros pedidos também ficam bloqueados
    const otherCard = screen.getByTestId("order-card-ord-2");
    expect(
      (
        within(otherCard).getByRole("button", {
          name: "Confirmar pedido #0002",
        }) as HTMLButtonElement
      ).disabled
    ).toBe(true);

    // Novo clique e tecla Escape não disparam outra requisição nem fecham o modal
    fireEvent.click(loadingBtn);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("dialog")).toBeDefined();

    resolvePatch(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CONFIRMED")));

    await screen.findByText("Pedido #0001 confirmado com sucesso");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("em 409 por estoque insuficiente exibe alerta com a mensagem da API, mantém o pedido pendente e leva ao Controle de Estoque (RF15)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: "Estoque insuficiente para Sutiã Renda Noir (M / Preto).",
            code: "INSUFFICIENT_STOCK",
          },
          409
        )
      )
      // Requisições da tela de estoque após a navegação
      .mockResolvedValue(jsonResponse(paginatedBody([])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
    );

    const feedback = await screen.findByTestId("order-action-feedback");
    const errorAlert = within(feedback).getByRole("alert");
    expect(within(errorAlert).getByText("Estoque insuficiente para o pedido #0001")).toBeDefined();
    expect(
      within(errorAlert).getByText("Estoque insuficiente para Sutiã Renda Noir (M / Preto).")
    ).toBeDefined();
    // O foco vai para o alerta num efeito logo depois dele aparecer: espera em vez de conferir na hora
    await waitFor(() => {
      expect(document.activeElement).toBe(feedback);
    });

    // Sem falso positivo: o pedido continua pendente e a lista não é recarregada
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(card.getAttribute("data-order-status")).toBe("PENDING");
    expect(within(card).getByText("Pendente")).toBeDefined();
    expect(within(card).getByRole("button", { name: "Confirmar pedido #0001" })).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const stockBtn = within(errorAlert).getByRole("button", { name: "Ajustar Estoque" });
    expect(stockBtn.className).toContain("touch-target");
    fireEvent.click(stockBtn);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Controle de Estoque" })
    ).toBeDefined();
  });

  it.each([
    {
      cenario: "409 STATUS_CHANGED",
      status: 409,
      body: {
        error: "Não é possível alterar um pedido que já está com status Cancelado.",
        code: "STATUS_CHANGED",
      },
      expectedMessage:
        "Não é possível alterar um pedido que já está com status Cancelado. A lista foi atualizada.",
    },
    {
      cenario: "404 Not Found",
      status: 404,
      body: { error: "Pedido não encontrado." },
      expectedMessage: "Pedido não encontrado. A lista foi atualizada.",
    },
  ])(
    "em $cenario avisa que o pedido já tinha sido alterado e recarrega a lista com o status real",
    async ({ status, body, expectedMessage }) => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
        .mockResolvedValueOnce(jsonResponse(body, status))
        .mockResolvedValueOnce(
          jsonResponse(paginatedBody([withStatus(ORDER_OLDER_PENDING, "CANCELLED")]))
        );
      stubAdminOrdersFetch(fetchMock);

      renderAdminOrdersRoute();
      const card = await findOrderCard("ord-1");

      fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
      fireEvent.click(
        within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
      );

      await waitFor(() => {
        expect(screen.getByTestId("order-card-ord-1").getAttribute("data-order-status")).toBe(
          "CANCELLED"
        );
      });
      expect(fetchCalls(fetchMock)).toEqual([
        ["/api/admin/orders?status=PENDING", "GET"],
        ["/api/admin/orders/ord-1/confirm", "PATCH"],
        ["/api/admin/orders?status=PENDING", "GET"],
      ]);

      const errorAlert = within(screen.getByTestId("order-action-feedback")).getByRole("alert");
      expect(within(errorAlert).getByText("O pedido #0001 já tinha sido alterado")).toBeDefined();
      expect(within(errorAlert).getByText(expectedMessage)).toBeDefined();
      expect(within(errorAlert).queryByRole("button", { name: "Ajustar Estoque" })).toBeNull();
    }
  );

  it("em falha de rede exibe erro genérico sem atalho de estoque e sem recarregar a lista", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Cancelar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Cancelar Pedido" })
    );

    const errorAlert = within(await screen.findByTestId("order-action-feedback")).getByRole(
      "alert"
    );
    expect(within(errorAlert).getByText("Erro ao processar ação do pedido")).toBeDefined();
    expect(within(errorAlert).getByText(/Não foi possível conectar ao servidor/)).toBeDefined();
    expect(within(errorAlert).queryByRole("button", { name: "Ajustar Estoque" })).toBeNull();
    expect(card.getAttribute("data-order-status")).toBe("PENDING");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("permite fechar o alerta de resultado da ação", async () => {
    stubAdminOrdersFetch(
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
        .mockResolvedValueOnce(jsonResponse(withStatus(ORDER_OLDER_PENDING, "CONFIRMED")))
    );

    renderAdminOrdersRoute();
    const card = await findOrderCard("ord-1");

    fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
    fireEvent.click(
      within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
    );

    const feedback = await screen.findByTestId("order-action-feedback");
    fireEvent.click(within(feedback).getByRole("button", { name: "Fechar aviso" }));

    expect(screen.queryByTestId("order-action-feedback")).toBeNull();
  });

  it.each([401, 403])(
    "redireciona para /painel/login e encerra a sessão quando a confirmação retorna %i",
    async (status) => {
      stubAdminOrdersFetch(
        vi
          .fn()
          .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
          .mockResolvedValueOnce(jsonResponse({ error: "Token inválido" }, status))
      );

      renderAdminOrdersRoute();
      const card = await findOrderCard("ord-1");

      fireEvent.click(within(card).getByRole("button", { name: "Confirmar pedido #0001" }));
      fireEvent.click(
        within(getActionDialog()).getByRole("button", { name: "Sim, Confirmar Pedido" })
      );

      expect(
        await screen.findByRole("heading", { name: "Boas-vindas ao Painel de Gestão" })
      ).toBeDefined();
      expect(isAdminAuthenticated()).toBe(false);
      expect(screen.queryByRole("dialog")).toBeNull();
    }
  );
});

describe("AdminOrdersScreen — customerName e busca por cliente ou número (Task #276 / PBI #263)", () => {
  const ORDER_MARIANA = {
    ...ORDER_OLDER_PENDING,
    id: "ord-101",
    orderNumber: 101,
    customerName: "  Mariana Silva  ",
    createdAt: "2026-11-21T10:00:00.000Z",
    updatedAt: "2026-11-21T10:00:00.000Z",
  };

  const ORDER_LETICIA = {
    ...ORDER_NEWER_CONFIRMED,
    id: "ord-42",
    orderNumber: 42,
    customerName: "Letícia Souza",
  };

  const ORDER_SEM_NOME = {
    ...ORDER_CANCELLED,
    id: "ord-19",
    orderNumber: 19,
    customerName: null,
  };

  const ORDER_NOME_ESPACOS = {
    ...ORDER_SECOND_PENDING,
    id: "ord-2",
    orderNumber: 2,
    customerName: "   ",
  };

  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("exibe customerName quando presente e omite de forma limpa quando nulo ou em branco (RF14, RNF06)", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_SEM_NOME, ORDER_NOME_ESPACOS]))
        )
    );

    renderAdminOrdersRoute();

    const cardMariana = await findOrderCard("ord-101");
    const contactRow = within(cardMariana).getByTestId("order-contact-ord-101");
    expect(within(contactRow).getByText("Mariana Silva")).toBeDefined();
    expect(within(cardMariana).getAllByText("Mariana Silva")).toHaveLength(1);

    for (const orderId of ["ord-19", "ord-2"]) {
      const card = screen.getByTestId(`order-card-${orderId}`);
      const row = within(card).getByTestId(`order-contact-${orderId}`);
      expect(within(row).getByText("Nome não informado")).toBeDefined();
    }
  });

  it("filtra pedidos pelo número (#0042, 0042, 42) com barra acessível e limpeza rápida (RNF07)", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_LETICIA, ORDER_SEM_NOME]))
        )
    );

    renderAdminOrdersRoute();
    await findOrderCard("ord-101");

    const searchInput = screen.getByRole("searchbox", {
      name: "Buscar pedido",
    }) as HTMLInputElement;
    expect(searchInput.className).toContain("min-h-[44px]");
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
    expect(screen.getByText("3 pedidos")).toBeDefined();

    // Apenas espaços não ativa o filtro nem o botão de limpar
    fireEvent.change(searchInput, { target: { value: "   " } });
    expect(screen.queryByRole("button", { name: "Limpar busca" })).toBeNull();
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(3);
    expect(screen.getByText("3 pedidos")).toBeDefined();

    // Busca com #0042 e sem # (42)
    for (const term of ["#0042", "0042", "42"]) {
      fireEvent.change(searchInput, { target: { value: term } });
      expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(1);
      expect(screen.getByTestId("order-card-ord-42")).toBeDefined();
      expect(screen.queryByTestId("order-card-ord-101")).toBeNull();
      expect(screen.getByText("1 de 3 pedidos")).toBeDefined();
    }

    const clearButton = screen.getByRole("button", { name: "Limpar busca" });
    expect(clearButton.className).toContain("min-h-11");
    expect(clearButton.className).toContain("min-w-11");
    fireEvent.click(clearButton);

    expect(searchInput.value).toBe("");
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(3);
    expect(screen.getByText("3 pedidos")).toBeDefined();
  });

  it("filtra pedidos pelo nome da cliente ignorando maiúsculas/minúsculas e acentuação", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_LETICIA, ORDER_SEM_NOME]))
        )
    );

    renderAdminOrdersRoute();
    await findOrderCard("ord-101");

    const searchInput = screen.getByRole("searchbox", { name: "Buscar pedido" });

    fireEvent.change(searchInput, { target: { value: "leticia" } });
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(1);
    expect(screen.getByTestId("order-card-ord-42")).toBeDefined();

    fireEvent.change(searchInput, { target: { value: "  MARIANA " } });
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(1);
    expect(screen.getByTestId("order-card-ord-101")).toBeDefined();
    expect(screen.queryByTestId("order-card-ord-19")).toBeNull();
  });

  it("exibe estado vazio contextualizado quando a busca não encontra pedidos e restaura ao limpar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_SEM_NOME])))
    );

    renderAdminOrdersRoute();
    await findOrderCard("ord-101");

    const searchInput = screen.getByRole("searchbox", {
      name: "Buscar pedido",
    }) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "Beatriz" } });

    expect(screen.getByText("0 de 2 pedidos")).toBeDefined();
    const emptyState = screen.getByTestId("empty-state");
    expect(
      within(emptyState).getByRole("heading", { name: "Nenhum pedido encontrado" })
    ).toBeDefined();
    expect(
      within(emptyState).getByText(
        'Não encontramos pedidos para "Beatriz". Tente buscar pelo nome da cliente ou número (#0001).'
      )
    ).toBeDefined();

    const emptyClearBtn = within(emptyState).getByRole("button", { name: "Limpar busca" });
    expect(emptyClearBtn.className).toContain("touch-target");
    fireEvent.click(emptyClearBtn);

    expect(searchInput.value).toBe("");
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(2);
    expect(screen.getByText("2 pedidos")).toBeDefined();
  });

  it("mantém a filtragem pela busca ao alternar a aba de status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_LETICIA])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_MARIANA, ORDER_NOME_ESPACOS])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    await findOrderCard("ord-101");

    const searchInput = screen.getByRole("searchbox", { name: "Buscar pedido" });
    fireEvent.change(searchInput, { target: { value: "Mariana" } });
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Todos" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders", expect.anything());
    });
    expect(screen.getAllByTestId(/^order-card-/)).toHaveLength(1);
    expect(screen.getByTestId("order-card-ord-101")).toBeDefined();
    expect(screen.queryByTestId("order-card-ord-2")).toBeNull();
    expect(screen.getByText("1 de 2 pedidos")).toBeDefined();
  });
});

const ORDER_IN_STORE = {
  ...ORDER_NEWER_CONFIRMED,
  id: "ord-50",
  orderNumber: 50,
  origin: "IN_STORE",
  customerName: "Bia",
  notes: "Pagou no Pix",
  discountType: "PERCENT",
  discountValue: "10",
  discountAmount: "24.98",
  totalAmount: "224.82",
};

describe("AdminOrdersScreen — vendas do painel: origem, edição, estorno e resumo (PBI #362 / Task #367)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("cancelar pedido confirmado avisa do estorno e tira o card da aba Confirmados", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_NEWER_CONFIRMED])))
      .mockResolvedValueOnce(
        jsonResponse({ ...ORDER_NEWER_CONFIRMED, status: "CANCELLED", updatedAt: "2026-11-21" })
      );
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute([`${ROUTES.admin.orders}?status=CONFIRMED`]);
    const card = await findOrderCard("ord-42");
    fireEvent.click(within(card).getByRole("button", { name: "Cancelar pedido #0042" }));

    const dialog = getActionDialog();
    expect(dialog.getAttribute("aria-label")).toBe("Cancelar Pedido Confirmado?");
    expect(within(dialog).getByText(/voltam automaticamente para o estoque/)).toBeDefined();
    expect(within(dialog).getByText("+2 un. ao estoque")).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Sim, Cancelar Pedido" }));

    const feedback = await screen.findByTestId("order-action-feedback");
    expect(within(feedback).getByText(/as peças voltaram para o estoque/)).toBeDefined();
    expect(fetchCalls(fetchMock)[1]).toEqual(["/api/admin/orders/ord-42/cancel", "PATCH"]);
    expect(screen.queryByTestId("order-card-ord-42")).toBeNull();
  });

  it("filtra por origem e mostra origem, desconto e observação no card", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_OLDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_IN_STORE])));
    stubAdminOrdersFetch(fetchMock);

    renderAdminOrdersRoute();
    const pendingCard = await findOrderCard("ord-1");
    expect(within(pendingCard).getByText("WhatsApp")).toBeDefined();

    fireEvent.change(screen.getByLabelText("Origem"), { target: { value: "IN_STORE" } });

    const card = await findOrderCard("ord-50");
    expect(fetchCalls(fetchMock)[1]).toEqual([
      "/api/admin/orders?status=PENDING&origin=IN_STORE",
      "GET",
    ]);
    expect(within(card).getByText("Loja Física")).toBeDefined();
    expect(within(card).getByText("Desconto (10%)")).toBeDefined();
    expect(within(card).getByText("Pagou no Pix")).toBeDefined();
  });

  it("copia o resumo do pedido para colar no WhatsApp", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    stubAdminOrdersFetch(
      vi.fn().mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_IN_STORE])))
    );

    renderAdminOrdersRoute([`${ROUTES.admin.orders}?status=CONFIRMED`]);
    const card = await findOrderCard("ord-50");
    fireEvent.click(within(card).getByRole("button", { name: "Copiar resumo do pedido #0050" }));

    expect(await screen.findByText("Resumo do pedido #0050 copiado")).toBeDefined();
    const text = String(writeText.mock.calls[0]?.[0]).replace(/\u00a0/g, " ");
    expect(text).toBe(
      [
        "Pedido #0050 - Menina Mulher",
        "Cliente: Bia",
        "",
        "2x Baby Doll Cetim Vinho (G / Vinho) - R$ 249,80",
        "",
        "Subtotal: R$ 249,80",
        "Desconto (10%): -R$ 24,98",
        "Total: R$ 224,82",
        "Obs.: Pagou no Pix",
      ].join("\n")
    );
  });

  it("volta do formulário com o aviso de sucesso e na aba do pedido salvo", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_IN_STORE])));
    stubAdminOrdersFetch(fetchMock);

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: ROUTES.admin.orders,
            state: {
              flashMessage: "Pedido #0050 registrado e estoque atualizado.",
              status: "CONFIRMED",
            },
          },
        ]}
      >
        <AppRoutes />
      </MemoryRouter>
    );

    expect(await screen.findByText("Pedido #0050 registrado e estoque atualizado.")).toBeDefined();
    await findOrderCard("ord-50");
    expect(fetchCalls(fetchMock)[0]).toEqual(["/api/admin/orders?status=CONFIRMED", "GET"]);
  });
});
