import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui";
import { StoreProvider } from "../contexts/StoreContext";
import { StoreBagScreen } from "../pages/store/StoreBagScreen";
import { ROUTES, STORE_ROUTE_DESCRIPTORS } from "../routes/routes.config";
import { CART_STORAGE_KEY } from "../services/storeStorage";
import type { CartItem } from "../types/cart";

const BAG_DESCRIPTOR = STORE_ROUTE_DESCRIPTORS.find((d) => d.path === ROUTES.store.bag)!;

const SAMPLE_ITEMS: CartItem[] = [
  {
    id: "sutia-renda-noir-var-1",
    productId: "sutia-renda-noir",
    variantId: "var-1",
    name: "Sutiã Renda Floral",
    category: "Partes de Cima",
    color: "Preto",
    colorHex: "#23101B",
    size: "P",
    unitPrice: 119.9,
    quantity: 1,
    imageUrl: "https://cdn.example.com/sutia-preto.jpg",
    imageAlt: "Sutiã Renda Floral Preto",
  },
  {
    id: "calcinha-algodao-doce-var-2",
    productId: "calcinha-algodao-doce",
    variantId: "var-2",
    name: "Calcinha Algodão Doce",
    category: "Partes de Baixo",
    color: "Rosa",
    colorHex: "#F5CCD0",
    size: "M",
    unitPrice: 39.9,
    quantity: 2,
    imageAlt: "Calcinha Algodão Doce Rosa",
  },
];

function renderBagScreen(initialItems: CartItem[] = []) {
  localStorage.clear();
  if (initialItems.length > 0) {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(initialItems));
  }

  return render(
    <MemoryRouter initialEntries={[ROUTES.store.bag]}>
      <StoreProvider>
        <ToastProvider>
          <Routes>
            <Route
              path={ROUTES.store.bag}
              element={<StoreBagScreen descriptor={BAG_DESCRIPTOR} />}
            />
            <Route
              path={ROUTES.store.home}
              element={<div data-testid="store-home">Catálogo</div>}
            />
          </Routes>
        </ToastProvider>
      </StoreProvider>
    </MemoryRouter>
  );
}

