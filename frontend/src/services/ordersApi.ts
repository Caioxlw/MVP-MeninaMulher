import type { BadgeVariant } from "../components/ui/Badge";
import { clearAdminSession, getAdminSession } from "./authApi";

export type OrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED";
export type OrderStatusFilter = "ALL" | OrderStatus;
/** Catálogo online (WhatsApp) ou venda registrada no painel (PBI #362). */
export type OrderOrigin = "WHATSAPP" | "IN_STORE";
export type DiscountType = "FIXED" | "PERCENT";

export interface AdminOrderItem {
  id: string;
  variantId: string;
  quantity: number;
  unitPrice: number;
  size: string;
  color: string;
  productName: string;
}

export interface AdminOrder {
  id: string;
  orderNumber: number;
  status: OrderStatus;
  /** Nome ou apelido opcional, só para identificar o pedido (RNF06). */
  customerName: string | null;
  /** Telefone opcional, só dígitos (RNF06 / Task #321). */
  customerPhone: string | null;
  origin: OrderOrigin;
  notes: string | null;
  discountType: DiscountType | null;
  /** O que foi digitado: R$ (FIXED) ou % (PERCENT). */
  discountValue: number | null;
  /** Desconto em R$ já abatido de `totalAmount`. */
  discountAmount: number;
  totalAmount: number;
  items: AdminOrderItem[];
  createdAt: string;
  updatedAt: string;
}

/** Corpo de criação e edição pelo painel; `status` só vale na criação. */
export interface AdminOrderPayload {
  items: CreateOrderItemPayload[];
  customerName: string | null;
  notes: string | null;
  origin: OrderOrigin;
  discountType: DiscountType | null;
  discountValue: number | null;
  status?: "CONFIRMED" | "PENDING";
}

export interface CreateOrderItemPayload {
  variantId: string;
  quantity: number;
}

export interface CreatePublicOrderPayload {
  items: CreateOrderItemPayload[];
  customerName?: string | null;
  customerPhone?: string | null;
}

export type CreatedPublicOrder = AdminOrder;

export interface UpdateAdminOrderCustomerInput {
  customerName: string | null;
  customerPhone: string | null;
}

export interface OrdersPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedOrdersResult {
  data: AdminOrder[];
  meta: OrdersPaginationMeta;
}

export interface GetAdminOrdersParams {
  status?: OrderStatusFilter;
  origin?: OrderOrigin;
  page?: number;
  limit?: number;
}

export type OrdersApiErrorCode =
  "UNAUTHORIZED" | "VALIDATION" | "CONFLICT" | "NOT_FOUND" | "OFFLINE" | "UNKNOWN";

/** Motivo do `409 Conflict`, enviado pela API no campo `code` do corpo do erro. */
export type OrdersConflictReason = "INSUFFICIENT_STOCK" | "STATUS_CHANGED";

export class OrdersApiError extends Error {
  readonly code: OrdersApiErrorCode;
  readonly status: number | null;
  readonly conflictReason: OrdersConflictReason | null;

  constructor(
    code: OrdersApiErrorCode,
    message: string,
    status: number | null = null,
    conflictReason: OrdersConflictReason | null = null
  ) {
    super(message);
    this.name = "OrdersApiError";
    this.code = code;
    this.status = status;
    this.conflictReason = conflictReason;
  }
}

type RawOrder = Pick<AdminOrder, "id" | "orderNumber" | "status" | "createdAt" | "updatedAt"> & {
  customerName?: string | null;
  customerPhone?: string | null;
  origin?: string;
  notes?: string | null;
  discountType?: string | null;
  discountValue?: string | number | null;
  discountAmount?: string | number;
  totalAmount: string | number;
  items?: Array<Omit<AdminOrderItem, "unitPrice"> & { unitPrice: string | number }>;
};

const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou. Entre novamente.";
const OFFLINE_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.";

