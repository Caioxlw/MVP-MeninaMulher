import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import { stubAdminOrdersFetch } from "./helpers/stubAdminOrdersFetch";

const PENDING_ORDER = {
  id: "ord-5",
  orderNumber: 5,
  status: "PENDING" as const,
  customerName: "Bruna Lima",
  customerPhone: "81988887777",
  totalAmount: "59.9",
  createdAt: "2026-12-09T10:00:00.000Z",
  updatedAt: "2026-12-09T10:00:00.000Z",
  items: [
    {
      id: "item-1",
      variantId: "var-nude-g",
      quantity: 1,
      unitPrice: "59.9",
      size: "G",
      color: "Nude",
      productName: "Sutiã Push-Up Pérola",
    },
  ],
};

/** Catálogo público: a variação do pedido esgotou; há um sutiã e um conjunto com estoque. */
const CATALOG = [
  {
    id: "perola",
    name: "Sutiã Push-Up Pérola",
    description: "",
    price: "59.90",
    active: true,
    featured: false,
    category: { id: "c1", name: "Sutiãs", slug: "sutias" },
    images: [],
    variants: [{ id: "var-nude-g", size: "G", color: "Nude", stock: 0 }],
  },
  {
    id: "aurora",
    name: "Conjunto Renda Aurora",
    description: "",
    price: "89.90",
    active: true,
    featured: false,
    category: { id: "c2", name: "Conjuntos", slug: "conjuntos" },
    images: [],
    variants: [{ id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 8 }],
  },
  {
    id: "classico",
    name: "Sutiã Clássico",
    description: "",
    price: "49.90",
    active: true,
    featured: false,
    category: { id: "c1", name: "Sutiãs", slug: "sutias" },
    images: [],
    variants: [{ id: "var-classico-m", size: "M", color: "Preto", stock: 3 }],
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockApi(order: typeof PENDING_ORDER) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.startsWith("/api/admin/orders") && init?.method === "PATCH") {
      return Promise.resolve(
        jsonResponse(
          {
            error: "Estoque insuficiente para Sutiã Push-Up Pérola (G / Nude).",
            code: "INSUFFICIENT_STOCK",
          },
          409
        )
      );
    }
    if (url.startsWith("/api/admin/orders")) {
      return Promise.resolve(
        jsonResponse({ data: [order], meta: { page: 1, limit: 20, total: 1, totalPages: 1 } })
      );
    }
    if (url.startsWith("/api/products")) {
      return Promise.resolve(jsonResponse(CATALOG));
    }
    return Promise.reject(new Error(`fetch inesperado: ${url}`));
  });
  stubAdminOrdersFetch(fetchMock);
  return fetchMock;
}

async function failConfirmation() {
  render(
    <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
      <AppRoutes />
    </MemoryRouter>
  );
  const card = within(await screen.findByTestId("order-card-ord-5"));
  fireEvent.click(card.getByRole("button", { name: "Confirmar pedido #0005" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "Sim, Confirmar Pedido" })
  );
  return within(await screen.findByTestId("order-action-feedback"));
}

describe("AdminOrdersScreen — avisar a cliente quando a peça esgota (Task #34)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("no estoque insuficiente oferece Avisar cliente com mensagem, sugestões e link do WhatsApp", async () => {
    mockApi(PENDING_ORDER);
    const feedback = await failConfirmation();

    expect(feedback.getByText("Estoque insuficiente para o pedido #0005")).toBeDefined();
    expect(feedback.getByRole("button", { name: "Ajustar Estoque" })).toBeDefined();
    fireEvent.click(feedback.getByRole("button", { name: "Avisar cliente" }));

    const dialog = within(
      screen.getByRole("dialog", { name: "Avisar a cliente que a peça esgotou" })
    );
    const message = (await dialog.findByTestId("sold-out-message")).textContent ?? "";
    expect(dialog.getByText("Sutiã Push-Up Pérola (Nude, Tam G)")).toBeDefined();
    expect(message).toContain("Olá, Bruna! Aqui é da Menina Mulher Lingerie.");
    expect(message).toContain("a peça Sutiã Push-Up Pérola (Nude, Tam G) do seu pedido #5 esgotou");
    // Mesma categoria primeiro, depois o resto; nunca a peça esgotada
    const origin = window.location.origin;
    expect(message.indexOf(`${origin}/produto/classico`)).toBeGreaterThan(-1);
    expect(message.indexOf(`${origin}/produto/aurora`)).toBeGreaterThan(
      message.indexOf(`${origin}/produto/classico`)
    );
    expect(message).not.toContain("/produto/perola");

    const link = dialog.getByRole("link", { name: /Enviar pelo WhatsApp/ });
    const href = link.getAttribute("href") ?? "";
    expect(href).toMatch(/^https:\/\/wa\.me\/5581988887777\?text=/);
    expect(decodeURIComponent(href.split("?text=")[1])).toBe(message);
    expect(link.getAttribute("target")).toBe("_blank");

    fireEvent.click(dialog.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("sem telefone, não mostra o link e orienta copiar a mensagem para a conversa", async () => {
    mockApi({ ...PENDING_ORDER, customerName: null, customerPhone: null } as never);
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });

    const feedback = await failConfirmation();
    fireEvent.click(feedback.getByRole("button", { name: "Avisar cliente" }));

    const dialog = within(screen.getByRole("dialog"));
    const message = (await dialog.findByTestId("sold-out-message")).textContent ?? "";
    expect(message).toContain("Olá! Aqui é da Menina Mulher Lingerie.");
    expect(dialog.queryByRole("link", { name: /Enviar pelo WhatsApp/ })).toBeNull();
    expect(dialog.getByText(/O pedido não tem telefone/)).toBeDefined();

    fireEvent.click(dialog.getByRole("button", { name: "Copiar mensagem" }));
    expect(await dialog.findByRole("button", { name: "Mensagem copiada!" })).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(message);
  });
});
