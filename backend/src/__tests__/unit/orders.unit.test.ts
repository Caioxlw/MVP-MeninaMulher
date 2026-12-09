import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";

type OrderStatusType = "PENDING" | "CONFIRMED" | "CANCELLED";

interface RawOrderItemRecord {
  id: string;
  orderId: string;
  variantId: string;
  quantity: number;
  unitPrice: unknown;
  variant: {
    id: string;
    size: string;
    color: string;
    productId: string;
    product: {
      id: string;
      name: string;
    };
  };
}

interface RawOrderRecord {
  id: string;
  orderNumber: number;
  status: OrderStatusType;
  customerName: string | null;
  totalAmount: unknown;
  items: RawOrderItemRecord[];
  createdAt: Date;
  updatedAt: Date;
}

interface RawOrderVariantRecord {
  id: string;
  size: string;
  color: string;
  stock: number;
  productId: string;
  product: {
    id: string;
    name: string;
    price: unknown;
    active: boolean;
  };
}

interface CreateOrderRepositoryInput {
  customerName: string | null;
  customerPhone?: string | null;
  totalAmount: number | string;
  items: Array<{
    variantId: string;
    quantity: number;
    unitPrice: number | string;
  }>;
}

interface FormattedOrderItem {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: string | number;
  size: string;
  color: string;
  productName: string;
}

interface FormattedOrder {
  id: string;
  orderNumber: number;
  status: OrderStatusType;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: string | number;
  items: FormattedOrderItem[];
  createdAt: Date;
  updatedAt: Date;
}

