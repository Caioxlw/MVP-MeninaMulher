import type { DiscountType, OrderOrigin, OrderStatus } from "@prisma/client";
import {
  buildStatusChangedMessage,
  type CreateOrderRepositoryInput,
  type FindAllOrdersParams,
  OrderConflictError,
  type OrderConflictCode,
  type OrderItemRepositoryInput,
  OrderRepository,
  type RawOrderRecord,
  type RawOrderVariantRecord,
  type UpdateOrderCustomerInput,
  type UpdateOrderRepositoryInput,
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
  origin: OrderOrigin;
  notes: string | null;
  discountType: DiscountType | null;
  /** O que foi digitado: R$ (FIXED) ou % (PERCENT). */
  discountValue: string | number | null;
  /** Valor em R$ já abatido de `totalAmount`. */
  discountAmount: string | number;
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
  origin?: unknown;
  page?: unknown;
  limit?: unknown;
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
  createConfirmedWithStockDebit?: (input: CreateOrderRepositoryInput) => Promise<RawOrderRecord>;
  updateWithStockDelta?: (
    id: string,
    expectedStatus: OrderStatus,
    input: UpdateOrderRepositoryInput
  ) => Promise<RawOrderRecord>;
  cancelWithStockRestock?: (id: string) => Promise<RawOrderRecord>;
}

export interface OrderServicePort {
  listOrders: (query?: ListOrdersQuery) => Promise<PaginatedOrdersResult>;
  getOrderById: (id: string) => Promise<FormattedOrder>;
  createOrder: (payload: CreateOrderInput) => Promise<FormattedOrder>;
  createAdminOrder?: (payload: unknown) => Promise<FormattedOrder>;
  updateOrder?: (id: string, payload: unknown) => Promise<FormattedOrder>;
  confirmOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
  cancelOrder: (id: string, actorId?: string) => Promise<FormattedOrder>;
  updateCustomer?: (id: string, payload: unknown) => Promise<FormattedOrder>;
}

const VALID_ORDER_STATUSES = new Set<OrderStatus>(["PENDING", "CONFIRMED", "CANCELLED"]);
const VALID_ORIGINS = new Set<OrderOrigin>(["WHATSAPP", "IN_STORE"]);
const VALID_DISCOUNT_TYPES = new Set<DiscountType>(["FIXED", "PERCENT"]);
const MAX_NOTES_LENGTH = 280;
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
    origin: raw.origin ?? "WHATSAPP",
    notes: raw.notes ?? null,
    discountType: raw.discountType ?? null,
    discountValue: raw.discountValue == null ? null : serializeDecimal(raw.discountValue),
    discountAmount: serializeDecimal(raw.discountAmount ?? 0),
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

function parseOrderRecord(payload: unknown): Record<string, unknown> {
  if (!payload || typeof payload !== "object") {
    throw new OrderError("Payload do pedido inválido.", 400);
  }
  return payload as Record<string, unknown>;
}

function parseOptionalNotes(rawNotes: unknown): string | null {
  if (rawNotes === undefined || rawNotes === null) {
    return null;
  }
  if (typeof rawNotes !== "string") {
    throw new OrderError("O campo 'notes' deve ser uma string.", 400);
  }
  const trimmed = rawNotes.trim();
  if (trimmed.length > MAX_NOTES_LENGTH) {
    throw new OrderError(`O campo 'notes' não pode exceder ${MAX_NOTES_LENGTH} caracteres.`, 400);
  }
  return trimmed === "" ? null : trimmed;
}

function parseOrigin(rawOrigin: unknown): OrderOrigin {
  const normalized = typeof rawOrigin === "string" ? rawOrigin.trim().toUpperCase() : "";
  if (!VALID_ORIGINS.has(normalized as OrderOrigin)) {
    throw new OrderError("O campo 'origin' deve ser WHATSAPP ou IN_STORE.", 400);
  }
  return normalized as OrderOrigin;
}

