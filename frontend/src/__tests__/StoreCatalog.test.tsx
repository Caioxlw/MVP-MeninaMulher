import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { disconnectAllRealtime } from "../services/realtimeEvents";
import { MockEventSource, trackAppearance } from "./helpers/mockEventSource";
import {
  fetchPublicCategories,
  fetchPublicProducts,
  mapApiProductToCatalogItem,
  matchesCatalogCategoryFilter,
  resolveCategoryLabelFromSlug,
  type ApiPublicProductDto,
} from "../services/catalogApi";

const SEED_DATABASE_PRODUCTS: ApiPublicProductDto[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Conjunto Renda Aurora",
    description: "Conjunto em renda floral macia com bojo estruturado e calcinha fio duplo.",
    price: "89.90",
    active: true,
    featured: true,
    category: {
      id: "cat-conjuntos",
      name: "Conjuntos",
      slug: "conjuntos",
    },
    images: [
      {
        id: "img-aurora-detail",
        url: "https://images.unsplash.com/photo-1596484552834-6a58f850e0a1?auto=format&fit=crop&w=800&q=80",
        altText: "Conjunto Renda Aurora Vermelho Rubi - Detalhe Renda",
        position: 1,
      },
      {
        id: "img-aurora-main",
        url: "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80",
        altText: "Conjunto Renda Aurora Vermelho Rubi - Frente",
        position: 0,
      },
    ],
    variants: [
      { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 8 },
      { id: "var-aurora-m", size: "M", color: "Vermelho Rubi", stock: 2 },
      { id: "var-aurora-g", size: "G", color: "Preto", stock: 0 },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Sutiã Push-Up Pérola",
    description: "Sutiã em microfibra com alças ajustáveis e acabamento acetinado.",
    price: "59.90",
    active: true,
    featured: true,
    category: {
      id: "cat-sutias",
      name: "Sutiãs",
      slug: "sutias",
    },
    images: [
      {
        id: "img-perola-main",
        url: "https://images.unsplash.com/photo-1616150638538-ffb0679a3fc4?auto=format&fit=crop&w=800&q=80",
        altText: "Sutiã Push-Up Pérola Branco",
        position: 0,
      },
    ],
    variants: [
      { id: "var-perola-m", size: "M", color: "Branco", stock: 6 },
      { id: "var-perola-g", size: "G", color: "Nude", stock: 1 },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    name: "Baby Doll Cetim Noite",
    description: "Conjunto curto de cetim com toque sedoso e detalhes em renda no decote.",
    price: "74.90",
    active: true,
    featured: false,
    category: {
      id: "cat-pijamas",
      name: "Pijamas & Baby Doll",
      slug: "pijamas-baby-doll",
    },
    images: [
      {
        id: "img-babydoll-main",
        url: "https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?auto=format&fit=crop&w=800&q=80",
        altText: "Baby Doll Cetim Noite Rosa Chá",
        position: 0,
      },
    ],
    variants: [
      { id: "var-babydoll-p", size: "P", color: "Rosa Chá", stock: 5 },
      { id: "var-babydoll-m", size: "M", color: "Rosa Chá", stock: 0 },
    ],
  },
  {
    id: "00000000-0000-4000-8000-000000000004",
    name: "Calcinha Fio Conforto (Coleção Anterior)",
    description: "Modelo em algodão egípcio atualmente oculto do catálogo público.",
    price: "29.90",
    active: false,
    featured: false,
    category: {
      id: "cat-calcinhas",
      name: "Calcinhas",
      slug: "calcinhas",
    },
    images: [
      {
        id: "img-calcinha-main",
        url: "https://images.unsplash.com/photo-1583846783214-7229a91b20ed?auto=format&fit=crop&w=800&q=80",
        altText: "Calcinha Fio Conforto Preta",
        position: 0,
      },
    ],
    variants: [{ id: "var-calcinha-m", size: "M", color: "Preto", stock: 4 }],
  },
];

describe("Listagem de Produtos Ativos no Catálogo Público (PBI #20 — RF02, RNF01, RNF02, RNF07, US01)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("mapeia o produto do banco selecionando a foto principal (position 0), altText, preço numérico e variações", () => {
    const mapped = mapApiProductToCatalogItem(SEED_DATABASE_PRODUCTS[0]);

    expect(mapped.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(mapped.name).toBe("Conjunto Renda Aurora");
    expect(mapped.category).toBe("Conjuntos");
    expect(mapped.categorySlug).toBe("conjuntos");
    expect(mapped.price).toBe(89.9);
    // Mesmo que a imagem position 1 venha antes no array, deve priorizar position 0 como foto principal
    expect(mapped.imageUrl).toBe(
      "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80"
    );
    expect(mapped.imageAlt).toBe("Conjunto Renda Aurora Vermelho Rubi - Frente");
    expect(mapped.sizes).toEqual(["P", "M", "G"]);
    expect(mapped.colorNames).toEqual(["Vermelho Rubi", "Preto"]);
    expect(mapped.stockStatus).toBe("available");
    expect(mapped.badgeText).toBe("Destaque");
  });

  it("busca os produtos em GET /api/products e filtra apenas produtos ativos (active: true)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => SEED_DATABASE_PRODUCTS,
      })
    );

    const activeProducts = await fetchPublicProducts();
    expect(activeProducts).toHaveLength(3);
    expect(activeProducts.map((p) => p.name)).toEqual([
      "Conjunto Renda Aurora",
      "Sutiã Push-Up Pérola",
      "Baby Doll Cetim Noite",
    ]);
    expect(
      activeProducts.some((p) => p.name.includes("Calcinha Fio Conforto (Coleção Anterior)"))
    ).toBe(false);
  });

  it("renderiza os cards de produtos ativos na página de Catálogo (/catalogo) com foto principal, nome, descrição e preço em BRL", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => SEED_DATABASE_PRODUCTS,
      })
    );

    render(
      <MemoryRouter initialEntries={[ROUTES.store.catalog]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    });

    // Verifica que apenas os 3 produtos ativos estão visíveis e o oculto (active: false) não aparece
    expect(screen.getByText("Sutiã Push-Up Pérola")).toBeDefined();
    expect(screen.getByText("Baby Doll Cetim Noite")).toBeDefined();
    expect(screen.queryByText("Calcinha Fio Conforto (Coleção Anterior)")).toBeNull();

    // Verifica foto principal (img com src e altText), nome e preço no card do Conjunto Renda Aurora
    const auroraCard = screen.getByTestId("product-card-00000000-0000-4000-8000-000000000001");
    const auroraImg = within(auroraCard).getByRole("img", {
      name: "Conjunto Renda Aurora Vermelho Rubi - Frente",
    });
    expect(auroraImg.getAttribute("src")).toBe(
      "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80"
    );
    expect(within(auroraCard).getByText(/89,90/)).toBeDefined();
    expect(
      within(auroraCard).queryByText(
        "Conjunto em renda floral macia com bojo estruturado e calcinha fio duplo."
      )
    ).toBeNull();
    expect(within(auroraCard).queryByText("Destaque")).toBeNull();
  });

  it("exibe alerta e EmptyState quando a API está offline e permite tentar novamente ao restabelecer a conexão", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error("Falha de conexão com a API."))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => SEED_DATABASE_PRODUCTS,
      });

    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={[ROUTES.store.catalog]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Catálogo indisponível no momento")).toBeDefined();
    });

    expect(screen.getByText("Não foi possível carregar o catálogo")).toBeDefined();
    expect(screen.queryByText("Conjunto Renda Aurora")).toBeNull();

    const retryButton = screen.getByRole("button", { name: "Tentar novamente" });
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    });

    expect(screen.getByText("Sutiã Push-Up Pérola")).toBeDefined();
  });
});

