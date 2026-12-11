import type { DiscountType, OrderOrigin, OrderStatus, PrismaClient } from "@prisma/client";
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
  origin?: OrderOrigin;
  notes?: string | null;
  discountType?: DiscountType | null;
  discountValue?: unknown;
  discountAmount?: unknown;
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

export interface OrderItemRepositoryInput {
  variantId: string;
  quantity: number;
  unitPrice: number | string;
}

export interface CreateOrderRepositoryInput {
  customerName: string | null;
  customerPhone?: string | null;
  totalAmount: number | string;
  items: OrderItemRepositoryInput[];
  // Campos do painel (PBI #362); o catálogo público usa os padrões
  status?: OrderStatus;
  origin?: OrderOrigin;
  notes?: string | null;
  discountType?: DiscountType | null;
  discountValue?: number | string | null;
  discountAmount?: number | string;
}

/** Edição pelo painel: campos ausentes ficam como estão; itens e totais são sempre regravados. */
export interface UpdateOrderRepositoryInput {
  customerName?: string | null;
  customerPhone?: string | null;
  notes?: string | null;
  origin?: OrderOrigin;
  discountType: DiscountType | null;
  discountValue: number | string | null;
  discountAmount: number | string;
  totalAmount: number | string;
  items: OrderItemRepositoryInput[];
}

/** Dados de contato que a empresária pode corrigir no painel (Task #321 — RNF06). */
export interface UpdateOrderCustomerInput {
  customerName?: string | null;
  customerPhone?: string | null;
}

