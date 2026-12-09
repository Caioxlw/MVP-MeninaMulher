import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrdersApiError } from "../../services/ordersApi";
import {
  buildWhatsAppCheckoutUrl,
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderMessageLines,
  consumeNextLocalOrderNumber,
  DEFAULT_STORE_WHATSAPP_NUMBER,
  formatOrderCurrencyBRL,
  formatOrderNumberTag,
  ORDER_NUMBER_STORAGE_KEY,
  peekNextLocalOrderNumber,
  resolveOrderNumberForCheckout,
  resolveStoreWhatsAppNumber,
  sanitizeWhatsAppPhone,
} from "../../services/whatsappOrderMessage";
import type { CartItem } from "../../types/cart";

const MOCK_ITEMS: CartItem[] = [
  {
    id: "prod-1-var-1",
    productId: "prod-1",
    variantId: "var-1",
    name: "Conjunto Renda Aurora",
    category: "Conjuntos",
    color: "Vermelho Rubi",
    colorHex: "#9E1B46",
    size: "M",
    unitPrice: 89.9,
    quantity: 2,
    imageAlt: "Conjunto Renda Aurora",
  },
  {
    id: "prod-2-var-2",
    productId: "prod-2",
    variantId: "var-2",
    name: "Sutiã Push-Up Pérola",
    category: "Sutiãs",
    color: "Branco",
    colorHex: "#FFFFFF",
    size: "G",
    unitPrice: 59.9,
    quantity: 1,
    imageAlt: "Sutiã Push-Up Pérola",
  },
];

