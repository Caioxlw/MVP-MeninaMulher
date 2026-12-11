import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAdminSession, getAdminSession, seedDemoAdminSession } from "../services/authApi";
import {
  type AdminOrder,
  type CreatePublicOrderPayload,
  type CreatedPublicOrder,
  OrdersApiError,
  cancelAdminOrder,
  confirmAdminOrder,
  createPublicOrder,
  formatOrderDateTime,
  formatOrderNumber,
  getAdminOrders,
  getOrderStatusMeta,
  sortOrdersNewestFirst,
  updateAdminOrderCustomer,
} from "../services/ordersApi";

const API_ORDER_OLDER = {
  id: "ord-1",
  orderNumber: 1,
  status: "PENDING" as const,
  totalAmount: "159.8",
  createdAt: "2026-11-18T10:15:00.000Z",
  updatedAt: "2026-11-18T10:15:00.000Z",
  items: [
    {
      id: "item-1",
      variantId: "var-1",
      quantity: 1,
      unitPrice: "119.9",
      size: "M",
      color: "Preto",
      productName: "Sutiã Renda Noir",
    },
    {
      id: "item-2",
      variantId: "var-2",
      quantity: 1,
      unitPrice: 39.9,
      size: "P",
      color: "Nude",
      productName: "Calcinha Algodão Doce",
    },
  ],
};

const API_ORDER_NEWER = {
  id: "ord-2",
  orderNumber: 42,
  status: "CONFIRMED" as const,
  totalAmount: 249.8,
  createdAt: "2026-11-20T14:30:00.000Z",
  updatedAt: "2026-11-20T14:35:00.000Z",
  items: [
    {
      id: "item-3",
      variantId: "var-3",
      quantity: 2,
      unitPrice: "124.9",
      size: "G",
      color: "Vinho",
      productName: "Baby Doll Cetim Vinho",
    },
  ],
};