export interface FindAllOrdersParams {
  status?: OrderStatus;
  origin?: OrderOrigin;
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

type OrderCreateData = Omit<CreateOrderRepositoryInput, "items"> & {
  items: { create: OrderItemRepositoryInput[] };
};

export interface OrderTransactionClient {
  order: {
    findUnique: (args: {
      where: { id: string };
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord | null>;
    updateMany: (args: {
      where: { id: string; status?: OrderStatus };
      data: { status?: OrderStatus; updatedAt?: Date };
    }) => Promise<{ count: number }>;
    create: (args: {
      data: OrderCreateData;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord>;
    update: (args: {
      where: { id: string };
      data: Omit<UpdateOrderRepositoryInput, "items">;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord>;
  };
  orderItem: {
    deleteMany: (args: { where: { orderId: string } }) => Promise<{ count: number }>;
    createMany: (args: {
      data: Array<OrderItemRepositoryInput & { orderId: string }>;
    }) => Promise<{ count: number }>;
  };
  productVariant: {
    updateMany: (args: {
      where: { id: string; stock?: { gte: number } };
      data: { stock: { decrement: number } | { increment: number } };
    }) => Promise<{ count: number }>;
  };
}

export interface OrderDbClient {
  order: {
    findMany: (args: {
      where?: { status?: OrderStatus; origin?: OrderOrigin };
      orderBy: { createdAt: "desc" };
      skip: number;
      take: number;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord[]>;
    count: (args: { where?: { status?: OrderStatus; origin?: OrderOrigin } }) => Promise<number>;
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
      data: OrderCreateData;
      include: typeof ORDER_ITEMS_INCLUDE;
    }) => Promise<RawOrderRecord>;
  };
  productVariant: {
    findMany: (args: {
      where: { id: { in: string[] } };
      include: typeof VARIANT_WITH_PRODUCT_INCLUDE;
    }) => Promise<RawOrderVariantRecord[]>;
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
    const where = {
      ...(params.status ? { status: params.status } : {}),
      ...(params.origin ? { origin: params.origin } : {}),
    };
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
    return this.db.order.create({ data: buildCreateData(input), include: ORDER_ITEMS_INCLUDE });
  }

  /**
   * Cria um pedido já `CONFIRMED` pelo painel debitando o estoque na mesma transação (PBI #362, RNF09).
   */
  async createConfirmedWithStockDebit(input: CreateOrderRepositoryInput): Promise<RawOrderRecord> {
    return this.runTransaction(async (tx) => {
      for (const item of sortByVariant(input.items)) {
        await debitStock(tx, item.variantId, item.quantity);
      }
      return tx.order.create({
        data: buildCreateData({ ...input, status: "CONFIRMED" }),
        include: ORDER_ITEMS_INCLUDE,
      });
    });
  }

  /**
   * Edita um pedido `PENDING` ou `CONFIRMED`. Em `CONFIRMED`, ajusta o estoque pela diferença de
   * quantidade de cada variação: devolve o que saiu e debita o que entrou, sem deixar saldo negativo.
   */
  async updateWithStockDelta(
    id: string,
    expectedStatus: OrderStatus,
    input: UpdateOrderRepositoryInput
  ): Promise<RawOrderRecord> {
    return this.runTransaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (order.status !== expectedStatus) {
        throw new OrderConflictError(
          "O pedido mudou de status enquanto você editava. Atualize a página e tente de novo.",
          409,
          "STATUS_CHANGED"
        );
      }

      if (order.status === "CONFIRMED") {
        const delta = new Map<string, number>();
        for (const item of input.items) {
          delta.set(item.variantId, (delta.get(item.variantId) ?? 0) + item.quantity);
        }
        for (const item of order.items) {
          delta.set(item.variantId, (delta.get(item.variantId) ?? 0) - item.quantity);
        }
        for (const variantId of [...delta.keys()].sort(compareIds)) {
          const change = delta.get(variantId) ?? 0;
          if (change > 0) await debitStock(tx, variantId, change);
          if (change < 0) await restock(tx, variantId, -change);
        }
      }

      const { items, ...fields } = input;
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.orderItem.createMany({ data: items.map((item) => ({ ...item, orderId: id })) });
      return tx.order.update({ where: { id }, data: fields, include: ORDER_ITEMS_INCLUDE });
    });
  }

  /**
   * Cancela um pedido `PENDING` ou `CONFIRMED`; se estava confirmado, devolve todas as peças ao
   * estoque na mesma transação. O status é lido com a linha travada, então uma confirmação
   * simultânea não deixa o estoque debitado num pedido cancelado.
   */
  async cancelWithStockRestock(id: string): Promise<RawOrderRecord> {
    return this.runTransaction(async (tx) => {
      const order = await lockOrder(tx, id);
      if (order.status === "CANCELLED") {
        throw new OrderConflictError(
          buildStatusChangedMessage(order.status),
          409,
          "STATUS_CHANGED"
        );
      }

      await tx.order.updateMany({ where: { id }, data: { status: "CANCELLED" } });
      if (order.status === "CONFIRMED") {
        for (const item of sortByVariant(order.items)) {
          await restock(tx, item.variantId, item.quantity);
        }
      }
      return { ...order, status: "CANCELLED" };
    });
  }

  private runTransaction<T>(fn: (tx: OrderTransactionClient) => Promise<T>): Promise<T> {
    if (!this.db.$transaction) {
      throw new Error("Cliente de banco de dados não suporta transações.");
    }
    return this.db.$transaction(fn);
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

      // Relê depois da transição (linha travada): uma edição simultânea pode ter trocado os itens
      const current =
        (await tx.order.findUnique({ where: { id }, include: ORDER_ITEMS_INCLUDE })) ?? order;

      for (const item of sortByVariant(current.items ?? [])) {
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

      return { ...current, status: "CONFIRMED" };
    });
  }
}

const compareIds = (a: string, b: string) => a.localeCompare(b);

// Mesma ordem de variantId em todas as transações evita deadlock entre pedidos que dividem peças
function sortByVariant<T extends { variantId: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => compareIds(a.variantId, b.variantId));
}

function buildCreateData(input: CreateOrderRepositoryInput): OrderCreateData {
  const { items, ...fields } = input;
  return {
    ...fields,
    customerPhone: input.customerPhone ?? null,
    status: input.status ?? "PENDING",
    items: { create: items },
  };
}

/** Trava a linha do pedido (UPDATE) antes de ler os itens: operações simultâneas esperam a vez. */
async function lockOrder(tx: OrderTransactionClient, id: string): Promise<RawOrderRecord> {
  const locked = await tx.order.updateMany({ where: { id }, data: { updatedAt: new Date() } });
  const order =
    locked.count === 0
      ? null
      : await tx.order.findUnique({ where: { id }, include: ORDER_ITEMS_INCLUDE });
  if (!order) {
    throw new OrderConflictError("Pedido não encontrado.", 404);
  }
  return order;
}

async function debitStock(tx: OrderTransactionClient, variantId: string, quantity: number) {
  const debited = await tx.productVariant.updateMany({
    where: { id: variantId, stock: { gte: quantity } },
    data: { stock: { decrement: quantity } },
  });
  if (debited.count === 0) {
    // O service já confere o saldo com o nome da peça; aqui só cai quem perdeu a corrida
    throw new OrderConflictError(
      "Estoque insuficiente para uma das peças: outra venda usou o saldo. Atualize e tente de novo.",
      409,
      "INSUFFICIENT_STOCK"
    );
  }
}

async function restock(tx: OrderTransactionClient, variantId: string, quantity: number) {
  await tx.productVariant.updateMany({
    where: { id: variantId },
    data: { stock: { increment: quantity } },
  });
}
