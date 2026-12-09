import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import type { ApiPublicProductDto } from "../services/catalogApi";
import { CART_STORAGE_KEY, FAVORITES_STORAGE_KEY } from "../services/storeStorage";
import type { CartItem, FavoriteItem } from "../types/cart";

const CATALOG_PRODUCTS_MOCK: ApiPublicProductDto[] = [
  {
    id: "prod-aurora-1",
    name: "Conjunto Renda Aurora",
    description: "Conjunto em renda floral macia.",
    price: "89.90",
    active: true,
    featured: true,
    category: { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
    images: [
      {
        id: "img-1",
        url: "https://images.unsplash.com/photo-1582533561751-ef6f6ab93a2e?auto=format&fit=crop&w=800&q=80",
        altText: "Conjunto Renda Aurora - Frente",
        position: 0,
      },
    ],
    variants: [
      { id: "var-aurora-p", size: "P", color: "Vermelho Rubi", stock: 5 },
      { id: "var-aurora-m", size: "M", color: "Preto", stock: 0 },
    ],
  },
  {
    id: "prod-esgotado-3",
    name: "Camisola Cetim Esgotada",
    description: "Camisola em cetim.",
    price: "149.90",
    active: true,
    featured: false,
    category: { id: "cat-2", name: "Camisolas", slug: "camisolas" },
    images: [],
    variants: [{ id: "var-esgotado-g", size: "G", color: "Nude", stock: 0 }],
  },
];

const FAV_AURORA: FavoriteItem = {
  productId: "prod-aurora-1",
  name: "Conjunto Renda Aurora",
  category: "Conjuntos",
  price: 89.9,
  imageAlt: "Conjunto Renda Aurora - Frente",
  variantId: "var-aurora-p",
  color: "Vermelho Rubi",
  colorHex: "#9E1B46",
  size: "P",
};

const FAV_PEROLA: FavoriteItem = {
  productId: "prod-perola-2",
  name: "Sutiã Push-Up Pérola",
  category: "Sutiãs",
  price: 59.9,
  imageAlt: "Sutiã Push-Up Pérola",
  variantId: "var-perola-m",
  color: "Branco",
  colorHex: "#FFFFFF",
  size: "M",
};

const FAV_SEM_VARIANTE: FavoriteItem = {
  productId: "prod-sem-variante",
  name: "Body Renda Sem Seleção",
  category: "Conjuntos",
  price: 129.9,
  imageAlt: "Body Renda Sem Seleção",
};

function saveFavorites(items: FavoriteItem[]) {
  window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(items));
}

function readCart(): CartItem[] {
  return JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) || "[]") as CartItem[];
}

function readFavorites(): FavoriteItem[] {
  return JSON.parse(window.localStorage.getItem(FAVORITES_STORAGE_KEY) || "[]") as FavoriteItem[];
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
}

function toastRegion() {
  return within(screen.getByRole("region", { name: "Notificações" }));
}

function favoriteCard(productId: string) {
  return within(screen.getByTestId(`favorite-card-${productId}`));
}

