import {
  resolveVariantAvailability,
  type AvailabilityLabel,
  type AvailabilityStatus,
} from "../lib/availability";
import { DashboardRepository } from "../repositories/dashboard.repository";

export const DASHBOARD_TIMEZONE = "America/Sao_Paulo" as const;
export const DASHBOARD_LOW_STOCK_THRESHOLD = 2;
export const DASHBOARD_RECENT_PENDING_LIMIT = 5;
export const DASHBOARD_CRITICAL_STOCK_LIMIT = 8;

// America/Sao_Paulo permanece em UTC-3 (sem horário de verão)
const SAO_PAULO_UTC_OFFSET_HOURS = 3;

export interface DashboardSummaryResponse {
  generatedAt: string;
  timezone: typeof DASHBOARD_TIMEZONE;
  lowStockThreshold: number;
  kpis: {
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
  };
  recentPendingOrders: Array<{
    id: string;
    orderNumber: number;
    customerName: string | null;
    customerPhone: string | null;
    totalAmount: number;
    itemsCount: number;
    previewText: string;
    createdAt: string;
  }>;
  criticalStockVariants: Array<{
    variantId: string;
    productId: string;
    productName: string;
    categoryName: string | null;
    size: string;
    color: string;
    stock: number;
    availabilityStatus: AvailabilityStatus;
    availabilityLabel: AvailabilityLabel;
    available: boolean;
  }>;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Calcula início e fim (exclusivo) do dia e do mês correntes no fuso `America/Sao_Paulo`.
 */
export function resolveSaoPauloDateRanges(now: Date): {
  todayStart: Date;
  todayEnd: Date;
  monthStart: Date;
  monthEnd: Date;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: DASHBOARD_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);

  return {
    todayStart: new Date(Date.UTC(year, month - 1, day, SAO_PAULO_UTC_OFFSET_HOURS)),
    todayEnd: new Date(Date.UTC(year, month - 1, day + 1, SAO_PAULO_UTC_OFFSET_HOURS)),
    monthStart: new Date(Date.UTC(year, month - 1, 1, SAO_PAULO_UTC_OFFSET_HOURS)),
    monthEnd: new Date(Date.UTC(year, month, 1, SAO_PAULO_UTC_OFFSET_HOURS)),
  };
}

/**
 * Gera texto resumido do pedido para exibição rápida no dashboard.
 */
export function buildOrderPreviewText(
  items: Array<{ quantity: number; productName: string; size: string; color: string }>
): string {
  if (items.length === 0) return "";
  const first = items[0];
  const base = `${first.quantity}x ${first.productName} (${first.size} / ${first.color})`;
  if (items.length === 1) return base;
  const extra = items.length - 1;
  return `${base} + ${extra} ${extra === 1 ? "item" : "itens"}`;
}

/**
 * Camada de regras de negócio do dashboard operacional administrativo.
 */
export class DashboardService {
  private readonly repository: Pick<DashboardRepository, "getDashboardData">;

  constructor(
    repository: Pick<DashboardRepository, "getDashboardData"> = new DashboardRepository()
  ) {
    this.repository = repository;
  }

  async getSummary(now: Date = new Date()): Promise<DashboardSummaryResponse> {
    const ranges = resolveSaoPauloDateRanges(now);
    const raw = await this.repository.getDashboardData({
      ...ranges,
      lowStockThreshold: DASHBOARD_LOW_STOCK_THRESHOLD,
      recentPendingLimit: DASHBOARD_RECENT_PENDING_LIMIT,
      criticalStockLimit: DASHBOARD_CRITICAL_STOCK_LIMIT,
    });

    return {
      generatedAt: now.toISOString(),
      timezone: DASHBOARD_TIMEZONE,
      lowStockThreshold: DASHBOARD_LOW_STOCK_THRESHOLD,
      kpis: {
        pendingOrdersCount: raw.pendingOrdersCount,
        pendingOrdersTotal: roundMoney(raw.pendingOrdersTotal),
        confirmedTodayCount: raw.confirmedTodayCount,
        confirmedTodayTotal: roundMoney(raw.confirmedTodayTotal),
        confirmedMonthCount: raw.confirmedMonthCount,
        confirmedMonthTotal: roundMoney(raw.confirmedMonthTotal),
        confirmedOrdersCount: raw.confirmedOrdersCount,
        cancelledOrdersCount: raw.cancelledOrdersCount,
        outOfStockVariantsCount: raw.outOfStockVariantsCount,
        lowStockVariantsCount: raw.lowStockVariantsCount,
        criticalStockAlertsCount: raw.outOfStockVariantsCount + raw.lowStockVariantsCount,
        activeProductsCount: raw.activeProductsCount,
        totalProductsCount: raw.totalProductsCount,
      },
      recentPendingOrders: raw.recentPendingOrders.map((order) => {
        const itemsCount = order.items.reduce((sum, item) => sum + item.quantity, 0);
        const previewText = buildOrderPreviewText(
          order.items.map((item) => ({
            quantity: item.quantity,
            productName: item.variant.product.name,
            size: item.variant.size,
            color: item.variant.color,
          }))
        );

        return {
          id: order.id,
          orderNumber: order.orderNumber,
          customerName: order.customerName ?? null,
          customerPhone: order.customerPhone ?? null,
          totalAmount: roundMoney(order.totalAmount),
          itemsCount,
          previewText,
          createdAt: order.createdAt.toISOString(),
        };
      }),
      criticalStockVariants: raw.criticalStockVariants.map((variant) => ({
        variantId: variant.id,
        productId: variant.productId,
        productName: variant.product.name,
        categoryName: variant.product.category?.name ?? null,
        size: variant.size,
        color: variant.color,
        stock: variant.stock,
        ...resolveVariantAvailability(variant.stock, DASHBOARD_LOW_STOCK_THRESHOLD),
      })),
    };
  }
}