const NO_CONTACT = { customerName: null, customerPhone: null };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(...responses: Array<Response | Error>) {
  const fn = vi.fn();
  for (const r of responses) {
    if (r instanceof Error) fn.mockRejectedValueOnce(r);
    else fn.mockResolvedValueOnce(r);
  }
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function captureError(promise: Promise<unknown>): Promise<OrdersApiError> {
  try {
    await promise;
  } catch (error) {
    return error as OrdersApiError;
  }
  throw new Error("Era esperado um OrdersApiError.");
}

describe("Serviço de pedidos administrativos — ordersApi (Task #221 / PBI #30)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    clearAdminSession();
  });

  describe("listagem, autenticação e query string", () => {
    it("envia Authorization Bearer token para /api/admin/orders e normaliza valores numéricos e ordenação", async () => {
      const fetchMock = mockFetch(
        jsonResponse({
          data: [API_ORDER_OLDER, API_ORDER_NEWER],
          meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
        })
      );

      const result = await getAdminOrders();

      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/orders",
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: "Bearer demo-jwt-token-menina-mulher",
          }),
        })
      );
      expect(result.meta).toEqual({ page: 1, limit: 20, total: 2, totalPages: 1 });
      expect(result.data).toHaveLength(2);
      // Mais recente primeiro (ord-2 antes de ord-1)
      expect(result.data[0].id).toBe("ord-2");
      expect(result.data[1].id).toBe("ord-1");
      expect(result.data[0].totalAmount).toBe(249.8);
      expect(result.data[1].totalAmount).toBe(159.8);
      expect(result.data[0].items[0].unitPrice).toBe(124.9);
      expect(result.data[1].items[0].unitPrice).toBe(119.9);
    });

    it("monta query string com status opcional e paginação (page, limit)", async () => {
      const fetchMock = mockFetch(
        jsonResponse({
          data: [API_ORDER_OLDER],
          meta: { page: 2, limit: 10, total: 11, totalPages: 2 },
        })
      );

      await getAdminOrders({ status: "PENDING", page: 2, limit: 10 });

      expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/orders?status=PENDING&page=2&limit=10");
    });

    it("não inclui status na query string quando status é omitido ou ALL", async () => {
      const fetchMock = mockFetch(
        jsonResponse({
          data: [],
          meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        })
      );

      await getAdminOrders({ page: 1, limit: 20 });

      expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/orders?page=1&limit=20");
    });

    it("traz só o nome e o telefone opcionais da cliente e descarta outros dados pessoais (RNF06 / Task #321)", async () => {
      mockFetch(
        jsonResponse({
          data: [
            {
              ...API_ORDER_OLDER,
              customerName: "  Mariana Silva  ",
              customerPhone: "11999999999",
              phone: "11999999999",
              address: "Rua Exemplo, 123",
              email: "mariana@example.com",
            },
            {
              ...API_ORDER_NEWER,
              customerName: "   ",
            },
          ],
          meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
        })
      );

      const result = await getAdminOrders();
      const firstOrder = result.data[0] as unknown as Record<string, unknown>;
      const secondOrder = result.data[1] as unknown as Record<string, unknown>;

      expect(secondOrder.customerName).toBe("Mariana Silva");
      expect(secondOrder.customerPhone).toBe("11999999999");
      expect(firstOrder.customerName).toBeNull();
      expect(firstOrder.customerPhone).toBeNull();
      expect(secondOrder).not.toHaveProperty("phone");
      expect(secondOrder).not.toHaveProperty("address");
      expect(secondOrder).not.toHaveProperty("email");
      expect(Object.keys(secondOrder).sort()).toEqual([
        "createdAt",
        "customerName",
        "customerPhone",
        "discountAmount",
        "discountType",
        "discountValue",
        "id",
        "items",
        "notes",
        "orderNumber",
        "origin",
        "status",
        "totalAmount",
        "updatedAt",
      ]);
    });

    it("normaliza customerName ausente, nulo ou não-string para null em getAdminOrders", async () => {
      mockFetch(
        jsonResponse({
          data: [
            { ...API_ORDER_NEWER, id: "ord-null", customerName: null },
            {
              ...API_ORDER_NEWER,
              id: "ord-num",
              createdAt: "2026-11-19T14:30:00.000Z",
              customerName: 12345,
            },
            { ...API_ORDER_OLDER, id: "ord-omitted" },
          ],
          meta: { page: 1, limit: 20, total: 3, totalPages: 1 },
        })
      );

      const result = await getAdminOrders();
      expect(result.data.map((order) => [order.id, order.customerName])).toEqual([
        ["ord-null", null],
        ["ord-num", null],
        ["ord-omitted", null],
      ]);
    });
  });

  describe("tratamento de erros sem fallback demo", () => {
    it("limpa a sessão e lança OrdersApiError UNAUTHORIZED em resposta 401", async () => {
      mockFetch(jsonResponse({ error: "Token inválido" }, 401));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("UNAUTHORIZED");
      expect(error.status).toBe(401);
      expect(getAdminSession()).toBeNull();
    });

    it("limpa a sessão e lança OrdersApiError UNAUTHORIZED em resposta 403", async () => {
      mockFetch(jsonResponse({ error: "Acesso negado" }, 403));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("UNAUTHORIZED");
      expect(error.status).toBe(403);
      expect(getAdminSession()).toBeNull();
    });

    it("propaga mensagem da API com código VALIDATION em resposta 400", async () => {
      mockFetch(jsonResponse({ error: "Filtro de status inválido" }, 400));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("VALIDATION");
      expect(error.status).toBe(400);
      expect(error.message).toBe("Filtro de status inválido");
    });

    it("lança OrdersApiError OFFLINE em falha de rede mesmo em DEV (sem fallback demo)", async () => {
      vi.stubEnv("DEV", true);
      mockFetch(new TypeError("Failed to fetch"));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("OFFLINE");
    });

    it("lança OrdersApiError OFFLINE em resposta 500 sem fallback demo", async () => {
      vi.stubEnv("DEV", true);
      mockFetch(jsonResponse({ error: "Erro interno" }, 500));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("OFFLINE");
      expect(error.status).toBe(500);
    });

    it("lança OrdersApiError UNKNOWN quando o payload não possui array data", async () => {
      mockFetch(jsonResponse({ unexpected: true }, 200));

      const error = await captureError(getAdminOrders());

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("UNKNOWN");
    });
  });

  describe("helpers puros", () => {
    it("formatOrderNumber formata com zero à esquerda em 4 dígitos e trata valores inválidos", () => {
      expect(formatOrderNumber(1)).toBe("#0001");
      expect(formatOrderNumber(42)).toBe("#0042");
      expect(formatOrderNumber(12345)).toBe("#12345");
      expect(formatOrderNumber(Number.NaN)).toBe("#0000");
      expect(formatOrderNumber(-5)).toBe("#0000");
    });

    it("ignora page e limit inválidos (<= 0 ou NaN) na query string", async () => {
      const fetchMock = mockFetch(jsonResponse({ data: [] }));

      await getAdminOrders({ page: 0, limit: Number.NaN });

      expect(fetchMock.mock.calls[0][0]).toBe("/api/admin/orders");
    });

    it("formatOrderDateTime formata ISO date em pt-BR e trata data inválida", () => {
      const formatted = formatOrderDateTime("2026-11-20T14:30:00.000Z");
      expect(formatted).toMatch(/\d{2}\/\d{2}\/\d{4}/);
      expect(formatOrderDateTime("data-invalida")).toBe("—");
    });

    it("getOrderStatusMeta retorna rótulo e variante corretos para cada status", () => {
      expect(getOrderStatusMeta("PENDING")).toEqual({
        label: "Pendente",
        variant: "lowStock",
      });
      expect(getOrderStatusMeta("CONFIRMED")).toEqual({
        label: "Confirmado",
        variant: "available",
      });
      expect(getOrderStatusMeta("CANCELLED")).toEqual({
        label: "Cancelado",
        variant: "outOfStock",
      });
      expect(getOrderStatusMeta("UNKNOWN" as AdminOrder["status"])).toEqual({
        label: "UNKNOWN",
        variant: "neutral",
      });
    });

    it("sortOrdersNewestFirst ordena do mais recente para o mais antigo sem mutar o array original e tolera datas inválidas", () => {
      const input: AdminOrder[] = [
        { ...API_ORDER_OLDER, ...NO_CONTACT, totalAmount: 159.8, items: [] },
        {
          ...API_ORDER_NEWER,
          ...NO_CONTACT,
          id: "ord-invalid",
          createdAt: "invalid-date",
          totalAmount: 10,
          items: [],
        },
        { ...API_ORDER_NEWER, ...NO_CONTACT, totalAmount: 249.8, items: [] },
      ];

      const sorted = sortOrdersNewestFirst(input);

      expect(sorted.map((o) => o.id)).toEqual(["ord-2", "ord-1", "ord-invalid"]);
      expect(input.map((o) => o.id)).toEqual(["ord-1", "ord-invalid", "ord-2"]);
    });

    it("calcula totalPages como 0 em lista vazia quando meta é omitido", async () => {
      mockFetch(jsonResponse({ data: [] }));

      const result = await getAdminOrders();

      expect(result.meta).toEqual({ page: 1, limit: 20, total: 0, totalPages: 0 });
    });
  });
});