describe("Gerador de Mensagem Padronizada e URL do WhatsApp (PBI #24 & PBI #25 — RF08, RF09, RNF03, US06, US08)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("formata valores monetários em BRL e normaliza tags de número de pedido", () => {
    expect(formatOrderCurrencyBRL(89.9)).toMatch(/89,90/);
    expect(formatOrderCurrencyBRL(-10)).toMatch(/0,00/);
    expect(formatOrderNumberTag(1042)).toBe("#1042");
    expect(formatOrderNumberTag("#1055")).toBe("#1055");
    expect(formatOrderNumberTag("  2001  ")).toBe("#2001");
    expect(formatOrderNumberTag(undefined)).toBe("");
    expect(formatOrderNumberTag(null)).toBe("");
    expect(formatOrderNumberTag("   ")).toBe("");
    expect(formatOrderNumberTag("###")).toBe("");
  });

  it("omite a linha Pedido quando orderNumber ainda não foi gerado", () => {
    const preview = buildWhatsAppOrderMessage({ items: [MOCK_ITEMS[1]] });
    expect(preview).not.toContain("Pedido:");
    expect(preview).toContain("Olá, Menina Mulher Lingerie! Gostaria de fazer o pedido:");
  });

  it("gera mensagem padronizada com número do pedido, lista de itens, quantidade total (plural e singular) e valor total", () => {
    const lines = buildWhatsAppOrderMessageLines({
      orderNumber: 1042,
      items: MOCK_ITEMS,
    });

    expect(lines[0]).toBe("Olá, Menina Mulher Lingerie! Gostaria de fazer o pedido:");
    expect(lines[1]).toBe("Pedido: #1042");
    expect(lines[2]).toContain("- 2x Conjunto Renda Aurora (Vermelho Rubi, Tam M) - R$");
    expect(lines[2]).toContain("179,80");
    expect(lines[3]).toContain("- 1x Sutiã Push-Up Pérola (Branco, Tam G) - R$");
    expect(lines[3]).toContain("59,90");
    expect(lines).toContain("Quantidade total: 3 peças");
    expect(lines).toContain("Forma de envio: A definir no WhatsApp");
    expect(lines[lines.length - 1]).toContain("Total: R$");
    expect(lines[lines.length - 1]).toContain("239,70");

    // Verifica singular quando há apenas 1 peça
    const singleItemMessage = buildWhatsAppOrderMessage({
      orderNumber: 1001,
      items: [MOCK_ITEMS[1]],
    });
    expect(singleItemMessage).toContain("Pedido: #1001");
    expect(singleItemMessage).toContain("Quantidade total: 1 peça");
    expect(singleItemMessage).not.toContain("Cliente:");
    expect(singleItemMessage).not.toContain("Obs:");
  });

  it("inclui Cliente e Obs apenas quando preenchidos e omite quando vazios ou apenas espaços", () => {
    const withFields = buildWhatsAppOrderMessage({
      orderNumber: 1010,
      items: [MOCK_ITEMS[1]],
      customerName: "  Camila Ferreira  ",
      notes: "  Entregar à tarde  ",
    });

    expect(withFields).toContain("Cliente: Camila Ferreira");
    expect(withFields).toContain("Obs: Entregar à tarde");

    const blankFields = buildWhatsAppOrderMessage({
      orderNumber: 1010,
      items: [MOCK_ITEMS[1]],
      customerName: "   ",
      notes: "",
    });

    expect(blankFields).not.toContain("Cliente:");
    expect(blankFields).not.toContain("Obs:");
  });

  it("integra resolveOrderNumberForCheckout com POST /api/orders e propaga erros sem fallback local", async () => {
    expect(peekNextLocalOrderNumber()).toBe(1001);
    expect(consumeNextLocalOrderNumber()).toBe(1001);
    expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBe("1001");
    expect(peekNextLocalOrderNumber()).toBe(1002);

    // 1. Sucesso: envia items + customerName trimado e retorna orderNumber oficial da API
    const fetchSuccess = vi.fn().mockResolvedValueOnce({
      ok: true,
      status: 201,
      json: async () => ({ id: "ord-1", orderNumber: 1088, status: "PENDING" }),
    });
    vi.stubGlobal("fetch", fetchSuccess);

    const apiResult = await resolveOrderNumberForCheckout(MOCK_ITEMS, "  Camila  ");
    expect(apiResult).toEqual({ orderNumber: 1088, source: "api" });
    expect(fetchSuccess).toHaveBeenCalledWith("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          { variantId: "var-1", quantity: 2 },
          { variantId: "var-2", quantity: 1 },
        ],
        customerName: "Camila",
      }),
    });
    expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBe("1001");

    // 2. Erro de validação/estoque (422): propaga OrdersApiError com a mensagem do servidor
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 422,
        json: async () => ({ error: "Estoque insuficiente para a variação selecionada." }),
      })
    );
    await expect(resolveOrderNumberForCheckout(MOCK_ITEMS)).rejects.toThrow(
      "Estoque insuficiente para a variação selecionada."
    );

    // 3. Falha HTTP 500 ou rede offline: propaga OrdersApiError sem fallback numérico local
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("Offline")));
    await expect(resolveOrderNumberForCheckout(MOCK_ITEMS)).rejects.toBeInstanceOf(OrdersApiError);
    expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBe("1001");
  });

  it("sanitiza telefones de WhatsApp (com ou sem DDI 55) e gera a URL wa.me com a mensagem codificada (PBI #25 — RF09)", () => {
    expect(sanitizeWhatsAppPhone("(81) 99372-0496")).toBe("5581993720496");
    expect(sanitizeWhatsAppPhone("+55 81 99372-0496")).toBe("5581993720496");
    expect(sanitizeWhatsAppPhone("123")).toBe("");
    expect(sanitizeWhatsAppPhone(null)).toBe("");

    expect(resolveStoreWhatsAppNumber()).toBe(DEFAULT_STORE_WHATSAPP_NUMBER);
    expect(resolveStoreWhatsAppNumber("(81) 99372-0496")).toBe("5581993720496");

    const url = buildWhatsAppCheckoutUrl({
      phone: "(81) 99372-0496",
      orderNumber: 1042,
      items: MOCK_ITEMS,
      customerName: "Camila",
      notes: "Sem etiqueta",
    });

    expect(url).toMatch(/^https:\/\/wa\.me\/5581993720496\?text=/);
    const decodedText = decodeURIComponent(url.split("?text=")[1]);
    expect(decodedText).toContain("Pedido: #1042");
    expect(decodedText).toContain("- 2x Conjunto Renda Aurora (Vermelho Rubi, Tam M)");
    expect(decodedText).toContain("Quantidade total: 3 peças");
    expect(decodedText).toContain("Cliente: Camila");
    expect(decodedText).toContain("Obs: Sem etiqueta");
    expect(decodedText).toContain("239,70");
  });
});
