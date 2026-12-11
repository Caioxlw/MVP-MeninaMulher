import request from "supertest";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signJwt } from "../lib/security";
import { app, prisma } from "../server";
import { resolveSaoPauloDateRanges } from "../services/dashboard.service";
import { truncateAllTables } from "./helpers/test-db";

describe("Integração HTTP — GET /api/admin/dashboard (Task #291)", () => {
  let adminToken: string;

  beforeAll(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-menina-mulher";
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);

    const admin = await prisma.user.create({
      data: {
        name: "Joana Administradora",
        email: "joana.dashboard@meninamulher.com",
        passwordHash: "hash-admin-dashboard",
        role: "ADMIN",
      },
    });

    adminToken = signJwt({ sub: admin.id, role: admin.role });
  });

  it("retorna 401 quando chamado sem token JWT, com token inválido ou com admin inativo", async () => {
    const noToken = await request(app).get("/api/admin/dashboard");
    expect(noToken.status).toBe(401);

    const invalidToken = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", "Bearer token-invalido");
    expect(invalidToken.status).toBe(401);

    const inactiveAdmin = await prisma.user.create({
      data: {
        name: "Admin Inativa",
        email: "inativa.dashboard@meninamulher.com",
        passwordHash: "hash-inativa",
        role: "ADMIN",
        active: false,
      },
    });
    const inactiveToken = signJwt({ sub: inactiveAdmin.id, role: inactiveAdmin.role });
    const inactiveRes = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${inactiveToken}`);
    expect(inactiveRes.status).toBe(401);
  });

  it("retorna 200 com valores zerados e listas vazias quando o banco está vazio", async () => {
    const res = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.timezone).toBe("America/Sao_Paulo");
    expect(res.body.lowStockThreshold).toBe(2);
    expect(res.body.kpis).toEqual({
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
    expect(res.body.recentPendingOrders).toEqual([]);
    expect(res.body.criticalStockVariants).toEqual([]);
  });

  it("agrega pedidos, vendas (hoje/mês SP), produtos ativos e variações críticas (<= 2) reais", async () => {
    const category = await prisma.category.create({
      data: { name: "Conjuntos", slug: "conjuntos" },
    });

    const activeProduct = await prisma.product.create({
      data: { name: "Conjunto Aurora", price: "100.00", active: true, categoryId: category.id },
    });
    const inactiveProduct = await prisma.product.create({
      data: { name: "Peça Inativa", price: "50.00", active: false, categoryId: category.id },
    });

    const [v0, v1, v2, v3] = await Promise.all([
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "P", color: "Preto", stock: 0 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "M", color: "Preto", stock: 1 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "G", color: "Preto", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "GG", color: "Preto", stock: 3 },
      }),
      // 6 variações extras críticas para validar o limite máximo de 8 na resposta
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "P", color: "Rubi", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "M", color: "Rubi", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "G", color: "Rubi", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "P", color: "Branco", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "M", color: "Branco", stock: 2 },
      }),
      prisma.productVariant.create({
        data: { productId: activeProduct.id, size: "G", color: "Branco", stock: 2 },
      }),
      // Variação crítica em produto inativo NÃO deve contar nos alertas
      prisma.productVariant.create({
        data: { productId: inactiveProduct.id, size: "U", color: "Branco", stock: 0 },
      }),
    ]);

    const now = new Date();
    const { todayStart, monthStart } = resolveSaoPauloDateRanges(now);
    const prevMonthDate = new Date(monthStart.getTime() - 2 * 60 * 60 * 1000);
    // Garante data dentro do mês atual e anterior ao início de hoje (se hoje > dia 1)
    const earlierThisMonth =
      now.getTime() - monthStart.getTime() > 26 * 60 * 60 * 1000
        ? new Date(todayStart.getTime() - 2 * 60 * 60 * 1000)
        : new Date(todayStart.getTime() + 1000);
    const sameMonthExpectedCount =
      earlierThisMonth >= todayStart && earlierThisMonth < new Date(todayStart.getTime() + 86400000)
        ? 2
        : 1;

    await prisma.order.create({
      data: {
        status: "CONFIRMED",
        totalAmount: "100.00",
        createdAt: new Date(todayStart.getTime() + 60_000),
        items: { create: [{ variantId: v3.id, quantity: 1, unitPrice: "100.00" }] },
      },
    });
    await prisma.order.create({
      data: {
        status: "CONFIRMED",
        totalAmount: "200.00",
        createdAt: earlierThisMonth,
        items: { create: [{ variantId: v3.id, quantity: 2, unitPrice: "100.00" }] },
      },
    });
    await prisma.order.create({
      data: {
        status: "CONFIRMED",
        totalAmount: "500.00",
        createdAt: prevMonthDate,
        items: { create: [{ variantId: v3.id, quantity: 5, unitPrice: "100.00" }] },
      },
    });
    // Pedido cancelado hoje não deve entrar em pendentes nem em vendas confirmadas
    await prisma.order.create({
      data: {
        status: "CANCELLED",
        totalAmount: "999.00",
        createdAt: new Date(todayStart.getTime() + 120_000),
        items: { create: [{ variantId: v3.id, quantity: 1, unitPrice: "999.00" }] },
      },
    });

    // 6 pedidos pendentes para testar limite de 5 na lista recente
    for (let i = 1; i <= 6; i++) {
      await prisma.order.create({
        data: {
          status: "PENDING",
          customerName: `Cliente ${i}`,
          totalAmount: "50.00",
          createdAt: new Date(now.getTime() + i * 1000),
          items: { create: [{ variantId: v2.id, quantity: 1, unitPrice: "50.00" }] },
        },
      });
    }

    const res = await request(app)
      .get("/api/admin/dashboard")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.kpis).toMatchObject({
      pendingOrdersCount: 6,
      pendingOrdersTotal: 300,
      confirmedTodayCount: sameMonthExpectedCount,
      confirmedMonthCount: 2,
      confirmedMonthTotal: 300,
      // Contagem total por status (abas da tela de pedidos), sem filtro de data
      confirmedOrdersCount: 3,
      cancelledOrdersCount: 1,
      outOfStockVariantsCount: 1,
      lowStockVariantsCount: 8,
      criticalStockAlertsCount: 9,
      activeProductsCount: 1,
      totalProductsCount: 2,
    });

    expect(res.body.recentPendingOrders).toHaveLength(5);
    expect(res.body.recentPendingOrders[0].customerName).toBe("Cliente 6");
    expect(res.body.recentPendingOrders[0].previewText).toBe("1x Conjunto Aurora (G / Preto)");

    expect(res.body.criticalStockVariants).toHaveLength(8);
    expect(
      res.body.criticalStockVariants.slice(0, 2).map((v: { variantId: string }) => v.variantId)
    ).toEqual([v0.id, v1.id]);
    expect(
      res.body.criticalStockVariants.some((v: { variantId: string }) => v.variantId === v2.id)
    ).toBe(true);
    expect(res.body.criticalStockVariants[0]).toMatchObject({
      stock: 0,
      availabilityStatus: "OUT_OF_STOCK",
      available: false,
    });
  });
});
