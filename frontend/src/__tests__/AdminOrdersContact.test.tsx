import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import { stubAdminOrdersFetch } from "./helpers/stubAdminOrdersFetch";

const ORDER_PENDING = {
  id: "ord-1",
  orderNumber: 1,
  status: "PENDING" as const,
  customerName: null,
  customerPhone: null,
  totalAmount: "119.9",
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
  ],
};

const ORDER_WITH_CONTACT = {
  ...ORDER_PENDING,
  id: "ord-42",
  orderNumber: 42,
  status: "CONFIRMED" as const,
  customerName: "Amanda Ferreira",
  customerPhone: "81999998888",
  createdAt: "2026-11-20T14:30:00.000Z",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function paginatedBody(orders: unknown[]) {
  return { data: orders, meta: { page: 1, limit: 20, total: orders.length, totalPages: 1 } };
}

function renderAdminOrders() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

function getContactDialog() {
  return within(screen.getByRole("dialog", { name: "Contato da cliente" }));
}

describe("AdminOrdersScreen — contato da cliente no pedido (Task #321 / RNF06)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    cleanup();
    clearAdminSession();
    vi.unstubAllGlobals();
  });

  it("mostra nome e telefone; Enviar mensagem abre o WhatsApp da cliente com saudação pronta", async () => {
    stubAdminOrdersFetch(
      vi
        .fn()
        .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_WITH_CONTACT, ORDER_PENDING])))
    );
    renderAdminOrders();

    const contact = within(await screen.findByTestId("order-contact-ord-42"));
    expect(contact.getByText("Amanda Ferreira")).toBeDefined();
    expect(contact.getByText("(81) 99999-8888")).toBeDefined();

    const link = contact.getByRole("link", {
      name: "Enviar mensagem no WhatsApp para a cliente do pedido #0042",
    });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    const href = link.getAttribute("href") ?? "";
    expect(href).toMatch(/^https:\/\/wa\.me\/5581999998888\?text=/);
    expect(decodeURIComponent(href.split("?text=")[1])).toBe(
      "Olá, Amanda! Aqui é da Menina Mulher Lingerie, sobre o seu pedido #42."
    );
    expect(contact.getByRole("button", { name: "Editar contato do pedido #0042" })).toBeDefined();

    // Pedido sem contato: avisa e oferece só o preenchimento
    const empty = within(screen.getByTestId("order-contact-ord-1"));
    expect(empty.getByText("Nome não informado")).toBeDefined();
    expect(empty.getByText("Telefone não informado")).toBeDefined();
    expect(empty.queryByRole("link")).toBeNull();
    const addButton = empty.getByRole("button", { name: "Adicionar contato do pedido #0001" });
    expect(addButton.className).toContain("min-h-[44px]");
  });

  it("preenche nome e telefone pelo modal, salva com PATCH e atualiza o card", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_PENDING])))
      .mockResolvedValueOnce(
        jsonResponse({ ...ORDER_PENDING, customerName: "Camila", customerPhone: "81988887777" })
      );
    stubAdminOrdersFetch(fetchMock);
    renderAdminOrders();

    const card = within(await screen.findByTestId("order-card-ord-1"));
    fireEvent.click(card.getByRole("button", { name: "Adicionar contato do pedido #0001" }));

    const dialog = getContactDialog();
    expect(dialog.getByText("CONTATO • PEDIDO #0001")).toBeDefined();
    fireEvent.change(dialog.getByLabelText("Nome ou apelido"), { target: { value: "  Camila " } });
    fireEvent.change(dialog.getByLabelText("WhatsApp / telefone"), {
      target: { value: "(81) 98888-7777" },
    });
    fireEvent.click(dialog.getByRole("button", { name: "Salvar contato" }));

    const feedback = within(await screen.findByTestId("order-action-feedback"));
    expect(feedback.getByText("Contato do pedido #0001 atualizado")).toBeDefined();

    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("/api/admin/orders/ord-1/customer");
    expect(init.method).toBe("PATCH");
    expect((init.headers as Record<string, string>).Authorization).toMatch(/^Bearer .+/);
    expect(JSON.parse(String(init.body))).toEqual({
      customerName: "Camila",
      customerPhone: "81988887777",
    });

    expect(screen.queryByRole("dialog")).toBeNull();
    const contact = within(screen.getByTestId("order-contact-ord-1"));
    expect(contact.getByText("Camila")).toBeDefined();
    expect(contact.getByText("(81) 98888-7777")).toBeDefined();
    expect(contact.getByRole("link", { name: /Enviar mensagem/ })).toBeDefined();
  });

  it("Editar contato vem preenchido; telefone inválido não chama a API; campos vazios apagam", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_WITH_CONTACT])))
      .mockResolvedValueOnce(
        jsonResponse({ ...ORDER_WITH_CONTACT, customerName: null, customerPhone: null })
      );
    stubAdminOrdersFetch(fetchMock);
    renderAdminOrders();

    const card = within(await screen.findByTestId("order-card-ord-42"));
    fireEvent.click(card.getByRole("button", { name: "Editar contato do pedido #0042" }));

    const dialog = getContactDialog();
    const nameInput = dialog.getByLabelText("Nome ou apelido") as HTMLInputElement;
    const phoneInput = dialog.getByLabelText("WhatsApp / telefone") as HTMLInputElement;
    expect(nameInput.value).toBe("Amanda Ferreira");
    expect(phoneInput.value).toBe("(81) 99999-8888");

    fireEvent.change(phoneInput, { target: { value: "9999" } });
    fireEvent.click(dialog.getByRole("button", { name: "Salvar contato" }));
    expect(dialog.getByText(/Informe o número com DDD/)).toBeDefined();
    expect(phoneInput.getAttribute("aria-invalid")).toBe("true");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.change(nameInput, { target: { value: "" } });
    fireEvent.change(phoneInput, { target: { value: "" } });
    expect(phoneInput.getAttribute("aria-invalid")).toBe("false");
    fireEvent.click(dialog.getByRole("button", { name: "Salvar contato" }));

    await screen.findByTestId("order-action-feedback");
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ customerName: null, customerPhone: null });
    const contact = within(screen.getByTestId("order-contact-ord-42"));
    expect(contact.getByText("Nome não informado")).toBeDefined();
    expect(contact.queryByRole("link")).toBeNull();
  });

  it("erro de validação da API aparece dentro do modal; Voltar fecha sem salvar", async () => {
    const apiMessage = "O campo 'customerName' não pode exceder 120 caracteres.";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(paginatedBody([ORDER_PENDING])))
      .mockResolvedValueOnce(jsonResponse({ error: apiMessage }, 400));
    stubAdminOrdersFetch(fetchMock);
    renderAdminOrders();

    const card = within(await screen.findByTestId("order-card-ord-1"));
    fireEvent.click(card.getByRole("button", { name: "Adicionar contato do pedido #0001" }));

    const dialog = getContactDialog();
    fireEvent.change(dialog.getByLabelText("Nome ou apelido"), { target: { value: "Ana" } });
    fireEvent.click(dialog.getByRole("button", { name: "Salvar contato" }));

    expect(await dialog.findByText(apiMessage)).toBeDefined();
    expect(screen.queryByTestId("order-action-feedback")).toBeNull();

    fireEvent.click(dialog.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      within(screen.getByTestId("order-contact-ord-1")).getByText("Nome não informado")
    ).toBeDefined();
  });
});