describe("Confirmação e cancelamento de pedidos — ordersApi (Task #307 / PBI #98)", () => {
  const API_ORDER_CONFIRMED = {
    ...API_ORDER_OLDER,
    status: "CONFIRMED" as const,
    updatedAt: "2026-11-18T11:00:00.000Z",
  };
  const API_ORDER_CANCELLED = {
    ...API_ORDER_OLDER,
    status: "CANCELLED" as const,
    updatedAt: "2026-11-18T11:05:00.000Z",
  };

  const ACTIONS = [
    {
      name: "confirmAdminOrder",
      action: confirmAdminOrder,
      path: "/api/admin/orders/ord-1/confirm",
      response: API_ORDER_CONFIRMED,
      expectedStatus: "CONFIRMED",
    },
    {
      name: "cancelAdminOrder",
      action: cancelAdminOrder,
      path: "/api/admin/orders/ord-1/cancel",
      response: API_ORDER_CANCELLED,
      expectedStatus: "CANCELLED",
    },
  ] as const;

  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAdminSession();
  });

  describe.each(ACTIONS)("$name", ({ action, path, response, expectedStatus }) => {
    it("envia PATCH autenticado para o endpoint do pedido e normaliza o pedido retornado", async () => {
      const fetchMock = mockFetch(jsonResponse(response));

      const order = await action("ord-1");

      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe(path);
      expect(init.method).toBe("PATCH");
      expect((init.headers as Record<string, string>).Authorization).toBe(
        `Bearer ${getAdminSession()?.token}`
      );
      expect(order.status).toBe(expectedStatus);
      expect(order.totalAmount).toBe(159.8);
      expect(order.items[0].unitPrice).toBe(119.9);
      expect(order.items.map((item) => item.productName)).toEqual([
        "Sutiã Renda Noir",
        "Calcinha Algodão Doce",
      ]);
    });

    it("faz trim e codifica o ID na URL", async () => {
      const fetchMock = mockFetch(jsonResponse(response));

      await action("  ord/1 ?x  ");

      expect(fetchMock.mock.calls[0][0]).toBe(path.replace("ord-1", "ord%2F1%20%3Fx"));
    });

    it("lança VALIDATION sem chamar a API quando o ID está vazio", async () => {
      const fetchMock = mockFetch();

      const error = await captureError(action("   "));

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("VALIDATION");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("preserva a mensagem da API e o motivo INSUFFICIENT_STOCK em 409", async () => {
      mockFetch(
        jsonResponse(
          {
            error: "Estoque insuficiente para Sutiã Renda Noir (M / Preto).",
            code: "INSUFFICIENT_STOCK",
          },
          409
        )
      );

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("CONFLICT");
      expect(error.status).toBe(409);
      expect(error.conflictReason).toBe("INSUFFICIENT_STOCK");
      expect(error.message).toBe("Estoque insuficiente para Sutiã Renda Noir (M / Preto).");
    });

    it("preserva a mensagem da API e o motivo STATUS_CHANGED em 409", async () => {
      mockFetch(
        jsonResponse(
          {
            error: "Não é possível alterar um pedido que já está com status Cancelado.",
            code: "STATUS_CHANGED",
          },
          409
        )
      );

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("CONFLICT");
      expect(error.conflictReason).toBe("STATUS_CHANGED");
      expect(error.message).toBe(
        "Não é possível alterar um pedido que já está com status Cancelado."
      );
    });

    it("usa conflictReason null e mensagem padrão quando o 409 vem sem code e sem error", async () => {
      mockFetch(jsonResponse({ code: "OUTRO_MOTIVO" }, 409));

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("CONFLICT");
      expect(error.conflictReason).toBeNull();
      expect(error.message.length).toBeGreaterThan(0);
    });

    it("lança NOT_FOUND com a mensagem da API em 404", async () => {
      mockFetch(jsonResponse({ error: "Pedido não encontrado." }, 404));

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("NOT_FOUND");
      expect(error.status).toBe(404);
      expect(error.message).toBe("Pedido não encontrado.");
    });

    it.each([401, 403])(
      "limpa a sessão e lança UNAUTHORIZED com mensagem de sessão expirada em %i",
      async (status) => {
        mockFetch(jsonResponse({ error: "Token inválido" }, status));

        const error = await captureError(action("ord-1"));

        expect(error.code).toBe("UNAUTHORIZED");
        expect(error.status).toBe(status);
        expect(error.message).toBe("Sua sessão expirou. Entre novamente.");
        expect(getAdminSession()).toBeNull();
      }
    );

    it("lança OFFLINE em falha de rede", async () => {
      mockFetch(new TypeError("Failed to fetch"));

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("OFFLINE");
      expect(error.status).toBeNull();
    });

    it("lança UNKNOWN quando a resposta de sucesso não traz o pedido", async () => {
      mockFetch(jsonResponse({ ok: true }));

      const error = await captureError(action("ord-1"));

      expect(error.code).toBe("UNKNOWN");
    });
  });
});

