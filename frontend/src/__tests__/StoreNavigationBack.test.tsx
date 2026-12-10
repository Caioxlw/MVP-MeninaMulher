import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StoreCategoryCarousel } from "../components/store/StoreCategoryCarousel";
import { AppRoutes } from "../routes/AppRoutes";
import type { ApiPublicProductDto } from "../services/catalogApi";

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
    { id: "var-aurora-m", size: "M", color: "Vermelho Rubi", stock: 2 },
    { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 8 },
  ],
};

function mockCatalogApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const body = url.includes(`/api/products/${AURORA.id}`) ? AURORA : [AURORA];
      return { ok: true, status: 200, json: async () => body };
    })
  );
}

describe("Navegação da loja: voltar do produto e desmarcar categoria (Task #349)", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCatalogApi();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("o botão Voltar do produto leva de volta à tela de onde a cliente veio", async () => {
    render(
      <MemoryRouter initialEntries={["/favoritos", `/produto/${AURORA.id}`]} initialIndex={1}>
        <AppRoutes />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByTestId("product-back-button"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "Meus Favoritos" })).toBeDefined();
    });
  });

  it("aberto por link direto (sem tela anterior), Voltar leva ao catálogo", async () => {
    render(
      <MemoryRouter initialEntries={[`/produto/${AURORA.id}`]}>
        <AppRoutes />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByTestId("product-back-button"));

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "Catálogo Exclusivo" })).toBeDefined();
    });
  });

  it("a página do produto mostra os tamanhos em ordem (P antes de M)", async () => {
    render(
      <MemoryRouter initialEntries={[`/produto/${AURORA.id}`]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await screen.findByTestId("size-option-P");
    const sizes = screen
      .getAllByTestId(/^size-option-/)
      .map((el) => el.getAttribute("data-testid")?.replace("size-option-", ""));
    expect(sizes.indexOf("P")).toBeLessThan(sizes.indexOf("M"));
  });

  it("a categoria marcada no carrossel leva ao catálogo completo; as outras filtram", () => {
    render(
      <MemoryRouter>
        <StoreCategoryCarousel products={[]} activeCategorySlug="baby-doll" />
      </MemoryRouter>
    );

    const active = screen.getByRole("link", { name: "Baby Doll: toque para ver todas as peças" });
    expect(active.getAttribute("href")).toBe("/catalogo");
    expect(active.getAttribute("aria-current")).toBe("page");

    const other = screen.getByRole("link", { name: "Sex Shop" });
    expect(other.getAttribute("href")).toBe("/categoria/sex-shop");
    expect(other.getAttribute("aria-current")).toBeNull();
  });
});
