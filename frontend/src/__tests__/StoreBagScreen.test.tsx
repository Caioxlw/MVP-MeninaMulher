import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "../components/ui";
import { StoreProvider } from "../contexts/StoreContext";
import { StoreBagScreen } from "../pages/store/StoreBagScreen";
import { ROUTES, STORE_ROUTE_DESCRIPTORS } from "../routes/routes.config";
import type { ApiPublicProductDto } from "../services/catalogApi";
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

const JSON_HEADERS = { "Content-Type": "application/json" };

/** Catálogo público com o estoque das variações usadas na sacola (var-1 e var-2). */
function buildCatalog(stock: { "var-1"?: number; "var-2"?: number }): ApiPublicProductDto[] {
  return [
    {
      id: "sutia-renda-noir",
      name: "Sutiã Renda Floral",
      description: "Sutiã em renda.",
      price: "119.90",
      active: true,
      featured: false,
      category: { id: "cat-1", name: "Partes de Cima", slug: "partes-de-cima" },
      images: [],
      variants: [{ id: "var-1", size: "P", color: "Preto", stock: stock["var-1"] ?? 10 }],
    },
    {
      id: "calcinha-algodao-doce",
      name: "Calcinha Algodão Doce",
      description: "Calcinha de algodão.",
      price: "39.90",
      active: true,
      featured: false,
      category: { id: "cat-2", name: "Partes de Baixo", slug: "partes-de-baixo" },
      images: [],
      variants: [{ id: "var-2", size: "M", color: "Rosa", stock: stock["var-2"] ?? 10 }],
    },
  ];
}

