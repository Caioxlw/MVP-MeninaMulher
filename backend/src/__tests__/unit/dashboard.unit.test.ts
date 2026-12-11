import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { DashboardController } from "../../controllers/dashboard.controller";
import {
  buildOrderPreviewText,
  DASHBOARD_CRITICAL_STOCK_LIMIT,
  DASHBOARD_LOW_STOCK_THRESHOLD,
  DASHBOARD_RECENT_PENDING_LIMIT,
  DashboardService,
  resolveSaoPauloDateRanges,
} from "../../services/dashboard.service";

function createMockResponse(): Response {
  const res = {} as Response;
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("Unidade — Dashboard administrativo (Task #291)", () => {
  describe("resolveSaoPauloDateRanges", () => {
    it("respeita o fuso America/Sao_Paulo (UTC-3) na virada de dia e mês", () => {
      // 2026-12-01T02:30:00Z = 30/11/2026 23:30 em São Paulo
      const lateNov = resolveSaoPauloDateRanges(new Date("2026-12-01T02:30:00.000Z"));
      expect(lateNov.todayStart.toISOString()).toBe("2026-11-30T03:00:00.000Z");
      expect(lateNov.todayEnd.toISOString()).toBe("2026-12-01T03:00:00.000Z");
      expect(lateNov.monthStart.toISOString()).toBe("2026-11-01T03:00:00.000Z");
      expect(lateNov.monthEnd.toISOString()).toBe("2026-12-01T03:00:00.000Z");

      // 2026-12-01T03:30:00Z = 01/12/2026 00:30 em São Paulo
      const earlyDec = resolveSaoPauloDateRanges(new Date("2026-12-01T03:30:00.000Z"));
      expect(earlyDec.todayStart.toISOString()).toBe("2026-12-01T03:00:00.000Z");
      expect(earlyDec.todayEnd.toISOString()).toBe("2026-12-02T03:00:00.000Z");
      expect(earlyDec.monthStart.toISOString()).toBe("2026-12-01T03:00:00.000Z");
      expect(earlyDec.monthEnd.toISOString()).toBe("2027-01-01T03:00:00.000Z");
    });

    it("respeita a virada de ano em America/Sao_Paulo", () => {
      // 2027-01-01T02:30:00Z = 31/12/2026 23:30 em São Paulo
      const late2026 = resolveSaoPauloDateRanges(new Date("2027-01-01T02:30:00.000Z"));
      expect(late2026.monthStart.toISOString()).toBe("2026-12-01T03:00:00.000Z");
      expect(late2026.monthEnd.toISOString()).toBe("2027-01-01T03:00:00.000Z");

      // 2027-01-01T03:00:00Z = 01/01/2027 00:00 em São Paulo
      const early2027 = resolveSaoPauloDateRanges(new Date("2027-01-01T03:00:00.000Z"));
      expect(early2027.monthStart.toISOString()).toBe("2027-01-01T03:00:00.000Z");
      expect(early2027.monthEnd.toISOString()).toBe("2027-02-01T03:00:00.000Z");
    });
  });

  describe("buildOrderPreviewText", () => {
    it("formata corretamente pedidos vazios, com 1 item, 2 itens e 3+ itens", () => {
      expect(buildOrderPreviewText([])).toBe("");
      expect(
        buildOrderPreviewText([
          { quantity: 2, productName: "Conjunto Aurora", size: "P", color: "Rubi" },
        ])
      ).toBe("2x Conjunto Aurora (P / Rubi)");
      expect(
        buildOrderPreviewText([
          { quantity: 1, productName: "Body Noir", size: "M", color: "Preto" },
          { quantity: 2, productName: "Calcinha Soft", size: "G", color: "Rosa" },
        ])
      ).toBe("1x Body Noir (M / Preto) + 1 item");
      expect(
        buildOrderPreviewText([
          { quantity: 1, productName: "Body Noir", size: "M", color: "Preto" },
          { quantity: 2, productName: "Calcinha Soft", size: "G", color: "Rosa" },
          { quantity: 1, productName: "Sutiã Pérola", size: "P", color: "Branco" },
        ])
      ).toBe("1x Body Noir (M / Preto) + 2 itens");
    });
  });

  describe("DashboardService.getSummary", () => {
    it("retorna KPIs, pedidos pendentes e variações críticas com threshold <= 2", async () => {
      const now = new Date("2026-12-10T15:00:00.000Z");
      const getDashboardData = vi.fn().mockResolvedValue({
        pendingOrdersCount: 2,
        pendingOrdersTotal: 199.800000001,
        confirmedTodayCount: 1,
        confirmedTodayTotal: 89.9,
        confirmedMonthCount: 4,
        confirmedMonthTotal: 459.6,
        confirmedOrdersCount: 12,
        cancelledOrdersCount: 3,
        outOfStockVariantsCount: 1,
        lowStockVariantsCount: 2,
        activeProductsCount: 8,
        totalProductsCount: 10,
        recentPendingOrders: [
          {
            id: "ord-1",
            orderNumber: 105,
            customerName: "Ana",
            customerPhone: "81999998888",
            totalAmount: 119.9,
            createdAt: new Date("2026-12-10T14:00:00.000Z"),
            items: [
              {
                quantity: 2,
                variant: { size: "M", color: "Preto", product: { id: "p-1", name: "Body Noir" } },
              },
              {
                quantity: 1,
                variant: { size: "P", color: "Rubi", product: { id: "p-2", name: "Sutiã Aurora" } },
              },
            ],
          },
        ],
        criticalStockVariants: [
          {
            id: "var-0",
            productId: "p-1",
            size: "G",
            color: "Preto",
            stock: 0,
            product: { id: "p-1", name: "Body Noir", category: { name: "Linha Noite" } },
          },
          {
            id: "var-2",
            productId: "p-2",
            size: "P",
            color: "Rubi",
            stock: 2,
            product: { id: "p-2", name: "Sutiã Aurora", category: null },
          },
        ],
      });

      const service = new DashboardService({ getDashboardData });
      const summary = await service.getSummary(now);

      expect(DASHBOARD_LOW_STOCK_THRESHOLD).toBe(2);
      expect(getDashboardData).toHaveBeenCalledWith({
        todayStart: new Date("2026-12-10T03:00:00.000Z"),
        todayEnd: new Date("2026-12-11T03:00:00.000Z"),
        monthStart: new Date("2026-12-01T03:00:00.000Z"),
        monthEnd: new Date("2027-01-01T03:00:00.000Z"),
        lowStockThreshold: 2,
        recentPendingLimit: DASHBOARD_RECENT_PENDING_LIMIT,
        criticalStockLimit: DASHBOARD_CRITICAL_STOCK_LIMIT,
      });

      expect(summary).toEqual({
        generatedAt: now.toISOString(),
        timezone: "America/Sao_Paulo",
        lowStockThreshold: 2,
        kpis: {
          pendingOrdersCount: 2,
          pendingOrdersTotal: 199.8,
          confirmedTodayCount: 1,
          confirmedTodayTotal: 89.9,
          confirmedMonthCount: 4,
          confirmedMonthTotal: 459.6,
          confirmedOrdersCount: 12,
          cancelledOrdersCount: 3,
          outOfStockVariantsCount: 1,
          lowStockVariantsCount: 2,
          criticalStockAlertsCount: 3,
          activeProductsCount: 8,
          totalProductsCount: 10,
        },
        recentPendingOrders: [
          {
            id: "ord-1",
            orderNumber: 105,
            customerName: "Ana",
            customerPhone: "81999998888",
            totalAmount: 119.9,
            itemsCount: 3,
            previewText: "2x Body Noir (M / Preto) + 1 item",
            createdAt: "2026-12-10T14:00:00.000Z",
          },
        ],
        criticalStockVariants: [
          {
            variantId: "var-0",
            productId: "p-1",
            productName: "Body Noir",
            categoryName: "Linha Noite",
            size: "G",
            color: "Preto",
            stock: 0,
            availabilityStatus: "OUT_OF_STOCK",
            availabilityLabel: "esgotado",
            available: false,
          },
          {
            variantId: "var-2",
            productId: "p-2",
            productName: "Sutiã Aurora",
            categoryName: null,
            size: "P",
            color: "Rubi",
            stock: 2,
            availabilityStatus: "LOW_STOCK",
            availabilityLabel: "últimas unidades",
            available: true,
          },
        ],
      });
    });

    it("retorna KPIs zerados e listas vazias quando não há pedidos nem alertas", async () => {
      const now = new Date("2026-12-10T15:00:00.000Z");
      const service = new DashboardService({
        getDashboardData: vi.fn().mockResolvedValue({
          pendingOrdersCount: 0,
          pendingOrdersTotal: 0,
          confirmedTodayCount: 0,
          confirmedTodayTotal: 0,
          confirmedMonthCount: 0,
          confirmedMonthTotal: 0,
          confirmedOrdersCount: 0,
          cancelledOrdersCount: 0,
          outOfStockVariantsCount: 0,
          lowStockVariantsCount: 0,
          activeProductsCount: 0,
          totalProductsCount: 0,
          recentPendingOrders: [],
          criticalStockVariants: [],
        }),
      });

      const summary = await service.getSummary(now);
      expect(summary.kpis).toEqual({
        pendingOrdersCount: 0,
        pendingOrdersTotal: 0,
        confirmedTodayCount: 0,
        confirmedTodayTotal: 0,
        confirmedMonthCount: 0,
        confirmedMonthTotal: 0,
        confirmedOrdersCount: 0,
        cancelledOrdersCount: 0,
        outOfStockVariantsCount: 0,
        lowStockVariantsCount: 0,
        criticalStockAlertsCount: 0,
        activeProductsCount: 0,
        totalProductsCount: 0,
      });
      expect(summary.recentPendingOrders).toEqual([]);
      expect(summary.criticalStockVariants).toEqual([]);
    });
  });

  describe("DashboardController.getSummary", () => {
    it("responde 200 com o resumo do service e 500 em erro inesperado", async () => {
      const payload = { kpis: { pendingOrdersCount: 1 } };
      const okController = new DashboardController({
        getSummary: vi.fn().mockResolvedValue(payload),
      } as never);
      const okRes = createMockResponse();
      await okController.getSummary({} as Request, okRes);
      expect(okRes.status).toHaveBeenCalledWith(200);
      expect(okRes.json).toHaveBeenCalledWith(payload);

      const errController = new DashboardController({
        getSummary: vi.fn().mockRejectedValue(new Error("erro db")),
      } as never);
      const errRes = createMockResponse();
      await errController.getSummary({} as Request, errRes);
      expect(errRes.status).toHaveBeenCalledWith(500);
    });
  });
});
