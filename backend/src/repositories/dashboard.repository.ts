import type { PrismaClient } from "@prisma/client";
import { prisma as defaultPrisma } from "../lib/prisma";

export interface DashboardQueryParams {
  todayStart: Date;
  todayEnd: Date;
  monthStart: Date;
  monthEnd: Date;
  lowStockThreshold: number;
  recentPendingLimit: number;
  criticalStockLimit: number;
}

export interface RawDashboardPendingOrder {
  id: string;
  orderNumber: number;
  customerName: string | null;
  customerPhone: string | null;
  totalAmount: number;
  createdAt: Date;
  items: Array<{
    quantity: number;
    variant: {
      size: string;
      color: string;
      product: {
        id: string;
        name: string;
      };
    };
  }>;
}

export interface RawDashboardCriticalVariant {
  id: string;
  productId: string;
  size: string;
  color: string;
  stock: number;
  product: {
    id: string;
    name: string;
    category: { name: string } | null;
  };
}

export interface RawDashboardData {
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
  activeProductsCount: number;
  totalProductsCount: number;
  recentPendingOrders: RawDashboardPendingOrder[];
  criticalStockVariants: RawDashboardCriticalVariant[];
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Camada de acesso a dados agregados do dashboard administrativo.
 */
export class DashboardRepository {
  private readonly db: PrismaClient;

  constructor(dbClient: PrismaClient = defaultPrisma) {
    this.db = dbClient;
  }

  async getDashboardData(params: DashboardQueryParams): Promise<RawDashboardData> {
    const [
      pendingAgg,
      confirmedTodayAgg,
      confirmedMonthAgg,
      confirmedOrdersCount,
      cancelledOrdersCount,
      outOfStockVariantsCount,
      lowStockVariantsCount,
      activeProductsCount,
      totalProductsCount,
      recentPendingOrders,
      criticalStockVariants,
    ] = await Promise.all([
      this.db.order.aggregate({
        where: { status: "PENDING" },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.db.order.aggregate({
        where: {
          status: "CONFIRMED",
          createdAt: { gte: params.todayStart, lt: params.todayEnd },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.db.order.aggregate({
        where: {
          status: "CONFIRMED",
          createdAt: { gte: params.monthStart, lt: params.monthEnd },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.db.order.count({ where: { status: "CONFIRMED" } }),
      this.db.order.count({ where: { status: "CANCELLED" } }),
      this.db.productVariant.count({
        where: { stock: 0, product: { active: true } },
      }),
      this.db.productVariant.count({
        where: {
          stock: { gte: 1, lte: params.lowStockThreshold },
          product: { active: true },
        },
      }),
      this.db.product.count({ where: { active: true } }),
      this.db.product.count(),
      this.db.order.findMany({
        where: { status: "PENDING" },
        orderBy: { createdAt: "desc" },
        take: params.recentPendingLimit,
        select: {
          id: true,
          orderNumber: true,
          customerName: true,
          customerPhone: true,
          totalAmount: true,
          createdAt: true,
          items: {
            select: {
              quantity: true,
              variant: {
                select: {
                  size: true,
                  color: true,
                  product: { select: { id: true, name: true } },
                },
              },
            },
          },
        },
      }),
      this.db.productVariant.findMany({
        where: {
          stock: { lte: params.lowStockThreshold },
          product: { active: true },
        },
        orderBy: [
          { stock: "asc" },
          { product: { name: "asc" } },
          { size: "asc" },
          { color: "asc" },
        ],
        take: params.criticalStockLimit,
        select: {
          id: true,
          productId: true,
          size: true,
          color: true,
          stock: true,
          product: {
            select: {
              id: true,
              name: true,
              category: { select: { name: true } },
            },
          },
        },
      }),
    ]);

    return {
      pendingOrdersCount: pendingAgg._count._all,
      pendingOrdersTotal: toNumber(pendingAgg._sum.totalAmount),
      confirmedTodayCount: confirmedTodayAgg._count._all,
      confirmedTodayTotal: toNumber(confirmedTodayAgg._sum.totalAmount),
      confirmedMonthCount: confirmedMonthAgg._count._all,
      confirmedMonthTotal: toNumber(confirmedMonthAgg._sum.totalAmount),
      confirmedOrdersCount,
      cancelledOrdersCount,
      outOfStockVariantsCount,
      lowStockVariantsCount,
      activeProductsCount,
      totalProductsCount,
      recentPendingOrders: recentPendingOrders.map((order) => ({
        ...order,
        totalAmount: toNumber(order.totalAmount),
      })),
      criticalStockVariants,
    };
  }
}
