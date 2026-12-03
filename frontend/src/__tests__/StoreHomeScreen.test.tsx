import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OFFICIAL_STORE_CATEGORIES, STORE_INFO } from "../config/storeConfig";
import { StoreProvider } from "../contexts/StoreContext";
import { StoreHomeScreen } from "../pages/store/StoreHomeScreen";
import { STORE_ROUTE_DESCRIPTORS } from "../routes/routes.config";
import * as catalogApi from "../services/catalogApi";

const homeDescriptor = STORE_ROUTE_DESCRIPTORS[0];

function renderHomeScreen() {
  return render(
    <MemoryRouter initialEntries={["/"]}>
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

    expect(screen.queryByText(/\+5\.000/)).toBeNull();
    expect(screen.queryByText(/DESDE 2021/i)).toBeNull();
    expect(screen.queryByText(/4\.9 \/ 5/)).toBeNull();

    await waitFor(() => {
      expect(screen.queryByTestId("home-catalog-loading")).toBeNull();
    });
  });

  it("exibe atendimento e contato com endereço, horário, pagamento real e WhatsApp oficial sem número fictício", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderHomeScreen();

    expect(screen.getByText(STORE_INFO.address)).toBeDefined();
    expect(screen.getByText(STORE_INFO.hours)).toBeDefined();
    expect(screen.getByText(STORE_INFO.paymentMethods)).toBeDefined();
    expect(screen.getByText(STORE_INFO.whatsappDisplay)).toBeDefined();

    expect(screen.queryByText(/\(11\) 98765-4321/)).toBeNull();
    expect(screen.queryByText(/5511987654321/)).toBeNull();
    expect(screen.queryByText(/@gmail\.com|@hotmail\.com|chave pix:/i)).toBeNull();

    const whatsappButton = screen.getByRole("button", { name: /Falar com a Dona da Loja/i });
    fireEvent.click(whatsappButton);
    expect(openSpy).toHaveBeenCalledWith(STORE_INFO.whatsappUrl, "_blank");

    await waitFor(() => {
      expect(screen.queryByTestId("home-catalog-loading")).toBeNull();
    });
  });

  it("renderiza Categorias em Destaque usando OFFICIAL_STORE_CATEGORIES e navega para /categoria/:slug", async () => {
    renderHomeScreen();

    for (const category of OFFICIAL_STORE_CATEGORIES) {
      expect(screen.getByText(category.name)).toBeDefined();
    }

    const firstCategoryButton = screen.getByRole("button", {
      name: new RegExp(OFFICIAL_STORE_CATEGORIES[0].name, "i"),
    });
    fireEvent.click(firstCategoryButton);
    expect(screen.getByTestId("category-route")).toBeDefined();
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