describe("Task #217 — Tela de Favoritos conectada ao StoreContext (/favoritos)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => CATALOG_PRODUCTS_MOCK,
      })
    );
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("exibe estado vazio sem itens hardcoded e sem botão Restaurar Favoritos", async () => {
    renderAt(ROUTES.store.favorites);

    expect(screen.getByText("Meus Favoritos")).toBeDefined();
    expect(screen.getByTestId("favorites-saved-count").textContent).toContain("0 peças salvas");
    expect(screen.getByText("Sua lista de desejos está vazia")).toBeDefined();
    expect(screen.queryByText("Restaurar Favoritos")).toBeNull();
    expect(screen.queryByText("Sutiã Renda Noir")).toBeNull();
    expect(screen.queryByText("Selecionar todos")).toBeNull();

    const addAllBtn = screen.getByRole("button", { name: /Adicionar todos à sacola/i });
    expect((addAllBtn as HTMLButtonElement).disabled).toBe(true);
  });

  it("renderiza favoritos salvos, remove um item com toast e Desfazer, e limpa favoritos com Desfazer", async () => {
    saveFavorites([FAV_AURORA, FAV_PEROLA]);
    renderAt(ROUTES.store.favorites);

    expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();
    expect(screen.getByTestId("favorite-card-prod-perola-2")).toBeDefined();
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("2");

    fireEvent.click(screen.getByLabelText("Remover Sutiã Push-Up Pérola dos favoritos"));

    await waitFor(() => {
      expect(screen.queryByTestId("favorite-card-prod-perola-2")).toBeNull();
    });
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");
    expect(toastRegion().getByText("Removido dos favoritos")).toBeDefined();
    expect(toastRegion().getByText("Sutiã Push-Up Pérola")).toBeDefined();

    // Desfazer devolve a peça à lista
    fireEvent.click(toastRegion().getByRole("button", { name: "Desfazer" }));
    await waitFor(() => {
      expect(screen.getByTestId("favorite-card-prod-perola-2")).toBeDefined();
    });
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("2");

    fireEvent.click(screen.getByRole("button", { name: "Limpar Favoritos" }));

    await waitFor(() => {
      expect(screen.getByText("Sua lista de desejos está vazia")).toBeDefined();
    });
    expect(screen.queryByTestId("store-favorites-count")).toBeNull();
    expect(readFavorites()).toEqual([]);
    expect(toastRegion().getByText("Favoritos limpos")).toBeDefined();

    fireEvent.click(toastRegion().getByRole("button", { name: "Desfazer" }));
    await waitFor(() => {
      expect(screen.getByTestId("store-favorites-count").textContent).toBe("2");
    });
    expect(readFavorites().map((fav) => fav.productId)).toEqual(["prod-aurora-1", "prod-perola-2"]);
  });

  it("favorita na vitrine com toast e, em /favoritos, adiciona todos à sacola sem redirecionar nem tirar dos favoritos", async () => {
    renderAt(ROUTES.store.catalog);

    await waitFor(() => {
      expect(screen.getByTestId("product-card-prod-aurora-1")).toBeDefined();
    });

    const card = screen.getByTestId("product-card-prod-aurora-1");
    fireEvent.click(within(card).getByLabelText("Adicionar Conjunto Renda Aurora aos favoritos"));

    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");
    expect(toastRegion().getByText("Adicionado aos favoritos")).toBeDefined();

    // Atalho "Ver favoritos" do toast leva para /favoritos
    fireEvent.click(toastRegion().getByRole("button", { name: "Ver favoritos" }));

    await waitFor(() => {
      expect(screen.getByText("Meus Favoritos")).toBeDefined();
    });
    expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Adicionar todos à sacola/i }));

    await waitFor(() => {
      expect(toastRegion().getByText("1 peça adicionada à sacola")).toBeDefined();
    });

    // Continua em /favoritos, com a peça ainda listada
    expect(screen.getByText("Meus Favoritos")).toBeDefined();
    expect(screen.queryByText("Sacola de Compras")).toBeNull();
    expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();
    expect(screen.getByTestId("store-bag-count").textContent).toBe("1");
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");

    const persistedCart = readCart();
    expect(persistedCart).toHaveLength(1);
    expect(persistedCart[0]).toMatchObject({
      productId: "prod-aurora-1",
      variantId: "var-aurora-p",
      color: "Vermelho Rubi",
      size: "P",
      unitPrice: 89.9,
      quantity: 1,
    });

    // "Ver sacola" no toast é o único caminho até a sacola
    fireEvent.click(toastRegion().getByRole("button", { name: "Ver sacola" }));
    await waitFor(() => {
      expect(screen.getByText("Sacola de Compras")).toBeDefined();
    });
  });

  it("mostra toast ao desfavoritar na vitrine", async () => {
    saveFavorites([FAV_AURORA]);
    renderAt(ROUTES.store.catalog);

    await waitFor(() => {
      expect(screen.getByTestId("product-card-prod-aurora-1")).toBeDefined();
    });

    const card = screen.getByTestId("product-card-prod-aurora-1");
    fireEvent.click(within(card).getByLabelText("Remover Conjunto Renda Aurora dos favoritos"));

    expect(screen.queryByTestId("store-favorites-count")).toBeNull();
    expect(toastRegion().getByText("Removido dos favoritos")).toBeDefined();

    fireEvent.click(toastRegion().getByRole("button", { name: "Desfazer" }));
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");
  });

  it("adiciona uma peça pelo card sem redirecionar, mantém nos favoritos e soma a quantidade ao repetir", async () => {
    saveFavorites([FAV_AURORA]);
    renderAt(ROUTES.store.favorites);

    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });

    fireEvent.click(
      favoriteCard("prod-aurora-1").getByRole("button", { name: "Adicionar à sacola" })
    );

    expect(toastRegion().getByText("Adicionado à sacola")).toBeDefined();
    expect(toastRegion().getByText("Conjunto Renda Aurora • Vermelho Rubi • P")).toBeDefined();
    expect(screen.getByText("Meus Favoritos")).toBeDefined();
    expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();
    expect(screen.getByTestId("store-bag-count").textContent).toBe("1");
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");

    fireEvent.click(
      favoriteCard("prod-aurora-1").getByRole("button", { name: "Adicionar à sacola" })
    );

    await waitFor(() => {
      expect(readCart()[0]?.quantity).toBe(2);
    });
    expect(readCart()).toHaveLength(1);
  });

  it("card segue o padrão da sacola: foto/nome levam ao produto, mostra cor, tamanho e preço", async () => {
    saveFavorites([FAV_AURORA, FAV_SEM_VARIANTE]);
    renderAt(ROUTES.store.favorites);

    const aurora = favoriteCard("prod-aurora-1");
    expect(aurora.getByLabelText("Selecionar Conjunto Renda Aurora")).toBeDefined();
    expect(aurora.getByText("Vermelho Rubi")).toBeDefined();
    expect(aurora.getByText("P")).toBeDefined();
    expect(aurora.getByText(/R\$\s?89,90/)).toBeDefined();
    expect(
      aurora
        .getByRole("link", { name: "Ver detalhes de Conjunto Renda Aurora" })
        .getAttribute("href")
    ).toBe("/produto/prod-aurora-1");
    expect(aurora.getByRole("link", { name: "Conjunto Renda Aurora" }).getAttribute("href")).toBe(
      "/produto/prod-aurora-1"
    );

    const semVariante = favoriteCard("prod-sem-variante");
    expect(semVariante.getByText("Selecione tamanho e cor na página do produto")).toBeDefined();
    fireEvent.click(semVariante.getByRole("button", { name: "Escolher tamanho e cor" }));

    await waitFor(() => {
      expect(screen.queryByText("Meus Favoritos")).toBeNull();
    });
    expect(readCart()).toEqual([]);
  });

  it("Escolher tamanho e cor abre o seletor rápido quando a peça está no catálogo", async () => {
    saveFavorites([{ ...FAV_AURORA, variantId: "var-aurora-m", color: "Preto", size: "M" }]);
    renderAt(ROUTES.store.favorites);

    await waitFor(() => {
      expect(favoriteCard("prod-aurora-1").getByText("Tamanho/cor esgotado")).toBeDefined();
    });
    fireEvent.click(
      favoriteCard("prod-aurora-1").getByRole("button", { name: "Escolher tamanho e cor" })
    );

    // Continua nos favoritos; a única variação com estoque (Vermelho Rubi / P) já vem escolhida
    const modal = within(screen.getByRole("dialog", { name: "Conjunto Renda Aurora" }));
    expect(screen.getByText("Meus Favoritos")).toBeDefined();
    expect(modal.getByTestId("quick-size-option-P").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(modal.getByRole("button", { name: "Adicionar à sacola" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readCart()).toHaveLength(1);
    expect(readCart()[0]).toMatchObject({ variantId: "var-aurora-p", size: "P", quantity: 1 });
    expect(toastRegion().getByText("Adicionado à sacola")).toBeDefined();
  });

  it("marca variação esgotada e produto esgotado conforme o catálogo", async () => {
    saveFavorites([
      { ...FAV_AURORA, variantId: "var-aurora-m", color: "Preto", size: "M" },
      {
        productId: "prod-esgotado-3",
        name: "Camisola Cetim Esgotada",
        category: "Camisolas",
        price: 149.9,
        imageAlt: "Camisola Cetim Esgotada",
        variantId: "var-esgotado-g",
        color: "Nude",
        size: "G",
      },
    ]);
    renderAt(ROUTES.store.favorites);

    await waitFor(() => {
      expect(favoriteCard("prod-aurora-1").getByText("Tamanho/cor esgotado")).toBeDefined();
    });
    expect(
      favoriteCard("prod-aurora-1").getByRole("button", { name: "Escolher tamanho e cor" })
    ).toBeDefined();

    const esgotado = favoriteCard("prod-esgotado-3");
    expect(esgotado.getByText("Esgotado")).toBeDefined();
    const unavailable = esgotado.getByRole("button", { name: "Indisponível" }) as HTMLButtonElement;
    expect(unavailable.disabled).toBe(true);

    // "Adicionar todos" não envia peças sem estoque
    fireEvent.click(screen.getByRole("button", { name: /Adicionar todos à sacola/i }));
    await waitFor(() => {
      expect(screen.getByText("Escolha o tamanho e a cor antes de adicionar")).toBeDefined();
    });
    expect(readCart()).toEqual([]);
  });

  it("permite selecionar peças e adicionar ou remover apenas as selecionadas", async () => {
    saveFavorites([FAV_AURORA, FAV_PEROLA]);
    renderAt(ROUTES.store.favorites);

    const selectAll = screen.getByRole("checkbox", {
      name: /Selecionar todos/,
    }) as HTMLInputElement;
    const perolaCheckbox = screen.getByLabelText(
      "Selecionar Sutiã Push-Up Pérola"
    ) as HTMLInputElement;

    fireEvent.click(perolaCheckbox);
    expect(perolaCheckbox.checked).toBe(true);
    expect(selectAll.checked).toBe(false);
    expect(selectAll.indeterminate).toBe(true);
    expect(screen.getByTestId("favorites-selected-count").textContent).toContain("1 selecionada");

    fireEvent.click(screen.getByRole("button", { name: /Adicionar selecionados à sacola \(1\)/i }));

    await waitFor(() => {
      expect(toastRegion().getByText("1 peça adicionada à sacola")).toBeDefined();
    });
    expect(readCart().map((item) => item.productId)).toEqual(["prod-perola-2"]);
    // Seleção é limpa depois de adicionar
    expect(perolaCheckbox.checked).toBe(false);

    fireEvent.click(selectAll);
    expect(selectAll.checked).toBe(true);
    expect(screen.getByTestId("favorites-selected-count").textContent).toContain("2 selecionadas");

    fireEvent.click(selectAll);
    expect(selectAll.checked).toBe(false);
    expect(screen.queryByTestId("favorites-selected-count")).toBeNull();

    fireEvent.click(screen.getByLabelText("Selecionar Conjunto Renda Aurora"));
    fireEvent.click(screen.getByRole("button", { name: "Remover selecionados" }));

    await waitFor(() => {
      expect(screen.queryByTestId("favorite-card-prod-aurora-1")).toBeNull();
    });
    expect(screen.getByTestId("favorite-card-prod-perola-2")).toBeDefined();
    expect(toastRegion().getByText("1 peça removida dos favoritos")).toBeDefined();

    fireEvent.click(toastRegion().getAllByRole("button", { name: "Desfazer" }).at(-1)!);
    await waitFor(() => {
      expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();
    });
  });

  it("exibe alerta quando há favorito sem variação definida ao clicar em Adicionar todos à sacola", async () => {
    saveFavorites([FAV_AURORA, FAV_SEM_VARIANTE]);
    renderAt(ROUTES.store.favorites);

    fireEvent.click(screen.getByRole("button", { name: /Adicionar todos à sacola/i }));

    await waitFor(() => {
      expect(screen.getByText("1 peça(s) adicionada(s) à sacola")).toBeDefined();
    });

    // A peça com variação entrou na sacola e as duas continuam nos favoritos
    expect(screen.getByTestId("store-bag-count").textContent).toBe("1");
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("2");
    expect(screen.getByTestId("favorite-card-prod-sem-variante")).toBeDefined();
    expect(screen.getByTestId("favorite-card-prod-aurora-1")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Ir para a Sacola →" }));
    await waitFor(() => {
      expect(screen.getByText("Sacola de Compras")).toBeDefined();
    });
  });
});