describe("Filtragem de Produtos por Categoria no Catálogo e Rotas /categoria/:slug (PBI #38 / Task #233 / Task #237 — RF03, US02)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("busca e normaliza a lista de categorias públicas em GET /api/categories", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
          { id: "cat-2", name: "Sutiãs", slug: "sutias" },
          { id: "cat-3", name: "Calcinhas tradicionais, semi, fio duplo", slug: "" },
        ],
      })
    );

    const categories = await fetchPublicCategories();
    expect(categories).toEqual([
      { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
      { id: "cat-2", name: "Sutiãs", slug: "sutias" },
      {
        id: "cat-3",
        name: "Calcinhas tradicionais, semi, fio duplo",
        slug: "calcinhas-tradicionais-semi-fio-duplo",
      },
    ]);
  });

  it("mapeia corretamente categorias diretas, agrupamentos de menu (Partes de Cima/Baixo/Conjuntos) e as 9 categorias da empresária", () => {
    expect(resolveCategoryLabelFromSlug("partes-de-cima")).toBe("Partes de Cima");
    expect(resolveCategoryLabelFromSlug("partes-de-baixo")).toBe("Partes de Baixo");
    expect(resolveCategoryLabelFromSlug("conjuntos")).toBe("Conjuntos");
    expect(resolveCategoryLabelFromSlug("pijamas-baby-doll")).toBe("Pijamas & Baby Doll");
    expect(resolveCategoryLabelFromSlug("conjunto-plus")).toBe("Conjunto plus (46,48,50 e 52)");

    const sutiaItem = { category: "Sutiãs", categorySlug: "sutias" };
    const calcinhaPdfItem = {
      category: "Calcinhas tradicionais, semi, fio duplo",
      categorySlug: "calcinhas-tradicionais-semi-fio-duplo",
    };
    const conjuntoBojoItem = {
      category: "Conjunto lingerie com bojo",
      categorySlug: "conjunto-lingerie-com-bojo",
    };
    const conjuntoPlusItem = {
      category: "Conjunto plus (46,48,50 e 52)",
      categorySlug: "conjunto-plus-46-48-50-e-52",
    };
    const babyDollItem = {
      category: "Pijamas & Baby Doll",
      categorySlug: "pijamas-baby-doll",
    };
    const sexShopItem = {
      category: "Sex Shop",
      categorySlug: "sex-shop",
    };

    expect(matchesCatalogCategoryFilter(sutiaItem, "Todas")).toBe(true);
    expect(matchesCatalogCategoryFilter(sutiaItem, "Partes de Cima")).toBe(true);
    expect(matchesCatalogCategoryFilter(sutiaItem, "Sutiãs")).toBe(true);
    expect(matchesCatalogCategoryFilter(sutiaItem, "Partes de Baixo")).toBe(false);

    expect(matchesCatalogCategoryFilter(calcinhaPdfItem, "Partes de Baixo")).toBe(true);
    expect(
      matchesCatalogCategoryFilter(calcinhaPdfItem, "Calcinhas tradicionais, semi, fio duplo")
    ).toBe(true);
    expect(matchesCatalogCategoryFilter(calcinhaPdfItem, "Conjuntos")).toBe(false);

    expect(matchesCatalogCategoryFilter(conjuntoBojoItem, "Conjuntos")).toBe(true);
    expect(matchesCatalogCategoryFilter(conjuntoBojoItem, "Conjunto lingerie com bojo")).toBe(true);
    expect(matchesCatalogCategoryFilter(conjuntoPlusItem, "Conjuntos")).toBe(true);

    expect(matchesCatalogCategoryFilter(babyDollItem, "Pijamas & Baby Doll")).toBe(true);
    expect(matchesCatalogCategoryFilter(babyDollItem, "Baby Doll")).toBe(true);
    expect(matchesCatalogCategoryFilter(sexShopItem, "Sex Shop")).toBe(true);
  });

  it("Task #319 — não renderiza pílulas de categoria no catálogo e filtra produtos via ?q= combinado com Cor e Tamanho", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => SEED_DATABASE_PRODUCTS,
      })
    );

    render(
      <MemoryRouter initialEntries={[`${ROUTES.store.catalog}?q=aurora`]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    });

    expect(screen.queryByTestId("catalog-category-pills")).toBeNull();
    expect(screen.getByTestId("category-carousel")).toBeDefined();
    expect(screen.queryByText("Sutiã Push-Up Pérola")).toBeNull();
    expect(screen.getByText("1 peças")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Branco" }));
    expect(screen.getByText("Nenhuma peça encontrada com esses filtros")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Limpar Filtros" }));
    expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    expect(screen.getByText("Sutiã Push-Up Pérola")).toBeDefined();
    expect(screen.getByText("Baby Doll Cetim Noite")).toBeDefined();
  });

  it("exibe os produtos correspondentes da API ao acessar /categoria/partes-de-cima, /categoria/partes-de-baixo e /categoria/conjuntos", async () => {
    const activeCalcinhaProduct: ApiPublicProductDto = {
      ...SEED_DATABASE_PRODUCTS[3],
      id: "00000000-0000-4000-8000-000000000005",
      name: "Calcinha Renda Fio Duplo",
      active: true,
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [...SEED_DATABASE_PRODUCTS, activeCalcinhaProduct],
      })
    );

    // 1. /categoria/partes-de-cima -> Sutiã Push-Up Pérola
    const { unmount: unmountTops } = render(
      <MemoryRouter initialEntries={["/categoria/partes-de-cima"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Sutiã Push-Up Pérola")).toBeDefined();
    });
    expect(screen.queryByText("Conjunto Renda Aurora")).toBeNull();
    expect(screen.queryByText("Calcinha Renda Fio Duplo")).toBeNull();
    unmountTops();

    // 2. /categoria/partes-de-baixo -> Calcinha Renda Fio Duplo
    const { unmount: unmountBottoms } = render(
      <MemoryRouter initialEntries={["/categoria/partes-de-baixo"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Calcinha Renda Fio Duplo")).toBeDefined();
    });
    expect(screen.queryByText("Sutiã Push-Up Pérola")).toBeNull();
    unmountBottoms();

    // 3. /categoria/conjuntos -> Conjunto Renda Aurora
    render(
      <MemoryRouter initialEntries={["/categoria/conjuntos"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    });
    expect(screen.queryByText("Sutiã Push-Up Pérola")).toBeNull();
  });
});