interface PaginatedOrdersResult {
  data: FormattedOrder[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

interface OrderStatusLogEntry {
  event: "ORDER_STATUS_CHANGE";
  orderId: string;
  orderNumber: number;
  previousStatus: OrderStatusType;
  newStatus: OrderStatusType;
  actorId?: string;
  timestamp: string;
}

interface OrderCreatedLogEntry {
  event: "ORDER_CREATED";
  orderId: string;
  orderNumber: number;
  status: OrderStatusType;
  totalAmount: string | number;
  timestamp: string;
}

type OrderLogEntry = OrderStatusLogEntry | OrderCreatedLogEntry;

interface OrderRepositoryModule {
  OrderRepository: new (dbClient?: unknown) => {
    findAll: (params: {
      status?: OrderStatusType;
      page: number;
      limit: number;
    }) => Promise<{ items: RawOrderRecord[]; total: number }>;
    findById: (id: string) => Promise<RawOrderRecord | null>;
    updateStatus: (id: string, status: OrderStatusType) => Promise<RawOrderRecord>;
    findVariantsByIds: (ids: string[]) => Promise<RawOrderVariantRecord[]>;
    createOrder: (data: CreateOrderRepositoryInput) => Promise<RawOrderRecord>;
  };
}

interface OrderServiceModule {
  OrderError: new (
    message: string,
    statusCode?: number
  ) => Error & {
    statusCode: number;
  };
  OrderService: new (
    orderRepository?: unknown,
    orderLogger?: (entry: OrderLogEntry) => void
  ) => {
    listOrders: (query?: {
      status?: unknown;
      page?: unknown;
      limit?: unknown;
    }) => Promise<PaginatedOrdersResult>;
    getOrderById: (id: string) => Promise<FormattedOrder>;
    createOrder: (payload: {
      items: Array<{ variantId: string; quantity: number }>;
      customerName?: string | null;
    }) => Promise<FormattedOrder>;
    confirmOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
    cancelOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
  };
}

interface OrderControllerModule {
  OrderController: new (orderService?: unknown) => {
    list: (req: Request, res: Response) => Promise<void>;
    getById: (req: Request, res: Response) => Promise<void>;
    create: (req: Request, res: Response) => Promise<void>;
    confirm: (req: Request, res: Response) => Promise<void>;
    cancel: (req: Request, res: Response) => Promise<void>;
  };
}

async function loadModule<T>(relativePath: string): Promise<T> {
  return (await import(relativePath)) as T;
}

function createSampleRawOrder(overrides: Partial<RawOrderRecord> = {}): RawOrderRecord {
  const now = new Date("2026-11-14T03:00:00.000Z");
  return {
    id: "ord-1",
    orderNumber: 1001,
    status: "PENDING",
    customerName: null,
    totalAmount: "149.80",
    createdAt: now,
    updatedAt: now,
    items: [
      {
        id: "item-1",
        orderId: "ord-1",
        variantId: "var-aurora-p",
        quantity: 1,
        unitPrice: "89.90",
        variant: {
          id: "var-aurora-p",
          size: "P",
          color: "Rubi",
          productId: "prod-aurora",
          product: {
            id: "prod-aurora",
            name: "Conjunto Renda Aurora",
          },
        },
      },
      {
        id: "item-2",
        orderId: "ord-1",
        variantId: "var-perola-m",
        quantity: 1,
        unitPrice: "59.90",
        variant: {
          id: "var-perola-m",
          size: "M",
          color: "Branco",
          productId: "prod-perola",
          product: {
            id: "prod-perola",
            name: "Sutiã Renda Pérola",
          },
        },
      },
    ],
    ...overrides,
  };
}

function createSampleRawVariant(
  overrides: Partial<RawOrderVariantRecord> = {}
): RawOrderVariantRecord {
  return {
    id: "var-aurora-p",
    size: "P",
    color: "Rubi",
    stock: 10,
    productId: "prod-aurora",
    product: {
      id: "prod-aurora",
      name: "Conjunto Renda Aurora",
      price: "89.90",
      active: true,
    },
    ...overrides,
  };
}

function createMockResponse(): Response {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response;
}

describe("Unidade — Camadas de Pedidos Administrativos (PBI #31 / Task #198 [red])", () => {
  describe("OrderRepository (backend/src/repositories/order.repository.ts)", () => {
    it("deve listar pedidos ordenados por createdAt desc com filtro opcional por status, paginação (skip/take) e include de items.variant.product", async () => {
      const { OrderRepository } = await loadModule<OrderRepositoryModule>(
        "../../repositories/order.repository"
      );

      const sampleOrder = createSampleRawOrder();
      const mockFindMany = vi.fn().mockResolvedValue([sampleOrder]);
      const mockCount = vi.fn().mockResolvedValue(1);

      const repo = new OrderRepository({
        order: {
          findMany: mockFindMany,
          count: mockCount,
          findUnique: vi.fn(),
          update: vi.fn(),
        },
      });

      const result = await repo.findAll({
        status: "PENDING",
        page: 2,
        limit: 10,
      });

      expect(mockFindMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { status: "PENDING" },
          orderBy: { createdAt: "desc" },
          skip: 10,
          take: 10,
          include: expect.objectContaining({
            items: expect.objectContaining({
              include: expect.objectContaining({
                variant: expect.objectContaining({
                  include: expect.objectContaining({
                    product: true,
                  }),
                }),
              }),
            }),
          }),
        })
      );
      expect(mockCount).toHaveBeenCalledWith({
        where: { status: "PENDING" },
      });
      expect(result).toEqual({
        items: [sampleOrder],
        total: 1,
      });
    });

    it("deve buscar pedido por id com itens, variação e produto via findById e atualizar status via updateStatus", async () => {
      const { OrderRepository } = await loadModule<OrderRepositoryModule>(
        "../../repositories/order.repository"
      );

      const sampleOrder = createSampleRawOrder();
      const confirmedOrder = createSampleRawOrder({ status: "CONFIRMED" });
      const mockFindUnique = vi.fn().mockResolvedValue(sampleOrder);
      const mockUpdate = vi.fn().mockResolvedValue(confirmedOrder);

      const repo = new OrderRepository({
        order: {
          findMany: vi.fn(),
          count: vi.fn(),
          findUnique: mockFindUnique,
          update: mockUpdate,
        },
      });

      const found = await repo.findById("ord-1");
      expect(mockFindUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "ord-1" },
          include: expect.objectContaining({
            items: expect.anything(),
          }),
        })
      );
      expect(found?.id).toBe("ord-1");

      const updated = await repo.updateStatus("ord-1", "CONFIRMED");
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "ord-1" },
          data: { status: "CONFIRMED" },
          include: expect.objectContaining({
            items: expect.anything(),
          }),
        })
      );
      expect(updated.status).toBe("CONFIRMED");
    });

    it("deve retornar [] em findVariantsByIds quando a lista for vazia sem consultar o banco, e buscar variações com select de produto quando não vazia", async () => {
      const { OrderRepository } = await loadModule<OrderRepositoryModule>(
        "../../repositories/order.repository"
      );

      const sampleVariant = createSampleRawVariant();
      const mockVariantFindMany = vi.fn().mockResolvedValue([sampleVariant]);

      const repo = new OrderRepository({
        order: {
          findMany: vi.fn(),
          count: vi.fn(),
          findUnique: vi.fn(),
          update: vi.fn(),
          create: vi.fn(),
        },
        productVariant: {
          findMany: mockVariantFindMany,
        },
      });

      const emptyResult = await repo.findVariantsByIds([]);
      expect(emptyResult).toEqual([]);
      expect(mockVariantFindMany).not.toHaveBeenCalled();

      const foundVariants = await repo.findVariantsByIds(["var-aurora-p"]);
      expect(mockVariantFindMany).toHaveBeenCalledWith({
        where: { id: { in: ["var-aurora-p"] } },
        include: {
          product: {
            select: {
              id: true,
              name: true,
              price: true,
              active: true,
            },
          },
        },
      });
      expect(foundVariants).toEqual([sampleVariant]);
    });

    it("deve criar pedido PENDING com itens aninhados diretamente via db.order.create em createOrder", async () => {
      const { OrderRepository } = await loadModule<OrderRepositoryModule>(
        "../../repositories/order.repository"
      );

      const sampleOrder = createSampleRawOrder({ customerName: "Maria Silva" });
      const mockCreate = vi.fn().mockResolvedValue(sampleOrder);

      const repo = new OrderRepository({
        order: {
          findMany: vi.fn(),
          count: vi.fn(),
          findUnique: vi.fn(),
          update: vi.fn(),
          create: mockCreate,
        },
        productVariant: {
          findMany: vi.fn(),
        },
      });

      const result = await repo.createOrder({
        customerName: "Maria Silva",
        customerPhone: "81999998888",
        totalAmount: 149.8,
        items: [
          { variantId: "var-aurora-p", quantity: 1, unitPrice: "89.90" },
          { variantId: "var-perola-m", quantity: 1, unitPrice: "59.90" },
        ],
      });

      expect(mockCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            customerName: "Maria Silva",
            customerPhone: "81999998888",
            status: "PENDING",
            totalAmount: 149.8,
            items: {
              create: [
                { variantId: "var-aurora-p", quantity: 1, unitPrice: "89.90" },
                { variantId: "var-perola-m", quantity: 1, unitPrice: "59.90" },
              ],
            },
          },
          include: expect.objectContaining({
            items: expect.anything(),
          }),
        })
      );
      expect(result).toEqual(sampleOrder);
    });
  });

  describe("OrderService (backend/src/services/order.service.ts)", () => {
    it("deve listar pedidos paginados (defaults page=1, limit=20) formatando items com size, color e productName sem expor dados pessoais", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const sampleOrder = createSampleRawOrder();
      const mockFindAll = vi.fn().mockResolvedValue({
        items: [sampleOrder],
        total: 25,
      });

      const service = new OrderService({
        findAll: mockFindAll,
        findById: vi.fn(),
        updateStatus: vi.fn(),
      });

      const response = await service.listOrders({
        status: "PENDING",
        page: "2",
        limit: "10",
      });

      expect(mockFindAll).toHaveBeenCalledWith({
        status: "PENDING",
        page: 2,
        limit: 10,
      });
      expect(response.meta).toEqual({
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
      });
      expect(response.data).toHaveLength(1);
      expect(response.data[0]).toMatchObject({
        id: "ord-1",
        orderNumber: 1001,
        status: "PENDING",
        items: [
          {
            id: "item-1",
            variantId: "var-aurora-p",
            quantity: 1,
            size: "P",
            color: "Rubi",
            productName: "Conjunto Renda Aurora",
          },
          {
            id: "item-2",
            variantId: "var-perola-m",
            quantity: 1,
            size: "M",
            color: "Branco",
            productName: "Sutiã Renda Pérola",
          },
        ],
      });
      // RNF06 (Task #321): telefone é opcional e vem null quando a cliente não informou
      expect(response.data[0].customerPhone).toBeNull();
      expect(response.data[0]).not.toHaveProperty("customerEmail");
    });

    it("deve lançar OrderError 400 para filtro status inválido ou parâmetros de paginação inválidos (page < 1, limit < 1, limit > 100)", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi.fn(),
        updateStatus: vi.fn(),
      });

      await expect(service.listOrders({ status: "SHIPPED" })).rejects.toMatchObject({
        statusCode: 400,
      });

      await expect(service.listOrders({ page: 0 })).rejects.toMatchObject({
        statusCode: 400,
      });

      await expect(service.listOrders({ limit: 0 })).rejects.toMatchObject({
        statusCode: 400,
      });

      await expect(service.listOrders({ limit: 101 })).rejects.toMatchObject({
        statusCode: 400,
      });

      await expect(service.listOrders({ page: "abc" })).rejects.toMatchObject({
        statusCode: 400,
      });
    });

    it("deve retornar pedido detalhado em getOrderById ou lançar OrderError 404 quando não encontrado", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const sampleOrder = createSampleRawOrder();
      const mockFindById = vi.fn().mockResolvedValueOnce(sampleOrder).mockResolvedValueOnce(null);

      const service = new OrderService({
        findAll: vi.fn(),
        findById: mockFindById,
        updateStatus: vi.fn(),
      });

      const order = await service.getOrderById("ord-1");
      expect(order.id).toBe("ord-1");
      expect(order.items[0]).toMatchObject({
        variantId: "var-aurora-p",
        size: "P",
        color: "Rubi",
        productName: "Conjunto Renda Aurora",
      });

      await expect(service.getOrderById("ord-inexistente")).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it("deve confirmar (PENDING -> CONFIRMED) e cancelar (PENDING -> CANCELLED) pedidos pendentes e rejeitar já finalizados com 409 Conflict", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const pendingOrder = createSampleRawOrder({ id: "ord-pending", status: "PENDING" });
      const confirmedOrder = createSampleRawOrder({ id: "ord-pending", status: "CONFIRMED" });
      const cancelledOrder = createSampleRawOrder({ id: "ord-pending", status: "CANCELLED" });

      const mockFindById = vi
        .fn()
        .mockResolvedValueOnce(pendingOrder) // confirmOrder ok
        .mockResolvedValueOnce(pendingOrder) // cancelOrder ok
        .mockResolvedValueOnce(confirmedOrder) // confirmOrder em pedido já CONFIRMED -> 409
        .mockResolvedValueOnce(cancelledOrder) // confirmOrder em pedido já CANCELLED -> 409
        .mockResolvedValueOnce(confirmedOrder) // cancelOrder em pedido já CONFIRMED -> 409
        .mockResolvedValueOnce(null); // confirmOrder em pedido inexistente -> 404

      const mockUpdateStatus = vi
        .fn()
        .mockResolvedValueOnce(confirmedOrder)
        .mockResolvedValueOnce(cancelledOrder);

      const mockLogger = vi.fn();

      const service = new OrderService(
        {
          findAll: vi.fn(),
          findById: mockFindById,
          updateStatus: mockUpdateStatus,
        },
        mockLogger
      );

      const confirmedResult = await service.confirmOrder("ord-pending", "admin-1");
      expect(confirmedResult.status).toBe("CONFIRMED");
      expect(mockUpdateStatus).toHaveBeenCalledWith("ord-pending", "CONFIRMED");
      expect(mockLogger).toHaveBeenCalledWith(
        expect.objectContaining({
          event: "ORDER_STATUS_CHANGE",
          orderId: "ord-pending",
          previousStatus: "PENDING",
          newStatus: "CONFIRMED",
          actorId: "admin-1",
        })
      );

      const cancelledResult = await service.cancelOrder("ord-pending", "admin-1");
      expect(cancelledResult.status).toBe("CANCELLED");
      expect(mockUpdateStatus).toHaveBeenCalledWith("ord-pending", "CANCELLED");

      await expect(service.confirmOrder("ord-pending")).rejects.toMatchObject({
        statusCode: 409,
      });

      await expect(service.confirmOrder("ord-pending")).rejects.toMatchObject({
        statusCode: 409,
      });

      await expect(service.cancelOrder("ord-pending")).rejects.toMatchObject({
        statusCode: 409,
      });

      await expect(service.confirmOrder("ord-404")).rejects.toMatchObject({
        statusCode: 404,
      });
    });

    it("deve expor customerName (string | null) em listOrders e getOrderById", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const namedOrder = createSampleRawOrder({ id: "ord-named", customerName: "Maria Silva" });
      const unnamedOrder = createSampleRawOrder({ id: "ord-unnamed", customerName: null });

      const service = new OrderService({
        findAll: vi.fn().mockResolvedValue({
          items: [namedOrder, unnamedOrder],
          total: 2,
        }),
        findById: vi.fn().mockResolvedValueOnce(namedOrder).mockResolvedValueOnce(unnamedOrder),
        updateStatus: vi.fn(),
      });

      const listResult = await service.listOrders();
      expect(listResult.data[0].customerName).toBe("Maria Silva");
      expect(listResult.data[1].customerName).toBeNull();

      const namedDetail = await service.getOrderById("ord-named");
      expect(namedDetail.customerName).toBe("Maria Silva");

      const unnamedDetail = await service.getOrderById("ord-unnamed");
      expect(unnamedDetail.customerName).toBeNull();
    });

    it("deve criar pedido PENDING via createOrder agregando variantId duplicados, recalculando unitPrice/totalAmount no servidor, fazendo trim de customerName, sem debitar estoque e emitindo ORDER_CREATED", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const variantAurora = createSampleRawVariant({
        id: "var-aurora-p",
        stock: 5,
        product: {
          id: "prod-aurora",
          name: "Conjunto Renda Aurora",
          price: "89.90",
          active: true,
        },
      });
      const variantPerola = createSampleRawVariant({
        id: "var-perola-m",
        size: "M",
        color: "Branco",
        stock: 4,
        productId: "prod-perola",
        product: {
          id: "prod-perola",
          name: "Sutiã Renda Pérola",
          price: "59.90",
          active: true,
        },
      });

      const createdRawOrder = createSampleRawOrder({
        id: "ord-created-1",
        orderNumber: 1050,
        status: "PENDING",
        customerName: "Maria Silva",
        totalAmount: "329.60",
        items: [
          {
            id: "item-1",
            orderId: "ord-created-1",
            variantId: "var-aurora-p",
            quantity: 3,
            unitPrice: "89.90",
            variant: {
              id: "var-aurora-p",
              size: "P",
              color: "Rubi",
              productId: "prod-aurora",
              product: { id: "prod-aurora", name: "Conjunto Renda Aurora" },
            },
          },
          {
            id: "item-2",
            orderId: "ord-created-1",
            variantId: "var-perola-m",
            quantity: 1,
            unitPrice: "59.90",
            variant: {
              id: "var-perola-m",
              size: "M",
              color: "Branco",
              productId: "prod-perola",
              product: { id: "prod-perola", name: "Sutiã Renda Pérola" },
            },
          },
        ],
      });

      const mockFindVariantsByIds = vi.fn().mockResolvedValue([variantAurora, variantPerola]);
      const mockCreateOrder = vi.fn().mockResolvedValue(createdRawOrder);
      const mockLogger = vi.fn();

      const service = new OrderService(
        {
          findAll: vi.fn(),
          findById: vi.fn(),
          updateStatus: vi.fn(),
          findVariantsByIds: mockFindVariantsByIds,
          createOrder: mockCreateOrder,
        },
        mockLogger
      );

      const result = await service.createOrder({
        items: [
          { variantId: "var-aurora-p", quantity: 1 },
          { variantId: "var-perola-m", quantity: 1 },
          { variantId: "var-aurora-p", quantity: 2 },
        ],
        customerName: "  Maria Silva  ",
      });

      expect(mockFindVariantsByIds).toHaveBeenCalledTimes(1);
      const requestedIds = mockFindVariantsByIds.mock.calls[0][0] as string[];
      expect(new Set(requestedIds)).toEqual(new Set(["var-aurora-p", "var-perola-m"]));

      expect(mockCreateOrder).toHaveBeenCalledTimes(1);
      const createInput = mockCreateOrder.mock.calls[0][0] as CreateOrderRepositoryInput;
      expect(createInput.customerName).toBe("Maria Silva");
      expect(Number(createInput.totalAmount)).toBeCloseTo(329.6, 2);
      expect(createInput.items).toHaveLength(2);

      const auroraItem = createInput.items.find((i) => i.variantId === "var-aurora-p");
      const perolaItem = createInput.items.find((i) => i.variantId === "var-perola-m");
      expect(auroraItem?.quantity).toBe(3);
      expect(Number(auroraItem?.unitPrice)).toBeCloseTo(89.9, 2);
      expect(perolaItem?.quantity).toBe(1);
      expect(Number(perolaItem?.unitPrice)).toBeCloseTo(59.9, 2);

      // Estoque não deve ser debitado na criação do pedido
      expect(variantAurora.stock).toBe(5);
      expect(variantPerola.stock).toBe(4);

      expect(result).toMatchObject({
        id: "ord-created-1",
        orderNumber: 1050,
        status: "PENDING",
        customerName: "Maria Silva",
      });
      expect(Number(result.totalAmount)).toBeCloseTo(329.6, 2);

      expect(mockLogger).toHaveBeenCalledWith(
        expect.objectContaining({
          event: "ORDER_CREATED",
          orderId: "ord-created-1",
          orderNumber: 1050,
        })
      );
    });

    it("deve normalizar customerName vazio ou apenas espaços para null em createOrder", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const variantAurora = createSampleRawVariant({ id: "var-aurora-p", stock: 5 });
      const createdOrder = createSampleRawOrder({
        id: "ord-no-name",
        customerName: null,
        totalAmount: "89.90",
      });

      const mockCreateOrder = vi.fn().mockResolvedValue(createdOrder);

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi.fn(),
        updateStatus: vi.fn(),
        findVariantsByIds: vi.fn().mockResolvedValue([variantAurora]),
        createOrder: mockCreateOrder,
      });

      const result = await service.createOrder({
        items: [{ variantId: "var-aurora-p", quantity: 1 }],
        customerName: "   ",
      });

      expect(mockCreateOrder).toHaveBeenCalledWith(
        expect.objectContaining({
          customerName: null,
        })
      );
      expect(result.customerName).toBeNull();
    });

    it("deve lançar OrderError 400 em createOrder para payload inválido (items ausente/vazio/não-array, variantId inválido, quantity <= 0 ou não-inteiro, customerName inválido ou > 120 chars)", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const mockFindVariantsByIds = vi.fn();
      const mockCreateOrder = vi.fn();

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi.fn(),
        updateStatus: vi.fn(),
        findVariantsByIds: mockFindVariantsByIds,
        createOrder: mockCreateOrder,
      });

      const invalidPayloads: unknown[] = [
        undefined,
        {},
        { items: "not-an-array" },
        { items: [] },
        { items: [{ variantId: "", quantity: 1 }] },
        { items: [{ variantId: "   ", quantity: 1 }] },
        { items: [{ variantId: 123, quantity: 1 }] },
        { items: [{ variantId: "var-1", quantity: 0 }] },
        { items: [{ variantId: "var-1", quantity: -2 }] },
        { items: [{ variantId: "var-1", quantity: 1.5 }] },
        { items: [{ variantId: "var-1", quantity: "2" }] },
        { items: [{ variantId: "var-1", quantity: 1 }], customerName: 123 },
        { items: [{ variantId: "var-1", quantity: 1 }], customerName: true },
        { items: [{ variantId: "var-1", quantity: 1 }], customerName: "a".repeat(121) },
      ];

      for (const payload of invalidPayloads) {
        await expect(
          service.createOrder(
            payload as {
              items: Array<{ variantId: string; quantity: number }>;
              customerName?: string | null;
            }
          )
        ).rejects.toMatchObject({
          statusCode: 400,
        });
      }

      expect(mockFindVariantsByIds).not.toHaveBeenCalled();
      expect(mockCreateOrder).not.toHaveBeenCalled();
    });

    it("deve lançar OrderError 404 para variação inexistente e 422 para produto inativo ou estoque insuficiente (sem debitar estoque)", async () => {
      const { OrderService } = await loadModule<OrderServiceModule>("../../services/order.service");

      const inactiveVariant = createSampleRawVariant({
        id: "var-inactive",
        stock: 10,
        product: {
          id: "prod-inactive",
          name: "Produto Inativo",
          price: "79.90",
          active: false,
        },
      });
      const lowStockVariant = createSampleRawVariant({
        id: "var-low-stock",
        stock: 2,
        product: {
          id: "prod-low-stock",
          name: "Produto Estoque Baixo",
          price: "79.90",
          active: true,
        },
      });

      const mockFindVariantsByIds = vi
        .fn()
        .mockResolvedValueOnce([]) // variação não encontrada -> 404
        .mockResolvedValueOnce([inactiveVariant]) // produto inativo -> 422
        .mockResolvedValueOnce([lowStockVariant]); // estoque insuficiente para soma (2 + 1 > 2) -> 422

      const mockCreateOrder = vi.fn();

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi.fn(),
        updateStatus: vi.fn(),
        findVariantsByIds: mockFindVariantsByIds,
        createOrder: mockCreateOrder,
      });

      await expect(
        service.createOrder({ items: [{ variantId: "var-inexistente", quantity: 1 }] })
      ).rejects.toMatchObject({ statusCode: 404 });

      await expect(
        service.createOrder({ items: [{ variantId: "var-inactive", quantity: 1 }] })
      ).rejects.toMatchObject({ statusCode: 422 });

      await expect(
        service.createOrder({
          items: [
            { variantId: "var-low-stock", quantity: 2 },
            { variantId: "var-low-stock", quantity: 1 },
          ],
        })
      ).rejects.toMatchObject({ statusCode: 422 });

      expect(mockCreateOrder).not.toHaveBeenCalled();
      expect(lowStockVariant.stock).toBe(2);
    });
  });

  describe("OrderController (backend/src/controllers/order.controller.ts)", () => {
    it("deve extrair query/params, delegar ao OrderService e formatar respostas HTTP 200, 400, 404 e 409", async () => {
      const { OrderController } = await loadModule<OrderControllerModule>(
        "../../controllers/order.controller"
      );
      const { OrderError } = await loadModule<OrderServiceModule>("../../services/order.service");

      const mockListOrders = vi.fn().mockResolvedValue({
        data: [],
        meta: { page: 1, limit: 10, total: 0, totalPages: 0 },
      });
      const mockGetOrderById = vi
        .fn()
        .mockResolvedValueOnce({ id: "ord-1", status: "PENDING", items: [] })
        .mockRejectedValueOnce(new OrderError("Pedido não encontrado.", 404));
      const mockConfirmOrder = vi
        .fn()
        .mockResolvedValueOnce({ id: "ord-1", status: "CONFIRMED", items: [] })
        .mockRejectedValueOnce(new OrderError("Pedido já finalizado.", 409));
      const mockCancelOrder = vi
        .fn()
        .mockResolvedValueOnce({ id: "ord-1", status: "CANCELLED", items: [] })
        .mockRejectedValueOnce(new OrderError("Status inválido.", 400));

      const controller = new OrderController({
        listOrders: mockListOrders,
        getOrderById: mockGetOrderById,
        confirmOrder: mockConfirmOrder,
        cancelOrder: mockCancelOrder,
      });

      // 200 em list
      const listRes = createMockResponse();
      await controller.list(
        { query: { status: "PENDING", page: "1", limit: "10" } } as unknown as Request,
        listRes
      );
      expect(mockListOrders).toHaveBeenCalledWith({
        status: "PENDING",
        page: "1",
        limit: "10",
      });
      expect(listRes.status).toHaveBeenCalledWith(200);

      // 200 e 404 em getById
      const getOkRes = createMockResponse();
      await controller.getById({ params: { id: "ord-1" } } as unknown as Request, getOkRes);
      expect(getOkRes.status).toHaveBeenCalledWith(200);

      const get404Res = createMockResponse();
      await controller.getById({ params: { id: "ord-404" } } as unknown as Request, get404Res);
      expect(get404Res.status).toHaveBeenCalledWith(404);

      // 200 e 409 em confirm
      const confirmOkRes = createMockResponse();
      await controller.confirm(
        { params: { id: "ord-1" }, user: { id: "admin-1" } } as unknown as Request,
        confirmOkRes
      );
      expect(confirmOkRes.status).toHaveBeenCalledWith(200);

      const confirm409Res = createMockResponse();
      await controller.confirm({ params: { id: "ord-1" } } as unknown as Request, confirm409Res);
      expect(confirm409Res.status).toHaveBeenCalledWith(409);

      // 200 e 400 em cancel
      const cancelOkRes = createMockResponse();
      await controller.cancel(
        { params: { id: "ord-1" }, user: { id: "admin-1" } } as unknown as Request,
        cancelOkRes
      );
      expect(cancelOkRes.status).toHaveBeenCalledWith(200);

      const cancel400Res = createMockResponse();
      await controller.cancel({ params: { id: "ord-1" } } as unknown as Request, cancel400Res);
      expect(cancel400Res.status).toHaveBeenCalledWith(400);
    });

    it("deve criar pedido via create retornando 201 Created e propagar OrderError e erro genérico 500", async () => {
      const { OrderController } = await loadModule<OrderControllerModule>(
        "../../controllers/order.controller"
      );
      const { OrderError } = await loadModule<OrderServiceModule>("../../services/order.service");

      const createdOrder = {
        id: "ord-new",
        orderNumber: 1051,
        status: "PENDING",
        customerName: "Ana",
        totalAmount: "89.90",
        items: [],
      };
      const mockCreateOrder = vi
        .fn()
        .mockResolvedValueOnce(createdOrder)
        .mockRejectedValueOnce(new OrderError("Estoque insuficiente.", 422))
        .mockRejectedValueOnce(new Error("Unexpected DB failure"));

      const controller = new OrderController({
        listOrders: vi.fn(),
        getOrderById: vi.fn(),
        createOrder: mockCreateOrder,
        confirmOrder: vi.fn(),
        cancelOrder: vi.fn(),
      });

      const okRes = createMockResponse();
      const payload = { items: [{ variantId: "var-aurora-p", quantity: 1 }], customerName: "Ana" };
      await controller.create({ body: payload } as unknown as Request, okRes);
      expect(mockCreateOrder).toHaveBeenCalledWith(payload);
      expect(okRes.status).toHaveBeenCalledWith(201);
      expect(okRes.json).toHaveBeenCalledWith(createdOrder);

      const err422Res = createMockResponse();
      await controller.create({ body: payload } as unknown as Request, err422Res);
      expect(err422Res.status).toHaveBeenCalledWith(422);
      expect(err422Res.json).toHaveBeenCalledWith({ error: "Estoque insuficiente." });

      const err500Res = createMockResponse();
      await controller.create({ body: payload } as unknown as Request, err500Res);
      expect(err500Res.status).toHaveBeenCalledWith(500);
      expect(err500Res.json).toHaveBeenCalledWith({
        error: "Erro interno ao processar pedidos.",
      });
    });
  });

  describe("Baixa automática de estoque na confirmação (PBI #33 / Task #296 [red])", () => {
    it("OrderRepository.confirmWithStockDebit deve executar em $transaction, validar status PENDING e debitar estoque condicional de cada item", async () => {
      const { OrderRepository } = await loadModule<
        OrderRepositoryModule & {
          OrderRepository: new (dbClient?: unknown) => {
            confirmWithStockDebit: (id: string) => Promise<RawOrderRecord>;
          };
        }
      >("../../repositories/order.repository");

      const pendingOrder = createSampleRawOrder({ id: "ord-tx", status: "PENDING" });
      const confirmedOrder = createSampleRawOrder({ id: "ord-tx", status: "CONFIRMED" });

      const txOrderUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
      const txOrderFindUnique = vi
        .fn()
        .mockResolvedValueOnce(pendingOrder)
        .mockResolvedValueOnce(confirmedOrder);
      const txVariantUpdateMany = vi.fn().mockResolvedValue({ count: 1 });

      const mockTransaction = vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            findUnique: txOrderFindUnique,
            updateMany: txOrderUpdateMany,
          },
          productVariant: {
            updateMany: txVariantUpdateMany,
          },
        })
      );

      const repo = new OrderRepository({
        order: {
          findMany: vi.fn(),
          count: vi.fn(),
          findUnique: vi.fn(),
          update: vi.fn(),
        },
        $transaction: mockTransaction,
      });

      const result = await repo.confirmWithStockDebit("ord-tx");

      expect(mockTransaction).toHaveBeenCalledTimes(1);
      expect(txOrderUpdateMany).toHaveBeenCalledWith({
        where: { id: "ord-tx", status: "PENDING" },
        data: { status: "CONFIRMED" },
      });
      expect(txVariantUpdateMany).toHaveBeenNthCalledWith(1, {
        where: { id: "var-aurora-p", stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      });
      expect(txVariantUpdateMany).toHaveBeenNthCalledWith(2, {
        where: { id: "var-perola-m", stock: { gte: 1 } },
        data: { stock: { decrement: 1 } },
      });
      expect(result.status).toBe("CONFIRMED");
    });

    it("OrderRepository.confirmWithStockDebit deve lançar erro de conflito (409) quando algum item não tiver estoque suficiente ou o pedido já tiver sido confirmado", async () => {
      const { OrderRepository } = await loadModule<
        OrderRepositoryModule & {
          OrderRepository: new (dbClient?: unknown) => {
            confirmWithStockDebit: (id: string) => Promise<RawOrderRecord>;
          };
        }
      >("../../repositories/order.repository");

      const pendingOrder = createSampleRawOrder({ id: "ord-tx", status: "PENDING" });

      // Caso 1: estoque insuficiente em um item -> updateMany de productVariant retorna count: 0
      const repoInsufficient = new OrderRepository({
        order: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue(pendingOrder),
              updateMany: vi.fn().mockResolvedValue({ count: 1 }),
            },
            productVariant: {
              updateMany: vi
                .fn()
                .mockResolvedValueOnce({ count: 1 })
                .mockResolvedValueOnce({ count: 0 }),
            },
          }),
      });

      await expect(repoInsufficient.confirmWithStockDebit("ord-tx")).rejects.toMatchObject({
        statusCode: 409,
      });

      // Caso 2: pedido já alterado por requisição concorrente -> order.updateMany retorna count: 0
      const repoConcurrent = new OrderRepository({
        order: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
          fn({
            order: {
              findUnique: vi.fn().mockResolvedValue(pendingOrder),
              updateMany: vi.fn().mockResolvedValue({ count: 0 }),
            },
            productVariant: {
              updateMany: vi.fn(),
            },
          }),
      });

      await expect(repoConcurrent.confirmWithStockDebit("ord-tx")).rejects.toMatchObject({
        statusCode: 409,
      });
    });

    it("OrderService.confirmOrder deve delegar para confirmWithStockDebit e não emitir log quando houver erro 409 de estoque/concorrência", async () => {
      const { OrderError, OrderService } = await loadModule<OrderServiceModule>(
        "../../services/order.service"
      );

      const pendingOrder = createSampleRawOrder({ id: "ord-1", status: "PENDING" });
      const confirmedOrder = createSampleRawOrder({ id: "ord-1", status: "CONFIRMED" });

      const mockConfirmWithStockDebit = vi
        .fn()
        .mockResolvedValueOnce(confirmedOrder)
        .mockRejectedValueOnce(
          new OrderError("Estoque insuficiente para Sutiã Renda Pérola.", 409)
        );
      const mockLogger = vi.fn();

      const service = new OrderService(
        {
          findAll: vi.fn(),
          findById: vi.fn().mockResolvedValue(pendingOrder),
          updateStatus: vi.fn(),
          confirmWithStockDebit: mockConfirmWithStockDebit,
        },
        mockLogger
      );

      const okResult = await service.confirmOrder("ord-1", "admin-1");
      expect(okResult.status).toBe("CONFIRMED");
      expect(mockConfirmWithStockDebit).toHaveBeenCalledWith("ord-1");
      expect(mockLogger).toHaveBeenCalledTimes(1);

      await expect(service.confirmOrder("ord-1", "admin-1")).rejects.toMatchObject({
        statusCode: 409,
      });
      // Não deve emitir log extra quando a transação falha
      expect(mockLogger).toHaveBeenCalledTimes(1);
    });
  });

  describe("Código do conflito 409 e status em português (PBI #98 / Task #306)", () => {
    type ConflictCode = "INSUFFICIENT_STOCK" | "STATUS_CHANGED";

    interface ConflictRepositoryModule {
      OrderConflictError: new (
        message: string,
        statusCode?: number,
        code?: ConflictCode
      ) => Error & { statusCode: number; code?: ConflictCode };
      OrderRepository: new (dbClient?: unknown) => {
        confirmWithStockDebit: (id: string) => Promise<RawOrderRecord>;
      };
    }

    interface ConflictServiceModule {
      OrderError: new (
        message: string,
        statusCode?: number,
        code?: ConflictCode
      ) => Error & { statusCode: number; code?: ConflictCode };
      OrderService: OrderServiceModule["OrderService"];
    }

    function createTransactionalRepo(
      OrderRepository: ConflictRepositoryModule["OrderRepository"],
      tx: {
        findUnique: ReturnType<typeof vi.fn>;
        orderUpdateMany?: ReturnType<typeof vi.fn>;
        variantUpdateMany?: ReturnType<typeof vi.fn>;
      }
    ) {
      return new OrderRepository({
        order: { findMany: vi.fn(), count: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
        $transaction: async (fn: (client: unknown) => Promise<unknown>) =>
          fn({
            order: {
              findUnique: tx.findUnique,
              updateMany: tx.orderUpdateMany ?? vi.fn().mockResolvedValue({ count: 1 }),
            },
            productVariant: {
              updateMany: tx.variantUpdateMany ?? vi.fn().mockResolvedValue({ count: 1 }),
            },
          }),
      });
    }

    it("OrderRepository.confirmWithStockDebit deve marcar o 409 com code INSUFFICIENT_STOCK ou STATUS_CHANGED", async () => {
      const { OrderRepository } = await loadModule<ConflictRepositoryModule>(
        "../../repositories/order.repository"
      );
      const pendingOrder = createSampleRawOrder({ id: "ord-tx", status: "PENDING" });

      const repoInsufficient = createTransactionalRepo(OrderRepository, {
        findUnique: vi.fn().mockResolvedValue(pendingOrder),
        variantUpdateMany: vi.fn().mockResolvedValueOnce({ count: 0 }),
      });
      await expect(repoInsufficient.confirmWithStockDebit("ord-tx")).rejects.toMatchObject({
        statusCode: 409,
        code: "INSUFFICIENT_STOCK",
      });

      const repoConcurrent = createTransactionalRepo(OrderRepository, {
        findUnique: vi.fn().mockResolvedValue(pendingOrder),
        orderUpdateMany: vi.fn().mockResolvedValue({ count: 0 }),
      });
      await expect(repoConcurrent.confirmWithStockDebit("ord-tx")).rejects.toMatchObject({
        statusCode: 409,
        code: "STATUS_CHANGED",
      });

      const repoAlreadyCancelled = createTransactionalRepo(OrderRepository, {
        findUnique: vi
          .fn()
          .mockResolvedValue(createSampleRawOrder({ id: "ord-tx", status: "CANCELLED" })),
      });
      const error = await repoAlreadyCancelled.confirmWithStockDebit("ord-tx").catch((e) => e);
      expect(error).toMatchObject({ statusCode: 409, code: "STATUS_CHANGED" });
      expect(error.message).toContain("Cancelado");
      expect(error.message).not.toContain("CANCELLED");
    });

    it("OrderService deve responder 409 STATUS_CHANGED com o status em português ao alterar pedido já finalizado", async () => {
      const { OrderService } = await loadModule<ConflictServiceModule>(
        "../../services/order.service"
      );

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi
          .fn()
          .mockResolvedValueOnce(createSampleRawOrder({ status: "CONFIRMED" }))
          .mockResolvedValueOnce(createSampleRawOrder({ status: "CANCELLED" })),
        updateStatus: vi.fn(),
      });

      const confirmedError = await service.confirmOrder("ord-1").catch((e) => e);
      expect(confirmedError).toMatchObject({ statusCode: 409, code: "STATUS_CHANGED" });
      expect(confirmedError.message).toBe(
        "Não é possível alterar um pedido que já está com status Confirmado."
      );

      const cancelledError = await service.cancelOrder("ord-1").catch((e) => e);
      expect(cancelledError).toMatchObject({ statusCode: 409, code: "STATUS_CHANGED" });
      expect(cancelledError.message).toBe(
        "Não é possível alterar um pedido que já está com status Cancelado."
      );
    });

    it("OrderService.confirmOrder deve preservar o code do OrderConflictError vindo do repositório", async () => {
      const { OrderService } = await loadModule<ConflictServiceModule>(
        "../../services/order.service"
      );
      const { OrderConflictError } = await loadModule<ConflictRepositoryModule>(
        "../../repositories/order.repository"
      );

      const service = new OrderService({
        findAll: vi.fn(),
        findById: vi.fn().mockResolvedValue(createSampleRawOrder({ status: "PENDING" })),
        updateStatus: vi.fn(),
        confirmWithStockDebit: vi
          .fn()
          .mockRejectedValue(
            new OrderConflictError(
              "Estoque insuficiente para Sutiã Renda Pérola (M / Branco).",
              409,
              "INSUFFICIENT_STOCK"
            )
          ),
      });

      await expect(service.confirmOrder("ord-1")).rejects.toMatchObject({
        statusCode: 409,
        code: "INSUFFICIENT_STOCK",
        message: "Estoque insuficiente para Sutiã Renda Pérola (M / Branco).",
      });
    });

    it("OrderController deve incluir o code no corpo do erro apenas quando ele existir", async () => {
      const { OrderController } = await loadModule<OrderControllerModule>(
        "../../controllers/order.controller"
      );
      const { OrderError } = await loadModule<ConflictServiceModule>(
        "../../services/order.service"
      );

      const controller = new OrderController({
        listOrders: vi.fn(),
        getOrderById: vi.fn(),
        confirmOrder: vi
          .fn()
          .mockRejectedValue(new OrderError("Estoque insuficiente.", 409, "INSUFFICIENT_STOCK")),
        cancelOrder: vi.fn().mockRejectedValue(new OrderError("Pedido não encontrado.", 404)),
      });

      const confirmRes = createMockResponse();
      await controller.confirm({ params: { id: "ord-1" } } as unknown as Request, confirmRes);
      expect(confirmRes.status).toHaveBeenCalledWith(409);
      expect(confirmRes.json).toHaveBeenCalledWith({
        error: "Estoque insuficiente.",
        code: "INSUFFICIENT_STOCK",
      });

      const cancelRes = createMockResponse();
      await controller.cancel({ params: { id: "ord-1" } } as unknown as Request, cancelRes);
      expect(cancelRes.status).toHaveBeenCalledWith(404);
      expect(cancelRes.json).toHaveBeenCalledWith({ error: "Pedido não encontrado." });
    });
  });
});
