import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLayout } from "../components/layout/AdminLayout";
import { StoreLayout } from "../components/layout/StoreLayout";
import { OFFICIAL_STORE_CATEGORIES, STORE_INFO } from "../config/storeConfig";
import { StoreProvider, useCart, useFavorites } from "../contexts/StoreContext";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";

function DynamicStoreControls() {
  const { addToCart, removeFromCart } = useCart();
  const { toggleFavorite } = useFavorites();

  return (
    <div>
      <button
        type="button"
        onClick={() =>
          addToCart(
            {
              productId: "prod-1",
              variantId: "var-1",
              name: "Conjunto Renda Aurora",
              category: "Conjuntos",
              color: "Vermelho Rubi",
              colorHex: "#9E1B46",
              size: "M",
              unitPrice: 89.9,
              imageAlt: "Conjunto Renda Aurora",
            },
            2
          )
        }
      >
        Adicionar 2 à sacola
      </button>
      <button type="button" onClick={() => removeFromCart("prod-1-var-1")}>
        Remover da sacola
      </button>
      <button
        type="button"
        onClick={() =>
          toggleFavorite({
            productId: "prod-1",
            name: "Conjunto Renda Aurora",
            category: "Conjuntos",
            price: 89.9,
            imageAlt: "Conjunto Renda Aurora",
          })
        }
      >
        Alternar favorito
      </button>
    </div>
  );
}

