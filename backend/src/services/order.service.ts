import type { OrderStatus } from "@prisma/client";
import { emitOrderCreated, emitOrderUpdated, emitStockUpdated } from "../lib/realtime";
import {
  buildStatusChangedMessage,
  type CreateOrderRepositoryInput,
  type FindAllOrdersParams,
  OrderConflictError,
  type OrderConflictCode,
  OrderRepository,
  type OrdersSummaryParams,
  type RawOrdersSummary,
  type RawOrderRecord,
  type RawOrderVariantRecord,
  type UpdateOrderCustomerInput,
} from "../repositories/order.repository";

export class OrderError extends Error {
  public readonly statusCode: number;
  public readonly code?: OrderConflictCode;

  constructor(message: string, statusCode = 400, code?: OrderConflictCode) {
    super(message);
    this.name = "OrderError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface FormattedOrderItem {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: string | number;
  size: string;
  color: string;
  productName: string;
}

export interface FormattedOrder {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  customerName: string | null;
  /** Só dígitos, com DDD (ex.: "81999998888"); opcional (RNF06). */
  customerPhone: string | null;
  totalAmount: string | number;
  items: FormattedOrderItem[];
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateOrderItemInput {
  variantId: string;
  quantity: number;
}

export interface CreateOrderInput {
  items: CreateOrderItemInput[];
  customerName?: string | null;
  customerPhone?: string | null;
}

export interface UpdateOrderCustomerPayload {
  customerName?: unknown;
  customerPhone?: unknown;
}

export interface ListOrdersQuery {
  status?: unknown;
  page?: unknown;
  limit?: unknown;
}

/** Resumo do painel da empresária (Task #352). */
export interface OrdersSummary {
  orders: Record<OrderStatus | "ALL", number>;
  month: {
    /** Início e fim (exclusivo) do mês corrente no fuso da loja, em ISO. */
    start: string;
    end: string;
    confirmedCount: number;
    confirmedTotal: number;
  };
  lowStock: {
    variants: number;
    maxUnits: number;
  };
}

/** Mesma regra de "baixo estoque" da tela de Estoque do painel: de 1 a 2 unidades. */
export const SUMMARY_LOW_STOCK_MAX = 2;

/** Fuso da loja (Belo Jardim/PE): UTC-3, sem horário de verão. */
const STORE_UTC_OFFSET_HOURS = -3;

/**
 * Início e fim (exclusivo) do mês corrente no fuso da loja: em 1º/12 às 00h30 de Recife
 * (03h30 UTC) o mês já é dezembro, mesmo que o servidor esteja em outro fuso.
 */
export function resolveStoreMonthRange(now: Date): { start: Date; end: Date } {
  const local = new Date(now.getTime() + STORE_UTC_OFFSET_HOURS * 60 * 60 * 1000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth();
  const offsetToUtc = -STORE_UTC_OFFSET_HOURS;
  return {
    start: new Date(Date.UTC(year, month, 1, offsetToUtc)),
    end: new Date(Date.UTC(year, month + 1, 1, offsetToUtc)),
  };
}

export interface PaginatedOrdersResult {
  data: FormattedOrder[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface OrderStatusLogEntry {
  event: "ORDER_STATUS_CHANGE";
  orderId: string;
  orderNumber: number;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
  actorId?: string;
  timestamp: string;
}

export interface OrderCreatedLogEntry {
  event: "ORDER_CREATED";
  orderId: string;
  orderNumber: number;
  status: OrderStatus;
  totalAmount: string | number;
  timestamp: string;
}

export type OrderLogEntry = OrderStatusLogEntry | OrderCreatedLogEntry;
export type OrderStatusLogger = (entry: OrderLogEntry) => void;

export interface OrderRepositoryPort {
  findAll: (params: FindAllOrdersParams) => Promise<{ items: RawOrderRecord[]; total: number }>;
  findById: (id: string) => Promise<RawOrderRecord | null>;
  updateStatus: (id: string, status: OrderStatus) => Promise<RawOrderRecord>;
  findVariantsByIds: (variantIds: string[]) => Promise<RawOrderVariantRecord[]>;
  createOrder: (input: CreateOrderRepositoryInput) => Promise<RawOrderRecord>;
  confirmWithStockDebit?: (id: string) => Promise<RawOrderRecord>;
  updateCustomer?: (id: string, data: UpdateOrderCustomerInput) => Promise<RawOrderRecord>;
  getSummary?: (params: OrdersSummaryParams) => Promise<RawOrdersSummary>;
}

export interface OrderServicePort {
  listOrders: (query?: ListOrdersQuery) => Promise<PaginatedOrdersResult>;
  getOrderById: (id: string) => Promise<FormattedOrder>;
  createOrder: (payload: CreateOrderInput) => Promise<FormattedOrder>;
  confirmOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
  cancelOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
  updateCustomer?: (id: string, payload: unknown) => Promise<FormattedOrder>;
  getSummary?: (now?: Date) => Promise<OrdersSummary>;
}

const VALID_ORDER_STATUSES = new Set<OrderStatus>(["PENDING", "CONFIRMED", "CANCELLED"]);
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_CUSTOMER_NAME_LENGTH = 120;
// Telefone com DDD: 10 ou 11 dígitos (fixo/celular), 12 ou 13 com o código do país (55)
const MIN_CUSTOMER_PHONE_DIGITS = 10;
const MAX_CUSTOMER_PHONE_DIGITS = 13;
const CUSTOMER_PHONE_ALLOWED_CHARS = /^[\d\s()+.-]*$/;

const defaultOrderLogger: OrderStatusLogger = (entry) => {
  console.info(JSON.stringify(entry));
};

function serializeDecimal(value: unknown): string | number {
  if (typeof value === "number" || typeof value === "string") {
    return value;
  }
  if (value !== null && typeof value === "object" && "toString" in value) {
    return String(value);
  }
  return String(value ?? "0");
}

function formatOrder(raw: RawOrderRecord): FormattedOrder {
  return {
    id: raw.id,
    orderNumber: raw.orderNumber,
    status: raw.status,
    customerName: raw.customerName ?? null,
    customerPhone: raw.customerPhone ?? null,
    totalAmount: serializeDecimal(raw.totalAmount),
    items: (raw.items ?? []).map((item) => ({
      id: item.id,
      variantId: item.variantId,
      quantity: item.quantity,
      unitPrice: serializeDecimal(item.unitPrice),
      size: item.variant.size,
      color: item.variant.color,
      productName: item.variant.product.name,
    })),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function parsePositiveIntParam(
  rawValue: unknown,
  defaultValue: number,
  fieldName: string,
  maxValue?: number
): number {
  if (rawValue === undefined || rawValue === null) {
    return defaultValue;
  }

  if (typeof rawValue === "string" && rawValue.trim() === "") {
    return defaultValue;
  }

  const parsed = typeof rawValue === "number" ? rawValue : Number(String(rawValue).trim());
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new OrderError(
      `O parâmetro '${fieldName}' deve ser um número inteiro maior ou igual a 1.`,
      400
    );
  }

  if (maxValue !== undefined && parsed > maxValue) {
    throw new OrderError(`O parâmetro '${fieldName}' não pode ser maior que ${maxValue}.`, 400);
  }

  return parsed;
}

function parseOptionalStatus(rawStatus: unknown): OrderStatus | undefined {
  if (rawStatus === undefined || rawStatus === null) {
    return undefined;
  }

  if (typeof rawStatus !== "string") {
    throw new OrderError("O filtro 'status' informado é inválido.", 400);
  }

  const trimmed = rawStatus.trim();
  if (trimmed === "") {
    return undefined;
  }

  const normalized = trimmed.toUpperCase() as OrderStatus;
  if (!VALID_ORDER_STATUSES.has(normalized)) {
    throw new OrderError(
      "O filtro 'status' deve ser um dos valores: PENDING, CONFIRMED ou CANCELLED.",
      400
    );
  }

  return normalized;
}

function parseOptionalCustomerName(rawName: unknown): string | null {
  if (rawName === undefined || rawName === null) {
    return null;
  }

  if (typeof rawName !== "string") {
    throw new OrderError("O campo 'customerName' deve ser uma string.", 400);
  }

  const trimmed = rawName.trim();
  if (trimmed.length > MAX_CUSTOMER_NAME_LENGTH) {
    throw new OrderError(
      `O campo 'customerName' não pode exceder ${MAX_CUSTOMER_NAME_LENGTH} caracteres.`,
      400
    );
  }

  return trimmed === "" ? null : trimmed;
}

/**
 * Valida o telefone opcional da cliente e guarda só os dígitos (ex.: "(81) 99999-8888" -> "81999998888").
 */
function parseOptionalCustomerPhone(rawPhone: unknown): string | null {
  if (rawPhone === undefined || rawPhone === null) {
    return null;
  }

  if (typeof rawPhone !== "string") {
    throw new OrderError("O campo 'customerPhone' deve ser uma string.", 400);
  }

  const trimmed = rawPhone.trim();
  if (trimmed === "") {
    return null;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (
    !CUSTOMER_PHONE_ALLOWED_CHARS.test(trimmed) ||
    digits.length < MIN_CUSTOMER_PHONE_DIGITS ||
    digits.length > MAX_CUSTOMER_PHONE_DIGITS
  ) {
    throw new OrderError(
      "O campo 'customerPhone' deve ter de 10 a 13 dígitos, com DDD (ex.: (81) 99999-8888).",
      400
    );
  }

  return digits;
}

function parseUpdateCustomerPayload(payload: unknown): UpdateOrderCustomerInput {
  if (!payload || typeof payload !== "object") {
    throw new OrderError("Payload de contato inválido.", 400);
  }

  const record = payload as Record<string, unknown>;
  const data: UpdateOrderCustomerInput = {};
  if ("customerName" in record) {
    data.customerName = parseOptionalCustomerName(record.customerName);
  }
  if ("customerPhone" in record) {
    data.customerPhone = parseOptionalCustomerPhone(record.customerPhone);
  }

  if (Object.keys(data).length === 0) {
    throw new OrderError("Informe 'customerName' e/ou 'customerPhone' para atualizar.", 400);
  }

  return data;
}

function parseCreateOrderPayload(payload: unknown): {
  customerName: string | null;
  customerPhone: string | null;
  quantityByVariant: Map<string, number>;
} {
  if (!payload || typeof payload !== "object") {
    throw new OrderError("Payload do pedido inválido.", 400);
  }

  const record = payload as Record<string, unknown>;
  if (!Array.isArray(record.items) || record.items.length === 0) {
    throw new OrderError("O pedido deve conter ao menos um item.", 400);
  }

  const customerName = parseOptionalCustomerName(record.customerName);
  const customerPhone = parseOptionalCustomerPhone(record.customerPhone);
  const quantityByVariant = new Map<string, number>();

  for (const rawItem of record.items) {
    if (!rawItem || typeof rawItem !== "object") {
      throw new OrderError("Item do pedido inválido.", 400);
    }

    const item = rawItem as Record<string, unknown>;
    if (typeof item.variantId !== "string" || item.variantId.trim() === "") {
      throw new OrderError("O campo 'variantId' de cada item deve ser uma string válida.", 400);
    }

    if (
      typeof item.quantity !== "number" ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1
    ) {
      throw new OrderError(
        "O campo 'quantity' de cada item deve ser um número inteiro maior ou igual a 1.",
        400
      );
    }

    const variantId = item.variantId.trim();
    quantityByVariant.set(variantId, (quantityByVariant.get(variantId) ?? 0) + item.quantity);
  }

  return { customerName, customerPhone, quantityByVariant };
}

/**
 * Camada de regras de negócio de pedidos administrativos (`Order` - RF14, RF15, RNF06).
 */
export class OrderService implements OrderServicePort {
  private readonly orderRepository: OrderRepositoryPort;
  private readonly orderLogger: OrderStatusLogger;

  constructor(
    orderRepository: OrderRepositoryPort = new OrderRepository(),
    orderLogger: OrderStatusLogger = defaultOrderLogger
  ) {
    this.orderRepository = orderRepository;
    this.orderLogger = orderLogger;
  }

  /**
   * Lista pedidos administrativos paginados, ordenados do mais recente para o mais antigo.
   */
  async listOrders(query: ListOrdersQuery = {}): Promise<PaginatedOrdersResult> {
    const status = parseOptionalStatus(query.status);
    const page = parsePositiveIntParam(query.page, DEFAULT_PAGE, "page");
    const limit = parsePositiveIntParam(query.limit, DEFAULT_LIMIT, "limit", MAX_LIMIT);

    const { items, total } = await this.orderRepository.findAll({
      ...(status ? { status } : {}),
      page,
      limit,
    });

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      data: items.map(formatOrder),
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  /**
   * Resumo do painel (Task #352): pedidos por status, vendido no mês (pedidos confirmados criados
   * no mês corrente, no fuso da loja) e variações acabando.
   */
  async getSummary(now: Date = new Date()): Promise<OrdersSummary> {
    if (!this.orderRepository.getSummary) {
      throw new OrderError("Resumo de pedidos indisponível.", 500);
    }
    const { start, end } = resolveStoreMonthRange(now);
    const raw = await this.orderRepository.getSummary({
      monthStart: start,
      monthEnd: end,
      lowStockMax: SUMMARY_LOW_STOCK_MAX,
    });
    const { PENDING, CONFIRMED, CANCELLED } = raw.countsByStatus;

    return {
      orders: { PENDING, CONFIRMED, CANCELLED, ALL: PENDING + CONFIRMED + CANCELLED },
      month: {
        start: start.toISOString(),
        end: end.toISOString(),
        confirmedCount: raw.monthConfirmedCount,
        confirmedTotal: Math.round(raw.monthConfirmedTotal * 100) / 100,
      },
      lowStock: { variants: raw.lowStockVariants, maxUnits: SUMMARY_LOW_STOCK_MAX },
    };
  }

  /**
   * Consulta os detalhes de um pedido pelo ID ou lança `OrderError` 404 se não existir.
   */
  async getOrderById(id: string): Promise<FormattedOrder> {
    const existing = await this.findExistingOrderOrThrow(id);
    return formatOrder(existing);
  }

  /**
   * Cria um pedido (`PENDING`) validando produto ativo, estoque suficiente e calculando preços no servidor.
   */
  async createOrder(payload: CreateOrderInput): Promise<FormattedOrder> {
    const { customerName, customerPhone, quantityByVariant } = parseCreateOrderPayload(payload);
    const variantIds = Array.from(quantityByVariant.keys());
    const variants = await this.orderRepository.findVariantsByIds(variantIds);
    const variantById = new Map(variants.map((variant) => [variant.id, variant]));

    const itemsToCreate: CreateOrderRepositoryInput["items"] = [];
    let totalCents = 0;

    for (const [variantId, quantity] of quantityByVariant.entries()) {
      const variant = variantById.get(variantId);
      if (!variant) {
        throw new OrderError("Variação de produto não encontrada.", 404);
      }

      if (!variant.product.active) {
        throw new OrderError(`O produto "${variant.product.name}" não está disponível.`, 422);
      }

      if (variant.stock < quantity) {
        throw new OrderError(
          `Estoque insuficiente para a variação selecionada de "${variant.product.name}".`,
          422
        );
      }

      const unitPrice = serializeDecimal(variant.product.price);
      totalCents += Math.round(Number(unitPrice) * 100) * quantity;
      itemsToCreate.push({ variantId, quantity, unitPrice });
    }

    const created = await this.orderRepository.createOrder({
      customerName,
      customerPhone,
      totalAmount: (totalCents / 100).toFixed(2),
      items: itemsToCreate,
    });

    this.emitLog({
      event: "ORDER_CREATED",
      orderId: created.id,
      orderNumber: created.orderNumber,
      status: created.status,
      totalAmount: serializeDecimal(created.totalAmount),
      timestamp: new Date().toISOString(),
    });

    emitOrderCreated({
      orderId: created.id,
      orderNumber: created.orderNumber,
      status: created.status,
      customerName: created.customerName ?? null,
      totalAmount: serializeDecimal(created.totalAmount),
    });
    emitStockUpdated({
      action: "order_created",
      orderId: created.id,
      variantIds,
    });

    return formatOrder(created);
  }

  /**
   * Confirma um pedido com status `PENDING` (`PENDING -> CONFIRMED`) debitando o estoque atomicamente.
   */
  async confirmOrder(id: string, actorId?: string): Promise<FormattedOrder> {
    return this.transitionPendingOrder(id, "CONFIRMED", actorId, async (order) => {
      try {
        if (this.orderRepository.confirmWithStockDebit) {
          return await this.orderRepository.confirmWithStockDebit(order.id);
        }
        return await this.orderRepository.updateStatus(order.id, "CONFIRMED");
      } catch (error) {
        if (error instanceof OrderConflictError) {
          throw new OrderError(error.message, error.statusCode, error.code);
        }
        throw error;
      }
    });
  }

  /**
   * Cancela um pedido com status `PENDING` (`PENDING -> CANCELLED`).
   */
  async cancelOrder(id: string, actorId?: string): Promise<FormattedOrder> {
    return this.transitionPendingOrder(id, "CANCELLED", actorId, async (order) =>
      this.orderRepository.updateStatus(order.id, "CANCELLED")
    );
  }

  /**
   * Atualiza nome e/ou telefone da cliente em qualquer status (só identificação — RNF06).
   * Não grava log com os dados de contato.
   */
  async updateCustomer(id: string, payload: unknown): Promise<FormattedOrder> {
    const data = parseUpdateCustomerPayload(payload);
    const existing = await this.findExistingOrderOrThrow(id);

    if (!this.orderRepository.updateCustomer) {
      throw new OrderError("Atualização de contato indisponível.", 500);
    }

    const updated = await this.orderRepository.updateCustomer(existing.id, data);
    return formatOrder(updated);
  }

  private async findExistingOrderOrThrow(id: string): Promise<RawOrderRecord> {
    if (!id || typeof id !== "string" || !id.trim()) {
      throw new OrderError("ID do pedido inválido.", 400);
    }

    const order = await this.orderRepository.findById(id.trim());
    if (!order) {
      throw new OrderError("Pedido não encontrado.", 404);
    }

    return order;
  }

  private async transitionPendingOrder(
    id: string,
    targetStatus: Extract<OrderStatus, "CONFIRMED" | "CANCELLED">,
    actorId: string | undefined,
    persistTransition: (order: RawOrderRecord) => Promise<RawOrderRecord>
  ): Promise<FormattedOrder> {
    const existing = await this.findExistingOrderOrThrow(id);

    if (existing.status !== "PENDING") {
      throw new OrderError(buildStatusChangedMessage(existing.status), 409, "STATUS_CHANGED");
    }

    const updated = await persistTransition(existing);

    this.emitLog({
      event: "ORDER_STATUS_CHANGE",
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      previousStatus: existing.status,
      newStatus: updated.status,
      ...(actorId ? { actorId } : {}),
      timestamp: new Date().toISOString(),
    });

    emitOrderUpdated({
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      previousStatus: existing.status,
      status: updated.status,
    });
    emitStockUpdated({
      action: targetStatus === "CONFIRMED" ? "order_confirmed" : "order_cancelled",
      orderId: updated.id,
      variantIds: (updated.items ?? []).map((item) => item.variantId),
    });

    return formatOrder(updated);
  }

  private emitLog(entry: OrderLogEntry): void {
    try {
      this.orderLogger(entry);
    } catch {
      // Falhas no logger não devem interromper o fluxo do pedido
    }
  }
}