interface ParsedDiscount {
  discountType: DiscountType | null;
  discountValue: number | null;
}

/** Desconto opcional: FIXED em R$ (até o subtotal, conferido depois) ou PERCENT de 0 a 100. */
function parseDiscount(record: Record<string, unknown>): ParsedDiscount {
  const { discountType, discountValue } = record;
  if (discountType === undefined || discountType === null || discountType === "") {
    return { discountType: null, discountValue: null };
  }
  if (!VALID_DISCOUNT_TYPES.has(discountType as DiscountType)) {
    throw new OrderError("O campo 'discountType' deve ser FIXED ou PERCENT.", 400);
  }
  if (
    typeof discountValue !== "number" ||
    !Number.isFinite(discountValue) ||
    discountValue < 0 ||
    Math.round(discountValue * 100) / 100 !== discountValue
  ) {
    throw new OrderError(
      "O campo 'discountValue' deve ser um número maior ou igual a 0, com até 2 casas decimais.",
      400
    );
  }
  if (discountType === "PERCENT" && discountValue > 100) {
    throw new OrderError("O desconto percentual deve ficar entre 0 e 100.", 400);
  }
  return { discountType: discountType as DiscountType, discountValue };
}

/** Totais em centavos para não acumular erro de ponto flutuante. */
function computeTotals(
  items: CreateOrderRepositoryInput["items"],
  discount: ParsedDiscount
): { discountAmount: string; totalAmount: string } {
  const subtotalCents = items.reduce(
    (sum, item) => sum + Math.round(Number(item.unitPrice) * 100) * item.quantity,
    0
  );
  let discountCents = 0;
  if (discount.discountType === "FIXED" && discount.discountValue !== null) {
    discountCents = Math.round(discount.discountValue * 100);
    if (discountCents > subtotalCents) {
      throw new OrderError("O desconto não pode ser maior que o subtotal do pedido.", 400);
    }
  } else if (discount.discountType === "PERCENT" && discount.discountValue !== null) {
    discountCents = Math.round((subtotalCents * discount.discountValue) / 100);
  }
  return {
    discountAmount: (discountCents / 100).toFixed(2),
    totalAmount: ((subtotalCents - discountCents) / 100).toFixed(2),
  };
}

function parseOrderItems(rawItems: unknown): Map<string, number> {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new OrderError("O pedido deve conter ao menos um item.", 400);
  }

  const quantityByVariant = new Map<string, number>();

  for (const rawItem of rawItems) {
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

  return quantityByVariant;
}

