import { clearAdminSession, getAdminSession } from "./authApi";

export type DashboardAvailabilityStatus = "OUT_OF_STOCK" | "LOW_STOCK" | "AVAILABLE";
export type DashboardAvailabilityLabel = "esgotado" | "últimas unidades" | "disponível";

export interface DashboardKpis {
  pendingOrdersCount: number;
  pendingOrdersTotal: number;
  confirmedTodayCount: number;
  confirmedTodayTotal: number;
  confirmedMonthCount: number;
  confirmedMonthTotal: number;
  confirmedOrdersCount: number;
  cancelledOrdersCount: number;
  outOfStockVariantsCount: number;
  lowStockVariantsCount: number;
  criticalStockAlertsCount: number;
  activeProductsCount: number;
  totalProductsCount: number;
}

export interface DashboardRecentPendingOrder {
  id: string;
  orderNumber: number;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: number;
  itemsCount: number;
  previewText: string;
  createdAt: string;
}

export interface DashboardCriticalStockVariant {
  variantId: string;
  productId: string;
  productName: string;
  categoryName: string | null;
  size: string;
  color: string;
  stock: number;
  availabilityStatus: DashboardAvailabilityStatus;
  availabilityLabel: DashboardAvailabilityLabel;
  available: boolean;
}

export interface DashboardSummary {
  generatedAt: string;
  timezone: string;
  lowStockThreshold: number;
  kpis: DashboardKpis;
  recentPendingOrders: DashboardRecentPendingOrder[];
  criticalStockVariants: DashboardCriticalStockVariant[];
}

export type DashboardApiErrorCode = "UNAUTHORIZED" | "OFFLINE" | "UNKNOWN";

export class DashboardApiError extends Error {
  readonly code: DashboardApiErrorCode;
  readonly status: number | null;

  constructor(code: DashboardApiErrorCode, message: string, status: number | null = null) {
    super(message);
    this.name = "DashboardApiError";
    this.code = code;
    this.status = status;
  }
}

/** Nome do mês do resumo no fuso da loja ("dezembro"). */
export function formatSummaryMonth(summary: Pick<DashboardSummary, "generatedAt" | "timezone">) {
  const date = new Date(summary.generatedAt);
  if (Number.isNaN(date.getTime())) return "no mês";
  return date.toLocaleDateString("pt-BR", { month: "long", timeZone: summary.timezone });
}

const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou. Entre novamente.";
const OFFLINE_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua internet e tente de novo.";

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeAvailabilityStatus(value: unknown): DashboardAvailabilityStatus {
  if (value === "OUT_OF_STOCK" || value === "LOW_STOCK" || value === "AVAILABLE") {
    return value;
  }
  return "AVAILABLE";
}

function normalizeAvailabilityLabel(
  value: unknown,
  status: DashboardAvailabilityStatus
): DashboardAvailabilityLabel {
  if (value === "esgotado" || value === "últimas unidades" || value === "disponível") {
    return value;
  }
  if (status === "OUT_OF_STOCK") return "esgotado";
  if (status === "LOW_STOCK") return "últimas unidades";
  return "disponível";
}

export async function getAdminDashboardSummary(signal?: AbortSignal): Promise<DashboardSummary> {
  const token = getAdminSession()?.token;
  let response: Response;

  try {
    response = await fetch("/api/admin/dashboard", {
      signal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw err;
    }
    throw new DashboardApiError("OFFLINE", OFFLINE_MESSAGE);
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      clearAdminSession();
      throw new DashboardApiError("UNAUTHORIZED", SESSION_EXPIRED_MESSAGE, response.status);
    }
    if (response.status >= 500) {
      throw new DashboardApiError("OFFLINE", OFFLINE_MESSAGE, response.status);
    }
    const errBody = (await response.json().catch(() => null)) as {
      error?: unknown;
      message?: unknown;
    } | null;
    const message =
      optionalText(errBody?.error) ??
      optionalText(errBody?.message) ??
      "Não foi possível carregar o resumo do painel.";
    throw new DashboardApiError("UNKNOWN", message, response.status);
  }

  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (
    !body ||
    typeof body.kpis !== "object" ||
    body.kpis === null ||
    !Array.isArray(body.recentPendingOrders) ||
    !Array.isArray(body.criticalStockVariants)
  ) {
    throw new DashboardApiError("UNKNOWN", "Resposta inesperada ao carregar o dashboard.", 200);
  }

  const rawKpis = body.kpis as Record<string, unknown>;

  return {
    generatedAt: String(body.generatedAt ?? ""),
    timezone: String(body.timezone ?? "America/Sao_Paulo"),
    lowStockThreshold: toNumber(body.lowStockThreshold),
    kpis: {
      pendingOrdersCount: toNumber(rawKpis.pendingOrdersCount),
      pendingOrdersTotal: toNumber(rawKpis.pendingOrdersTotal),
      confirmedTodayCount: toNumber(rawKpis.confirmedTodayCount),
      confirmedTodayTotal: toNumber(rawKpis.confirmedTodayTotal),
      confirmedMonthCount: toNumber(rawKpis.confirmedMonthCount),
      confirmedMonthTotal: toNumber(rawKpis.confirmedMonthTotal),
      confirmedOrdersCount: toNumber(rawKpis.confirmedOrdersCount),
      cancelledOrdersCount: toNumber(rawKpis.cancelledOrdersCount),
      outOfStockVariantsCount: toNumber(rawKpis.outOfStockVariantsCount),
      lowStockVariantsCount: toNumber(rawKpis.lowStockVariantsCount),
      criticalStockAlertsCount: toNumber(rawKpis.criticalStockAlertsCount),
      activeProductsCount: toNumber(rawKpis.activeProductsCount),
      totalProductsCount: toNumber(rawKpis.totalProductsCount),
    },
    recentPendingOrders: (body.recentPendingOrders as Array<Record<string, unknown>>).map(
      (order) => ({
        id: String(order.id ?? ""),
        orderNumber: Math.max(0, Math.trunc(toNumber(order.orderNumber))),
        customerName: optionalText(order.customerName),
        customerPhone: optionalText(order.customerPhone),
        totalAmount: toNumber(order.totalAmount),
        itemsCount: toNumber(order.itemsCount),
        previewText: String(order.previewText ?? ""),
        createdAt: String(order.createdAt ?? ""),
      })
    ),
    criticalStockVariants: (body.criticalStockVariants as Array<Record<string, unknown>>).map(
      (variant) => {
        const availabilityStatus = normalizeAvailabilityStatus(variant.availabilityStatus);
        return {
          variantId: String(variant.variantId ?? ""),
          productId: String(variant.productId ?? ""),
          productName: String(variant.productName ?? ""),
          categoryName: optionalText(variant.categoryName),
          size: String(variant.size ?? ""),
          color: String(variant.color ?? ""),
          stock: Math.max(0, Math.trunc(toNumber(variant.stock))),
          availabilityStatus,
          availabilityLabel: normalizeAvailabilityLabel(
            variant.availabilityLabel,
            availabilityStatus
          ),
          available:
            typeof variant.available === "boolean"
              ? variant.available
              : availabilityStatus !== "OUT_OF_STOCK",
        };
      }
    ),
  };
}
