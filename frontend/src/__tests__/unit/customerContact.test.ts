import { describe, expect, it } from "vitest";
import {
  buildCustomerWhatsAppLink,
  buildCustomerWhatsAppUrl,
  buildSoldOutMessage,
  formatCustomerPhone,
  parseCustomerPhone,
} from "../../services/customerContact";

describe("Contato opcional da cliente — customerContact (Task #321 / RNF06)", () => {
  it("aceita vazio como null e guarda só os dígitos de 10 a 13", () => {
    expect(parseCustomerPhone("")).toEqual({ ok: true, digits: null });
    expect(parseCustomerPhone("   ")).toEqual({ ok: true, digits: null });
    expect(parseCustomerPhone("(81) 99999-8888")).toEqual({ ok: true, digits: "81999998888" });
    expect(parseCustomerPhone("81 3333.4444")).toEqual({ ok: true, digits: "8133334444" });
    expect(parseCustomerPhone("+55 81 99999-8888")).toEqual({ ok: true, digits: "5581999998888" });
  });

  it("recusa números curtos, longos ou com letras", () => {
    expect(parseCustomerPhone("99999-8888")).toEqual({ ok: false });
    expect(parseCustomerPhone("12345678901234")).toEqual({ ok: false });
    expect(parseCustomerPhone("81 9999A-8888")).toEqual({ ok: false });
  });

  it("formata os dígitos salvos no padrão brasileiro", () => {
    expect(formatCustomerPhone("81999998888")).toBe("(81) 99999-8888");
    expect(formatCustomerPhone("8133334444")).toBe("(81) 3333-4444");
    expect(formatCustomerPhone("5581999998888")).toBe("+55 (81) 99999-8888");
    expect(formatCustomerPhone("123456789012")).toBe("123456789012");
  });

  it("monta o link wa.me com 55 e saudação pelo primeiro nome", () => {
    const url = buildCustomerWhatsAppUrl("81999998888", 42, "  Amanda Ferreira ");
    expect(url).toMatch(/^https:\/\/wa\.me\/5581999998888\?text=/);
    expect(decodeURIComponent(String(url).split("?text=")[1])).toBe(
      "Olá, Amanda! Aqui é da Menina Mulher Lingerie, sobre o seu pedido #42."
    );

    const withoutName = buildCustomerWhatsAppUrl("5581999998888", 7, null);
    expect(withoutName).toMatch(/^https:\/\/wa\.me\/5581999998888\?text=/);
    expect(decodeURIComponent(String(withoutName).split("?text=")[1])).toBe(
      "Olá! Aqui é da Menina Mulher Lingerie, sobre o seu pedido #7."
    );

    expect(buildCustomerWhatsAppUrl("123", 1)).toBeNull();
  });

  it("buildCustomerWhatsAppLink codifica qualquer texto e recusa telefone inválido", () => {
    expect(buildCustomerWhatsAppLink("81999998888", "Oi & tchau")).toBe(
      "https://wa.me/5581999998888?text=Oi%20%26%20tchau"
    );
    expect(buildCustomerWhatsAppLink("12", "Oi")).toBeNull();
  });
});

describe("Aviso de peça esgotada — buildSoldOutMessage (Task #34)", () => {
  it("avisa a peça que esgotou e lista opções parecidas com link", () => {
    const text = buildSoldOutMessage({
      customerName: "Bruna Lima",
      orderNumber: 5,
      soldOutPieces: ["Sutiã Push-Up Pérola (Nude, Tam G)"],
      suggestions: [
        { name: "Conjunto Renda Aurora", price: 89.9, url: "https://loja.test/produto/aurora" },
      ],
      catalogUrl: "https://loja.test/catalogo",
    }).replace(/ /g, " ");

    expect(text.split("\n")).toEqual([
      "Olá, Bruna! Aqui é da Menina Mulher Lingerie.",
      "Infelizmente a peça Sutiã Push-Up Pérola (Nude, Tam G) do seu pedido #5 esgotou antes de eu conseguir confirmar.",
      "",
      "Separei opções parecidas que estão disponíveis:",
      "- Conjunto Renda Aurora (R$ 89,90): https://loja.test/produto/aurora",
      "",
      "Se alguma te agradar, é só responder por aqui que eu separo para você!",
    ]);
  });

  it("no plural junta as peças e, sem sugestões, manda o link do catálogo", () => {
    const text = buildSoldOutMessage({
      orderNumber: 7,
      soldOutPieces: ["Peça A (Preto, Tam P)", "Peça B (Rosa, Tam M)", "Peça C (Nude, Tam G)"],
      suggestions: [],
      catalogUrl: "https://loja.test/catalogo",
    });
    expect(text).toContain("Olá! Aqui é da Menina Mulher Lingerie.");
    expect(text).toContain(
      "as peças Peça A (Preto, Tam P), Peça B (Rosa, Tam M) e Peça C (Nude, Tam G) do seu pedido #7 esgotaram"
    );
    expect(text).toContain(
      "Você pode ver as peças disponíveis no catálogo: https://loja.test/catalogo"
    );
  });
});