describe("Criação pública de pedidos — createPublicOrder (Task #271 / PBI #263)", () => {
  const VALID_PAYLOAD: CreatePublicOrderPayload = {
    customerName: "  Mariana Silva  ",
    items: [
      { variantId: "var-1", quantity: 1 },
      { variantId: "var-2", quantity: 2 },
    ],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAdminSession();
  });

  it("envia POST /api/orders com Content-Type application/json sem Authorization e normaliza o pedido (201)", async () => {
    const fetchMock = mockFetch(
      jsonResponse(
        {
          ...API_ORDER_OLDER,
          orderNumber: 77,
          customerName: "Mariana Silva",
        },
        201
      )
    );

    const created: CreatedPublicOrder = await createPublicOrder(VALID_PAYLOAD);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/orders");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({
      items: VALID_PAYLOAD.items,
      customerName: "Mariana Silva",
    });
    expect(created).toEqual({
      id: "ord-1",
      orderNumber: 77,
      status: "PENDING",
      customerName: "Mariana Silva",
      customerPhone: null,
      // Sem os campos do painel na resposta: assume catálogo e sem desconto (PBI #362)
      origin: "WHATSAPP",
      notes: null,
      discountType: null,
      discountValue: null,
      discountAmount: 0,
      totalAmount: 159.8,
      createdAt: "2026-11-18T10:15:00.000Z",
      updatedAt: "2026-11-18T10:15:00.000Z",
      items: [
        {
          id: "item-1",
          variantId: "var-1",
          quantity: 1,
          unitPrice: 119.9,
          size: "M",
          color: "Preto",
          productName: "Sutiã Renda Noir",
        },
        {
          id: "item-2",
          variantId: "var-2",
          quantity: 1,
          unitPrice: 39.9,
          size: "P",
          color: "Nude",
          productName: "Calcinha Algodão Doce",
        },
      ],
    });
  });

  it.each([undefined, null, "   "])(
    "normaliza customerName opcional (%p) para null e omite no corpo enviado",
    async (customerName) => {
      const fetchMock = mockFetch(jsonResponse({ ...API_ORDER_OLDER, customerName: null }, 201));

      const created = await createPublicOrder({
        items: [{ variantId: "var-1", quantity: 1 }],
        customerName,
      });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(String(init.body))).toEqual({
        items: [{ variantId: "var-1", quantity: 1 }],
      });
      expect(created.customerName).toBeNull();
    }
  );

  it.each([
    { status: 400, message: "O pedido deve conter ao menos um item." },
    {
      status: 422,
      message: 'Estoque insuficiente para a variação selecionada de "Sutiã Renda Noir".',
    },
  ])(
    "preserva a mensagem da API e lança OrdersApiError VALIDATION em resposta $status",
    async ({ status, message }) => {
      mockFetch(jsonResponse({ error: message }, status));

      const error = await captureError(createPublicOrder(VALID_PAYLOAD));

      expect(error).toBeInstanceOf(OrdersApiError);
      expect(error.code).toBe("VALIDATION");
      expect(error.status).toBe(status);
      expect(error.message).toBe(message);
    }
  );

  it("preserva a mensagem da API e lança OrdersApiError NOT_FOUND em resposta 404", async () => {
    mockFetch(jsonResponse({ error: "Variação de produto não encontrada." }, 404));

    const error = await captureError(createPublicOrder(VALID_PAYLOAD));

    expect(error).toBeInstanceOf(OrdersApiError);
    expect(error.code).toBe("NOT_FOUND");
    expect(error.status).toBe(404);
    expect(error.message).toBe("Variação de produto não encontrada.");
  });

  it("lança OrdersApiError OFFLINE em resposta 500 e em falha de rede sem limpar a sessão admin", async () => {
    seedDemoAdminSession();
    mockFetch(jsonResponse({ error: "Erro interno" }, 500), new TypeError("Failed to fetch"));

    const err500 = await captureError(createPublicOrder(VALID_PAYLOAD));
    const errNet = await captureError(createPublicOrder(VALID_PAYLOAD));

    expect(err500.code).toBe("OFFLINE");
    expect(err500.status).toBe(500);
    expect(errNet.code).toBe("OFFLINE");
    expect(errNet.status).toBeNull();
    expect(getAdminSession()).not.toBeNull();
  });

  it("lança OrdersApiError UNKNOWN quando a resposta 201 é inesperada ou em 429", async () => {
    mockFetch(
      jsonResponse({ ok: true }, 201),
      jsonResponse({ error: "Muitas tentativas. Tente novamente em instantes." }, 429)
    );

    const errUnexpected = await captureError(createPublicOrder(VALID_PAYLOAD));
    const errRateLimit = await captureError(createPublicOrder(VALID_PAYLOAD));

    expect(errUnexpected.code).toBe("UNKNOWN");
    expect(errRateLimit.code).toBe("UNKNOWN");
    expect(errRateLimit.status).toBe(429);
    expect(errRateLimit.message).toBe("Muitas tentativas. Tente novamente em instantes.");
  });

  it("não envia Authorization mesmo com sessão admin ativa e normaliza customerName da resposta 201", async () => {
    seedDemoAdminSession();
    const fetchMock = mockFetch(
      jsonResponse({ ...API_ORDER_OLDER, orderNumber: 88, customerName: "  Ana Paula  " }, 201)
    );

    const created = await createPublicOrder({
      items: [{ variantId: "var-1", quantity: 1 }],
      customerName: "Ana Paula",
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(created.customerName).toBe("Ana Paula");
  });

  it("aplica mensagens padrão em 400/422/404 sem error e rejeita 201 com orderNumber inválido", async () => {
    mockFetch(
      jsonResponse({}, 400),
      jsonResponse({ message: "Quantidade excede o estoque." }, 422),
      jsonResponse(null, 404),
      jsonResponse({ ...API_ORDER_OLDER, orderNumber: "77" }, 201)
    );

    const err400 = await captureError(createPublicOrder(VALID_PAYLOAD));
    const err422 = await captureError(createPublicOrder(VALID_PAYLOAD));
    const err404 = await captureError(createPublicOrder(VALID_PAYLOAD));
    const errInvalid = await captureError(createPublicOrder(VALID_PAYLOAD));

    expect(err400.code).toBe("VALIDATION");
    expect(err400.message).toBe("Não foi possível validar os itens do pedido.");
    expect(err422.code).toBe("VALIDATION");
    expect(err422.message).toBe("Quantidade excede o estoque.");
    expect(err404.code).toBe("NOT_FOUND");
    expect(err404.message).toBe("Variação de produto não encontrada.");
    expect(errInvalid.code).toBe("UNKNOWN");
  });
});

