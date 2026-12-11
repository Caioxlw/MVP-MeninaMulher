import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import {
  fetchPublicProductDetail,
  resolveProductGalleryImages,
  type ApiPublicProductDto,
} from "../services/catalogApi";
import { CART_STORAGE_KEY } from "../services/storeStorage";
import { disconnectAllRealtime } from "../services/realtimeEvents";
import { MockEventSource } from "./helpers/mockEventSource";

const SEED_AURORA_PRODUCT: ApiPublicProductDto = {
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
      id: "img-aurora-front",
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
};

describe("Página de Detalhes do Produto com Galeria, Tamanhos e Cores (PBI #22 — RF04, RF05, RNF01, RNF07, US01, US03)", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("normaliza e ordena as fotos da galeria por position crescente com texto alternativo acessível", () => {
    const gallery = resolveProductGalleryImages({
      id: SEED_AURORA_PRODUCT.id,
      name: SEED_AURORA_PRODUCT.name,
      images: [
        {
          id: "img-2",
          url: "https://example.com/foto-2.jpg",
          altText: "Foto 2 Detalhe",
          position: 1,
        },
        {
          id: "img-1",
          url: "https://example.com/foto-1.jpg",
          altText: "Foto 1 Principal",
          position: 0,
        },
      ],
    });

    expect(gallery).toHaveLength(2);
    expect(gallery[0].altText).toBe("Foto 1 Principal");
    expect(gallery[1].altText).toBe("Foto 2 Detalhe");
  });

  it("renderiza os detalhes do produto do banco e permite navegar entre as fotos da galeria por miniaturas e botões Anterior/Próxima", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => SEED_AURORA_PRODUCT.variants,
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => SEED_AURORA_PRODUCT,
        };
      })
    );

    render(
      <MemoryRouter initialEntries={["/produto/00000000-0000-4000-8000-000000000001"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();
    });

    expect(screen.getByText(/89,90/)).toBeDefined();
    expect(screen.getByTestId("product-detail-description").textContent).toContain(
      "Conjunto em renda floral macia com bojo estruturado e calcinha fio duplo."
    );

    // Verifica foto inicial e bolinhas indicadoras (estilo carrossel) sem labels de Destaque/REF/Disponível/Cor sobre a foto
    const mainImage = screen.getByTestId("gallery-main-image");
    const dot0 = screen.getByTestId("gallery-dot-0");
    const dot1 = screen.getByTestId("gallery-dot-1");
    expect(dot0.getAttribute("aria-selected")).toBe("true");
    expect(dot1.getAttribute("aria-selected")).toBe("false");
    expect(mainImage.getAttribute("alt")).toBe("Conjunto Renda Aurora Vermelho Rubi - Frente");
    expect(screen.queryByTestId("gallery-counter")).toBeNull();
    expect(screen.queryByText(/REF:/i)).toBeNull();
    expect(screen.queryByText("Destaque")).toBeNull();
    expect(screen.queryByText("Disponível")).toBeNull();

    // Miniaturas clicáveis com área de toque >= 44px (touch-target)
    const thumb0 = screen.getByTestId("gallery-thumbnail-0");
    const thumb1 = screen.getByTestId("gallery-thumbnail-1");
    expect(thumb0.getAttribute("aria-pressed")).toBe("true");
    expect(thumb1.getAttribute("aria-pressed")).toBe("false");
    expect(thumb1.className).toContain("touch-target");

    // Clica na segunda miniatura
    fireEvent.click(thumb1);
    expect(screen.getByTestId("gallery-dot-1").getAttribute("aria-selected")).toBe("true");
    expect(screen.getByTestId("gallery-main-image").getAttribute("alt")).toBe(
      "Conjunto Renda Aurora Vermelho Rubi - Detalhe Renda"
    );
    expect(thumb1.getAttribute("aria-pressed")).toBe("true");

    // Usa botão "Foto anterior" (>= 44px) para voltar à foto 1
    const prevBtn = screen.getByTestId("gallery-prev-btn");
    expect(prevBtn.className).toContain("min-h-11");
    fireEvent.click(prevBtn);
    expect(screen.getByTestId("gallery-dot-0").getAttribute("aria-selected")).toBe("true");

    // Usa botão "Próxima foto" para avançar novamente à foto 2
    const nextBtn = screen.getByTestId("gallery-next-btn");
    fireEvent.click(nextBtn);
    expect(screen.getByTestId("gallery-dot-1").getAttribute("aria-selected")).toBe("true");

    // Clica na primeira bolinha do carrossel para voltar à foto 1
    fireEvent.click(dot0);
    expect(screen.getByTestId("gallery-dot-0").getAttribute("aria-selected")).toBe("true");
  });

  it("exibe cores e tamanhos reais do produto, bloqueia cor esgotada e adiciona variação disponível à sacola", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => SEED_AURORA_PRODUCT.variants,
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => SEED_AURORA_PRODUCT,
        };
      })
    );

    render(
      <MemoryRouter initialEntries={["/produto/00000000-0000-4000-8000-000000000001"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();
    });

    // Cor Vermelho Rubi está disponível e selecionada; Cor Preto está Esgotada (stock: 0)
    const rubiBtn = screen.getByRole("button", { name: /Cor Vermelho Rubi - Disponível/i });
    const pretoBtn = screen.getByRole("button", { name: /Cor Preto - Esgotado/i });
    expect(rubiBtn.getAttribute("aria-pressed")).toBe("true");
    expect(pretoBtn.hasAttribute("disabled")).toBe(true);

    // Tamanhos P (8 un.) e M (2 un.) em Vermelho Rubi no seletor compacto
    const sizeP = screen.getByTestId("size-option-P");
    const sizeM = screen.getByTestId("size-option-M");
    expect(sizeP.getAttribute("aria-label")).toContain("Disponível");
    expect(sizeM.getAttribute("aria-label")).toContain("Últimas unidades");

    fireEvent.click(sizeM);
    const addBtn = screen.getByRole("button", { name: /Adicionar à sacola/i });
    fireEvent.click(addBtn);

    const toast = within(screen.getByTestId("store-toast"));
    expect(toast.getByText("Adicionado à sacola")).toBeDefined();
    expect(toast.getByText("1x Conjunto Renda Aurora • Vermelho Rubi • M")).toBeDefined();
    expect(toast.getByRole("button", { name: "Ver sacola" })).toBeDefined();
    expect(screen.getByTestId("store-bag-count").textContent).toBe("1");

    const savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
    expect(savedCart).toHaveLength(1);
    expect(savedCart[0]).toMatchObject({
      productId: SEED_AURORA_PRODUCT.id,
      variantId: "var-aurora-m",
      name: "Conjunto Renda Aurora",
      category: "Conjuntos",
      color: "Vermelho Rubi",
      size: "M",
      unitPrice: 89.9,
      quantity: 1,
      imageUrl:
        "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80",
      imageAlt: "Conjunto Renda Aurora Vermelho Rubi - Frente",
    });
    expect(typeof savedCart[0].colorHex).toBe("string");
  });

  it("envia a quantidade selecionada (botões ou digitada) para o carrinho e respeita o estoque máximo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => SEED_AURORA_PRODUCT.variants,
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => SEED_AURORA_PRODUCT,
        };
      })
    );

    render(
      <MemoryRouter initialEntries={["/produto/00000000-0000-4000-8000-000000000001"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();
    });

    // Seleciona tamanho M (stock: 2) e aumenta quantidade até o máximo (2)
    fireEvent.click(screen.getByTestId("size-option-M"));
    const increaseBtn = screen.getByRole("button", { name: "Aumentar quantidade" });
    const decreaseBtn = screen.getByRole("button", { name: "Diminuir quantidade" });

    const qtyInput = screen.getByTestId("detail-selected-qty") as HTMLInputElement;

    fireEvent.click(increaseBtn);
    expect(qtyInput.value).toBe("2");
    expect(increaseBtn.hasAttribute("disabled")).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Adicionar à sacola/i }));

    expect(
      within(screen.getByTestId("store-toast")).getByText("Adicionado à sacola")
    ).toBeDefined();
    expect(screen.getByTestId("store-bag-count").textContent).toBe("2");

    let savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
    expect(savedCart).toHaveLength(1);
    expect(savedCart[0].quantity).toBe(2);

    fireEvent.click(decreaseBtn);
    expect(qtyInput.value).toBe("1");

    // Quantidade digitada: acima do estoque vira o máximo; Esc desfaz a digitação
    fireEvent.click(screen.getByTestId("size-option-P"));
    fireEvent.change(qtyInput, { target: { value: "5" } });
    fireEvent.keyDown(qtyInput, { key: "Enter" });
    expect(qtyInput.value).toBe("5");
    fireEvent.change(qtyInput, { target: { value: "50" } });
    fireEvent.blur(qtyInput);
    expect(qtyInput.value).toBe("8");
    fireEvent.change(qtyInput, { target: { value: "3" } });
    fireEvent.keyDown(qtyInput, { key: "Escape" });
    expect(qtyInput.value).toBe("8");

    fireEvent.click(screen.getByRole("button", { name: /Adicionar à sacola/i }));
    savedCart = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
    expect(
      savedCart.find((i: { variantId: string }) => i.variantId === "var-aurora-p")
    ).toMatchObject({ quantity: 8 });
  });

  it("mantém o botão desabilitado para variação esgotada e não adiciona nada à sacola", async () => {
    const outOfStockProduct: ApiPublicProductDto = {
      ...SEED_AURORA_PRODUCT,
      variants: [
        { id: "var-aurora-out-p", size: "P", color: "Preto", stock: 0 },
        { id: "var-aurora-out-m", size: "M", color: "Preto", stock: 0 },
      ],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => outOfStockProduct.variants,
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => outOfStockProduct,
        };
      })
    );

    render(
      <MemoryRouter initialEntries={["/produto/00000000-0000-4000-8000-000000000001"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();
    });

    const outBtn = screen.getByRole("button", { name: /Variação Esgotada — Indisponível/i });
    expect(outBtn.hasAttribute("disabled")).toBe(true);
    fireEvent.click(outBtn);

    expect(screen.queryByTestId("store-toast")).toBeNull();
    expect(screen.queryByTestId("store-bag-count")).toBeNull();
    expect(localStorage.getItem(CART_STORAGE_KEY)).toBeNull();
  });

  it("exibe alerta e EmptyState quando o produto não existe ou está oculto (404 em GET /api/products/:id)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
        json: async () => ({ error: "Produto não encontrado ou indisponível no catálogo." }),
      })
    );

    const detailRes = await fetchPublicProductDetail("produto-inexistente-404");
    expect(detailRes.status).toBe("not_found");
    expect(detailRes.product).toBeNull();

    render(
      <MemoryRouter initialEntries={["/produto/produto-inexistente-404"]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText("Produto indisponível ou não encontrado")).toBeDefined();
    });

    expect(screen.getByText("Não encontramos esta peça")).toBeDefined();
    expect(screen.getByRole("button", { name: "Voltar ao Catálogo" })).toBeDefined();
  });

  it("rola para o topo, exibe descrição completa, botão de favoritar sincronizado, variação com/sem foto e produtos relacionados", async () => {
    const scrollToSpy = vi.fn();
    vi.stubGlobal("scrollTo", scrollToSpy);

    const productWithColorImage: ApiPublicProductDto = {
      ...SEED_AURORA_PRODUCT,
      description: "Descrição completa linha 1.\nDescrição completa linha 2 com detalhes da renda.",
      images: [
        {
          id: "img-geral",
          url: "https://example.com/geral.webp",
          altText: "Foto Geral",
          position: 0,
          color: null,
        },
        {
          id: "img-rubi",
          url: "https://example.com/rubi.webp",
          altText: "Foto Vermelho Rubi",
          position: 1,
          color: "Vermelho Rubi",
        },
      ],
      variants: [
        { id: "var-p-rubi", size: "P", color: "Vermelho Rubi", stock: 5 },
        { id: "var-p-preto", size: "P", color: "Preto", stock: 3 },
      ],
    };

    const relatedProduct: ApiPublicProductDto = {
      id: "00000000-0000-4000-8000-000000000002",
      name: "Calcinha Renda Floral",
      description: "Calcinha confortável.",
      price: "39.90",
      active: true,
      featured: false,
      category: { id: "cat-conjuntos", name: "Conjuntos", slug: "conjuntos" },
      images: [{ id: "img-rel-1", url: "https://example.com/rel.webp", position: 0 }],
      variants: [{ id: "var-rel-p", size: "P", color: "Preto", stock: 4 }],
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes(relatedProduct.id) && url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => relatedProduct.variants,
          };
        }
        if (url.includes(relatedProduct.id)) {
          return {
            ok: true,
            status: 200,
            json: async () => relatedProduct,
          };
        }
        if (url.endsWith("/variants")) {
          return {
            ok: true,
            status: 200,
            json: async () => productWithColorImage.variants,
          };
        }
        if (url.endsWith("/api/products")) {
          return {
            ok: true,
            status: 200,
            json: async () => [productWithColorImage, relatedProduct],
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => productWithColorImage,
        };
      })
    );

    render(
      <MemoryRouter initialEntries={[`/produto/${productWithColorImage.id}`]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();
    });

    // 1. Scroll para o topo
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);

    // 2. Descrição completa exibida
    const descEl = screen.getByTestId("product-detail-description");
    expect(descEl.textContent).toContain("Descrição completa linha 1.");
    expect(descEl.textContent).toContain("Descrição completa linha 2 com detalhes da renda.");

    // 3. Botão de favoritar sincronizado
    const favBtn = screen.getByTestId("product-detail-favorite-btn");
    expect(favBtn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(favBtn);
    expect(favBtn.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");
    // Toast de feedback ao favoritar (Task #322)
    const toastRegion = within(screen.getByRole("region", { name: "Notificações" }));
    expect(toastRegion.getByText("Adicionado aos favoritos")).toBeDefined();
    expect(toastRegion.getByRole("button", { name: "Ver favoritos" })).toBeDefined();

    // 4. Variação com foto ("Vermelho Rubi") mostra miniatura e sem ColorSwatch; variação sem foto ("Preto") mostra ColorSwatch
    const rubiBtn = screen.getByRole("button", { name: /Cor Vermelho Rubi/i });
    const pretoBtn = screen.getByRole("button", { name: /Cor Preto/i });
    expect(rubiBtn.querySelector("img")).not.toBeNull();
    expect(pretoBtn.querySelector("img")).toBeNull();

    // Selecionar Preto e voltar para Vermelho Rubi atualiza a foto principal para img-rubi
    fireEvent.click(pretoBtn);
    fireEvent.click(rubiBtn);
    expect(screen.getByTestId("gallery-main-image").getAttribute("src")).toBe(
      "https://example.com/rubi.webp"
    );

    // 5. Seção de produtos relacionados
    const relatedSection = await screen.findByTestId("related-products-section");
    expect(within(relatedSection).getByText("Calcinha Renda Floral")).toBeDefined();

    // 6. O botão do card relacionado abre o seletor rápido sem sair da página
    const relatedCard = within(relatedSection)
      .getByText("Calcinha Renda Floral")
      .closest("article");
    fireEvent.click(
      within(relatedCard as HTMLElement).getByRole("button", { name: "Adicionar à sacola" })
    );
    const quickAdd = screen.getByRole("dialog", { name: "Calcinha Renda Floral" });
    expect(within(quickAdd).getByTestId("quick-add-modal")).toBeDefined();
    fireEvent.click(within(quickAdd).getByRole("button", { name: "Fechar janela modal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("heading", { name: "Conjunto Renda Aurora" })).toBeDefined();

    // 7. Adiciona peça atual à sacola (qty 2) e navega para produto relacionado: qty volta para 1
    const mainAddButton = () =>
      screen
        .getAllByRole("button", { name: /Adicionar à sacola/i })
        .find((btn) => !relatedSection.contains(btn)) as HTMLElement;
    fireEvent.click(screen.getByRole("button", { name: "Aumentar quantidade" }));
    expect((screen.getByTestId("detail-selected-qty") as HTMLInputElement).value).toBe("2");
    fireEvent.click(mainAddButton());
    expect(
      within(screen.getByRole("region", { name: "Notificações" })).getByText("Adicionado à sacola")
    ).toBeDefined();

    fireEvent.click(within(relatedSection).getByText("Calcinha Renda Floral"));
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Calcinha Renda Floral" })).toBeDefined();
    });
    expect((screen.getByTestId("detail-selected-qty") as HTMLInputElement).value).toBe("1");
  });
});