describe("Issue #220, PBI #24 & PBI #25 — StoreBagScreen (/sacola)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("exibe EmptyState sem botão de demonstração e redireciona para o catálogo quando a sacola está vazia", () => {
    renderBagScreen([]);

    expect(screen.getByTestId("empty-state")).toBeDefined();
    expect(screen.getByText("Sua sacola está vazia")).toBeDefined();
    expect(screen.queryByText("Restaurar Peças de Demonstração")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Explorar Catálogo" }));
    expect(screen.getByTestId("store-home")).toBeDefined();
  });

  it("renderiza os itens reais da sacola com imagem, fallback visual, variações, preços e totais", () => {
    renderBagScreen(SAMPLE_ITEMS);

    expect(screen.getByText("3 itens selecionados")).toBeDefined();
    expect(screen.queryByText("Seus itens ficam salvos no seu navegador!")).toBeNull();
    expect(screen.queryByText("Compra direta sem cadastro • Pedido 100% via WhatsApp")).toBeNull();
    expect(screen.getByText("Sutiã Renda Floral")).toBeDefined();
    expect(screen.getByText("Calcinha Algodão Doce")).toBeDefined();

    const img = screen.getByRole("img", { name: "Sutiã Renda Floral Preto" });
    expect(img.getAttribute("src")).toBe("https://cdn.example.com/sutia-preto.jpg");
    expect(screen.getByText("Partes de Baixo")).toBeDefined();

    expect(screen.getByText("Preto")).toBeDefined();
    expect(screen.getByText("Rosa")).toBeDefined();
    expect(screen.getByText("Subtotal (3 peças)")).toBeDefined();
    expect(screen.getAllByText(/199,70/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/79,80/).length).toBeGreaterThanOrEqual(1);

    fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "Sutiã Renda Floral Preto" })).toBeNull();
    expect(screen.getByText("Partes de Cima")).toBeDefined();
  });

  it("atualiza quantidades via botões acessíveis (+ e -) e remove item ao zerar ou clicar na lixeira", () => {
    renderBagScreen(SAMPLE_ITEMS);

    const increaseBtn = screen.getByRole("button", {
      name: "Aumentar quantidade de Sutiã Renda Floral",
    });
    const decreaseBtn = screen.getByRole("button", {
      name: "Diminuir quantidade de Sutiã Renda Floral",
    });
    const removeBtn = screen.getByRole("button", {
      name: "Remover Calcinha Algodão Doce da sacola",
    });

    expect(increaseBtn.className).toContain("touch-target");
    expect(decreaseBtn.className).toContain("touch-target");
    expect(removeBtn.className).toContain("touch-target");

    fireEvent.click(increaseBtn);
    expect(screen.getByText("4 itens selecionados")).toBeDefined();
    expect(screen.getAllByText(/319,60/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(decreaseBtn);
    expect(screen.getByText("3 itens selecionados")).toBeDefined();

    fireEvent.click(decreaseBtn);
    expect(screen.queryByText("Sutiã Renda Floral")).toBeNull();
    expect(screen.getByText("2 itens selecionados")).toBeDefined();

    fireEvent.click(removeBtn);
    expect(screen.getByTestId("empty-state")).toBeDefined();
  });

  it("exibe modal de confirmação ao clicar em Limpar sacola e esvazia apenas ao confirmar", () => {
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: "Limpar sacola" }));
    expect(screen.getByRole("dialog", { name: "Limpar sacola?" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("Sutiã Renda Floral")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Limpar sacola" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, limpar sacola" }));
    expect(screen.getByTestId("empty-state")).toBeDefined();
  });

  it("redireciona para o WhatsApp em 1 toque com a mensagem preenchida, avança o número do pedido e exibe confirmação pós-envio com cópia (PBI #25 — RF09, RNF03)", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderBagScreen(SAMPLE_ITEMS);

    expect(screen.getByText("A definir no WhatsApp")).toBeDefined();
    expect(screen.queryByText(/Retirada na loja/)).toBeNull();
    expect(screen.queryByText(/Entrega \/ Motoboy/)).toBeNull();

    expect(screen.getByTestId("whatsapp-order-number").textContent).toContain("Pedido #1001");
    const previewBox = screen.getByTestId("whatsapp-order-preview");
    expect(previewBox.textContent).toContain("Pedido: #1001");
    expect(previewBox.textContent).toContain("Quantidade total: 3 peças");

    fireEvent.change(screen.getByPlaceholderText("Ex.: Amanda Ferreira"), {
      target: { value: "Amanda" },
    });
    fireEvent.change(
      screen.getByPlaceholderText("Ex.: Embalagem para presente, tirar etiqueta..."),
      {
        target: { value: "Embalar para presente" },
      }
    );

    expect(previewBox.textContent).toContain("Cliente: Amanda");
    expect(previewBox.textContent).toContain("Obs: Embalar para presente");

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    const [url, target, features] = openSpy.mock.calls[0];
    expect(url).toMatch(/^https:\/\/wa\.me\/5581999295127\?text=/);
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");

    const decoded = decodeURIComponent(String(url).split("?text=")[1]);
    expect(decoded).toContain("Pedido: #1001");
    expect(decoded).toContain("- 1x Sutiã Renda Floral (Preto, Tam P)");
    expect(decoded).toContain("- 2x Calcinha Algodão Doce (Rosa, Tam M)");
    expect(decoded).toContain("Quantidade total: 3 peças");
    expect(decoded).toContain("Forma de envio: A definir no WhatsApp");
    expect(decoded).toContain("Cliente: Amanda");
    expect(decoded).toContain("Obs: Embalar para presente");
    expect(decoded).toContain("Total: R$");
    expect(decoded).toContain("199,70");

    // Confirma que avançou o número da prévia para #1002 e exibiu o alerta pós-envio do pedido #1001
    expect(screen.getByTestId("whatsapp-order-number").textContent).toContain("Pedido #1002");
    const confirmationBox = screen.getByTestId("whatsapp-sent-confirmation");
    expect(confirmationBox.textContent).toContain("Pedido #1001 pronto para envio no WhatsApp!");

    const reopenLink = screen.getByRole("link", { name: /Abrir WhatsApp novamente/i });
    expect(reopenLink.getAttribute("href")).toBe(String(url));

    fireEvent.click(screen.getByRole("button", { name: /Copiar mensagem/i }));
    await waitFor(() => {
      expect(screen.getByText("Mensagem copiada!")).toBeDefined();
    });
  });

  it("registra o pedido em POST /api/orders com customerName e usa o orderNumber oficial no WhatsApp", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "ord-42", orderNumber: 42, status: "PENDING" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.change(screen.getByPlaceholderText("Ex.: Amanda Ferreira"), {
      target: { value: "  Amanda Ferreira  " },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });

    expect(fetchMock).toHaveBeenCalledWith("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [
          { variantId: "var-1", quantity: 1 },
          { variantId: "var-2", quantity: 2 },
        ],
        customerName: "Amanda Ferreira",
      }),
    });

    const decoded = decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1]);
    expect(decoded).toContain("Pedido: #42");
    expect(screen.getByTestId("whatsapp-sent-confirmation").textContent).toContain(
      "Pedido #42 pronto para envio no WhatsApp!"
    );
  });
});