describe("Contato da cliente no pedido — ordersApi (Task #321 / RNF06)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    clearAdminSession();
  });

  it("envia PATCH autenticado com nome e telefone e normaliza o pedido retornado", async () => {
    const fetchMock = mockFetch(
      jsonResponse({ ...API_ORDER_OLDER, customerName: "Camila", customerPhone: "81988887777" })
    );

    const order = await updateAdminOrderCustomer(" ord-1 ", {
      customerName: "Camila",
      customerPhone: "81988887777",
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/admin/orders/ord-1/customer");
    expect(init.method).toBe("PATCH");
    const headers = init.headers as Record<string, string>;
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers.Authorization).toBe(`Bearer ${getAdminSession()?.token}`);
    expect(JSON.parse(String(init.body))).toEqual({
      customerName: "Camila",
      customerPhone: "81988887777",
    });
    expect(order.customerName).toBe("Camila");
    expect(order.customerPhone).toBe("81988887777");
    expect(order.totalAmount).toBe(159.8);
  });

  it("manda null para apagar e devolve null quando a API não traz o contato", async () => {
    const fetchMock = mockFetch(jsonResponse({ ...API_ORDER_OLDER, customerName: null }));

    const order = await updateAdminOrderCustomer("ord-1", {
      customerName: null,
      customerPhone: null,
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ customerName: null, customerPhone: null });
    expect(order.customerName).toBeNull();
    expect(order.customerPhone).toBeNull();
  });

  it("repassa a mensagem do 400, trata 404 e não chama a API sem ID", async () => {
    mockFetch(
      jsonResponse({ error: "O campo 'customerPhone' deve ter de 10 a 13 dígitos." }, 400),
      jsonResponse({ error: "Pedido não encontrado." }, 404)
    );

    const validation = await captureError(
      updateAdminOrderCustomer("ord-1", { customerName: null, customerPhone: "123" })
    );
    expect(validation.code).toBe("VALIDATION");
    expect(validation.message).toBe("O campo 'customerPhone' deve ter de 10 a 13 dígitos.");

    const notFound = await captureError(
      updateAdminOrderCustomer("ord-x", { customerName: "Ana", customerPhone: null })
    );
    expect(notFound.code).toBe("NOT_FOUND");

    const fetchMock = mockFetch();
    const noId = await captureError(
      updateAdminOrderCustomer("  ", { customerName: "Ana", customerPhone: null })
    );
    expect(noId.code).toBe("VALIDATION");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