describe("StoreProductDetailScreen — Atualização automática via SSE (Task #342)", () => {
  afterEach(() => {
    disconnectAllRealtime();
    MockEventSource.instances = [];
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("atualiza preço e estoque por productId e exibe indisponibilidade quando produto é ocultado", async () => {
    MockEventSource.instances = [];
    vi.stubGlobal("EventSource", MockEventSource);

    let phase = 1;
    let detailCalls = 0;

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url === `/api/products/${SEED_AURORA_PRODUCT.id}`) {
          detailCalls += 1;
          if (phase === 3) {
            return {
              ok: false,
              status: 404,
              json: async () => ({ error: "Produto indisponível" }),
            };
          }
          const payload =
            phase === 1
              ? SEED_AURORA_PRODUCT
              : {
                  ...SEED_AURORA_PRODUCT,
                  price: "99.90",
                  variants: [
                    { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 3 },
                    { id: "var-aurora-m", size: "M", color: "Vermelho Rubi", stock: 2 },
                  ],
                };
          return { ok: true, status: 200, json: async () => payload };
        }
        if (url === `/api/products/${SEED_AURORA_PRODUCT.id}/variants`) {
          return {
            ok: true,
            status: 200,
            json: async () =>
              phase === 1
                ? SEED_AURORA_PRODUCT.variants
                : [
                    { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 3 },
                    { id: "var-aurora-m", size: "M", color: "Vermelho Rubi", stock: 2 },
                  ],
          };
        }
        if (url === "/api/products") {
          return { ok: true, status: 200, json: async () => [SEED_AURORA_PRODUCT] };
        }
        return { ok: false, status: 404, json: async () => ({}) };
      })
    );

    render(
      <MemoryRouter initialEntries={[`/produto/${SEED_AURORA_PRODUCT.id}`]}>
        <AppRoutes />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/89,90/)).toBeDefined();
      expect(MockEventSource.instances.length).toBeGreaterThanOrEqual(1);
    });

    const callsAfterMount = detailCalls;

    // Evento de outro produto não dispara refetch
    MockEventSource.instances[0].emit("catalog.updated", {
      action: "updated",
      entity: "product",
      productId: "outro-produto",
    });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(detailCalls).toBe(callsAfterMount);

    // Evento do produto atual atualiza preço e estoque
    phase = 2;
    MockEventSource.instances[0].emit("stock.updated", {
      action: "updated",
      productId: SEED_AURORA_PRODUCT.id,
    });

    await waitFor(
      () => {
        expect(screen.getByText(/99,90/)).toBeDefined();
      },
      { timeout: 2000 }
    );

    // Produto ocultado exibe estado de indisponibilidade
    phase = 3;
    MockEventSource.instances[0].emit("catalog.updated", {
      action: "updated",
      entity: "product",
      productId: SEED_AURORA_PRODUCT.id,
      active: false,
    });

    await waitFor(
      () => {
        expect(screen.getByText("Produto indisponível ou não encontrado")).toBeDefined();
      },
      { timeout: 2000 }
    );
  });
});
