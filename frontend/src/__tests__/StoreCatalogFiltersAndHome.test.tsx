import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { STORE_INFO } from "../config/storeConfig";
import { AppRoutes } from "../routes/AppRoutes";
import type { ApiPublicProductDto } from "../services/catalogApi";

const CATEGORY = {
  id: "cat-1",
  name: "Conjunto lingerie com bojo",
  slug: "conjunto-lingerie-com-bojo",
};

/** A API devolve da mais nova para a mais antiga. */
const PRODUCTS: ApiPublicProductDto[] = [
  {
    id: "p-nova",
    name: "Conjunto Novo Lírio",
    price: "99.90",
    featured: false,
    category: CATEGORY,
    images: [{ url: "https://cdn.test/lirio.jpg", altText: "Conjunto Lírio" }],
    variants: [{ id: "v1", size: "M", color: "Preto", stock: 3 }],
  },
  {
    id: "p-barata",
    name: "Calcinha Básica Algodão",
    price: "29.90",
    featured: true,
    category: CATEGORY,
    images: [{ url: "https://cdn.test/calcinha.jpg", altText: "Calcinha" }],
    variants: [{ id: "v2", size: "P", color: "Nude", stock: 5 }],
  },
  {
    id: "p-cara",
    name: "Body Renda Premium",
    price: "159.90",
    featured: false,
    category: CATEGORY,
    images: [],
    variants: [{ id: "v3", size: "M", color: "Preto", stock: 2 }],
  },
];

function mockCatalogApi() {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => PRODUCTS,
    }))
  );
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

/** Nomes das peças na grade, na ordem em que aparecem. */
async function gridNames() {
  await screen.findByRole("heading", { name: "Body Renda Premium" });
  return screen
    .getAllByRole("heading", { level: 3 })
    .map((heading) => heading.textContent)
    .filter((name): name is string => PRODUCTS.some((p) => p.name === name));
}

describe("Catálogo: filtrar e ordenar (Task #351)", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCatalogApi();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("começa em Novidades, na ordem da API", async () => {
    renderAt("/catalogo");
    expect(await gridNames()).toEqual([
      "Conjunto Novo Lírio",
      "Calcinha Básica Algodão",
      "Body Renda Premium",
    ]);
  });

  it("no computador, o seletor ordena por menor e maior preço", async () => {
    renderAt("/catalogo");
    await gridNames();

    fireEvent.change(screen.getByTestId("catalog-sort-select"), {
      target: { value: "menor-preco" },
    });
    expect(await gridNames()).toEqual([
      "Calcinha Básica Algodão",
      "Conjunto Novo Lírio",
      "Body Renda Premium",
    ]);

    fireEvent.change(screen.getByTestId("catalog-sort-select"), {
      target: { value: "maior-preco" },
    });
    expect(await gridNames()).toEqual([
      "Body Renda Premium",
      "Conjunto Novo Lírio",
      "Calcinha Básica Algodão",
    ]);
  });

  it("no celular, a gaveta ordena e filtra; a ordem se mantém com o filtro e os ativos viram etiquetas removíveis", async () => {
    renderAt("/catalogo");
    await gridNames();

    fireEvent.click(screen.getByTestId("catalog-filter-button"));
    const sheet = screen.getByRole("dialog", { name: "Filtrar e ordenar" });
    fireEvent.click(within(sheet).getByTestId("catalog-sort-maior-preco"));
    fireEvent.click(within(sheet).getByRole("button", { name: "Preto" }));
    expect(within(sheet).getByTestId("catalog-filter-apply").textContent).toBe("Ver 2 peças");
    fireEvent.click(within(sheet).getByTestId("catalog-filter-apply"));

    expect(await gridNames()).toEqual(["Body Renda Premium", "Conjunto Novo Lírio"]);
    expect(screen.getByTestId("catalog-filter-button").textContent).toContain("1");
    expect(screen.getByTestId("catalog-chip-color").textContent).toBe("Cor: Preto");
    expect(screen.getByTestId("catalog-chip-sort").textContent).toBe("Maior preço");

    fireEvent.click(screen.getByRole("button", { name: "Remover Cor: Preto" }));
    expect(screen.queryByTestId("catalog-chip-color")).toBeNull();
    expect(await gridNames()).toEqual([
      "Body Renda Premium",
      "Conjunto Novo Lírio",
      "Calcinha Básica Algodão",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Remover Maior preço" }));
    expect(screen.queryByTestId("catalog-chip-sort")).toBeNull();
    expect((await gridNames())[0]).toBe("Conjunto Novo Lírio");
  });
});

describe("Catálogo: WhatsApp da dúvida de tamanho", () => {
  beforeEach(() => mockCatalogApi());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("o botão Chamar no WhatsApp abre o número oficial da loja, não um número fictício", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderAt("/catalogo");
    await gridNames();

    fireEvent.click(screen.getByRole("button", { name: /Chamar no WhatsApp/ }));
    expect(openSpy).toHaveBeenCalledWith(STORE_INFO.whatsappUrl, "_blank", "noopener,noreferrer");
  });
});

describe("Início com fotos (Task #351)", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCatalogApi();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("o destaque mostra a foto da peça marcada como destaque e leva até ela", async () => {
    renderAt("/");

    const hero = await screen.findByTestId("home-hero-product");
    expect(hero.getAttribute("href")).toBe("/produto/p-barata");
    expect(hero.getAttribute("aria-label")).toBe("Ver a peça em destaque: Calcinha Básica Algodão");
    expect(within(hero).getByRole("img").getAttribute("src")).toBe("https://cdn.test/calcinha.jpg");
    expect(screen.getByRole("button", { name: "Explorar Coleção" })).toBeDefined();
  });

  it("categoria com peça usa a foto; sem foto, mostra as iniciais no lugar do ícone genérico", async () => {
    renderAt("/");
    await screen.findByTestId("home-hero-product");

    const carousel = screen.getByTestId("category-carousel");
    const comBojo = within(carousel).getByRole("link", { name: "Conjunto lingerie com bojo" });
    expect(within(comBojo).getByRole("img")).toBeDefined();

    expect(screen.getByTestId("category-fallback-conjunto-plus-46-48-50-e-52").textContent).toBe(
      "CP"
    );
    expect(screen.getByTestId("category-fallback-conjuntos-ousados").textContent).toBe("O");
    expect(carousel.querySelector("svg")).toBeNull();
  });
});
