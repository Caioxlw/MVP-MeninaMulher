import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import type { ApiPublicProductDto } from "../services/catalogApi";
import { CART_STORAGE_KEY } from "../services/storeStorage";
import type { CartItem } from "../types/cart";

const PRODUCT_LUNA: ApiPublicProductDto = {
  id: "prod-luna",
  name: "Conjunto Luna",
  description: "Conjunto em microfibra.",
  price: "99.90",
  active: true,
  featured: true,
  category: { id: "cat-1", name: "Conjuntos", slug: "conjuntos" },
  images: [
    {
      id: "img-luna-rosa",
      url: "https://example.com/luna-rosa.webp",
      altText: "Conjunto Luna Rosa",
      color: "Rosa",
      position: 0,
    },
    {
      id: "img-luna-preto",
      url: "https://example.com/luna-preto.webp",
      altText: "Conjunto Luna Preto",
      color: "Preto",
      position: 1,
    },
  ],
  variants: [
    { id: "var-luna-rosa-p", size: "P", color: "Rosa", stock: 3 },
    { id: "var-luna-rosa-m", size: "M", color: "Rosa", stock: 1 },
    { id: "var-luna-rosa-g", size: "G", color: "Rosa", stock: 0 },
    { id: "var-luna-preto-m", size: "M", color: "Preto", stock: 4 },
    { id: "var-luna-nude-p", size: "P", color: "Nude", stock: 0 },
  ],
};

function readCart(): CartItem[] {
  return JSON.parse(window.localStorage.getItem(CART_STORAGE_KEY) || "[]") as CartItem[];
}

async function openQuickAdd() {
  render(
    <MemoryRouter initialEntries={[ROUTES.store.catalog]}>
      <AppRoutes />
    </MemoryRouter>
  );
  const card = within(await screen.findByTestId("product-card-prod-luna"));
  fireEvent.click(card.getByRole("button", { name: /Adicionar à sacola/i }));
  return within(screen.getByRole("dialog", { name: "Conjunto Luna" }));
}

describe("Task #321 — Seletor rápido de variação nos cards (QuickAddToBagModal)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        const body = url.endsWith("/variants")
          ? PRODUCT_LUNA.variants
          : url.includes("/products/prod-luna")
            ? PRODUCT_LUNA
            : [PRODUCT_LUNA];
        return { ok: true, status: 200, json: async () => body };
      })
    );
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("o botão do card abre o seletor sem sair do catálogo e exige escolher o tamanho", async () => {
    const modal = await openQuickAdd();

    // Continua no catálogo, com a primeira cor disponível já escolhida
    expect(screen.getByTestId("product-card-prod-luna")).toBeDefined();
    expect(
      modal.getByRole("button", { name: /Cor Rosa - Disponível/i }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(
      modal.getByRole("button", { name: /Cor Nude - Esgotado/i }).hasAttribute("disabled")
    ).toBe(true);
    expect(modal.getByAltText("Conjunto Luna Rosa").getAttribute("src")).toBe(
      "https://example.com/luna-rosa.webp"
    );

    // Rosa tem dois tamanhos disponíveis: nenhum vem escolhido
    const addBtn = modal.getByRole("button", { name: "Adicionar à sacola" }) as HTMLButtonElement;
    expect(addBtn.disabled).toBe(true);
    expect(modal.getByTestId("quick-add-hint")).toBeDefined();
    expect(modal.getByTestId("quick-size-option-G").hasAttribute("disabled")).toBe(true);

    fireEvent.click(modal.getByTestId("quick-size-option-P"));
    expect(addBtn.disabled).toBe(false);
    expect(modal.getByTestId("quick-add-stock").textContent).toContain("3 unidades disponíveis");
    expect(modal.queryByTestId("quick-add-hint")).toBeNull();
  });

  it("limita a quantidade ao estoque, adiciona à sacola, fecha e mostra o toast com Ver sacola", async () => {
    const modal = await openQuickAdd();
    fireEvent.click(modal.getByTestId("quick-size-option-P"));

    const increase = modal.getByRole("button", { name: "Aumentar quantidade de Conjunto Luna" });
    fireEvent.click(increase);
    fireEvent.click(increase);
    const qtyInput = modal.getByLabelText("Quantidade de Conjunto Luna") as HTMLInputElement;
    expect(qtyInput.value).toBe("3");
    expect(increase.hasAttribute("disabled")).toBe(true);

    // Digitar acima do estoque ajusta para o máximo
    fireEvent.change(qtyInput, { target: { value: "9" } });
    fireEvent.keyDown(qtyInput, { key: "Enter" });
    expect(qtyInput.value).toBe("3");

    fireEvent.click(modal.getByRole("button", { name: "Adicionar à sacola" }));

    expect(screen.queryByRole("dialog", { name: "Conjunto Luna" })).toBeNull();
    expect(readCart()).toHaveLength(1);
    expect(readCart()[0]).toMatchObject({
      productId: "prod-luna",
      variantId: "var-luna-rosa-p",
      color: "Rosa",
      size: "P",
      quantity: 3,
      unitPrice: 99.9,
      imageUrl: "https://example.com/luna-rosa.webp",
    });

    const toast = within(screen.getByTestId("store-toast"));
    expect(toast.getByText("Adicionado à sacola")).toBeDefined();
    expect(toast.getByText("3x Conjunto Luna • Rosa • P")).toBeDefined();
    fireEvent.click(toast.getByRole("button", { name: "Ver sacola" }));
    await waitFor(() => {
      expect(screen.getByText("Conjunto Luna")).toBeDefined();
      expect(screen.queryByTestId("product-card-prod-luna")).toBeNull();
    });
  });

  it("ao trocar de cor troca a foto, volta a quantidade para 1 e escolhe o tamanho único", async () => {
    const modal = await openQuickAdd();
    fireEvent.click(modal.getByTestId("quick-size-option-M"));
    expect(modal.getByTestId("quick-add-stock").textContent).toContain("1 unidade disponível");

    fireEvent.click(modal.getByRole("button", { name: /Cor Preto - Disponível/i }));

    expect(modal.getByAltText("Conjunto Luna Preto").getAttribute("src")).toBe(
      "https://example.com/luna-preto.webp"
    );
    // Preto só tem o M: vem escolhido
    expect(modal.getByTestId("quick-size-option-M").getAttribute("aria-pressed")).toBe("true");
    expect(modal.getByTestId("quick-add-stock").textContent).toContain("4 unidades disponíveis");
    expect((modal.getByLabelText("Quantidade de Conjunto Luna") as HTMLInputElement).value).toBe(
      "1"
    );

    fireEvent.click(modal.getByRole("button", { name: "Adicionar à sacola" }));
    expect(readCart()[0]).toMatchObject({ variantId: "var-luna-preto-m", quantity: 1 });
  });

  it("Ver detalhes leva à página do produto e fechar não adiciona nada", async () => {
    let modal = await openQuickAdd();
    fireEvent.click(modal.getByRole("button", { name: "Fechar janela modal" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readCart()).toEqual([]);

    fireEvent.click(
      within(screen.getByTestId("product-card-prod-luna")).getByRole("button", {
        name: /Adicionar à sacola/i,
      })
    );
    modal = within(screen.getByRole("dialog", { name: "Conjunto Luna" }));
    fireEvent.click(modal.getByRole("button", { name: "Ver detalhes" }));

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "Conjunto Luna" })).toBeDefined();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readCart()).toEqual([]);
  });
});