describe("Task #114 — Layouts Responsivos da Loja e do Painel Administrativo", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    window.localStorage.clear();
    clearAdminSession();
    vi.restoreAllMocks();
    cleanup();
  });
  it("deve renderizar o cabeçalho da loja com menu, busca, favoritos e sacola com contador, além do rodapé", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreLayout bagCount={5} favoritesCount={3}>
          <div>Conteúdo da Loja</div>
        </StoreLayout>
      </MemoryRouter>
    );

    expect(screen.getByLabelText("Abrir menu de navegação")).toBeDefined();
    expect(screen.getByPlaceholderText("Buscar peças...")).toBeDefined();
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("3");
    expect(screen.getByTestId("store-bag-count").textContent).toBe("5");
    expect(screen.getByLabelText("Rodapé da loja")).toBeDefined();
    expect(screen.getByText("Compra 100% Protegida via WhatsApp")).toBeDefined();
  });

  it("deve abrir e fechar o Menu Gaveta Mobile da loja exibindo as 9 categorias oficiais, Guia de Medidas e botão do WhatsApp real", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreLayout bagCount={4} favoritesCount={8}>
          <div>Conteúdo da Loja</div>
        </StoreLayout>
      </MemoryRouter>
    );

    const openMenuButton = screen.getByLabelText("Abrir menu de navegação");
    fireEvent.click(openMenuButton);

    const drawer = screen.getByRole("dialog", { name: "Menu de navegação da loja" });
    expect(drawer).toBeDefined();
    expect(screen.getByText("Bem-vinda à Menina Mulher")).toBeDefined();

    for (const category of OFFICIAL_STORE_CATEGORIES) {
      const catLink = drawer.querySelector(`a[href="/categoria/${category.slug}"]`);
      expect(catLink).not.toBeNull();
      expect(catLink?.textContent).toContain(category.name);
    }

    const whatsappLink = drawer.querySelector(`a[href="${STORE_INFO.whatsappUrl}"]`);
    expect(whatsappLink).not.toBeNull();
    expect(screen.getByText("Fale com a dona da loja")).toBeDefined();
    expect(drawer.textContent).toContain(STORE_INFO.hours);

    const closeMenuButton = screen.getByLabelText("Fechar menu de navegação");
    fireEvent.click(closeMenuButton);

    expect(screen.queryByRole("dialog", { name: "Menu de navegação da loja" })).toBeNull();
  });

  it("Task #232 — deve exibir navegação desktop responsiva com dropdown acessível para as 9 categorias oficiais sem links legados", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreLayout>
          <div>Conteúdo da Loja</div>
        </StoreLayout>
      </MemoryRouter>
    );

    const desktopNav = screen.getByLabelText("Navegação principal da loja");
    const navLinks = Array.from(desktopNav.querySelectorAll("a"));
    expect(navLinks.some((a) => a.textContent?.includes("Início"))).toBe(true);
    expect(navLinks.some((a) => a.textContent?.includes("Catálogo"))).toBe(true);
    expect(navLinks.some((a) => a.textContent?.includes("Guia de Medidas"))).toBe(true);

    for (const link of navLinks) {
      expect(link.className).toContain("whitespace-nowrap");
    }

    const categoriesTrigger = screen.getByRole("button", { name: /Categorias/i });
    expect(categoriesTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(categoriesTrigger.className).toContain("whitespace-nowrap");

    fireEvent.click(categoriesTrigger);
    expect(categoriesTrigger.getAttribute("aria-expanded")).toBe("true");

    for (const category of OFFICIAL_STORE_CATEGORIES) {
      const dropdownLink = desktopNav.querySelector(`a[href="/categoria/${category.slug}"]`);
      expect(dropdownLink).not.toBeNull();
      expect(dropdownLink?.textContent).toContain(category.name);
    }

    fireEvent.keyDown(desktopNav, { key: "Escape" });
    expect(categoriesTrigger.getAttribute("aria-expanded")).toBe("false");
  });

  it("Task #232 — deve exibir rodapé com endereço real, horário, WhatsApp, Instagram e formas de pagamento sem dados antigos ou sensíveis", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreLayout>
          <div>Conteúdo da Loja</div>
        </StoreLayout>
      </MemoryRouter>
    );

    const footer = screen.getByLabelText("Rodapé da loja");
    expect(footer.textContent).toContain(STORE_INFO.address);
    expect(footer.textContent).toContain(STORE_INFO.hours);
    expect(footer.textContent).toContain(STORE_INFO.whatsappDisplay);
    expect(footer.textContent).toContain(STORE_INFO.instagram);
    expect(footer.textContent).toContain(STORE_INFO.paymentMethods);

    const footerWhatsappLink = footer.querySelector(`a[href="${STORE_INFO.whatsappUrl}"]`);
    expect(footerWhatsappLink).not.toBeNull();
    // Rodapé enxuto: as categorias ficam no menu do topo, na gaveta e no carrossel
    expect(footer.querySelector('a[href^="/categoria/"]')).toBeNull();

    expect(document.body.textContent).not.toContain("(11) 98765-4321");
    expect(document.body.textContent).not.toContain("contato@meninamulher.com.br");
    expect(document.body.innerHTML).not.toContain("5511987654321");
    expect(document.body.innerHTML).not.toContain('href="/categoria/partes-de-cima"');
    expect(document.body.innerHTML).not.toContain('href="/categoria/partes-de-baixo"');
    expect(document.body.innerHTML).not.toContain('href="/categoria/conjuntos"');
    expect(screen.queryByText(/chave pix/i)).toBeNull();
  });

  it("deve renderizar o layout do painel com navegação inferior no celular e menu lateral no computador, destacando a seção atual", () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={[ROUTES.admin.products]}>
        <AdminLayout pendingOrdersCount={4}>
          <div>Tela de Produtos</div>
        </AdminLayout>
      </MemoryRouter>
    );

    const sidebarDashboard = screen.getByTestId("admin-sidebar-link-dashboard");
    const sidebarProducts = screen.getByTestId("admin-sidebar-link-products");
    const sidebarOrders = screen.getByTestId("admin-sidebar-link-orders");
    const bottomDashboard = screen.getByTestId("admin-bottom-link-dashboard");
    const bottomProducts = screen.getByTestId("admin-bottom-link-products");
    const bottomStock = screen.getByTestId("admin-bottom-link-stock");

    expect(sidebarProducts.getAttribute("aria-current")).toBe("page");
    expect(bottomProducts.getAttribute("aria-current")).toBe("page");
    expect(sidebarDashboard.getAttribute("aria-current")).toBeNull();
    expect(bottomDashboard.getAttribute("aria-current")).toBeNull();
    expect(sidebarOrders.getAttribute("aria-current")).toBeNull();
    expect(bottomStock.getAttribute("aria-current")).toBeNull();
    expect(screen.getByTestId("admin-bottom-badge-orders").textContent).toBe("4");
    expect(screen.getByText("Sair do Painel")).toBeDefined();

    unmount();

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.root]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByTestId("admin-sidebar-link-dashboard").getAttribute("aria-current")).toBe(
      "page"
    );
    expect(screen.getByTestId("admin-bottom-link-dashboard").getAttribute("aria-current")).toBe(
      "page"
    );
    expect(screen.getByTestId("admin-sidebar-link-orders").getAttribute("aria-current")).toBeNull();

    cleanup();

    render(
      <MemoryRouter initialEntries={[ROUTES.admin.stock]}>
        <AppRoutes />
      </MemoryRouter>
    );

    expect(screen.getByTestId("admin-sidebar-link-stock").getAttribute("aria-current")).toBe(
      "page"
    );
    expect(screen.getByTestId("admin-bottom-link-stock").getAttribute("aria-current")).toBe("page");
  });

  it("Task #216 — deve atualizar dinamicamente os badges de Favoritos e Sacola pelo StoreContext e ocultá-los quando zerados", () => {
    window.localStorage.clear();

    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreProvider>
          <StoreLayout>
            <DynamicStoreControls />
          </StoreLayout>
        </StoreProvider>
      </MemoryRouter>
    );

    expect(screen.queryByTestId("store-bag-count")).toBeNull();
    expect(screen.queryByTestId("store-favorites-count")).toBeNull();
    expect(screen.getByLabelText("Sacola de compras (0 itens)")).toBeDefined();
    expect(screen.getByLabelText("Favoritos (0 itens)")).toBeDefined();

    fireEvent.click(screen.getByText("Adicionar 2 à sacola"));
    expect(screen.getByTestId("store-bag-count").textContent).toBe("2");
    expect(screen.getByLabelText("Sacola de compras (2 itens)")).toBeDefined();

    fireEvent.click(screen.getByText("Alternar favorito"));
    expect(screen.getByTestId("store-favorites-count").textContent).toBe("1");
    expect(screen.getByLabelText("Favoritos (1 itens)")).toBeDefined();

    fireEvent.click(screen.getByLabelText("Abrir menu de navegação"));
    expect(screen.getByTestId("drawer-favorites-count").textContent).toBe("1");
    fireEvent.click(screen.getByLabelText("Fechar menu de navegação"));

    fireEvent.click(screen.getByText("Remover da sacola"));
    fireEvent.click(screen.getByText("Alternar favorito"));
    expect(screen.queryByTestId("store-bag-count")).toBeNull();
    expect(screen.queryByTestId("store-favorites-count")).toBeNull();
  });

  it("Task #319 — mantém a barra de busca mobile sempre visível e conecta a busca via ?q= no catálogo", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.bag]}>
        <StoreLayout>
          <Routes>
            <Route path={ROUTES.store.bag} element={<div>Sacola</div>} />
            <Route
              path={ROUTES.store.catalog}
              element={<div data-testid="catalog-dest">Catálogo</div>}
            />
          </Routes>
        </StoreLayout>
      </MemoryRouter>
    );

    expect(screen.queryByLabelText("Alternar barra de busca")).toBeNull();
    const mobileSearchInput = screen.getByLabelText(
      "Buscar peças no catálogo mobile"
    ) as HTMLInputElement;
    expect(mobileSearchInput).toBeDefined();
    expect(mobileSearchInput.className).toContain("search-no-native-cancel");
    expect((screen.getByLabelText("Buscar peças") as HTMLInputElement).className).toContain(
      "search-no-native-cancel"
    );

    const blurSpy = vi.spyOn(mobileSearchInput, "blur");
    fireEvent.change(mobileSearchInput, { target: { value: "Sutiã" } });
    fireEvent.submit(mobileSearchInput.closest("form")!);
    expect(blurSpy).toHaveBeenCalledTimes(1);

    expect(screen.getByTestId("catalog-dest")).toBeDefined();
    expect(
      (screen.getByLabelText("Buscar peças no catálogo mobile") as HTMLInputElement).value
    ).toBe("Sutiã");
  });

  it("Task #319 — bloqueia rolagem e interações do fundo enquanto o menu gaveta mobile está aberto", () => {
    render(
      <MemoryRouter initialEntries={[ROUTES.store.home]}>
        <StoreLayout>
          <div data-testid="store-main-content">Conteúdo da Loja</div>
        </StoreLayout>
      </MemoryRouter>
    );

    const openMenuButton = screen.getByLabelText("Abrir menu de navegação");
    fireEvent.click(openMenuButton);

    expect(document.body.style.overflow).toBe("hidden");
    expect(document.documentElement.style.overflow).toBe("hidden");
    const mainEl = screen.getByTestId("store-main-content").closest("main");
    expect(mainEl?.closest("[aria-hidden='true']")).not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Menu de navegação da loja" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("Task #319 — inicia no topo ao navegar para uma nova rota e restaura o scroll ao voltar (POP)", async () => {
    const scrollToSpy = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    let currentScrollY = 0;
    Object.defineProperty(window, "scrollY", {
      configurable: true,
      get: () => currentScrollY,
    });

    function ScrollTestControls() {
      const navigate = useNavigate();
      return (
        <div>
          <button type="button" onClick={() => navigate("/produto/1")}>
            Abrir Produto
          </button>
          <button type="button" onClick={() => navigate(-1)}>
            Voltar
          </button>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={["/"]}>
        <StoreLayout>
          <Routes>
            <Route path="/" element={<ScrollTestControls />} />
            <Route path="/produto/:id" element={<ScrollTestControls />} />
          </Routes>
        </StoreLayout>
      </MemoryRouter>
    );

    currentScrollY = 420;
    fireEvent.scroll(window);

    scrollToSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Abrir Produto" }));

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith(0, 0);
    });

    scrollToSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Voltar" }));

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith(0, 420);
    });
  });
});
