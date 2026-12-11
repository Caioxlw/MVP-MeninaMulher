import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrdersApiError } from "../../services/ordersApi";
import {
  buildWhatsAppCheckoutUrl,
  buildWhatsAppOrderMessage,
  buildWhatsAppOrderMessageLines,
  consumeNextLocalOrderNumber,
  DEFAULT_PAYMENT_METHOD,
  DEFAULT_STORE_WHATSAPP_NUMBER,
  formatOrderCurrencyBRL,
  formatOrderNumberTag,
  INITIAL_ORDER_NUMBER,
  ORDER_NUMBER_PENDING_LABEL,
  ORDER_NUMBER_STORAGE_KEY,
  PAYMENT_METHOD_OPTIONS,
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
    expect(formatOrderNumberTag(undefined)).toBe(`#${INITIAL_ORDER_NUMBER}`);
  });

  it("gera mensagem padronizada com número do pedido, lista de itens compacta, pagamento e valor total", () => {
    const lines = buildWhatsAppOrderMessageLines({
      orderNumber: 1042,
      items: MOCK_ITEMS,
      paymentMethod: "Pix",
    });

    expect(lines[0]).toBe("*Menina Mulher Lingerie*");
    expect(lines[1]).toBe("Olá! Gostaria de fazer o pedido:");
    expect(lines).toContain("*Pedido:* #1042");
    expect(lines).toContain("*Peças escolhidas:*");
    const item1 = lines.find((line) => line.includes("Conjunto Renda Aurora")) ?? "";
    const item2 = lines.find((line) => line.includes("Sutiã Push-Up Pérola")) ?? "";
    expect(item1).toContain("• 2x Conjunto Renda Aurora (Vermelho Rubi, Tam M) — *R$");
    expect(item1).toContain("179,80*");
    expect(item2).toContain("• 1x Sutiã Push-Up Pérola (Branco, Tam G) — *R$");
    expect(item2).toContain("59,90*");
    expect(lines).toContain("*Resumo:*");
    expect(lines).toContain("• Quantidade total: 3 peças");
    expect(lines).toContain("• Forma de envio: A definir no WhatsApp");
    expect(lines).toContain("• Pagamento: Pix");
    expect(lines[lines.length - 1]).toContain("*Total do pedido:* *R$");
    expect(lines[lines.length - 1]).toContain("239,70*");

    // Verifica singular e forma de pagamento padrão quando não informada
    const singleItemMessage = buildWhatsAppOrderMessage({
      orderNumber: 1001,
      items: [MOCK_ITEMS[1]],
    });
    expect(singleItemMessage).toContain("*Pedido:* #1001");
    expect(singleItemMessage).toContain("• Quantidade total: 1 peça");
    expect(singleItemMessage).toContain(`• Pagamento: ${DEFAULT_PAYMENT_METHOD}`);
    expect(PAYMENT_METHOD_OPTIONS).toEqual([
      "Combinar no WhatsApp",
      "Pix",
      "Cartão de Crédito/Débito",
      "Dinheiro",
    ]);
    expect(singleItemMessage).not.toContain("Cliente:");
    expect(singleItemMessage).not.toContain("Obs:");
  });

  it("sem número (prévia antes do envio), não inventa um número de pedido (Task #349)", () => {
    const lines = buildWhatsAppOrderMessageLines({ items: MOCK_ITEMS });
    expect(lines).toContain(`*Pedido:* ${ORDER_NUMBER_PENDING_LABEL}`);
    expect(lines.join("\n")).not.toMatch(/#\d+/);

    expect(buildWhatsAppOrderMessageLines({ orderNumber: "  ", items: MOCK_ITEMS })).toContain(
      `*Pedido:* ${ORDER_NUMBER_PENDING_LABEL}`
    );
  });

  it("com nome, a saudação apresenta a cliente; Obs só aparece quando preenchida (Task #321)", () => {
    const withFields = buildWhatsAppOrderMessage({
      orderNumber: 1010,
      items: [MOCK_ITEMS[1]],
      customerName: "  Camila Ferreira  ",
      notes: "  Entregar à tarde  ",
    });

    expect(withFields.split("\n")[0]).toBe("*Menina Mulher Lingerie*");
    expect(withFields.split("\n")[1]).toBe(
      "Olá! Aqui é *Camila Ferreira* e gostaria de fazer o pedido:"
    );
    expect(withFields).not.toContain("Cliente:");
    expect(withFields).toContain("• Obs: Entregar à tarde");

    const blankFields = buildWhatsAppOrderMessage({
      orderNumber: 1010,
      items: [MOCK_ITEMS[1]],
      customerName: "   ",
      notes: "",
    });

    expect(blankFields.split("\n")[0]).toBe("*Menina Mulher Lingerie*");
    expect(blankFields.split("\n")[1]).toBe("Olá! Gostaria de fazer o pedido:");
    expect(blankFields).not.toContain("Obs:");
  });

  it("gerencia contador local de prévia sem interferir no checkout da API", () => {
    expect(peekNextLocalOrderNumber()).toBe(1001);
    expect(consumeNextLocalOrderNumber()).toBe(1001);
    expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBe("1001");
    expect(peekNextLocalOrderNumber()).toBe(1002);
  });

  describe("resolveOrderNumberForCheckout (PBI #263 — POST /api/orders)", () => {
    it("registra pedido com customerName normalizado e retorna orderNumber da API sem gravar fallback local", async () => {
      const fetchSuccess = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "ord-1", orderNumber: 1088, status: "PENDING" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );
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
      expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBeNull();
    });

    it("omite customerName quando vazio ou composto apenas por espaços", async () => {
      const fetchSuccess = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "ord-2", orderNumber: 1089, status: "PENDING" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );
      vi.stubGlobal("fetch", fetchSuccess);

      const apiResult = await resolveOrderNumberForCheckout(MOCK_ITEMS, "   ");
      expect(apiResult).toEqual({ orderNumber: 1089, source: "api" });
      expect(fetchSuccess).toHaveBeenCalledWith("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: [
            { variantId: "var-1", quantity: 2 },
            { variantId: "var-2", quantity: 1 },
          ],
        }),
      });
    });

    it("propaga OrdersApiError em erro HTTP 422 (estoque insuficiente) sem fallback local", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(
            JSON.stringify({ error: "Estoque insuficiente para a variação selecionada." }),
            {
              status: 422,
              headers: { "Content-Type": "application/json" },
            }
          )
        )
      );

      await expect(resolveOrderNumberForCheckout(MOCK_ITEMS)).rejects.toMatchObject({
        name: "OrdersApiError",
        code: "VALIDATION",
        status: 422,
        message: "Estoque insuficiente para a variação selecionada.",
      });
      expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBeNull();
    });

    it("propaga OrdersApiError em erro HTTP 500 sem fallback local", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ error: "Erro interno" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          })
        )
      );

      await expect(resolveOrderNumberForCheckout(MOCK_ITEMS)).rejects.toMatchObject({
        name: "OrdersApiError",
        code: "OFFLINE",
        status: 500,
      });
      expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBeNull();
    });

    it("propaga OrdersApiError em falha de rede/offline sem fallback local", async () => {
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")));

      let capturedError: unknown;
      try {
        await resolveOrderNumberForCheckout(MOCK_ITEMS);
      } catch (err) {
        capturedError = err;
      }

      expect(capturedError).toBeInstanceOf(OrdersApiError);
      expect(capturedError).toMatchObject({
        code: "OFFLINE",
        status: null,
      });
      expect(localStorage.getItem(ORDER_NUMBER_STORAGE_KEY)).toBeNull();
    });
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
      paymentMethod: "Cartão de Crédito/Débito",
    });

    expect(url).toMatch(/^https:\/\/wa\.me\/5581993720496\?text=/);
    const decodedText = decodeURIComponent(url.split("?text=")[1]);
    expect(decodedText).toContain("*Pedido:* #1042");
    expect(decodedText).toContain("• 2x Conjunto Renda Aurora (Vermelho Rubi, Tam M)");
    expect(decodedText).toContain("• Quantidade total: 3 peças");
    expect(decodedText).toContain("Olá! Aqui é *Camila* e gostaria de fazer o pedido:");
    expect(decodedText).toContain("• Pagamento: Cartão de Crédito/Débito");
    expect(decodedText).toContain("• Obs: Sem etiqueta");
    expect(decodedText).toContain("239,70");
  });
});
