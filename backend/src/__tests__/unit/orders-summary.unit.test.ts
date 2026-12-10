import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { OrderController } from "../../controllers/order.controller";
import { OrderRepository, type OrderDbClient } from "../../repositories/order.repository";
import {
  OrderService,
  SUMMARY_LOW_STOCK_MAX,
  resolveStoreMonthRange,
  type OrderRepositoryPort,
} from "../../services/order.service";

function createMockResponse(): Response {
  const res = {} as Response;
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

describe("Unidade — Resumo do painel (Task #352)", () => {
  describe("resolveStoreMonthRange", () => {
    it("usa o mês no fuso da loja (UTC-3): 1º/12 às 00h30 de Recife já é dezembro", () => {
      const { start, end } = resolveStoreMonthRange(new Date("2026-12-01T03:30:00.000Z"));
      expect(start.toISOString()).toBe("2026-12-01T03:00:00.000Z");
      expect(end.toISOString()).toBe("2027-01-01T03:00:00.000Z");
    });

    it("30/11 às 23h de Recife (02h UTC do dia 1º) ainda é novembro", () => {
      const { start, end } = resolveStoreMonthRange(new Date("2026-12-01T02:00:00.000Z"));
      expect(start.toISOString()).toBe("2026-11-01T03:00:00.000Z");
      expect(end.toISOString()).toBe("2026-12-01T03:00:00.000Z");
    });
  });

  describe("OrderRepository.getSummary", () => {
    it("conta pedidos por status, soma os confirmados do mês e conta variações de 1 a N unidades", async () => {
      const count = vi.fn(async ({ where }: { where?: { status?: string } }) => {
        return { PENDING: 4, CONFIRMED: 7, CANCELLED: 2 }[where?.status ?? "PENDING"] ?? 0;
      });
      const aggregate = vi.fn().mockResolvedValue({
        _sum: { totalAmount: { toString: () => "269.70" } },
        _count: { _all: 3 },
      });
      const variantCount = vi.fn().mockResolvedValue(5);
      const db = {
        order: { count, aggregate },
        productVariant: { count: variantCount },
      } as unknown as OrderDbClient;

      const monthStart = new Date("2026-12-01T03:00:00.000Z");
      const monthEnd = new Date("2027-01-01T03:00:00.000Z");
      const result = await new OrderRepository(db).getSummary({
        monthStart,
        monthEnd,
        lowStockMax: 2,
      });

      expect(result).toEqual({
        countsByStatus: { PENDING: 4, CONFIRMED: 7, CANCELLED: 2 },
        monthConfirmedCount: 3,
        monthConfirmedTotal: 269.7,
        lowStockVariants: 5,
      });
      expect(aggregate).toHaveBeenCalledWith({
        where: { status: "CONFIRMED", createdAt: { gte: monthStart, lt: monthEnd } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      });
      expect(variantCount).toHaveBeenCalledWith({ where: { stock: { gte: 1, lte: 2 } } });
    });

    it("sem pedidos confirmados no mês, o vendido é zero", async () => {
      const db = {
        order: {
          count: vi.fn().mockResolvedValue(0),
          aggregate: vi
            .fn()
            .mockResolvedValue({ _sum: { totalAmount: null }, _count: { _all: 0 } }),
        },
        productVariant: { count: vi.fn().mockResolvedValue(0) },
      } as unknown as OrderDbClient;

      const result = await new OrderRepository(db).getSummary({
        monthStart: new Date(),
        monthEnd: new Date(),
        lowStockMax: 2,
      });
      expect(result.monthConfirmedTotal).toBe(0);
      expect(result.monthConfirmedCount).toBe(0);
    });
  });

  describe("OrderService.getSummary", () => {
    it("monta o resumo com o total de pedidos, o mês da loja e o limite de estoque baixo", async () => {
      const getSummary = vi.fn().mockResolvedValue({
        countsByStatus: { PENDING: 2, CONFIRMED: 5, CANCELLED: 1 },
        monthConfirmedCount: 3,
        monthConfirmedTotal: 269.700000001,
        lowStockVariants: 4,
      });
      const service = new OrderService({ getSummary } as unknown as OrderRepositoryPort);

      const summary = await service.getSummary(new Date("2026-12-10T15:00:00.000Z"));

      expect(getSummary).toHaveBeenCalledWith({
        monthStart: new Date("2026-12-01T03:00:00.000Z"),
        monthEnd: new Date("2027-01-01T03:00:00.000Z"),
        lowStockMax: SUMMARY_LOW_STOCK_MAX,
      });
      expect(summary).toEqual({
        orders: { PENDING: 2, CONFIRMED: 5, CANCELLED: 1, ALL: 8 },
        month: {
          start: "2026-12-01T03:00:00.000Z",
          end: "2027-01-01T03:00:00.000Z",
          confirmedCount: 3,
          confirmedTotal: 269.7,
        },
        lowStock: { variants: 4, maxUnits: 2 },
      });
    });
  });

  describe("OrderController.summary", () => {
    it("responde 200 com o resumo do service", async () => {
      const summary = { orders: { PENDING: 1 } };
      const controller = new OrderController({
        getSummary: vi.fn().mockResolvedValue(summary),
      } as never);
      const res = createMockResponse();

      await controller.summary({} as Request, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(summary);
    });

    it("responde 500 quando o service falha", async () => {
      const controller = new OrderController({
        getSummary: vi.fn().mockRejectedValue(new Error("falha no banco")),
      } as never);
      const res = createMockResponse();

      await controller.summary({} as Request, res);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