describe("StoreCatalogScreen — Atualização automática via SSE (Task #342)", () => {
  afterEach(() => {
    disconnectAllRealtime();
    MockEventSource.instances = [];
    cleanup();
    vi.unstubAllGlobals();
  });

  it("recarrega o catálogo silenciosamente em catalog.updated preservando busca ativa", async () => {
    MockEventSource.instances = [];
    vi.stubGlobal("EventSource", MockEventSource);

    let phase = 1;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.startsWith("/api/categories")) {
          return new Response(
            JSON.stringify([
              { id: "cat-conjuntos", name: "Conjuntos", slug: "conjuntos" },
              { id: "cat-sutias", name: "Sutiãs", slug: "sutias" },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.startsWith("/api/products")) {
          const products =
            phase === 1
              ? [SEED_DATABASE_PRODUCTS[0], SEED_DATABASE_PRODUCTS[1]]
              : [{ ...SEED_DATABASE_PRODUCTS[0], price: "109.90" }];
          return new Response(JSON.stringify(products), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify({}), { status: 404 });
      })
    );

    render(
      <MemoryRouter initialEntries={["/catalogo"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Conjunto Renda Aurora")).toBeDefined();
    });

    const searchInput = screen.getAllByRole("searchbox")[0] as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "Aurora" } });

    await waitFor(() => {
      expect(MockEventSource.instances.length).toBeGreaterThanOrEqual(1);
    });

    phase = 2;
    const loading = trackAppearance(() => screen.queryByTestId("catalog-loading"));
    MockEventSource.instances[0].emit("catalog.updated", {
      action: "updated",
      entity: "product",
      productId: SEED_DATABASE_PRODUCTS[0].id,
    });

    await waitFor(
      () => {
        expect(screen.queryByTestId("catalog-loading")).toBeNull();
        expect(screen.getByText(/109,90/)).toBeDefined();
      },
      { timeout: 2000 }
    );

    loading.stop();
    expect(loading.wasSeen()).toBe(false);
    expect(searchInput.value).toBe("Aurora");
    expect(screen.queryByText("Sutiã Push-Up Pérola")).toBeNull();
  });
});
