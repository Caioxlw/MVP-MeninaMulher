import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLayout } from "../components/layout/AdminLayout";
import { AdminOrdersScreen } from "../pages/admin/AdminOrdersScreen";
import { AdminProductFormScreen } from "../pages/admin/AdminProductFormScreen";
import { AdminProductsScreen } from "../pages/admin/AdminProductsScreen";
import { AdminStockScreen } from "../pages/admin/AdminStockScreen";
import { ADMIN_ROUTE_DESCRIPTORS, ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import type { RealtimeEventName } from "../services/realtimeEvents";

function descriptorFor(path: string) {
  const found = ADMIN_ROUTE_DESCRIPTORS.find((item) => item.path === path);
  if (!found) throw new Error(`Descriptor not found for ${path}`);
  return found;
}

const subscriptions = new Map<
  string,
  Set<(event: { type: RealtimeEventName; payload: unknown; receivedAt: number }) => void>
>();

vi.mock("../services/realtimeEvents", async () => {
  const actual = await vi.importActual<typeof import("../services/realtimeEvents")>(
    "../services/realtimeEvents"
  );
  const React = await vi.importActual<typeof import("react")>("react");

  return {
    ...actual,
    disconnectAdminRealtime: vi.fn(),
    useRealtimeSubscription: (
      channel: "public" | "admin",
      eventTypes: readonly RealtimeEventName[],
      onEvent: (event: { type: RealtimeEventName; payload: unknown; receivedAt: number }) => void
    ) => {
      const cbRef = React.useRef(onEvent);
      const typesRef = React.useRef(eventTypes);
      React.useEffect(() => {
        cbRef.current = onEvent;
        typesRef.current = eventTypes;
      }, [onEvent, eventTypes]);
      const key = `${channel}:${[...eventTypes].sort().join(",")}`;

      React.useEffect(() => {
        const handler = (event: {
          type: RealtimeEventName;
          payload: unknown;
          receivedAt: number;
        }) => {
          if (typesRef.current.includes(event.type)) {
            cbRef.current(event);
          }
        };
        const set = subscriptions.get(key) ?? new Set();
        set.add(handler);
        subscriptions.set(key, set);
        return () => {
          set.delete(handler);
        };
      }, [key]);
    },
  };
});

function emitMockRealtime(type: RealtimeEventName, payload: unknown = {}) {
  const event = { type, payload, receivedAt: Date.now() };
  for (const handlers of subscriptions.values()) {
    for (const handler of handlers) {
      handler(event);
    }
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Painel Admin em Tempo Real (Task #340)", () => {
  beforeEach(() => {
    subscriptions.clear();
    seedDemoAdminSession();
  });

  afterEach(() => {
    clearAdminSession();
    cleanup();
    vi.restoreAllMocks();
  });

  it("AdminOrdersScreen atualiza silenciosamente ao receber order.created preservando filtro ativo", async () => {
    let confirmedCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/admin/orders/summary")) {
        return jsonResponse({
          counts: {
            ALL: confirmedCalls >= 2 ? 2 : 1,
            PENDING: 0,
            CONFIRMED: confirmedCalls >= 2 ? 2 : 1,
            CANCELLED: 0,
          },
          monthConfirmed: { count: 1, revenue: 120 },
        });
      }
      if (url.includes("/api/admin/orders")) {
        if (!url.includes("status=CONFIRMED")) {
          return jsonResponse({
            data: [],
            meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
          });
        }
        confirmedCalls += 1;
        const confirmedOrder = {
          id: `ord-${confirmedCalls}`,
          orderNumber: confirmedCalls,
          status: "CONFIRMED",
          totalAmount: 120,
          createdAt: "2026-11-20T14:30:00.000Z",
          updatedAt: "2026-11-20T14:30:00.000Z",
          items: [
            {
              id: `item-${confirmedCalls}`,
              variantId: "var-1",
              quantity: 1,
              unitPrice: 120,
              size: "M",
              color: "Preto",
              productName: confirmedCalls === 1 ? "Peça Inicial" : "Peça Atualizada",
            },
          ],
        };
        return jsonResponse({
          data: [confirmedOrder],
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
        <AdminOrdersScreen descriptor={descriptorFor(ROUTES.admin.orders)} />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /^Confirmados/ }));
    expect(await screen.findByText("Peça Inicial")).toBeDefined();

    const callsBeforeEvent = confirmedCalls;
    act(() => {
      emitMockRealtime("order.created", { orderId: "ord-new", orderNumber: 99, status: "PENDING" });
    });

    await waitFor(() => {
      expect(confirmedCalls).toBeGreaterThan(callsBeforeEvent);
    });
    expect(await screen.findByText("Peça Atualizada")).toBeDefined();
    expect(screen.queryByRole("status", { name: "Carregando pedidos" })).toBeNull();
    expect(screen.getByRole("button", { name: /^Confirmados/ }).getAttribute("aria-pressed")).toBe(
      "true"
    );
  });

  it("AdminProductsScreen atualiza silenciosamente em catalog.updated preservando busca e filtro", async () => {
    let fetchCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/admin/products")) {
        fetchCount += 1;
        return jsonResponse([
          {
            id: "prod-1",
            name: fetchCount === 1 ? "Conjunto Renda" : "Conjunto Renda Atualizado",
            description: "Lingerie",
            price: 99.9,
            active: true,
            featured: false,
            categoryId: "cat-1",
            category: { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
            variants: [{ id: "v1", size: "M", color: "Preto", stock: 4 }],
            images: [],
          },
        ]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.products]}>
        <AdminProductsScreen descriptor={descriptorFor(ROUTES.admin.products)} />
      </MemoryRouter>
    );

    expect(await screen.findByText("Conjunto Renda")).toBeDefined();

    const searchInput = screen.getByLabelText("Buscar peça no catálogo") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "Renda" } });
    fireEvent.click(screen.getByRole("button", { name: /^Ativos/ }));

    act(() => {
      emitMockRealtime("catalog.updated", { action: "updated", entity: "product" });
    });

    expect(await screen.findByText("Conjunto Renda Atualizado")).toBeDefined();
    expect(searchInput.value).toBe("Renda");
    expect(screen.getByRole("button", { name: /^Ativos/ }).getAttribute("aria-pressed")).toBe(
      "true"
    );
  });

  it("AdminStockScreen atualiza silenciosamente em stock.updated sem mostrar loading", async () => {
    let stockCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/admin/products")) {
        stockCalls += 1;
        return jsonResponse([
          {
            id: "prod-1",
            name: "Body Cetim",
            description: "Body",
            price: 110,
            active: true,
            featured: false,
            categoryId: "cat-1",
            category: { id: "cat-1", name: "Bodies", slug: "bodies" },
            variants: [{ id: "v1", size: "P", color: "Preto", stock: stockCalls === 1 ? 5 : 2 }],
            images: [],
          },
        ]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.stock]}>
        <AdminStockScreen descriptor={descriptorFor(ROUTES.admin.stock)} />
      </MemoryRouter>
    );

    expect(await screen.findByText("5 peças")).toBeDefined();

    act(() => {
      emitMockRealtime("stock.updated", { action: "updated", productId: "prod-1", stock: 2 });
    });

    expect(await screen.findByText("2 peças")).toBeDefined();
    expect(screen.queryByText("Carregando produtos e estoque...")).toBeNull();
  });

  it("AdminLayout exibe RealtimeToast quando order.created chega em /painel/produtos", async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.admin.products]}>
        <Routes>
          <Route element={<AdminLayout />}>
            <Route path={ROUTES.admin.products} element={<div>Produtos</div>} />
            <Route path={ROUTES.admin.orders} element={<div>Tela de Pedidos</div>} />
          </Route>
          <Route path={ROUTES.admin.login} element={<div>Login</div>} />
        </Routes>
      </MemoryRouter>
    );

    act(() => {
      emitMockRealtime("order.created", {
        orderId: "ord-55",
        orderNumber: 55,
        status: "PENDING",
        customerName: "Ana",
        totalAmount: 149.9,
      });
    });

    const toast = await screen.findByRole("status");
    expect(toast.textContent).toContain("Novo pedido recebido");
    expect(toast.textContent).toContain("#0055");

    fireEvent.click(screen.getByRole("button", { name: "Ver pedidos" }));
    expect(await screen.findByText("Tela de Pedidos")).toBeDefined();

    const { disconnectAdminRealtime } = await import("../services/realtimeEvents");
    fireEvent.click(screen.getByTestId("admin-sidebar-logout"));
    expect(disconnectAdminRealtime).toHaveBeenCalled();
  });

  it("AdminProductFormScreen não sobrescreve campos em edição ao receber catalog.updated", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/categories")) {
        return jsonResponse([{ id: "cat-1", name: "Conjuntos", slug: "conjuntos" }]);
      }
      if (url.includes("/api/admin/products/prod-1")) {
        return jsonResponse({
          id: "prod-1",
          name: "Nome Original",
          description: "Desc",
          price: 89.9,
          active: true,
          featured: false,
          categoryId: "cat-1",
          variants: [],
          images: [],
        });
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/painel/produtos/prod-1/editar"]}>
        <Routes>
          <Route
            path="/painel/produtos/:id/editar"
            element={
              <AdminProductFormScreen descriptor={descriptorFor(ROUTES.admin.editProduct)} />
            }
          />
        </Routes>
      </MemoryRouter>
    );

    const nameInput = (await screen.findByDisplayValue("Nome Original")) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Nome Editado Pela Usuária" } });

    act(() => {
      emitMockRealtime("catalog.updated", {
        action: "updated",
        entity: "product",
        productId: "prod-1",
      });
    });

    expect(nameInput.value).toBe("Nome Editado Pela Usuária");
  });
});
