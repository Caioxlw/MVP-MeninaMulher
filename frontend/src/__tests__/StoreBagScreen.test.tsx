import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
        <Routes>
          <Route path={ROUTES.store.bag} element={<StoreBagScreen descriptor={BAG_DESCRIPTOR} />} />
          <Route path={ROUTES.store.home} element={<div data-testid="store-home">Catálogo</div>} />
        </Routes>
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
    vi.unstubAllGlobals();
  });

  it("exibe EmptyState sem botão de demonstração e redireciona para o catálogo quando a sacola está vazia", () => {
    renderBagScreen([]);

    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
    expect(screen.getByText("Sua sacola está vazia")).toBeInTheDocument();
    expect(screen.queryByText("Restaurar Peças de Demonstração")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Explorar Catálogo" }));
    expect(screen.getByTestId("store-home")).toBeInTheDocument();
  });

  it("renderiza os itens reais da sacola com imagem, fallback visual, variações, preços e totais", () => {
    renderBagScreen(SAMPLE_ITEMS);

    expect(screen.getByText("3 itens selecionados")).toBeInTheDocument();
    expect(screen.getByText("Sutiã Renda Floral")).toBeInTheDocument();
    expect(screen.getByText("Calcinha Algodão Doce")).toBeInTheDocument();

    const img = screen.getByRole("img", { name: "Sutiã Renda Floral Preto" });
    expect(img).toHaveAttribute("src", "https://cdn.example.com/sutia-preto.jpg");
    expect(screen.getByText("Partes de Baixo")).toBeInTheDocument();

    expect(screen.getByText("Preto")).toBeInTheDocument();
    expect(screen.getByText("Rosa")).toBeInTheDocument();
    expect(screen.getByText("Subtotal (3 peças)")).toBeInTheDocument();
    expect(screen.getAllByText(/199,70/).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText(/79,80/).length).toBeGreaterThanOrEqual(1);

    fireEvent.error(img);
    expect(screen.queryByRole("img", { name: "Sutiã Renda Floral Preto" })).not.toBeInTheDocument();
    expect(screen.getByText("Partes de Cima")).toBeInTheDocument();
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
    expect(screen.getByText("4 itens selecionados")).toBeInTheDocument();
    expect(screen.getAllByText(/319,60/).length).toBeGreaterThanOrEqual(2);

    fireEvent.click(decreaseBtn);
    expect(screen.getByText("3 itens selecionados")).toBeInTheDocument();

    fireEvent.click(decreaseBtn);
    expect(screen.queryByText("Sutiã Renda Floral")).not.toBeInTheDocument();
    expect(screen.getByText("2 itens selecionados")).toBeInTheDocument();

    fireEvent.click(removeBtn);
    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
  });

  it("exibe modal de confirmação ao clicar em Limpar sacola e esvazia apenas ao confirmar", () => {
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: "Limpar sacola" }));
    expect(screen.getByRole("dialog", { name: "Limpar sacola?" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByText("Sutiã Renda Floral")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Limpar sacola" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, limpar sacola" }));
    expect(screen.getByTestId("empty-state")).toBeInTheDocument();
  });

  it("redireciona para o WhatsApp em 1 toque com a mensagem preenchida e exibe confirmação pós-envio com cópia (PBI #25 — RF09, RNF03)", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "ord-1001", orderNumber: 1001, status: "PENDING" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      )
    );
    renderBagScreen(SAMPLE_ITEMS);

    expect(screen.getByText("A definir no WhatsApp")).toBeInTheDocument();
    expect(screen.queryByText(/Retirada na loja/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Entrega \/ Motoboy/)).not.toBeInTheDocument();

    expect(screen.getByTestId("whatsapp-order-number")).toHaveTextContent(
      "Número gerado ao enviar"
    );
    const previewBox = screen.getByTestId("whatsapp-order-preview");
    expect(previewBox.textContent).not.toContain("Pedido: #1001");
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

    // Confirma que exibiu o alerta pós-envio do pedido #1001
    const confirmationBox = screen.getByTestId("whatsapp-sent-confirmation");
    expect(confirmationBox).toHaveTextContent("Pedido #1001 pronto para envio no WhatsApp!");

    const reopenLink = screen.getByRole("link", { name: /Abrir WhatsApp novamente/i });
    expect(reopenLink).toHaveAttribute("href", String(url));

    fireEvent.click(screen.getByRole("button", { name: /Copiar mensagem/i }));
    await waitFor(() => {
      expect(screen.getByText("Mensagem copiada!")).toBeInTheDocument();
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
    expect(screen.getByTestId("whatsapp-sent-confirmation")).toHaveTextContent(
      "Pedido #42 pronto para envio no WhatsApp!"
    );
  });

  it("exibe estado de carregamento e bloqueia envios duplicados durante a requisição (idempotência)", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    renderBagScreen(SAMPLE_ITEMS);

    const sendButton = screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i });
    fireEvent.click(sendButton);
    fireEvent.click(sendButton);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const loadingButton = screen.getByRole("button", { name: /Registrando pedido/i });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute("aria-busy", "true");
    expect(openSpy).not.toHaveBeenCalled();

    resolveFetch(
      new Response(JSON.stringify({ id: "ord-77", orderNumber: 77, status: "PENDING" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    const sentUrl = String(openSpy.mock.calls[0][0]);
    expect(sentUrl).toMatch(/^https:\/\/wa\.me\/5581999295127\?text=/);
    expect(decodeURIComponent(sentUrl.split("?text=")[1])).toContain("Pedido: #77");
    expect(screen.getByTestId("whatsapp-sent-confirmation")).toHaveTextContent(
      "Pedido #77 pronto para envio no WhatsApp!"
    );
    expect(screen.getByRole("link", { name: /Abrir WhatsApp novamente/i })).toHaveAttribute(
      "href",
      sentUrl
    );
    expect(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i })).toBeEnabled();

    // Novo clique sem alterar a sacola reabre o mesmo WhatsApp sem criar pedido duplicado
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(openSpy).toHaveBeenCalledTimes(2);
    expect(openSpy.mock.calls[1][0]).toBe(sentUrl);

    // Alterar dados do checkout dispara novo registro com o novo orderNumber
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "ord-78", orderNumber: 78, status: "PENDING" }), {
        status: 201,
        headers: { "Content-Type": "application/json" },
      })
    );
    fireEvent.change(screen.getByPlaceholderText("Ex.: Amanda Ferreira"), {
      target: { value: "Amanda" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(3);
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(String(openSpy.mock.calls[2][0]).split("?text=")[1])).toContain(
      "Pedido: #78"
    );
    expect(screen.getByTestId("whatsapp-sent-confirmation")).toHaveTextContent(
      "Pedido #78 pronto para envio no WhatsApp!"
    );
  });

  it("exibe alerta acessível e bloqueia abertura do WhatsApp quando a API retorna conflito 409", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: "Estoque insuficiente para Sutiã Renda Floral (Preto, Tam P).",
            code: "INSUFFICIENT_STOCK",
          }),
          {
            status: 409,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
    );

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível enviar o pedido");
    expect(alert).toHaveTextContent("Estoque insuficiente para Sutiã Renda Floral (Preto, Tam P).");
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).not.toBeInTheDocument();
  });

  it("exibe alerta acessível e bloqueia abertura do WhatsApp em erro 422 de estoque insuficiente", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Estoque insuficiente para a variação selecionada de "Sutiã Renda Floral".',
          }),
          {
            status: 422,
            headers: { "Content-Type": "application/json" },
          }
        )
      )
    );

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível enviar o pedido");
    expect(alert).toHaveTextContent(
      'Estoque insuficiente para a variação selecionada de "Sutiã Renda Floral".'
    );
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).not.toBeInTheDocument();

    const retryButton = screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i });
    expect(retryButton).toBeEnabled();
    expect(retryButton).not.toHaveAttribute("aria-busy");

    fireEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("exibe alerta acessível, bloqueia WhatsApp em erro de rede e permite tentar novamente", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "ord-91", orderNumber: 91, status: "PENDING" }), {
          status: 201,
          headers: { "Content-Type": "application/json" },
        })
      );
    vi.stubGlobal("fetch", fetchMock);

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Não foi possível enviar o pedido");
    expect(alert).toHaveTextContent(
      "Não foi possível conectar ao servidor. Verifique sua internet e tente de novo."
    );
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).not.toBeInTheDocument();

    const retryButton = screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i });
    expect(retryButton).toBeEnabled();
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1])).toContain(
      "Pedido: #91"
    );
    expect(screen.getByTestId("whatsapp-sent-confirmation")).toHaveTextContent(
      "Pedido #91 pronto para envio no WhatsApp!"
    );
  });
});
