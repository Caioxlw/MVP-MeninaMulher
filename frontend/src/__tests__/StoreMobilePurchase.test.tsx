import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import type { ApiPublicProductDto } from "../services/catalogApi";
import { CART_STORAGE_KEY, FAVORITES_STORAGE_KEY } from "../services/storeStorage";

const AURORA: ApiPublicProductDto = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Conjunto Renda Aurora",
  description: "Conjunto em renda floral.",
  price: "89.90",
  active: true,
  featured: true,
  category: { id: "cat-1", name: "Conjunto lingerie com bojo", slug: "conjunto-lingerie-com-bojo" },
  images: [],
  variants: [
    { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 8 },
    { id: "var-aurora-m", size: "M", color: "Vermelho Rubi", stock: 2 },
  ],
};

function mockCatalogApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.endsWith("/variants")
        ? AURORA.variants
        : url.includes(`/api/products/${AURORA.id}`)
          ? AURORA
          : [AURORA];
      return { ok: true, status: 200, json: async () => body };
    })
  );
}

/** IntersectionObserver controlável: o teste decide se o botão principal está visível. */
let reportIntersection: (isIntersecting: boolean) => void = () => {};
function mockIntersectionObserver() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: Array<{ isIntersecting: boolean }>) => void) {
        reportIntersection = (isIntersecting) => callback([{ isIntersecting }]);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

describe("Compra pelo celular (Task #350)", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCatalogApi();
    mockIntersectionObserver();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  describe("navegação inferior", () => {
    it("mostra Início, Catálogo, Favoritos e Sacola, com a contagem de cada lista", async () => {
      localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify([
          {
            id: "var-aurora-p",
            productId: AURORA.id,
            variantId: "var-aurora-p",
            name: AURORA.name,
            category: "Conjunto",
            color: "Vermelho Rubi",
            colorHex: "#9B111E",
            size: "P",
            unitPrice: 89.9,
            quantity: 3,
            imageAlt: AURORA.name,
          },
        ])
      );
      localStorage.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify([
          {
            productId: AURORA.id,
            name: AURORA.name,
            category: "Conjunto",
            price: 89.9,
            imageAlt: "",
          },
        ])
      );

      renderAt("/catalogo");

      const nav = await screen.findByRole("navigation", {
        name: "Navegação inferior mobile da loja",
      });
      const links = within(nav).getAllByRole("link");
      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        "/",
        "/catalogo",
        "/favoritos",
        "/sacola",
      ]);
      expect(
        within(nav).getByTestId("store-bottom-link-catalog").getAttribute("aria-current")
      ).toBe("page");
      expect(
        within(nav).getByTestId("store-bottom-link-favorites").getAttribute("aria-label")
      ).toBe("Favoritos (1)");
      expect(within(nav).getByTestId("store-bottom-link-bag").getAttribute("aria-label")).toBe(
        "Sacola (3)"
      );
    });

    it("some só na página do produto, onde a faixa de compra ocupa o rodapé; na sacola continua", async () => {
      renderAt(`/produto/${AURORA.id}`);
      await screen.findByTestId("product-back-button");
      expect(
        screen.queryByRole("navigation", { name: "Navegação inferior mobile da loja" })
      ).toBeNull();

      cleanup();
      renderAt("/sacola");
      const nav = await screen.findByRole("navigation", {
        name: "Navegação inferior mobile da loja",
      });
      expect(within(nav).getByTestId("store-bottom-link-bag").getAttribute("aria-current")).toBe(
        "page"
      );
    });
  });

  describe("sacola", () => {
    it("o botão Voltar leva de volta à tela de onde a cliente veio", async () => {
      render(
        <MemoryRouter initialEntries={["/favoritos", "/sacola"]} initialIndex={1}>
          <AppRoutes />
        </MemoryRouter>
      );

      fireEvent.click(await screen.findByTestId("bag-back-button"));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Meus Favoritos" })
      ).toBeDefined();
    });

    it("aberta por link direto, Voltar leva ao catálogo", async () => {
      renderAt("/sacola");

      fireEvent.click(await screen.findByTestId("bag-back-button"));

      expect(
        await screen.findByRole("heading", { level: 1, name: "Catálogo Exclusivo" })
      ).toBeDefined();
    });
  });

  describe("página do produto", () => {
    it("mostra entrega e pagamento perto do preço e o link de dúvida no WhatsApp com a peça", async () => {
      renderAt(`/produto/${AURORA.id}`);

      const info = await screen.findByTestId("product-purchase-info");
      expect(info.textContent).toContain("Entrega em Belo Jardim e região");
      expect(info.textContent).toContain("Pix, dinheiro, cartão ou link de pagamento");

      const question = screen.getByTestId("product-question-whatsapp");
      const href = question.getAttribute("href") ?? "";
      expect(href.startsWith("https://wa.me/")).toBe(true);
      expect(decodeURIComponent(href)).toContain("Conjunto Renda Aurora (Vermelho Rubi, Tam P)");
      expect(question.getAttribute("target")).toBe("_blank");
    });

    it("a barra fixa de compra só aparece quando o botão principal sai da tela e adiciona à sacola", async () => {
      renderAt(`/produto/${AURORA.id}`);
      await screen.findByTestId("product-purchase-info");

      expect(screen.queryByTestId("product-sticky-bar")).toBeNull();

      act(() => reportIntersection(false));
      const bar = screen.getByTestId("product-sticky-bar");
      expect(bar.textContent).toContain("P · Vermelho Rubi");

      fireEvent.click(within(bar).getByRole("button", { name: /Adicionar à sacola/ }));
      const cart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
      expect(cart).toHaveLength(1);
      expect(cart[0].variantId).toBe("var-aurora-p");

      act(() => reportIntersection(true));
      expect(screen.queryByTestId("product-sticky-bar")).toBeNull();
    });
  });
});