const ORDER_STATUS_META: Record<OrderStatus, { label: string; variant: BadgeVariant }> = {
  PENDING: { label: "Pendente", variant: "lowStock" },
  CONFIRMED: { label: "Confirmado", variant: "available" },
  CANCELLED: { label: "Cancelado", variant: "outOfStock" },
};

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function parseTimestamp(isoDate: string): number {
  const time = Date.parse(isoDate);
  return Number.isNaN(time) ? 0 : time;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeOrder(raw: RawOrder): AdminOrder {
  return {
    id: String(raw.id ?? ""),
    orderNumber: Math.max(0, Math.trunc(toNumber(raw.orderNumber))),
    status: raw.status,
    customerName: optionalText(raw.customerName),
    customerPhone: optionalText(raw.customerPhone),
    origin: raw.origin === "IN_STORE" ? "IN_STORE" : "WHATSAPP",
    notes: optionalText(raw.notes),
    discountType:
      raw.discountType === "FIXED" || raw.discountType === "PERCENT" ? raw.discountType : null,
    discountValue: raw.discountValue == null ? null : toNumber(raw.discountValue),
    discountAmount: toNumber(raw.discountAmount),
    totalAmount: toNumber(raw.totalAmount),
    items: Array.isArray(raw.items)
      ? raw.items.map((item) => ({
          id: String(item.id ?? ""),
          variantId: String(item.variantId ?? ""),
          quantity: toNumber(item.quantity),
          unitPrice: toNumber(item.unitPrice),
          size: String(item.size ?? ""),
          color: String(item.color ?? ""),
          productName: String(item.productName ?? ""),
        }))
      : [],
    createdAt: String(raw.createdAt ?? ""),
    updatedAt: String(raw.updatedAt ?? ""),
  };
}

function buildOrdersUrl(params: GetAdminOrdersParams = {}): string {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    query.set("status", params.status);
  }
  if (params.origin) {
    query.set("origin", params.origin);
  }
  if (params.page !== undefined && Number.isFinite(params.page) && params.page > 0) {
    query.set("page", String(Math.trunc(params.page)));
  }
  if (params.limit !== undefined && Number.isFinite(params.limit) && params.limit > 0) {
    query.set("limit", String(Math.trunc(params.limit)));
  }
  const qs = query.toString();
  return qs ? `/api/admin/orders?${qs}` : "/api/admin/orders";
}

function extractApiErrorMessage(errBody: unknown): string | null {
  if (!errBody || typeof errBody !== "object") {
    return null;
  }
  const record = errBody as { error?: unknown; message?: unknown };
  if (typeof record.error === "string" && record.error.trim()) {
    return record.error.trim();
  }
  if (typeof record.message === "string" && record.message.trim()) {
    return record.message.trim();
  }
  return null;
}

function extractConflictReason(errBody: unknown): OrdersConflictReason | null {
  if (!errBody || typeof errBody !== "object") {
    return null;
  }
  const code = (errBody as { code?: unknown }).code;
  return code === "INSUFFICIENT_STOCK" || code === "STATUS_CHANGED" ? code : null;
}

async function throwOrdersHttpError(
  response: Response,
  options: {
    validationMessage: string;
    unknownMessage: string;
    conflictMessage?: string;
    notFoundMessage?: string;
  }
): Promise<never> {
  if (response.status >= 500) {
    throw new OrdersApiError("OFFLINE", OFFLINE_MESSAGE, response.status);
  }

  const errBody = await response.json().catch(() => null);
  const apiMessage = extractApiErrorMessage(errBody);

  if (response.status === 404) {
    throw new OrdersApiError(
      "NOT_FOUND",
      apiMessage ?? options.notFoundMessage ?? "Pedido não encontrado.",
      response.status
    );
  }
  if (response.status === 409) {
    throw new OrdersApiError(
      "CONFLICT",
      apiMessage ??
        options.conflictMessage ??
        "Não foi possível concluir a ação por conflito de estoque ou status.",
      response.status,
      extractConflictReason(errBody)
    );
  }
  if (response.status === 400 || response.status === 422) {
    throw new OrdersApiError(
      "VALIDATION",
      apiMessage ?? options.validationMessage,
      response.status
    );
  }
  throw new OrdersApiError("UNKNOWN", apiMessage ?? options.unknownMessage, response.status);
}