describe("Task #321 — caixas de seleção na sacola (PBI #318)", () => {
  const SUTIA_CHECKBOX = "Selecionar Sutiã Renda Floral (Preto, Tam P)";
  const CALCINHA_CHECKBOX = "Selecionar Calcinha Algodão Doce (Rosa, Tam M)";

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("começa com todas as peças marcadas e mantém área de toque de 44px", () => {
    renderBagScreen(SAMPLE_ITEMS);

    const sutia = screen.getByLabelText(SUTIA_CHECKBOX) as HTMLInputElement;
    const calcinha = screen.getByLabelText(CALCINHA_CHECKBOX) as HTMLInputElement;
    const selectAll = screen.getByRole("checkbox", {
      name: "Selecionar todos",
    }) as HTMLInputElement;

    expect(sutia.checked).toBe(true);
    expect(calcinha.checked).toBe(true);
    expect(selectAll.checked).toBe(true);
    expect(selectAll.indeterminate).toBe(false);
    expect(sutia.parentElement!.className).toContain("touch-target");
    // Com tudo marcado, só existe "Limpar sacola"
    expect(screen.queryByRole("button", { name: "Remover selecionados" })).toBeNull();
  });

  it("desmarcar uma peça tira ela do total, da contagem e da prévia do WhatsApp", () => {
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByLabelText(CALCINHA_CHECKBOX));

    expect(screen.getByText("1 item selecionado")).toBeDefined();
    expect(screen.getByText("Subtotal (1 peça)")).toBeDefined();
    expect(screen.getAllByText(/119,90/).length).toBeGreaterThanOrEqual(2);

    const preview = screen.getByTestId("whatsapp-order-preview").textContent ?? "";
    expect(preview).toContain("1x Sutiã Renda Floral");
    expect(preview).not.toContain("Calcinha Algodão Doce");
    expect(preview).toContain("Quantidade total: 1 peça");

    const selectAll = screen.getByRole("checkbox", {
      name: "Selecionar todos",
    }) as HTMLInputElement;
    expect(selectAll.checked).toBe(false);
    expect(selectAll.indeterminate).toBe(true);
    expect(screen.getByTestId("bag-item-calcinha-algodao-doce-var-2").className).toContain(
      "opacity-60"
    );

    // A peça desmarcada continua na sacola
    expect(screen.getByText("Calcinha Algodão Doce")).toBeDefined();
  });

  it("envia ao WhatsApp e à API apenas as peças marcadas", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "ord-7", orderNumber: 7, status: "PENDING" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByLabelText(SUTIA_CHECKBOX));
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });

    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.items).toEqual([{ variantId: "var-2", quantity: 2 }]);

    const decoded = decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1]);
    expect(decoded).toContain("- 2x Calcinha Algodão Doce (Rosa, Tam M)");
    expect(decoded).not.toContain("Sutiã Renda Floral");
    expect(decoded).toContain("79,80");
  });

  it("sem nenhuma peça marcada, bloqueia o envio e mostra aviso; Selecionar todos remarca tudo", () => {
    renderBagScreen(SAMPLE_ITEMS);
    const selectAll = screen.getByRole("checkbox", {
      name: "Selecionar todos",
    }) as HTMLInputElement;

    fireEvent.click(selectAll);

    expect(selectAll.checked).toBe(false);
    expect((screen.getByLabelText(SUTIA_CHECKBOX) as HTMLInputElement).checked).toBe(false);
    expect(screen.getByText("0 itens selecionados")).toBeDefined();
    expect(screen.getByTestId("bag-no-selection-hint")).toBeDefined();
    const sendButton = screen.getByRole("button", {
      name: /Enviar Pedido pelo WhatsApp/i,
    }) as HTMLButtonElement;
    expect(sendButton.disabled).toBe(true);

    fireEvent.click(selectAll);

    expect(selectAll.checked).toBe(true);
    expect(screen.getByText("3 itens selecionados")).toBeDefined();
    expect(screen.queryByTestId("bag-no-selection-hint")).toBeNull();
    expect(sendButton.disabled).toBe(false);
  });

  it("Remover selecionados tira só as peças marcadas, com toast e Desfazer", async () => {
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByLabelText(CALCINHA_CHECKBOX));
    fireEvent.click(screen.getByRole("button", { name: "Remover selecionados" }));

    expect(screen.queryByText("Sutiã Renda Floral")).toBeNull();
    expect(screen.getByText("Calcinha Algodão Doce")).toBeDefined();

    const region = within(screen.getByRole("region", { name: "Notificações" }));
    expect(region.getByText("1 peça removida da sacola")).toBeDefined();

    fireEvent.click(region.getByRole("button", { name: "Desfazer" }));

    await waitFor(() => {
      expect(screen.getByText("Sutiã Renda Floral")).toBeDefined();
    });
    const persisted = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]") as CartItem[];
    expect(persisted.find((item) => item.variantId === "var-1")?.quantity).toBe(1);
  });

  it("peça adicionada depois já entra marcada", () => {
    renderBagScreen([SAMPLE_ITEMS[0]]);
    expect((screen.getByLabelText(SUTIA_CHECKBOX) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText("1 item selecionado")).toBeDefined();
  });
});
