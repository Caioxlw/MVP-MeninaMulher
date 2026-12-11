import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFICIAL_STORE_CATEGORIES, STORE_INFO } from "../config/storeConfig";
import { StoreProvider } from "../contexts/StoreContext";
import { StoreHomeScreen } from "../pages/store/StoreHomeScreen";
import { STORE_ROUTE_DESCRIPTORS } from "../routes/routes.config";
import * as catalogApi from "../services/catalogApi";

const homeDescriptor = STORE_ROUTE_DESCRIPTORS[0];

function renderHomeScreen(initialEntry = "/") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <StoreProvider>
        <Routes>
          <Route path="/" element={<StoreHomeScreen descriptor={homeDescriptor} />} />
          <Route
            path="/categoria/:slug"
            element={<div data-testid="category-route">Categoria destino</div>}
          />
        </Routes>
      </StoreProvider>
    </MemoryRouter>
  );
}

describe("StoreHomeScreen — Identidade, Nossa Essência, Contato e Categorias Oficiais (#283)", () => {
  beforeEach(() => {
    vi.spyOn(catalogApi, "fetchPublicProducts").mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renderiza descriptor.title no h1 e exibe o slogan oficial da loja", async () => {
    renderHomeScreen();

    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe(homeDescriptor.title);
    expect(screen.getByText(STORE_INFO.slogan)).toBeDefined();

    await waitFor(() => {
      expect(screen.queryByTestId("home-catalog-loading")).toBeNull();
    });
  });

  it("exibe a seção Nossa Essência com destaques reais e sem números fictícios antigos", async () => {
    renderHomeScreen();

    expect(screen.getByText(/Nossa Essência/i)).toBeDefined();
    expect(screen.getByText(/Completando 8 anos de mercado em janeiro/i)).toBeDefined();
    expect(screen.getByText(/Belo Jardim e região/i)).toBeDefined();
    expect(screen.getByText(/38 ao 52/i)).toBeDefined();

    const heroLogo = screen.getByTestId("home-hero-logo");
    expect(within(heroLogo).getByRole("img").getAttribute("src")).toBe("/logo-menina-mulher.png");
    expect(screen.queryByTestId("home-hero-product")).toBeNull();

    const essenceLogo = screen.getByTestId("essence-brand-logo");
    expect(essenceLogo.getAttribute("src")).toBe("/logo-menina-mulher.png");
    expect(screen.queryByText("MM")).toBeNull();

    expect(screen.queryByText(/\+5\.000/)).toBeNull();
    expect(screen.queryByText(/DESDE 2021/i)).toBeNull();
    expect(screen.queryByText(/4\.9 \/ 5/)).toBeNull();

    await waitFor(() => {
      expect(screen.queryByTestId("home-catalog-loading")).toBeNull();
    });
  });

  it("não repete no início o contato que já está no rodapé, nem traz número fictício", async () => {
    renderHomeScreen();

    // Endereço, horário, pagamento e WhatsApp ficam só no rodapé da loja (enxugado no PBI #348)
    expect(screen.queryByText(/VISITA & CONTATO/i)).toBeNull();
    expect(screen.queryByText("Canais Diretos de Atendimento")).toBeNull();
    expect(screen.queryByText(STORE_INFO.address)).toBeNull();

    expect(screen.queryByText(/\(11\) 98765-4321/)).toBeNull();
    expect(document.body.innerHTML).not.toContain("5511987654321");
    expect(screen.queryByText(/@gmail\.com|@hotmail\.com|chave pix:/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /Falar com a Dona da Loja/i })).toBeNull();

    await waitFor(() => {
      expect(screen.queryByTestId("home-catalog-loading")).toBeNull();
    });
  });

  it("Task #319 — exibe carrossel horizontal de categorias com foto aleatória de produto da categoria e fallback", async () => {
    vi.spyOn(catalogApi, "fetchPublicProducts").mockResolvedValueOnce([
      {
        id: "prod-babydoll",
        name: "Baby Doll Cetim Noite",
        category: "Baby Doll",
        categorySlug: "baby-doll",
        subtitle: "Cetim macio",
        price: 74.9,
        imageUrl: "https://cdn.example.com/babydoll.jpg",
        imageAlt: "Baby Doll Cetim",
        images: [],
        featured: false,
        variants: [],
        sizes: ["P"],
        colors: ["#F5CCD0"],
        colorNames: ["Rosa Chá"],
        stockStatus: "available",
      },
      {
        id: "prod-conjunto",
        name: "Conjunto Renda Aurora",
        category: "Conjunto lingerie com bojo",
        categorySlug: "conjunto-lingerie-com-bojo",
        subtitle: "Renda floral",
        price: 89.9,
        imageUrl: "",
        imageAlt: "Conjunto",
        images: [],
        featured: false,
        variants: [],
        sizes: ["P"],
        colors: ["#9E1B46"],
        colorNames: ["Vermelho Rubi"],
        stockStatus: "available",
      },
    ]);

    renderHomeScreen("/");

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Baby Doll Cetim Noite" })).toBeDefined();
    });

    expect(screen.queryByLabelText("Categorias em destaque")).toBeNull();
    expect(screen.queryByText(/SENSUALIDADE & CUIDADO/i)).toBeNull();
    expect(screen.queryByText("Frete Facilitado")).toBeNull();

    const carousel = screen.getByTestId("category-carousel");
    // Apenas categorias com produto ativo aparecem no carrossel
    const babyDollLink = carousel.querySelector('a[href="/categoria/baby-doll"]') as HTMLElement;
    expect(babyDollLink).not.toBeNull();
    const babyDollImg = within(babyDollLink).getByRole("img");
    expect(babyDollImg.getAttribute("src")).toBe("https://cdn.example.com/babydoll.jpg");

    const comBojoLink = carousel.querySelector(
      'a[href="/categoria/conjunto-lingerie-com-bojo"]'
    ) as HTMLElement;
    expect(comBojoLink).not.toBeNull();
    expect(within(comBojoLink).queryByRole("img")).toBeNull();
    expect(
      within(comBojoLink).getByTestId("category-fallback-conjunto-lingerie-com-bojo")
    ).toBeDefined();

    expect(carousel.querySelector('a[href="/categoria/sex-shop"]')).toBeNull();
  });

  it("oculta banner e carrossel na busca (?q=), mantém Nossa Essência e permite fechar banner no X", async () => {
    vi.spyOn(catalogApi, "fetchPublicProducts").mockResolvedValue([
      {
        id: "prod-babydoll",
        name: "Baby Doll Cetim Noite",
        category: "Baby Doll",
        categorySlug: "baby-doll",
        subtitle: "Cetim macio",
        price: 74.9,
        imageUrl: "https://cdn.example.com/babydoll.jpg",
        imageAlt: "Baby Doll Cetim",
        images: [],
        featured: false,
        variants: [],
        sizes: ["P"],
        colors: ["#F5CCD0"],
        colorNames: ["Rosa Chá"],
        stockStatus: "available",
      },
      {
        id: "prod-conjunto",
        name: "Conjunto Renda Aurora",
        category: "Conjunto lingerie com bojo",
        categorySlug: "conjunto-lingerie-com-bojo",
        subtitle: "Renda floral",
        price: 89.9,
        imageUrl: "",
        imageAlt: "Conjunto",
        images: [],
        featured: false,
        variants: [],
        sizes: ["P"],
        colors: ["#9E1B46"],
        colorNames: ["Vermelho Rubi"],
        stockStatus: "available",
      },
    ]);

    const { unmount } = renderHomeScreen("/?q=baby");
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Baby Doll Cetim Noite" })).toBeDefined();
    });
    expect(screen.queryByRole("heading", { name: "Conjunto Renda Aurora" })).toBeNull();
    expect(screen.queryByTestId("home-hero-logo")).toBeNull();
    expect(screen.queryByTestId("category-carousel")).toBeNull();
    expect(screen.getByText(/Nossa Essência/i)).toBeDefined();
    unmount();

    renderHomeScreen("/");
    await waitFor(() => {
      expect(screen.getByTestId("home-hero-logo")).toBeDefined();
    });
    fireEvent.click(screen.getByRole("button", { name: "Fechar banner" }));
    expect(screen.queryByTestId("home-hero-logo")).toBeNull();
    expect(screen.getByTestId("category-carousel")).toBeDefined();
  });

  it("mantém os estados de carregamento e erro da API do catálogo", async () => {
    vi.spyOn(catalogApi, "fetchPublicProducts").mockRejectedValueOnce(new Error("Falha de rede"));

    renderHomeScreen();
    expect(screen.getByTestId("home-catalog-loading")).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText(/Catálogo indisponível no momento/i)).toBeDefined();
      expect(screen.getByText(/Falha de rede/i)).toBeDefined();
    });
  });
});
