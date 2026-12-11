import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreLayout } from "../components/layout/StoreLayout";
import { StoreProvider } from "../contexts/StoreContext";
import { StoreBagScreen } from "../pages/store/StoreBagScreen";
import { StoreCatalogScreen } from "../pages/store/StoreCatalogScreen";
import { StoreFavoritesScreen } from "../pages/store/StoreFavoritesScreen";
import { StoreHomeScreen } from "../pages/store/StoreHomeScreen";
import { StoreProductDetailScreen } from "../pages/store/StoreProductDetailScreen";
import { ROUTES, STORE_ROUTE_DESCRIPTORS } from "../routes/routes.config";
import type { RealtimeEventName } from "../services/realtimeEvents";
import { CART_STORAGE_KEY, FAVORITES_STORAGE_KEY } from "../services/storeStorage";
import type { CartItem, FavoriteItem } from "../types/cart";

function descriptorFor(path: string) {
  const found = STORE_ROUTE_DESCRIPTORS.find((item) => item.path === path);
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
    useRealtimeSubscription: (
      channel: "public" | "admin",
      eventTypes: readonly RealtimeEventName[],
      onEvent: (event: { type: RealtimeEventName; payload: unknown; receivedAt: number }) => void,
      options?: { enabled?: boolean }
    ) => {
      const cbRef = React.useRef(onEvent);
      const typesRef = React.useRef(eventTypes);
      const enabled = options?.enabled ?? true;
      React.useEffect(() => {
        cbRef.current = onEvent;
        typesRef.current = eventTypes;
      }, [onEvent, eventTypes]);
      const key = `${channel}:${[...eventTypes].sort().join(",")}`;

      React.useEffect(() => {
        if (!enabled) return;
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
      }, [key, enabled]);
    },
  };
});