function assertPending(order: RawOrderRecord): void {
  if (order.status !== "PENDING") {
    throw new OrderError(buildStatusChangedMessage(order.status), 409, "STATUS_CHANGED");
  }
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
    const origin =
      query.origin === undefined || query.origin === "" ? undefined : parseOrigin(query.origin);
    const page = parsePositiveIntParam(query.page, DEFAULT_PAGE, "page");
    const limit = parsePositiveIntParam(query.limit, DEFAULT_LIMIT, "limit", MAX_LIMIT);

    const { items, total } = await this.orderRepository.findAll({
      ...(status ? { status } : {}),
      ...(origin ? { origin } : {}),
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
    const record = parseOrderRecord(payload);
    const quantityByVariant = parseOrderItems(record.items);
    const customerName = parseOptionalCustomerName(record.customerName);
    const customerPhone = parseOptionalCustomerPhone(record.customerPhone);
    const items = await this.priceItems(quantityByVariant, { requireActive: true });

    const created = await this.orderRepository.createOrder({
      customerName,
      customerPhone,
      totalAmount: computeTotals(items, { discountType: null, discountValue: null }).totalAmount,
      items,
    });

    this.logCreated(created);
    return formatOrder(created);
  }

  /**
   * Registra um pedido pelo painel (PBI #362): origem `IN_STORE` e status `CONFIRMED` por padrão,
   * com baixa atômica do estoque. Aceita produtos ocultos, desde que haja saldo.
   */
  async createAdminOrder(payload: unknown): Promise<FormattedOrder> {
    const record = parseOrderRecord(payload);
    const quantityByVariant = parseOrderItems(record.items);
    const status = record.status === undefined ? "CONFIRMED" : record.status;
    if (status !== "CONFIRMED" && status !== "PENDING") {
      throw new OrderError("O campo 'status' deve ser CONFIRMED ou PENDING.", 400);
    }
    const discount = parseDiscount(record);
    const fields = {
      customerName: parseOptionalCustomerName(record.customerName),
      customerPhone: parseOptionalCustomerPhone(record.customerPhone),
      notes: parseOptionalNotes(record.notes),
      origin: record.origin === undefined ? ("IN_STORE" as const) : parseOrigin(record.origin),
    };

    const items = await this.priceItems(quantityByVariant, { requireActive: false });
    const input: CreateOrderRepositoryInput = {
      ...fields,
      ...discount,
      ...computeTotals(items, discount),
      status,
      items,
    };

    const created = await this.mapConflict(() => {
      if (status === "PENDING") {
        return this.orderRepository.createOrder(input);
      }
      if (!this.orderRepository.createConfirmedWithStockDebit) {
        throw new OrderError("Criação de pedido pelo painel indisponível.", 500);
      }
      return this.orderRepository.createConfirmedWithStockDebit(input);
    });

    this.logCreated(created);
    return formatOrder(created);
  }

  /**
   * Edita um pedido `PENDING` ou `CONFIRMED` (`CANCELLED` é só leitura). Itens que já estavam no
   * pedido mantêm o preço original; peças novas entram pelo preço atual. Em `CONFIRMED`, o estoque
   * é ajustado pela diferença na mesma transação.
   */
  async updateOrder(id: string, payload: unknown): Promise<FormattedOrder> {
    const record = parseOrderRecord(payload);
    const quantityByVariant = parseOrderItems(record.items);
    const existing = await this.findExistingOrderOrThrow(id);

    if (existing.status === "CANCELLED") {
      throw new OrderError(buildStatusChangedMessage(existing.status), 409, "STATUS_CHANGED");
    }

    // Campos ausentes no corpo ficam como estão (ex.: o telefone de um pedido do catálogo)
    const discount: ParsedDiscount =
      "discountType" in record
        ? parseDiscount(record)
        : {
            discountType: existing.discountType ?? null,
            discountValue: existing.discountValue == null ? null : Number(existing.discountValue),
          };
    const fields = {
      ...("customerName" in record
        ? { customerName: parseOptionalCustomerName(record.customerName) }
        : {}),
      ...("customerPhone" in record
        ? { customerPhone: parseOptionalCustomerPhone(record.customerPhone) }
        : {}),
      ...("notes" in record ? { notes: parseOptionalNotes(record.notes) } : {}),
      ...("origin" in record ? { origin: parseOrigin(record.origin) } : {}),
      ...discount,
    };

    const previousQuantity = new Map<string, number>();
    const previousPrice = new Map<string, string | number>();
    for (const item of existing.items) {
      previousQuantity.set(
        item.variantId,
        (previousQuantity.get(item.variantId) ?? 0) + item.quantity
      );
      previousPrice.set(item.variantId, serializeDecimal(item.unitPrice));
    }

    const items = await this.priceItems(quantityByVariant, {
      requireActive: false,
      previousPrice,
      // Num pedido confirmado, as peças que ele já tinha saíram do estoque
      reservedQuantity: existing.status === "CONFIRMED" ? previousQuantity : undefined,
    });

    const repo = this.orderRepository;
    const updated = await this.mapConflict(() => {
      if (!repo.updateWithStockDelta) {
        throw new OrderError("Edição de pedido indisponível.", 500);
      }
      return repo.updateWithStockDelta(existing.id, existing.status, {
        ...fields,
        ...computeTotals(items, discount),
        items,
      });
    });

    return formatOrder(updated);
  }

  /**
   * Confirma um pedido com status `PENDING` (`PENDING -> CONFIRMED`) debitando o estoque atomicamente.
   */
  async confirmOrder(id: string, actorId?: string): Promise<FormattedOrder> {
    const existing = await this.findPendingOrderOrThrow(id);
    return this.logTransition(existing, actorId, () =>
      this.mapConflict(() =>
        this.orderRepository.confirmWithStockDebit
          ? this.orderRepository.confirmWithStockDebit(existing.id)
          : this.orderRepository.updateStatus(existing.id, "CONFIRMED")
      )
    );
  }

  /**
   * Cancela um pedido `PENDING` (sem mexer no estoque) ou `CONFIRMED` (devolvendo as peças ao
   * estoque na mesma transação — PBI #362).
   */
  async cancelOrder(id: string, actorId?: string): Promise<FormattedOrder> {
    const existing = await this.findExistingOrderOrThrow(id);
    const cancelWithStockRestock = this.orderRepository.cancelWithStockRestock?.bind(
      this.orderRepository
    );
    if (!cancelWithStockRestock || existing.status === "CANCELLED") {
      assertPending(existing);
    }

    return this.logTransition(existing, actorId, () =>
      cancelWithStockRestock
        ? this.mapConflict(() => cancelWithStockRestock(existing.id))
        : this.orderRepository.updateStatus(existing.id, "CANCELLED")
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

  private async findPendingOrderOrThrow(id: string): Promise<RawOrderRecord> {
    const existing = await this.findExistingOrderOrThrow(id);
    assertPending(existing);
    return existing;
  }

  /**
   * Busca as variações e monta os itens com preço: o original para peças que já estavam no pedido,
   * o atual para as novas. Confere o saldo descontando o que o pedido já reservou.
   */
  private async priceItems(
    quantityByVariant: Map<string, number>,
    options: {
      requireActive: boolean;
      previousPrice?: Map<string, string | number>;
      reservedQuantity?: Map<string, number>;
    }
  ): Promise<OrderItemRepositoryInput[]> {
    const variants = await this.orderRepository.findVariantsByIds([...quantityByVariant.keys()]);
    const variantById = new Map(variants.map((variant) => [variant.id, variant]));

    return [...quantityByVariant].map(([variantId, quantity]) => {
      const variant = variantById.get(variantId);
      if (!variant) {
        throw new OrderError("Variação de produto não encontrada.", 404);
      }

      if (options.requireActive && !variant.product.active) {
        throw new OrderError(`O produto "${variant.product.name}" não está disponível.`, 422);
      }

      const needed = quantity - (options.reservedQuantity?.get(variantId) ?? 0);
      if (needed > variant.stock) {
        throw new OrderError(
          `Estoque insuficiente para a variação selecionada de "${variant.product.name}".`,
          422
        );
      }

      const unitPrice =
        options.previousPrice?.get(variantId) ?? serializeDecimal(variant.product.price);
      return { variantId, quantity, unitPrice };
    });
  }

  private async mapConflict<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof OrderConflictError) {
        throw new OrderError(error.message, error.statusCode, error.code);
      }
      throw error;
    }
  }

  private logCreated(created: RawOrderRecord): void {
    this.emitLog({
      event: "ORDER_CREATED",
      orderId: created.id,
      orderNumber: created.orderNumber,
      status: created.status,
      totalAmount: serializeDecimal(created.totalAmount),
      timestamp: new Date().toISOString(),
    });
  }

  private async logTransition(
    existing: RawOrderRecord,
    actorId: string | undefined,
    persistTransition: () => Promise<RawOrderRecord>
  ): Promise<FormattedOrder> {
    const updated = await persistTransition();

    this.emitLog({
      event: "ORDER_STATUS_CHANGE",
      orderId: updated.id,
      orderNumber: updated.orderNumber,
      previousStatus: existing.status,
      newStatus: updated.status,
      ...(actorId ? { actorId } : {}),
      timestamp: new Date().toISOString(),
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
