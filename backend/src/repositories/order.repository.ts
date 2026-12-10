import type { OrderStatus, PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../lib/prisma";

export interface RawOrderItemRecord {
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

export interface RawOrderRecord {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  customerName: string | null;
  customerPhone?: string | null;
  totalAmount: unknown;
  items: RawOrderItemRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface RawOrderVariantRecord {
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

export interface CreateOrderRepositoryInput {
  customerName: string | null;
  customerPhone?: string | null;
  totalAmount: number | string;
  items: Array<{
    variantId: string;
    quantity: number;
    unitPrice: number | string;
  }>;
}

/** Dados de contato que a empresária pode corrigir no painel (Task #321 — RNF06). */
export interface UpdateOrderCustomerInput {
  customerName?: string | null;
  customerPhone?: string | null;
}

export interface FindAllOrdersParams {
  status?: OrderStatus;
  page: number;
  limit: number;
}

/**
 * Motivo de um conflito (409) na alteração de status do pedido, para o cliente da API decidir a ação
 * sem depender do texto da mensagem (`PBI #98` / `RF15`).
 */
export type OrderConflictCode = "INSUFFICIENT_STOCK" | "STATUS_CHANGED";

const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  PENDING: "Pendente",
  CONFIRMED: "Confirmado",
  CANCELLED: "Cancelado",
};

export function buildStatusChangedMessage(status: OrderStatus): string {
  return `Não é possível alterar um pedido que já está com status ${ORDER_STATUS_LABELS[status] ?? status}.`;
}

export interface OrdersSummaryParams {
  monthStart: Date;
  monthEnd: Date;
  /** Variações com saldo de 1 até este valor contam como "acabando". */
  lowStockMax: number;
}

export interface RawOrdersSummary {
  countsByStatus: Record<OrderStatus, number>;
  monthConfirmedCount: number;
  monthConfirmedTotal: number;
  lowStockVariants: number;
}

export class OrderConflictError extends Error {
  public readonly statusCode: number;
  public readonly code?: OrderConflictCode;

  constructor(message: string, statusCode = 409, code?: OrderConflictCode) {
    super(message);
    this.name = "OrderConflictError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface OrderTransactionClient {
  order: {
    findUnique: (args: {
      where: { id: string };
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord | null>;
    updateMany: (args: {
      where: { id: string; status: OrderStatus };
      data: { status: OrderStatus };
    }) => Promise<{ count: number }>;
  };
  productVariant: {
    updateMany: (args: {
      where: { id: string; stock: { gte: number } };
      data: { stock: { decrement: number } };
    }) => Promise<{ count: number }>;
  };
}

export interface OrderDbClient {
  order: {
    findMany: (args: {
      where?: { status?: OrderStatus };
      orderBy: { createdAt: "desc" };
      skip: number;
      take: number;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord[]>;
    count: (args: { where?: { status?: OrderStatus } }) => Promise<number>;
    aggregate?: (args: {
      where: { status: OrderStatus; createdAt: { gte: Date; lt: Date } };
      _sum: { totalAmount: true };
      _count: { _all: true };
    }) => Promise<{
      _sum: { totalAmount: { toString(): string } | number | string | null };
      _count: { _all: number };
    }>;
    findUnique: (args: {
      where: { id: string };
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord | null>;
    update: (args: {
      where: { id: string };
      data: { status: OrderStatus } | UpdateOrderCustomerInput;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord>;
    create: (args: {
      data: {
        customerName: string | null;
        customerPhone: string | null;
        status: OrderStatus;
        totalAmount: number | string;
        items: {
          create: Array<{
            variantId: string;
            quantity: number;
            unitPrice: number | string;
          }>;
        };
      };
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord>;
  };
  productVariant: {
    findMany: (args: {
      where: { id: { in: string[] } };
      include: typeof VARIANT_WITH_PRODUCT_INCLUDE;
    }) => Promise<RawOrderVariantRecord[]>;
    count?: (args: { where: { stock: { gte: number; lte: number } } }) => Promise<number>;
  };
  $transaction?: <T>(fn: (tx: OrderTransactionClient) => Promise<T>) => Promise<T>;
}

const ORDER_ITEMS_INCLUDE = {
  items: {
    include: {
      variant: {
        include: {
          product: true,
        },
      },
    },
  },
} as const;

const VARIANT_WITH_PRODUCT_INCLUDE = {
  product: {
    select: {
      id: true,
      name: true,
      price: true,
      active: true,
    },
  },
} as const;

/**
 * Camada de acesso a dados de pedidos (`Order` e `OrderItem`), isolando 100% do `PrismaClient`.
 */
export class OrderRepository {
  private readonly db: OrderDbClient;

  constructor(dbClient: OrderDbClient | PrismaClient = defaultPrisma) {
    this.db = dbClient as OrderDbClient;
  }

  /**
   * Lista pedidos ordenados por `createdAt desc`, com filtro opcional por `status` e paginação.
   */
  async findAll(params: FindAllOrdersParams): Promise<{ items: RawOrderRecord[]; total: number }> {
    const where = params.status ? { status: params.status } : {};
    const skip = (params.page - 1) * params.limit;

    const [items, total] = await Promise.all([
      this.db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: params.limit,
        include: ORDER_ITEMS_INCLUDE,
      }),
      this.db.order.count({ where }),
    ]);

    return { items, total };
  }

  /**
   * Números do resumo do painel (Task #352): pedidos por status, pedidos confirmados criados no
   * mês informado (quantidade e soma) e variações com estoque entre 1 e `lowStockMax`.
   */
  async getSummary(params: OrdersSummaryParams): Promise<RawOrdersSummary> {
    const { aggregate } = this.db.order;
    const countVariants = this.db.productVariant.count;
    if (!aggregate || !countVariants) {
      throw new Error("Cliente de banco sem suporte ao resumo de pedidos.");
    }

    const [pending, confirmed, cancelled, month, lowStockVariants] = await Promise.all([
      this.db.order.count({ where: { status: "PENDING" } }),
      this.db.order.count({ where: { status: "CONFIRMED" } }),
      this.db.order.count({ where: { status: "CANCELLED" } }),
      aggregate.call(this.db.order, {
        where: {
          status: "CONFIRMED",
          createdAt: { gte: params.monthStart, lt: params.monthEnd },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      countVariants.call(this.db.productVariant, {
        where: { stock: { gte: 1, lte: params.lowStockMax } },
      }),
    ]);

    const rawTotal = month._sum.totalAmount;
    return {
      countsByStatus: { PENDING: pending, CONFIRMED: confirmed, CANCELLED: cancelled },
      monthConfirmedCount: month._count._all,
      monthConfirmedTotal: rawTotal === null ? 0 : Number(rawTotal.toString()),
      lowStockVariants,
    };
  }

  /**
   * Busca um pedido pelo ID incluindo itens, variação (`size`, `color`) e produto (`name`).
   */
  async findById(id: string): Promise<RawOrderRecord | null> {
    return this.db.order.findUnique({
      where: { id },
      include: ORDER_ITEMS_INCLUDE,
    });
  }

  /**
   * Atualiza o status de um pedido e retorna o registro atualizado com seus itens.
   */
  async updateStatus(id: string, status: OrderStatus): Promise<RawOrderRecord> {
    return this.db.order.update({
      where: { id },
      data: { status },
      include: ORDER_ITEMS_INCLUDE,
    });
  }

  /**
   * Atualiza nome e/ou telefone da cliente (só os campos informados) e retorna o pedido com itens.
   */
  async updateCustomer(id: string, data: UpdateOrderCustomerInput): Promise<RawOrderRecord> {
    return this.db.order.update({
      where: { id },
      data,
      include: ORDER_ITEMS_INCLUDE,
    });
  }

  /**
   * Busca variações pelos IDs incluindo os dados essenciais do produto associado.
   */
  async findVariantsByIds(variantIds: string[]): Promise<RawOrderVariantRecord[]> {
    if (variantIds.length === 0) {
      return [];
    }

    return this.db.productVariant.findMany({
      where: {
        id: { in: variantIds },
      },
      include: VARIANT_WITH_PRODUCT_INCLUDE,
    });
  }

  /**
   * Cria um pedido (`PENDING`) e seus itens com snapshot de preço unitário em uma única operação atômica.
   */
  async createOrder(input: CreateOrderRepositoryInput): Promise<RawOrderRecord> {
    return this.db.order.create({
      data: {
        customerName: input.customerName,
        customerPhone: input.customerPhone ?? null,
        status: "PENDING",
        totalAmount: input.totalAmount,
        items: {
          create: input.items.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
          })),
        },
      },
      include: ORDER_ITEMS_INCLUDE,
    });
  }

  /**
   * Confirma um pedido `PENDING` e debita o estoque de cada variação em transação atômica,
   * protegendo contra saldo negativo e confirmações concorrentes.
   */
  async confirmWithStockDebit(id: string): Promise<RawOrderRecord> {
    if (!this.db.$transaction) {
      throw new Error("Cliente de banco de dados não suporta transações.");
    }

    return this.db.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id },
        include: ORDER_ITEMS_INCLUDE,
      });

      if (!order) {
        throw new OrderConflictError("Pedido não encontrado.", 404);
      }

      if (order.status !== "PENDING") {
        throw new OrderConflictError(
          buildStatusChangedMessage(order.status),
          409,
          "STATUS_CHANGED"
        );
      }

      const transition = await tx.order.updateMany({
        where: { id, status: "PENDING" },
        data: { status: "CONFIRMED" },
      });

      if (transition.count === 0) {
        throw new OrderConflictError(
          "O pedido já foi confirmado ou cancelado por outra requisição.",
          409,
          "STATUS_CHANGED"
        );
      }

      // Ordena por variantId para evitar deadlocks quando pedidos concorrentes compartilham itens
      const sortedItems = [...(order.items ?? [])].sort((a, b) =>
        a.variantId.localeCompare(b.variantId)
      );

      for (const item of sortedItems) {
        const debited = await tx.productVariant.updateMany({
          where: { id: item.variantId, stock: { gte: item.quantity } },
          data: { stock: { decrement: item.quantity } },
        });

        if (debited.count === 0) {
          throw new OrderConflictError(
            `Estoque insuficiente para ${item.variant.product.name} (${item.variant.size} / ${item.variant.color}).`,
            409,
            "INSUFFICIENT_STOCK"
          );
        }
      }

      const updated = await tx.order.findUnique({
        where: { id },
        include: ORDER_ITEMS_INCLUDE,
      });

      return updated ?? { ...order, status: "CONFIRMED" };
    });
  }
}