/** fetch falso que responde ao catálogo (GET /api/products) e ao registro do pedido (POST /api/orders). */
function mockFetchRoutes(options: { catalog?: ApiPublicProductDto[]; order?: unknown } = {}) {
  const fetchMock = vi.fn((url: string) => {
    if (String(url).startsWith("/api/products")) {
      return Promise.resolve(
        new Response(JSON.stringify(options.catalog ?? buildCatalog({})), {
          status: 200,
          headers: JSON_HEADERS,
        })
      );
    }
    if (url === "/api/orders" && options.order) {
      return Promise.resolve(
        new Response(JSON.stringify(options.order), { status: 201, headers: JSON_HEADERS })
      );
    }
    return Promise.reject(new Error(`fetch inesperado: ${url}`));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function orderRequestBody(fetchMock: ReturnType<typeof mockFetchRoutes>) {
  const call = fetchMock.mock.calls.find(([url]) => url === "/api/orders") as unknown as
    [string, RequestInit] | undefined;
  return call ? JSON.parse(String(call[1].body)) : null;
}

const CHECKOUT_DIALOG = "Enviar pedido pelo WhatsApp";

/** Na janela de envio (Task #321): preenche nome/telefone opcionais e confirma. */
function sendThroughCheckoutModal(fields: { name?: string; phone?: string } = {}) {
  const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
  if (fields.name !== undefined) {
    fireEvent.change(dialog.getByLabelText("Seu nome ou apelido (opcional)"), {
      target: { value: fields.name },
    });
  }
  if (fields.phone !== undefined) {
    fireEvent.change(dialog.getByLabelText("Seu WhatsApp (opcional)"), {
      target: { value: fields.phone },
    });
  }
  fireEvent.click(dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ }));
}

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
    vi.unstubAllGlobals();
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

  it("atualiza quantidades via botões acessíveis (+ e -), pede confirmação ao zerar e remove pela lixeira", () => {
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

    // Na quantidade 1, o "−" pede confirmação antes de remover (Task #321)
    fireEvent.click(decreaseBtn);
    fireEvent.click(screen.getByRole("button", { name: "Sim, remover" }));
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

  it("revisa a mensagem na janela de envio, abre o WhatsApp preenchido com o número registrado e exibe confirmação pós-envio com cópia (PBI #25 — RF09, RNF03; Tasks #321 e #349)", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    mockFetchRoutes({ order: { id: "ord-1001", orderNumber: 1001, status: "PENDING" } });
    renderBagScreen(SAMPLE_ITEMS);

    expect(screen.getByText("A definir no WhatsApp")).toBeDefined();
    expect(screen.queryByText(/Retirada na loja/)).toBeNull();
    expect(screen.queryByText(/Entrega \/ Motoboy/)).toBeNull();

    // Antes do envio não há número: a prévia não inventa um que difira do oficial (Task #349)
    expect(screen.queryByTestId("whatsapp-order-number")).toBeNull();
    const previewBox = screen.getByTestId("whatsapp-order-preview");
    expect(previewBox.textContent).toContain("*Pedido:* número gerado ao enviar");
    expect(previewBox.textContent).not.toContain("#1001");
    expect(previewBox.textContent).toContain("• Quantidade total: 3 peças");
    expect(previewBox.textContent).toContain("• Pagamento: Combinar no WhatsApp");

    // O nome saiu do resumo: agora fica na janela de envio
    expect(screen.queryByPlaceholderText("Ex.: Amanda Ferreira")).toBeNull();
    fireEvent.change(
      screen.getByPlaceholderText("Ex.: Embalagem para presente, tirar etiqueta..."),
      {
        target: { value: "Embalar para presente" },
      }
    );
    expect(previewBox.textContent).toContain("• Obs: Embalar para presente");

    // 1º toque abre a revisão; o WhatsApp só abre ao confirmar
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    expect(openSpy).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    expect(dialog.getByText("REVISAR ENVIO")).toBeDefined();
    fireEvent.change(dialog.getByLabelText("Seu nome ou apelido (opcional)"), {
      target: { value: "Amanda" },
    });
    const modalPreview = dialog.getByTestId("whatsapp-checkout-preview").textContent ?? "";
    expect(modalPreview).toContain("*Menina Mulher Lingerie*");
    expect(modalPreview).toContain("Olá! Aqui é *Amanda* e gostaria de fazer o pedido:");
    expect(modalPreview).toContain("• Obs: Embalar para presente");
    fireEvent.click(dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    const [url, target, features] = openSpy.mock.calls[0];
    expect(url).toMatch(/^https:\/\/wa\.me\/5581999295127\?text=/);
    expect(target).toBe("_blank");
    expect(features).toBe("noopener,noreferrer");

    const decoded = decodeURIComponent(String(url).split("?text=")[1]);
    expect(decoded).toContain("*Pedido:* #1001");
    expect(decoded).toContain("• 1x Sutiã Renda Floral (Preto, Tam P)");
    expect(decoded).toContain("• 2x Calcinha Algodão Doce (Rosa, Tam M)");
    expect(decoded).toContain("• Quantidade total: 3 peças");
    expect(decoded).toContain("• Forma de envio: A definir no WhatsApp");
    expect(decoded).toContain("• Pagamento: Combinar no WhatsApp");
    expect(decoded).toContain("Olá! Aqui é *Amanda* e gostaria de fazer o pedido:");
    expect(decoded).not.toContain("Cliente:");
    expect(decoded).toContain("• Obs: Embalar para presente");
    expect(decoded).toContain("*Total do pedido:* *R$");
    expect(decoded).toContain("199,70*");
    expect(screen.queryByRole("dialog")).toBeNull();

    // O número só aparece depois do envio, na tela de agradecimento, e a sacola é esvaziada
    const confirmationBox = screen.getByTestId("whatsapp-sent-confirmation");
    expect(confirmationBox.textContent).toContain("PEDIDO #1001 • PENDENTE");
    expect(confirmationBox.textContent).toContain("Pedido registrado com carinho!");
    expect(confirmationBox.textContent).toContain("Resumo da Sacola");
    expect(confirmationBox.textContent).toContain("Próximos passos");
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]")).toEqual([]);
    });

    const reopenLink = screen.getByRole("link", { name: /Toque aqui para abrir a conversa/i });
    expect(reopenLink.getAttribute("href")).toBe(String(url));

    fireEvent.click(screen.getByRole("button", { name: /Copiar texto do pedido/i }));
    await waitFor(() => {
      expect(screen.getByText("Mensagem copiada!")).toBeDefined();
    });

    fireEvent.click(screen.getByRole("button", { name: /Voltar à Loja & Continuar Navegando/i }));
    expect(screen.getByTestId("store-home")).toBeDefined();
  });

  it("registra o pedido em POST /api/orders com customerName e customerPhone e usa o orderNumber oficial no WhatsApp", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = mockFetchRoutes({
      order: { id: "ord-42", orderNumber: 42, status: "PENDING" },
    });

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal({ name: "  Amanda Ferreira  ", phone: "(81) 99999-8888" });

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
        customerPhone: "81999998888",
      }),
    });

    const decoded = decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1]);
    expect(decoded).toContain("*Pedido:* #42");
    expect(screen.getByTestId("whatsapp-sent-confirmation").textContent).toContain(
      "PEDIDO #42 • PENDENTE"
    );
  });

  it("exibe estado de carregamento e bloqueia envios duplicados durante a requisição (idempotência)", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn((url: string) => {
      if (String(url).startsWith("/api/products")) {
        return Promise.resolve(
          new Response(JSON.stringify(buildCatalog({})), { status: 200, headers: JSON_HEADERS })
        );
      }
      return new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const submitButton = dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ });
    fireEvent.click(submitButton);
    fireEvent.click(submitButton);

    const orderCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/orders");
    expect(orderCalls()).toHaveLength(1);
    const loadingButton = dialog.getByRole("button", { name: /Registrando pedido/i });
    expect((loadingButton as HTMLButtonElement).disabled).toBe(true);
    expect(loadingButton.getAttribute("aria-busy")).toBe("true");
    expect(openSpy).not.toHaveBeenCalled();

    resolveFetch(
      new Response(JSON.stringify({ id: "ord-77", orderNumber: 77, status: "PENDING" }), {
        status: 201,
        headers: JSON_HEADERS,
      })
    );

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    const sentUrl = String(openSpy.mock.calls[0][0]);
    expect(sentUrl).toMatch(/^https:\/\/wa\.me\/5581999295127\?text=/);
    expect(decodeURIComponent(sentUrl.split("?text=")[1])).toContain("*Pedido:* #77");
    expect(screen.getByTestId("whatsapp-sent-confirmation").textContent).toContain(
      "PEDIDO #77 • PENDENTE"
    );
    expect(
      screen.getByRole("link", { name: /Toque aqui para abrir a conversa/i }).getAttribute("href")
    ).toBe(sentUrl);
    expect(orderCalls()).toHaveLength(1);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]")).toEqual([]);
    });
  });

  it("ao sair da tela de agradecimento e voltar para a sacola, exibe apenas a sacola vazia normal", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    mockFetchRoutes({ order: { id: "ord-80", orderNumber: 80, status: "PENDING" } });

    const { unmount } = renderBagScreen(SAMPLE_ITEMS);
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByTestId("whatsapp-sent-confirmation")).toBeDefined();
    unmount();

    // Simulando retorno à aba da sacola após trocar de rota
    renderBagScreen([]);
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).toBeNull();
    expect(screen.getByText("Sua sacola está vazia")).toBeDefined();
  });

  it("exibe alerta acessível e bloqueia abertura do WhatsApp quando a API retorna conflito 409", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).startsWith("/api/products")) {
          return Promise.resolve(
            new Response(JSON.stringify(buildCatalog({})), { status: 200, headers: JSON_HEADERS })
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: "Estoque insuficiente para Sutiã Renda Floral (Preto, Tam P).",
              code: "INSUFFICIENT_STOCK",
            }),
            { status: 409, headers: JSON_HEADERS }
          )
        );
      })
    );

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const alert = await dialog.findByRole("alert");
    expect(alert.textContent).toContain("Não foi possível enviar o pedido");
    expect(alert.textContent).toContain(
      "Estoque insuficiente para Sutiã Renda Floral (Preto, Tam P)."
    );
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).toBeNull();
  });

  it("exibe alerta acessível e bloqueia abertura do WhatsApp em erro 422 de estoque insuficiente", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).startsWith("/api/products")) {
          return Promise.resolve(
            new Response(JSON.stringify(buildCatalog({})), { status: 200, headers: JSON_HEADERS })
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: 'Estoque insuficiente para a variação selecionada de "Sutiã Renda Floral".',
            }),
            { status: 422, headers: JSON_HEADERS }
          )
        );
      })
    );

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const alert = await dialog.findByRole("alert");
    expect(alert.textContent).toContain("Não foi possível enviar o pedido");
    expect(alert.textContent).toContain(
      'Estoque insuficiente para a variação selecionada de "Sutiã Renda Floral".'
    );
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).toBeNull();

    const retryButton = dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ });
    expect((retryButton as HTMLButtonElement).disabled).toBe(false);
    expect(retryButton.getAttribute("aria-busy")).toBeNull();

    fireEvent.click(dialog.getByRole("button", { name: "Fechar aviso" }));
    expect(dialog.queryByRole("alert")).toBeNull();
  });

  it("exibe alerta acessível, bloqueia WhatsApp em erro de rede e permite tentar novamente", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let orderAttempts = 0;
    const fetchMock = vi.fn((url: string) => {
      if (String(url).startsWith("/api/products")) {
        return Promise.resolve(
          new Response(JSON.stringify(buildCatalog({})), { status: 200, headers: JSON_HEADERS })
        );
      }
      orderAttempts += 1;
      if (orderAttempts === 1) {
        return Promise.reject(new TypeError("Failed to fetch"));
      }
      return Promise.resolve(
        new Response(JSON.stringify({ id: "ord-91", orderNumber: 91, status: "PENDING" }), {
          status: 201,
          headers: JSON_HEADERS,
        })
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const alert = await dialog.findByRole("alert");
    expect(alert.textContent).toContain("Não foi possível enviar o pedido");
    expect(alert.textContent).toContain(
      "Não foi possível conectar ao servidor. Verifique sua internet e tente de novo."
    );
    expect(openSpy).not.toHaveBeenCalled();
    expect(screen.queryByTestId("whatsapp-sent-confirmation")).toBeNull();

    const retryButton = dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ });
    expect((retryButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(retryButton);

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1])).toContain(
      "*Pedido:* #91"
    );
    expect(screen.getByTestId("whatsapp-sent-confirmation").textContent).toContain(
      "PEDIDO #91 • PENDENTE"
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
    expect(preview).toContain("• 1x Sutiã Renda Floral");
    expect(preview).not.toContain("Calcinha Algodão Doce");
    expect(preview).toContain("• Quantidade total: 1 peça");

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
    const fetchMock = mockFetchRoutes({
      order: { id: "ord-7", orderNumber: 7, status: "PENDING" },
    });
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByLabelText(SUTIA_CHECKBOX));
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });

    expect(orderRequestBody(fetchMock).items).toEqual([{ variantId: "var-2", quantity: 2 }]);
    // Sem nome e telefone, nada de dado pessoal no pedido
    expect(orderRequestBody(fetchMock)).not.toHaveProperty("customerName");
    expect(orderRequestBody(fetchMock)).not.toHaveProperty("customerPhone");

    const decoded = decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1]);
    expect(decoded).toContain("• 2x Calcinha Algodão Doce (Rosa, Tam M)");
    expect(decoded).not.toContain("Sutiã Renda Floral");
    expect(decoded).toContain("79,80");

    // Só a peça enviada sai da sacola; a peça desmarcada continua salva para quando voltar
    const confirmation = screen.getByTestId("whatsapp-sent-confirmation");
    expect(confirmation.textContent).toContain("Calcinha Algodão Doce");
    expect(confirmation.textContent).not.toContain("Sutiã Renda Floral");
    await waitFor(() => {
      const savedAfterCheckout = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]");
      expect(savedAfterCheckout).toHaveLength(1);
      expect(savedAfterCheckout[0].id).toBe(SAMPLE_ITEMS[0].id);
    });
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

    expect(screen.queryByTestId("bag-item-sutia-renda-noir-var-1")).toBeNull();
    expect(screen.getByTestId("bag-item-calcinha-algodao-doce-var-2")).toBeDefined();

    const region = within(screen.getByRole("region", { name: "Notificações" }));
    expect(region.getByText("1 peça removida da sacola")).toBeDefined();

    fireEvent.click(region.getByRole("button", { name: "Desfazer" }));

    await waitFor(() => {
      expect(screen.getByTestId("bag-item-sutia-renda-noir-var-1")).toBeDefined();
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

describe("Task #321 — quantidade digitada, confirmação ao zerar, barra fixa e prévia recolhível", () => {
  const SUTIA_QTY = "Quantidade de Sutiã Renda Floral";
  const CALCINHA_QTY = "Quantidade de Calcinha Algodão Doce";

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("--toast-mobile-bottom");
  });

  function typeQuantity(label: string, value: string, confirm: "blur" | "enter" = "blur") {
    const input = screen.getByLabelText(label) as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value } });
    if (confirm === "enter") {
      fireEvent.keyDown(input, { key: "Enter" });
    } else {
      fireEvent.blur(input);
    }
    return input;
  }

  it("aceita quantidade digitada (Enter ou ao sair do campo) e ignora entrada vazia", () => {
    mockFetchRoutes();
    renderBagScreen(SAMPLE_ITEMS);

    const input = typeQuantity(SUTIA_QTY, "3");
    expect(input.value).toBe("3");
    expect(screen.getByText("5 itens selecionados")).toBeDefined();

    typeQuantity(CALCINHA_QTY, "4", "enter");
    expect(screen.getByText("7 itens selecionados")).toBeDefined();

    // Só dígitos são aceitos; campo vazio volta ao valor anterior
    fireEvent.change(input, { target: { value: "abc" } });
    expect(input.value).toBe("");
    fireEvent.blur(input);
    expect(input.value).toBe("3");

    const persisted = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) || "[]") as CartItem[];
    expect(persisted.map((item) => item.quantity)).toEqual([3, 4]);
  });

  it("limita ao estoque da variação, avisa o máximo e desativa o +", async () => {
    mockFetchRoutes({ catalog: buildCatalog({ "var-1": 2 }) });
    renderBagScreen([{ ...SAMPLE_ITEMS[0], quantity: 2 }]);

    await waitFor(() => {
      expect(screen.getByTestId("bag-stock-hint-sutia-renda-noir-var-1").textContent).toContain(
        "Máximo disponível em estoque: 2"
      );
    });
    const plus = screen.getByRole("button", {
      name: "Aumentar quantidade de Sutiã Renda Floral",
    }) as HTMLButtonElement;
    expect(plus.disabled).toBe(true);

    // Digitar acima do estoque ajusta para o máximo
    typeQuantity(SUTIA_QTY, "1");
    expect((screen.getByLabelText(SUTIA_QTY) as HTMLInputElement).value).toBe("1");
    expect(plus.disabled).toBe(false);
    typeQuantity(SUTIA_QTY, "10");
    expect((screen.getByLabelText(SUTIA_QTY) as HTMLInputElement).value).toBe("2");
  });

  it("avisa quando a variação esgotou ou quando a quantidade passa do estoque", async () => {
    mockFetchRoutes({ catalog: buildCatalog({ "var-1": 0, "var-2": 1 }) });
    renderBagScreen(SAMPLE_ITEMS);

    await waitFor(() => {
      expect(screen.getByTestId("bag-stock-hint-sutia-renda-noir-var-1").textContent).toContain(
        "Esgotado no momento"
      );
    });
    expect((screen.getByLabelText(SUTIA_QTY) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByTestId("bag-stock-hint-calcinha-algodao-doce-var-2").textContent).toContain(
      "Só restam 1 em estoque"
    );
  });

  it("sem resposta do catálogo, não limita a quantidade", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderBagScreen(SAMPLE_ITEMS);

    typeQuantity(SUTIA_QTY, "50");
    await waitFor(() => {
      expect((screen.getByLabelText(SUTIA_QTY) as HTMLInputElement).value).toBe("50");
    });
    expect(screen.queryByTestId("bag-stock-hint-sutia-renda-noir-var-1")).toBeNull();
  });

  it("digitar 0 pede confirmação; Manter na sacola restaura a quantidade e Sim, remover tira a peça", () => {
    mockFetchRoutes();
    renderBagScreen(SAMPLE_ITEMS);

    const input = typeQuantity(SUTIA_QTY, "0");
    const dialog = screen.getByRole("dialog", { name: "Remover peça da sacola?" });
    expect(within(dialog).getByText(/Sutiã Renda Floral \(Preto, Tam P\)/)).toBeDefined();

    fireEvent.click(within(dialog).getByRole("button", { name: "Manter na sacola" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(input.value).toBe("1");
    expect(screen.getByText("Sutiã Renda Floral")).toBeDefined();

    typeQuantity(SUTIA_QTY, "0", "enter");
    fireEvent.click(screen.getByRole("button", { name: "Sim, remover" }));
    expect(screen.queryByText("Sutiã Renda Floral")).toBeNull();
  });

  it("lixeira remove na hora com toast e Desfazer devolve a peça com a mesma quantidade", async () => {
    mockFetchRoutes();
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(
      screen.getByRole("button", { name: "Remover Calcinha Algodão Doce da sacola" })
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByTestId("bag-item-calcinha-algodao-doce-var-2")).toBeNull();

    const region = within(screen.getByRole("region", { name: "Notificações" }));
    expect(region.getByText("1 peça removida da sacola")).toBeDefined();
    fireEvent.click(region.getByRole("button", { name: "Desfazer" }));

    await waitFor(() => {
      expect(screen.getByTestId("bag-item-calcinha-algodao-doce-var-2")).toBeDefined();
    });
    expect((screen.getByLabelText(CALCINHA_QTY) as HTMLInputElement).value).toBe("2");
  });

  it("barra fixa do celular mostra o total marcado e envia o pedido", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    mockFetchRoutes({ order: { id: "ord-9", orderNumber: 9, status: "PENDING" } });
    renderBagScreen(SAMPLE_ITEMS);

    const bar = within(screen.getByTestId("bag-mobile-bar"));
    expect(bar.getByText("Total (3 peças)")).toBeDefined();
    expect(bar.getByText(/199,70/)).toBeDefined();

    fireEvent.click(screen.getByLabelText("Selecionar Calcinha Algodão Doce (Rosa, Tam M)"));
    expect(bar.getByText("Total (1 peça)")).toBeDefined();

    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar todos" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar todos" }));
    expect(
      (bar.getByRole("button", { name: /Enviar pelo WhatsApp/ }) as HTMLButtonElement).disabled
    ).toBe(true);

    fireEvent.click(screen.getByLabelText("Selecionar Sutiã Renda Floral (Preto, Tam P)"));
    expect(bar.getByText("Total (1 peça)")).toBeDefined();
    expect(
      (bar.getByRole("button", { name: /Enviar pelo WhatsApp/ }) as HTMLButtonElement).disabled
    ).toBe(false);

    fireEvent.click(bar.getByRole("button", { name: /Enviar pelo WhatsApp/ }));
    sendThroughCheckoutModal();
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("bag-mobile-bar")).toBeNull();
    expect(screen.getByTestId("whatsapp-sent-confirmation").textContent).toContain(
      "PEDIDO #9 • PENDENTE"
    );
  });

  it("sobe os toasts acima da barra fixa enquanto há peças e desfaz ao sair da sacola", () => {
    mockFetchRoutes();
    const { unmount } = renderBagScreen(SAMPLE_ITEMS);
    expect(document.documentElement.style.getPropertyValue("--toast-mobile-bottom")).toBe("8.5rem");

    unmount();
    expect(document.documentElement.style.getPropertyValue("--toast-mobile-bottom")).toBe("");
  });

  it("não mostra barra fixa com a sacola vazia", () => {
    renderBagScreen([]);
    expect(screen.queryByTestId("bag-mobile-bar")).toBeNull();
  });

  it("esconde a prévia da mensagem por padrão e mostra/oculta pelo botão", () => {
    mockFetchRoutes();
    renderBagScreen(SAMPLE_ITEMS);

    const toggle = screen.getByRole("button", { name: "Ver prévia da mensagem" });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(panel.hidden).toBe(true);
    // Sem número de pedido provisório na prévia (Task #349)
    expect(screen.queryByTestId("whatsapp-order-number")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(panel.hidden).toBe(false);
    expect(toggle.textContent).toContain("Ocultar prévia da mensagem");
    expect(within(panel).getByTestId("whatsapp-order-preview").textContent).toContain(
      "Sutiã Renda Floral"
    );

    fireEvent.click(toggle);
    expect(panel.hidden).toBe(true);
  });
});