function emitMockRealtime(type: RealtimeEventName, payload: unknown = {}) {
  const event = { type, payload, receivedAt: Date.now() };
  for (const [key, handlers] of subscriptions.entries()) {
    if (!key.startsWith("public:")) continue;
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

function makeProduct(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: "prod-1",
    name: "Conjunto Renda Rubi",
    description: "Conjunto delicado em renda.",
    price: 129.9,
    active: true,
    featured: true,
    category: { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
    images: [
      { id: "img-1", url: "https://cdn.example.com/rubi.jpg", altText: "Rubi", position: 0 },
    ],
    variants: [
      { id: "var-1", size: "M", color: "Preto", stock: 5 },
      { id: "var-2", size: "G", color: "Preto", stock: 3 },
    ],
    ...overrides,
  };
}

describe("Loja Pública e Sacola em Tempo Real (Task #341)", () => {
  beforeEach(() => {
    localStorage.clear();
    subscriptions.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("StoreHomeScreen atualiza silenciosamente ao receber catalog.updated preservando filtro", async () => {
    let phase = 1;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/api/products")) {
        if (phase === 1) {
          return jsonResponse([makeProduct()]);
        }
        return jsonResponse([
          makeProduct({ name: "Conjunto Renda Rubi Luxo", price: 149.9 }),
          makeProduct({ id: "prod-2", name: "Sutiã Renda Noir", price: 99.9 }),
        ]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[`${ROUTES.store.home}?q=Rubi`]}>
        <StoreProvider>
          <StoreHomeScreen descriptor={descriptorFor(ROUTES.store.home)} />
        </StoreProvider>
      </MemoryRouter>
    );

    expect((await screen.findAllByText("Conjunto Renda Rubi")).length).toBeGreaterThanOrEqual(1);

    phase = 2;
    await act(async () => {
      emitMockRealtime("catalog.updated", {
        action: "updated",
        entity: "product",
        productId: "prod-1",
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText("Conjunto Renda Rubi Luxo").length).toBeGreaterThanOrEqual(1);
    });
    expect(screen.queryByTestId("home-catalog-loading")).not.toBeInTheDocument();
    expect(screen.queryByText("Sutiã Renda Noir")).not.toBeInTheDocument();
  });

  it("StoreCatalogScreen atualiza silenciosamente preservando categoria, cor, tamanho e busca", async () => {
    let phase = 1;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/api/products")) {
        if (phase === 1) {
          return jsonResponse([makeProduct()]);
        }
        return jsonResponse([
          makeProduct({ price: 159.9 }),
          makeProduct({
            id: "prod-2",
            name: "Calcinha Fio",
            category: { id: "cat-2", name: "Calcinhas", slug: "calcinhas" },
            variants: [{ id: "var-3", size: "P", color: "Branco", stock: 2 }],
          }),
        ]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[`${ROUTES.store.catalog}?q=Rubi`]}>
        <StoreProvider>
          <StoreCatalogScreen descriptor={descriptorFor(ROUTES.store.catalog)} />
        </StoreProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText("Conjunto Renda Rubi")).toBeInTheDocument();

    phase = 2;
    await act(async () => {
      emitMockRealtime("stock.updated", { action: "updated", productId: "prod-1" });
    });

    await waitFor(() => {
      expect(screen.getByText(/159,90/)).toBeInTheDocument();
    });
    expect(screen.queryByTestId("catalog-loading")).not.toBeInTheDocument();
    expect(screen.queryByText("Calcinha Fio")).not.toBeInTheDocument();
  });

  it("StoreProductDetailScreen filtra por productId, atualiza preço/estoque e exibe indisponível quando ocultado", async () => {
    let phase = 1;
    let detailFetchCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/products/prod-1") {
        detailFetchCount += 1;
        if (phase === 1) return jsonResponse(makeProduct());
        if (phase === 2) {
          return jsonResponse(
            makeProduct({
              price: 179.9,
              variants: [{ id: "var-1", size: "M", color: "Preto", stock: 1 }],
            })
          );
        }
        return jsonResponse({ message: "Not found" }, 404);
      }
      if (url === "/api/products/prod-1/variants") {
        if (phase === 1) {
          return jsonResponse([{ id: "var-1", size: "M", color: "Preto", stock: 5 }]);
        }
        if (phase === 2) {
          return jsonResponse([{ id: "var-1", size: "M", color: "Preto", stock: 1 }]);
        }
        return jsonResponse([], 404);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={["/produto/prod-1"]}>
        <StoreProvider>
          <Routes>
            <Route
              path="/produto/:id"
              element={
                <StoreProductDetailScreen descriptor={descriptorFor(ROUTES.store.productDetail)} />
              }
            />
          </Routes>
        </StoreProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText(/129,90/)).toBeInTheDocument();
    const callsAfterMount = detailFetchCount;

    await act(async () => {
      emitMockRealtime("catalog.updated", {
        action: "updated",
        entity: "product",
        productId: "other-prod",
      });
    });
    expect(detailFetchCount).toBe(callsAfterMount);

    phase = 2;
    await act(async () => {
      emitMockRealtime("stock.updated", {
        action: "updated",
        productId: "prod-1",
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/179,90/)).toBeInTheDocument();
      expect(screen.getByTestId("size-option-M")).toHaveAttribute(
        "aria-label",
        expect.stringContaining("(1 un.)")
      );
    });

    phase = 3;
    await act(async () => {
      emitMockRealtime("catalog.updated", {
        action: "updated",
        entity: "product",
        productId: "prod-1",
        active: false,
      });
    });

    await waitFor(() => {
      expect(screen.getByText("Produto indisponível ou não encontrado")).toBeInTheDocument();
    });
  });

  it("StoreFavoritesScreen sincroniza catalogById em tempo real e sinaliza peça ocultada", async () => {
    const initialFavs: FavoriteItem[] = [
      {
        productId: "prod-1",
        name: "Conjunto Renda Rubi",
        category: "Conjuntos",
        price: 129.9,
        imageAlt: "Rubi",
        variantId: "var-1",
        color: "Preto",
        colorHex: "#23101B",
        size: "M",
      },
    ];
    localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(initialFavs));

    let phase = 1;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/api/products")) {
        if (phase === 1) return jsonResponse([makeProduct({ price: 139.9 })]);
        return jsonResponse([]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.store.favorites]}>
        <StoreProvider>
          <StoreFavoritesScreen descriptor={descriptorFor(ROUTES.store.favorites)} />
        </StoreProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/139,90/)).toBeInTheDocument();
    });

    phase = 2;
    await act(async () => {
      emitMockRealtime("catalog.updated", {
        action: "updated",
        entity: "product",
        productId: "prod-1",
        active: false,
      });
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Indisponível no catálogo" })).toBeInTheDocument();
    });
  });

  it("StoreBagScreen sincroniza preços, mantém itens ocultos/esgotados com alerta, permite ajustar estoque reduzido e bloqueia envio", async () => {
    const initialBag: CartItem[] = [
      {
        id: "prod-1-var-1",
        productId: "prod-1",
        variantId: "var-1",
        name: "Conjunto Antigo",
        category: "Conjuntos",
        color: "Preto",
        colorHex: "#23101B",
        size: "M",
        unitPrice: 100,
        quantity: 3,
        imageAlt: "Rubi",
      },
      {
        id: "prod-hidden-var-x",
        productId: "prod-hidden",
        variantId: "var-x",
        name: "Peça Ocultada",
        category: "Conjuntos",
        color: "Branco",
        colorHex: "#FFFFFF",
        size: "P",
        unitPrice: 80,
        quantity: 1,
        imageAlt: "Peça Ocultada",
      },
    ];
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(initialBag));

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      if (String(input).startsWith("/api/products")) {
        return jsonResponse([
          makeProduct({
            name: "Conjunto Atualizado",
            price: 120,
            variants: [{ id: "var-1", size: "M", color: "Preto", stock: 2 }],
          }),
        ]);
      }
      return jsonResponse({}, 404);
    });

    render(
      <MemoryRouter initialEntries={[ROUTES.store.bag]}>
        <StoreProvider>
          <StoreBagScreen descriptor={descriptorFor(ROUTES.store.bag)} />
        </StoreProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Conjunto Atualizado")).toBeInTheDocument();
    });
    expect(screen.getByText("Peça Ocultada")).toBeInTheDocument();
    expect(screen.getByText("Produto indisponível")).toBeInTheDocument();
    expect(screen.getByText("Apenas 2 un. em estoque")).toBeInTheDocument();
    expect(screen.getByText("Preço atualizado")).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i });
    expect(submitBtn).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Ajustar para 2 un\./i }));
    fireEvent.click(screen.getByRole("button", { name: "Remover Peça Ocultada da sacola" }));

    await waitFor(() => {
      expect(screen.queryByText("Peça Ocultada")).not.toBeInTheDocument();
      expect(submitBtn).not.toBeDisabled();
    });
  });

  it("StoreLayout exibe RealtimeToast discreto para nova peça e reposição de estoque", async () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreProvider>
          <StoreLayout>
            <div>Conteúdo da loja</div>
          </StoreLayout>
        </StoreProvider>
      </MemoryRouter>
    );

    await act(async () => {
      emitMockRealtime("catalog.updated", {
        action: "created",
        entity: "product",
        productId: "prod-99",
        productName: "Body Renda Paris",
        active: true,
      });
    });

    expect(screen.getByTestId("realtime-toast")).toBeInTheDocument();
    expect(screen.getByText(/Novidade no catálogo/i)).toBeInTheDocument();
    expect(screen.getByText(/Body Renda Paris/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fechar notificação" }));
    expect(screen.queryByTestId("realtime-toast")).not.toBeInTheDocument();

    await act(async () => {
      emitMockRealtime("stock.updated", {
        action: "updated",
        productId: "prod-1",
        variantId: "var-1",
        previousStock: 0,
        stock: 4,
      });
    });

    expect(screen.getByTestId("realtime-toast")).toBeInTheDocument();
    expect(screen.getByText(/Reposição de estoque/i)).toBeInTheDocument();
  });
});