async function fetchAdminOrdersApi(
  url: string,
  init: RequestInit = {},
  options: {
    validationMessage: string;
    unknownMessage: string;
    conflictMessage?: string;
    notFoundMessage?: string;
  }
): Promise<unknown> {
  const token = getAdminSession()?.token;
  const headers: Record<string, string> = {
    ...((init.headers as Record<string, string> | undefined) ?? {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };

  let response: Response;
  try {
    response = await fetch(url, { ...init, headers });
  } catch {
    throw new OrdersApiError("OFFLINE", OFFLINE_MESSAGE);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      clearAdminSession();
      throw new OrdersApiError("UNAUTHORIZED", SESSION_EXPIRED_MESSAGE, response.status);
    }
    await throwOrdersHttpError(response, options);
  }

  return response.json().catch(() => null);
}

export function sortOrdersNewestFirst(orders: AdminOrder[]): AdminOrder[] {
  return [...orders].sort((a, b) => parseTimestamp(b.createdAt) - parseTimestamp(a.createdAt));
}

export function formatOrderNumber(orderNumber: number): string {
  const safe = Math.max(0, Math.trunc(toNumber(orderNumber)));
  return `#${String(safe).padStart(4, "0")}`;
}

export function formatOrderDateTime(isoDate: string): string {
  const time = Date.parse(isoDate);
  return Number.isNaN(time) ? "—" : DATE_TIME_FORMATTER.format(time);
}

export function getOrderStatusMeta(status: OrderStatus): { label: string; variant: BadgeVariant } {
  return ORDER_STATUS_META[status] ?? { label: String(status || "—"), variant: "neutral" };
}

const ORDER_ORIGIN_META: Record<OrderOrigin, { label: string; variant: BadgeVariant }> = {
  IN_STORE: { label: "Loja Física", variant: "blush" },
  WHATSAPP: { label: "WhatsApp", variant: "neutral" },
};

export function getOrderOriginMeta(origin: OrderOrigin): { label: string; variant: BadgeVariant } {
  return ORDER_ORIGIN_META[origin] ?? ORDER_ORIGIN_META.WHATSAPP;
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** Texto do pedido para colar no WhatsApp da cliente (botão "Copiar resumo", PBI #362). */
export function buildOrderSummaryText(order: AdminOrder): string {
  const subtotal = order.totalAmount + order.discountAmount;
  const lines = [
    `Pedido ${formatOrderNumber(order.orderNumber)} - Menina Mulher`,
    ...(order.customerName ? [`Cliente: ${order.customerName}`] : []),
    "",
    ...order.items.map(
      (item) =>
        `${item.quantity}x ${item.productName} (${item.size} / ${item.color}) - ${BRL.format(
          item.quantity * item.unitPrice
        )}`
    ),
    "",
  ];
  if (order.discountAmount > 0) {
    const percent =
      order.discountType === "PERCENT" && order.discountValue !== null
        ? ` (${String(order.discountValue).replace(".", ",")}%)`
        : "";
    lines.push(
      `Subtotal: ${BRL.format(subtotal)}`,
      `Desconto${percent}: -${BRL.format(order.discountAmount)}`
    );
  }
  lines.push(`Total: ${BRL.format(order.totalAmount)}`);
  if (order.notes) {
    lines.push(`Obs.: ${order.notes}`);
  }
  return lines.join("\n");
}

export async function getAdminOrders(
  params: GetAdminOrdersParams = {}
): Promise<PaginatedOrdersResult> {
  const rawBody = await fetchAdminOrdersApi(
    buildOrdersUrl(params),
    {},
    {
      validationMessage: "Parâmetros inválidos para consulta de pedidos.",
      unknownMessage: "Não foi possível carregar os pedidos. Tente de novo.",
    }
  );

  const body = rawBody as {
    data?: unknown;
    meta?: Partial<OrdersPaginationMeta>;
  } | null;
  if (!body || !Array.isArray(body.data)) {
    throw new OrdersApiError(
      "UNKNOWN",
      "Resposta inesperada ao carregar pedidos administrativos.",
      200
    );
  }

  const orders = sortOrdersNewestFirst((body.data as RawOrder[]).map(normalizeOrder));
  const total = Math.max(0, toNumber(body.meta?.total ?? orders.length));
  const limit = toNumber(body.meta?.limit ?? params.limit ?? 20) || 20;
  const meta: OrdersPaginationMeta = {
    page: toNumber(body.meta?.page ?? params.page ?? 1) || 1,
    limit,
    total,
    totalPages:
      body.meta?.totalPages !== undefined
        ? toNumber(body.meta.totalPages)
        : total === 0
          ? 0
          : Math.ceil(total / limit),
  };

  return { data: orders, meta };
}

/**
 * Confirma um pedido pendente (`PATCH /api/admin/orders/:id/confirm`), realizando a baixa
 * automática do estoque na API (`PBI #98` / `PBI #31` / `PBI #33` — `RF15`, `US12`).
 */
export async function confirmAdminOrder(orderId: string): Promise<AdminOrder> {
  const cleanId = orderId.trim();
  if (!cleanId) {
    throw new OrdersApiError("VALIDATION", "ID do pedido inválido.", 400);
  }

  const rawBody = await fetchAdminOrdersApi(
    `/api/admin/orders/${encodeURIComponent(cleanId)}/confirm`,
    { method: "PATCH" },
    {
      validationMessage: "ID do pedido inválido para confirmação.",
      conflictMessage: "Não foi possível confirmar o pedido por conflito de estoque ou status.",
      unknownMessage: "Não foi possível confirmar o pedido. Tente novamente.",
    }
  );

  if (!rawBody || typeof rawBody !== "object" || !("id" in rawBody)) {
    throw new OrdersApiError("UNKNOWN", "Resposta inesperada ao confirmar o pedido.", 200);
  }

  return normalizeOrder(rawBody as RawOrder);
}

/**
 * Cancela um pedido (`PATCH /api/admin/orders/:id/cancel`): pendente não mexe no estoque; confirmado
 * devolve as peças ao estoque (`PBI #98` / `PBI #362` — `RF15`).
 */
export async function cancelAdminOrder(orderId: string): Promise<AdminOrder> {
  const cleanId = orderId.trim();
  if (!cleanId) {
    throw new OrdersApiError("VALIDATION", "ID do pedido inválido.", 400);
  }

  const rawBody = await fetchAdminOrdersApi(
    `/api/admin/orders/${encodeURIComponent(cleanId)}/cancel`,
    { method: "PATCH" },
    {
      validationMessage: "ID do pedido inválido para cancelamento.",
      conflictMessage: "Não é possível cancelar um pedido que já foi cancelado.",
      unknownMessage: "Não foi possível cancelar o pedido. Tente novamente.",
    }
  );

  if (!rawBody || typeof rawBody !== "object" || !("id" in rawBody)) {
    throw new OrdersApiError("UNKNOWN", "Resposta inesperada ao cancelar o pedido.", 200);
  }

  return normalizeOrder(rawBody as RawOrder);
}

/**
 * Registra um pedido público (`POST /api/orders`) retornando o número sequencial oficial (`PBI #263`).
 */
export async function createPublicOrder(
  payload: CreatePublicOrderPayload
): Promise<CreatedPublicOrder> {
  const customerName = optionalText(payload.customerName);
  const customerPhone = optionalText(payload.customerPhone);
  const body = {
    items: payload.items,
    ...(customerName !== null ? { customerName } : {}),
    ...(customerPhone !== null ? { customerPhone } : {}),
  };

  let response: Response;
  try {
    response = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new OrdersApiError("OFFLINE", OFFLINE_MESSAGE);
  }

  if (!response.ok) {
    await throwOrdersHttpError(response, {
      validationMessage: "Não foi possível validar os itens do pedido.",
      notFoundMessage: "Variação de produto não encontrada.",
      unknownMessage: "Não foi possível registrar o pedido. Tente novamente.",
    });
  }

  const rawBody = await response.json().catch(() => null);
  if (
    !rawBody ||
    typeof rawBody !== "object" ||
    typeof (rawBody as { id?: unknown }).id !== "string" ||
    typeof (rawBody as { orderNumber?: unknown }).orderNumber !== "number"
  ) {
    throw new OrdersApiError("UNKNOWN", "Resposta inesperada ao registrar o pedido.", 200);
  }

  return normalizeOrder(rawBody as RawOrder);
}

function parseOrderBody(rawBody: unknown, unexpectedMessage: string): AdminOrder {
  if (!rawBody || typeof rawBody !== "object" || !("id" in rawBody)) {
    throw new OrdersApiError("UNKNOWN", unexpectedMessage, 200);
  }
  return normalizeOrder(rawBody as RawOrder);
}

function cleanOrderId(orderId: string): string {
  const cleanId = orderId.trim();
  if (!cleanId) {
    throw new OrdersApiError("VALIDATION", "ID do pedido inválido.", 400);
  }
  return encodeURIComponent(cleanId);
}

/** Detalhes de um pedido (`GET /api/admin/orders/:id`), usado na tela de edição. */
export async function getAdminOrderById(orderId: string): Promise<AdminOrder> {
  const rawBody = await fetchAdminOrdersApi(
    `/api/admin/orders/${cleanOrderId(orderId)}`,
    {},
    {
      validationMessage: "ID do pedido inválido.",
      unknownMessage: "Não foi possível carregar o pedido. Tente de novo.",
    }
  );
  return parseOrderBody(rawBody, "Resposta inesperada ao carregar o pedido.");
}

/**
 * Registra uma venda pelo painel (`POST /api/admin/orders`, PBI #362). Confirmado já baixa o estoque.
 */
export async function createAdminOrder(payload: AdminOrderPayload): Promise<AdminOrder> {
  const rawBody = await fetchAdminOrdersApi(
    "/api/admin/orders",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    {
      validationMessage: "Confira as peças, as quantidades e o desconto.",
      notFoundMessage: "Uma das peças escolhidas não existe mais.",
      unknownMessage: "Não foi possível registrar o pedido. Tente novamente.",
    }
  );
  return parseOrderBody(rawBody, "Resposta inesperada ao registrar o pedido.");
}

/**
 * Edita um pedido pendente ou confirmado (`PUT /api/admin/orders/:id`). Em confirmado, a API
 * ajusta o estoque pela diferença.
 */
export async function updateAdminOrder(
  orderId: string,
  payload: Omit<AdminOrderPayload, "status">
): Promise<AdminOrder> {
  const rawBody = await fetchAdminOrdersApi(
    `/api/admin/orders/${cleanOrderId(orderId)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    {
      validationMessage: "Confira as peças, as quantidades e o desconto.",
      notFoundMessage: "Pedido não encontrado.",
      conflictMessage: "O pedido mudou enquanto você editava. Atualize e tente de novo.",
      unknownMessage: "Não foi possível salvar o pedido. Tente novamente.",
    }
  );
  return parseOrderBody(rawBody, "Resposta inesperada ao salvar o pedido.");
}

/**
 * Preenche ou corrige o nome e o telefone da cliente no pedido
 * (`PATCH /api/admin/orders/:id/customer`, Task #321 / RNF06). `null` apaga o campo.
 */
export async function updateAdminOrderCustomer(
  orderId: string,
  input: UpdateAdminOrderCustomerInput
): Promise<AdminOrder> {
  const cleanId = orderId.trim();
  if (!cleanId) {
    throw new OrdersApiError("VALIDATION", "ID do pedido inválido.", 400);
  }

  const rawBody = await fetchAdminOrdersApi(
    `/api/admin/orders/${encodeURIComponent(cleanId)}/customer`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customerName: input.customerName,
        customerPhone: input.customerPhone,
      }),
    },
    {
      validationMessage: "Confira o nome e o telefone informados.",
      unknownMessage: "Não foi possível salvar o contato. Tente novamente.",
    }
  );

  if (!rawBody || typeof rawBody !== "object" || !("id" in rawBody)) {
    throw new OrdersApiError("UNKNOWN", "Resposta inesperada ao salvar o contato.", 200);
  }

  return normalizeOrder(rawBody as RawOrder);
}