describe("Task #321 — trocar cor/tamanho de uma peça dentro da sacola", () => {
  /** Sutiã com várias variações: Preto P (10), Preto M (3), Vermelho P (esgotado) e Vinho G (5, com foto). */
  function catalogWithVariants(): ApiPublicProductDto[] {
    const [sutia, calcinha] = buildCatalog({});
    return [
      {
        ...sutia,
        images: [
          {
            id: "img-vinho",
            url: "https://cdn.example.com/sutia-vinho.jpg",
            altText: "Sutiã Renda Floral Vinho",
            color: "Vinho",
            position: 0,
          },
        ],
        variants: [
          { id: "var-1", size: "P", color: "Preto", stock: 10 },
          { id: "var-1m", size: "M", color: "Preto", stock: 3 },
          { id: "var-1r", size: "P", color: "Vermelho", stock: 0 },
          { id: "var-1v", size: "G", color: "Vinho", stock: 5 },
        ],
      },
      calcinha,
    ];
  }

  function readCart(): CartItem[] {
    return JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]") as CartItem[];
  }

  async function openChange(itemName: string, variantLabel: string) {
    fireEvent.click(
      await screen.findByRole("button", {
        name: `Alterar cor ou tamanho de ${itemName} (${variantLabel})`,
      })
    );
    return within(screen.getByRole("dialog", { name: itemName }));
  }

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.documentElement.style.removeProperty("--toast-mobile-bottom");
  });

  it("Alterar abre o seletor com a variação atual e salvar troca a peça no mesmo lugar", async () => {
    mockFetchRoutes({ catalog: catalogWithVariants() });
    const sutia = { ...SAMPLE_ITEMS[0], quantity: 2 };
    renderBagScreen([sutia, SAMPLE_ITEMS[1]]);

    const modal = await openChange("Sutiã Renda Floral", "Preto, Tam P");
    expect(modal.getByText("ALTERAR PEÇA")).toBeDefined();
    expect(
      modal.getByRole("button", { name: /Cor Preto - Disponível/i }).getAttribute("aria-pressed")
    ).toBe("true");
    expect(modal.getByTestId("quick-size-option-P").getAttribute("aria-pressed")).toBe("true");
    expect(
      (modal.getByLabelText("Quantidade de Sutiã Renda Floral") as HTMLInputElement).value
    ).toBe("2");
    expect(
      modal.getByRole("button", { name: /Cor Vermelho - Esgotado/i }).hasAttribute("disabled")
    ).toBe(true);

    // Troca para Vinho (único tamanho G já vem escolhido; a quantidade volta para 1)
    fireEvent.click(modal.getByRole("button", { name: /Cor Vinho - Disponível/i }));
    fireEvent.click(
      modal.getByRole("button", { name: "Aumentar quantidade de Sutiã Renda Floral" })
    );
    fireEvent.click(modal.getByRole("button", { name: "Salvar alteração" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    const cart = readCart();
    expect(cart.map((item) => item.variantId)).toEqual(["var-1v", "var-2"]);
    expect(cart[0]).toMatchObject({
      id: "sutia-renda-noir-var-1v",
      color: "Vinho",
      size: "G",
      quantity: 2,
      unitPrice: 119.9,
      imageUrl: "https://cdn.example.com/sutia-vinho.jpg",
    });

    const card = within(screen.getByTestId("bag-item-sutia-renda-noir-var-1v"));
    expect(card.getByText("Vinho")).toBeDefined();
    expect(card.getByText("G")).toBeDefined();
    const toast = within(screen.getByTestId("store-toast"));
    expect(toast.getByText("Peça atualizada")).toBeDefined();
    expect(toast.getByText("2x Sutiã Renda Floral • Vinho • G")).toBeDefined();
  });

  it("trocar para uma variação que já está na sacola soma as peças sem passar do estoque", async () => {
    mockFetchRoutes({ catalog: catalogWithVariants() });
    const sutiaP = { ...SAMPLE_ITEMS[0], quantity: 2 };
    const sutiaM: CartItem = {
      ...SAMPLE_ITEMS[0],
      id: "sutia-renda-noir-var-1m",
      variantId: "var-1m",
      size: "M",
      quantity: 2,
    };
    renderBagScreen([sutiaP, sutiaM]);

    const modal = await openChange("Sutiã Renda Floral", "Preto, Tam P");
    // Troca a peça P para M, que já está na sacola e só tem 3 em estoque
    fireEvent.click(modal.getByTestId("quick-size-option-M"));
    fireEvent.click(modal.getByRole("button", { name: "Salvar alteração" }));

    const cart = readCart();
    expect(cart).toHaveLength(1);
    expect(cart[0]).toMatchObject({ variantId: "var-1m", size: "M", quantity: 3 });
    expect(screen.getAllByRole("button", { name: /^Alterar cor ou tamanho/ })).toHaveLength(1);
    expect(
      within(screen.getByTestId("store-toast")).getByText(/somada à peça igual que já estava/)
    ).toBeDefined();
  });

  it("peça desmarcada continua desmarcada depois da troca", async () => {
    mockFetchRoutes({ catalog: catalogWithVariants() });
    renderBagScreen(SAMPLE_ITEMS);

    const checkbox = screen.getByLabelText("Selecionar Sutiã Renda Floral (Preto, Tam P)");
    fireEvent.click(checkbox);
    expect(screen.getByText("2 itens selecionados")).toBeDefined();

    const modal = await openChange("Sutiã Renda Floral", "Preto, Tam P");
    fireEvent.click(modal.getByTestId("quick-size-option-M"));
    fireEvent.click(modal.getByRole("button", { name: "Salvar alteração" }));

    const updated = screen.getByLabelText(
      "Selecionar Sutiã Renda Floral (Preto, Tam M)"
    ) as HTMLInputElement;
    expect(updated.checked).toBe(false);
    expect(screen.getByText("2 itens selecionados")).toBeDefined();
  });

  it("Cancelar fecha sem mudar nada; sem catálogo o botão Alterar não aparece", async () => {
    mockFetchRoutes({ catalog: catalogWithVariants() });
    renderBagScreen(SAMPLE_ITEMS);

    const modal = await openChange("Sutiã Renda Floral", "Preto, Tam P");
    fireEvent.click(modal.getByTestId("quick-size-option-M"));
    fireEvent.click(modal.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(readCart().map((item) => item.variantId)).toEqual(["var-1", "var-2"]);
    expect(screen.queryByTestId("store-toast")).toBeNull();

    cleanup();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    renderBagScreen(SAMPLE_ITEMS);
    await waitFor(() => {
      expect(vi.mocked(fetch)).toHaveBeenCalled();
    });
    expect(screen.queryByRole("button", { name: /Alterar cor ou tamanho/ })).toBeNull();
  });
});

describe("Task #321 — janela de envio pelo WhatsApp com nome e telefone opcionais", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("telefone inválido mostra o erro no campo e não envia; Voltar fecha sem enviar", () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = mockFetchRoutes({ order: { id: "ord-1", orderNumber: 1 } });
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal({ phone: "9999-888" });

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const phoneInput = dialog.getByLabelText("Seu WhatsApp (opcional)");
    expect(dialog.getByText(/Informe o número com DDD/)).toBeDefined();
    expect(phoneInput.getAttribute("aria-invalid")).toBe("true");
    expect(openSpy).not.toHaveBeenCalled();
    expect(orderRequestBody(fetchMock)).toBeNull();

    // Corrigir o campo tira o erro
    fireEvent.change(phoneInput, { target: { value: "(81) 9999" } });
    expect(phoneInput.getAttribute("aria-invalid")).toBe("false");

    fireEvent.click(dialog.getByRole("button", { name: "Voltar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(openSpy).not.toHaveBeenCalled();
  });

  it("se a API recusar o pedido, o erro aparece dentro da janela e ela continua aberta", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).startsWith("/api/products")) {
          return Promise.resolve(
            new Response(JSON.stringify(buildCatalog({})), { status: 200, headers: JSON_HEADERS })
          );
        }
        return Promise.resolve(
          new Response(JSON.stringify({ error: "Estoque insuficiente para Sutiã Renda Floral." }), {
            status: 409,
            headers: JSON_HEADERS,
          })
        );
      })
    );
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal({ name: "Amanda" });

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    expect(await dialog.findByText("Estoque insuficiente para Sutiã Renda Floral.")).toBeDefined();
    expect(openSpy).not.toHaveBeenCalled();
    expect(
      (dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ }) as HTMLButtonElement).disabled
    ).toBe(false);
  });

  it("sem peça marcada, a janela não abre", () => {
    renderBagScreen(SAMPLE_ITEMS);
    fireEvent.click(screen.getByRole("checkbox", { name: "Selecionar todos" }));
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Task #34 — peça que esgota antes do envio", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("mostra que a peça esgotou, sugere produtos parecidos com link e atualiza o aviso da sacola", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let catalogCalls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (String(url).startsWith("/api/products")) {
          catalogCalls += 1;
          // 1ª consulta: tinha estoque; depois da recusa da API, o sutiã já esgotou
          const catalog = buildCatalog({ "var-1": catalogCalls === 1 ? 5 : 0 });
          return Promise.resolve(
            new Response(JSON.stringify(catalog), { status: 200, headers: JSON_HEADERS })
          );
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: 'Estoque insuficiente para a variação selecionada de "Sutiã Renda Floral".',
            }),
            { status: 422, headers: JSON_HEADERS }
          )
        );
      })
    );
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();

    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    const notice = await dialog.findByTestId("bag-sold-out-notice");
    expect(dialog.getByText("Esta peça acabou de esgotar")).toBeDefined();
    expect(notice.textContent).toContain(
      "Sutiã Renda Floral (Preto, Tam P) não está mais disponível."
    );
    const suggestion = within(notice).getByRole("link", { name: /Calcinha Algodão Doce/ });
    expect(suggestion.getAttribute("href")).toBe("/produto/calcinha-algodao-doce");
    expect(openSpy).not.toHaveBeenCalled();

    // A sacola também passa a avisar que a peça esgotou
    expect(screen.getByTestId("bag-stock-hint-sutia-renda-noir-var-1").textContent).toContain(
      "Esgotado no momento"
    );

    // Tocar na sugestão fecha a janela
    fireEvent.click(suggestion);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Task #380 — responsividade mobile do card, seletor de pagamento e mensagem formatada", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("organiza o card da sacola em coluna sem overflow horizontal para telas mobile", () => {
    renderBagScreen([SAMPLE_ITEMS[0]]);

    const card = screen.getByTestId("bag-item-sutia-renda-noir-var-1");
    expect(card.className).toContain("flex-col");
    expect(card.className).toContain("min-w-0");

    const title = within(card).getByRole("heading", { name: "Sutiã Renda Floral" });
    expect(title.className).toContain("break-words");

    const removeBtn = within(card).getByRole("button", {
      name: "Remover Sutiã Renda Floral da sacola",
    });
    expect(removeBtn.className).toContain("touch-target");
    expect(removeBtn.className).toContain("shrink-0");
  });

  it("permite escolher forma de pagamento no resumo e no modal de envio sincronizados e envia no WhatsApp", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    mockFetchRoutes({ order: { id: "ord-55", orderNumber: 55, status: "PENDING" } });
    renderBagScreen(SAMPLE_ITEMS);

    // Padrão inicial: Combinar no WhatsApp
    expect(screen.getByTestId("summary-payment-method").textContent).toBe("Combinar no WhatsApp");
    const pixBtnSummary = screen.getByTestId("summary-payment-Pix");
    expect(pixBtnSummary.className).toContain("min-h-11");
    expect(pixBtnSummary.getAttribute("aria-pressed")).toBe("false");

    // Seleciona Pix no Resumo do Pedido
    fireEvent.click(pixBtnSummary);
    expect(pixBtnSummary.getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("summary-payment-method").textContent).toBe("Pix");
    expect(screen.getByTestId("whatsapp-order-preview").textContent).toContain("• Pagamento: Pix");

    // Abre o modal de envio e troca para Cartão de Crédito/Débito
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    const dialog = within(screen.getByRole("dialog", { name: CHECKOUT_DIALOG }));
    expect(dialog.getByTestId("modal-payment-Pix").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(dialog.getByTestId("modal-payment-Cartão de Crédito/Débito"));
    expect(dialog.getByTestId("whatsapp-checkout-preview").textContent).toContain(
      "• Pagamento: Cartão de Crédito/Débito"
    );
    expect(screen.getByTestId("summary-payment-method").textContent).toBe(
      "Cartão de Crédito/Débito"
    );

    fireEvent.click(dialog.getByRole("button", { name: /Enviar pelo WhatsApp/ }));

    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledTimes(1);
    });
    const decoded = decodeURIComponent(String(openSpy.mock.calls[0][0]).split("?text=")[1]);
    expect(decoded).toContain("• Pagamento: Cartão de Crédito/Débito");
  });

  it("exibe na tela de agradecimento o número do pedido e a forma de pagamento escolhida sem duplicar chamada à API", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    const fetchMock = mockFetchRoutes({
      order: { id: "ord-55", orderNumber: 55, status: "PENDING" },
    });
    const orderCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/orders");
    renderBagScreen(SAMPLE_ITEMS);

    fireEvent.click(screen.getByTestId("summary-payment-Dinheiro"));
    fireEvent.change(screen.getByLabelText(/Observações do pedido/i), {
      target: { value: "Embalagem para presente" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar Pedido pelo WhatsApp/i }));
    sendThroughCheckoutModal();
    await waitFor(() => expect(openSpy).toHaveBeenCalledTimes(1));

    expect(orderCalls()).toHaveLength(1);
    const confirmation = screen.getByTestId("whatsapp-sent-confirmation");
    expect(confirmation.textContent).toContain("PEDIDO #55 • PENDENTE");
    expect(confirmation.textContent).toContain("Dinheiro");

    const freshLink = screen.getByRole("link", { name: /Toque aqui para abrir a conversa/i });
    const linkText = decodeURIComponent(String(freshLink.getAttribute("href")));
    expect(linkText).toContain("*Pedido:* #55");
    expect(linkText).toContain("• Pagamento: Dinheiro");
    expect(linkText).toContain("• Obs: Embalagem para presente");
  });
});
