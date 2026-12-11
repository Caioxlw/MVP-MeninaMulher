import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminOrderFormScreen } from "../pages/admin/AdminOrderFormScreen";
import { ADMIN_ROUTE_DESCRIPTORS, ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";

const PRODUCTS = [
  {
    id: "prod-noir",
    name: "Sutiã Renda Noir",
    description: null,
    price: "100.00",
    active: true,
    featured: false,
    categoryId: null,
    category: null,
    images: [],
    variants: [
      { id: "var-noir-m", size: "M", color: "Preto", stock: 3 },
      { id: "var-noir-g", size: "G", color: "Preto", stock: 0 },
    ],
  },
  {
    id: "prod-cetim",
    name: "Baby Doll Cetim",
    description: null,
    price: "50.00",
    active: false,
    featured: false,
    categoryId: null,
    category: null,
    images: [],
    variants: [{ id: "var-cetim-p", size: "P", color: "Vinho", stock: 2 }],
  },
];

const CONFIRMED_ORDER = {
  id: "ord-7",
  orderNumber: 7,
  status: "CONFIRMED",
  origin: "WHATSAPP",
  customerName: "Ana",
  customerPhone: "81999998888",
  notes: "Retira amanhã",
  discountType: "FIXED",
  discountValue: "5",
  discountAmount: "5",
  totalAmount: "175",
  createdAt: "2026-12-09T10:00:00.000Z",
  updatedAt: "2026-12-09T10:00:00.000Z",
  // Vendido a 90,00 (o preço atual é 100,00)
  items: [
    {
      id: "it-1",
      variantId: "var-noir-m",
      quantity: 2,
      unitPrice: "90",
      size: "M",
      color: "Preto",
      productName: "Sutiã Renda Noir",
    },
  ],
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function OrdersStub() {
  const state = useLocation().state as { flashMessage?: string } | null;
  return <p>Lista de pedidos: {state?.flashMessage}</p>;
}

function renderForm(path: string) {
  const descriptorFor = (route: string) => ADMIN_ROUTE_DESCRIPTORS.find((d) => d.path === route)!;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path={ROUTES.admin.newOrder}
          element={<AdminOrderFormScreen descriptor={descriptorFor(ROUTES.admin.newOrder)} />}
        />
        <Route
          path={ROUTES.admin.editOrder}
          element={<AdminOrderFormScreen descriptor={descriptorFor(ROUTES.admin.editOrder)} />}
        />
        <Route path={ROUTES.admin.orders} element={<OrdersStub />} />
      </Routes>
    </MemoryRouter>
  );
}

function stubFetch(order: unknown, saveResponse: unknown = CONFIRMED_ORDER) {
  const fetchMock = vi.fn((input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url === "/api/admin/products") return Promise.resolve(json(PRODUCTS));
    if (init?.method === "POST" || init?.method === "PUT") {
      return Promise.resolve(json(saveResponse, init.method === "POST" ? 201 : 200));
    }
    if (url.startsWith("/api/admin/orders/")) return Promise.resolve(json(order));
    return Promise.resolve(json({ error: "rota inesperada" }, 404));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function savedBody(fetchMock: ReturnType<typeof stubFetch>) {
  const call = fetchMock.mock.calls.find(([, init]) => init?.method && init.method !== "GET");
  return call
    ? { method: call[1]?.method, url: call[0], body: JSON.parse(String(call[1]?.body)) }
    : null;
}

describe("AdminOrderFormScreen (PBI #362 / Task #366)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("registra venda confirmada da loja física com desconto e volta para a lista com aviso", async () => {
    const fetchMock = stubFetch(null, { ...CONFIRMED_ORDER, orderNumber: 12, status: "CONFIRMED" });
    renderForm(ROUTES.admin.newOrder);

    const productSelect = await screen.findByLabelText("Peça da linha 1");
    expect(screen.getByRole("option", { name: "Baby Doll Cetim (Oculto)" })).toBeTruthy();

    fireEvent.change(productSelect, { target: { value: "prod-noir" } });
    // Variação sem saldo aparece, mas não pode ser escolhida
    expect(
      (screen.getByRole("option", { name: "G · Preto — 0 em estoque" }) as HTMLOptionElement)
        .disabled
    ).toBe(true);
    fireEvent.change(screen.getByLabelText("Tamanho e cor da linha 1"), {
      target: { value: "var-noir-m" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Aumentar quantidade/ }));

    fireEvent.change(screen.getByLabelText("Desconto"), { target: { value: "PERCENT" } });
    fireEvent.change(screen.getByLabelText("Desconto (%)"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Nome da cliente"), { target: { value: " Bia " } });

    const summary = screen.getByLabelText("Resumo do pedido");
    expect(summary.textContent).toMatch(/Subtotal\s*R\$\s200,00/);
    expect(summary.textContent).toMatch(/Total\s*R\$\s180,00/);

    fireEvent.click(screen.getByRole("button", { name: "Registrar pedido" }));

    expect(
      await screen.findByText("Lista de pedidos: Pedido #0012 registrado e estoque atualizado.")
    ).toBeTruthy();
    expect(savedBody(fetchMock)).toEqual({
      method: "POST",
      url: "/api/admin/orders",
      body: {
        items: [{ variantId: "var-noir-m", quantity: 2 }],
        customerName: "Bia",
        notes: null,
        origin: "IN_STORE",
        discountType: "PERCENT",
        discountValue: 10,
        status: "CONFIRMED",
      },
    });
  });

  it("não envia quando o desconto em R$ passa do subtotal", async () => {
    const fetchMock = stubFetch(null);
    renderForm(ROUTES.admin.newOrder);

    fireEvent.change(await screen.findByLabelText("Peça da linha 1"), {
      target: { value: "prod-cetim" },
    });
    fireEvent.change(screen.getByLabelText("Tamanho e cor da linha 1"), {
      target: { value: "var-cetim-p" },
    });
    fireEvent.change(screen.getByLabelText("Desconto"), { target: { value: "FIXED" } });
    fireEvent.change(screen.getByLabelText("Valor do desconto (R$)"), {
      target: { value: "60" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Registrar pedido" }));

    expect(await screen.findByText("O desconto em R$ não pode passar do subtotal.")).toBeTruthy();
    expect(savedBody(fetchMock)).toBeNull();
  });

  it("edita pedido confirmado: preenche os campos, mantém o preço da venda e conta as peças reservadas no saldo", async () => {
    const fetchMock = stubFetch(CONFIRMED_ORDER);
    renderForm("/painel/pedidos/ord-7/editar");

    expect(await screen.findByText("Pedido confirmado")).toBeTruthy();
    expect((screen.getByLabelText("Peça da linha 1") as HTMLInputElement).value).toBe("prod-noir");
    // 3 no estoque + 2 já reservadas por este pedido
    expect(screen.getByRole("option", { name: "M · Preto — 5 em estoque" })).toBeTruthy();
    expect((screen.getByLabelText("Nome da cliente") as HTMLInputElement).value).toBe("Ana");
    expect((screen.getByLabelText(/Observação/) as HTMLInputElement).value).toBe("Retira amanhã");
    expect((screen.getByRole("radio", { name: "WhatsApp" }) as HTMLInputElement).checked).toBe(
      true
    );
    expect(screen.queryByRole("radio", { name: "Pendente" })).toBeNull();
    expect(screen.getByLabelText("Resumo do pedido").textContent).toMatch(/Total\s*R\$\s175,00/);

    fireEvent.click(screen.getByRole("button", { name: "Salvar alterações" }));

    expect(await screen.findByText("Lista de pedidos: Pedido #0007 atualizado.")).toBeTruthy();
    expect(savedBody(fetchMock)).toEqual({
      method: "PUT",
      url: "/api/admin/orders/ord-7",
      body: {
        items: [{ variantId: "var-noir-m", quantity: 2 }],
        customerName: "Ana",
        notes: "Retira amanhã",
        origin: "WHATSAPP",
        discountType: "FIXED",
        discountValue: 5,
      },
    });
  });

  it("pedido cancelado fica só para consulta", async () => {
    stubFetch({ ...CONFIRMED_ORDER, status: "CANCELLED" });
    renderForm("/painel/pedidos/ord-7/editar");

    expect(await screen.findByText("Pedido cancelado")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
    expect(screen.queryByRole("button", { name: "Salvar alterações" })).toBeNull();
  });
});
