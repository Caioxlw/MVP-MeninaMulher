import { OrderStatus } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { signJwt } from "../lib/security";
import { app, prisma } from "../server";
import { truncateAllTables } from "./helpers/test-db";

describe("Integração HTTP — Pedidos Administrativos (PBI #31 / Task #198 [red])", () => {
  let adminToken: string;
  let variantAuroraPId: string;
  let variantPerolaMId: string;
  let pendingOrderId: string;
  let confirmedOrderId: string;
  let cancelledOrderId: string;

  beforeAll(() => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-menina-mulher";
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);

    const admin = await prisma.user.create({
      data: {
        name: "Joana Administradora",
        email: "joana.orders@meninamulher.com",
        passwordHash: "hash-admin-orders",
        role: "ADMIN",
      },
    });

    adminToken = signJwt({
      sub: admin.id,
      role: admin.role,
    });

    const category = await prisma.category.create({
      data: {
        name: "Conjuntos",
        slug: "conjuntos",
      },
    });

    const productAurora = await prisma.product.create({
      data: {
        name: "Conjunto Renda Aurora",
        description: "Conjunto autoral em renda",
        price: "89.90",
        categoryId: category.id,
      },
    });

    const productPerola = await prisma.product.create({
      data: {
        name: "Sutiã Renda Pérola",
        description: "Sutiã estruturado",
        price: "59.90",
        categoryId: category.id,
      },
    });

    const variantAuroraP = await prisma.productVariant.create({
      data: {
        productId: productAurora.id,
        size: "P",
        color: "Rubi",
        stock: 8,
      },
    });
    variantAuroraPId = variantAuroraP.id;

    const variantPerolaM = await prisma.productVariant.create({
      data: {
        productId: productPerola.id,
        size: "M",
        color: "Branco",
        stock: 5,
      },
    });
    variantPerolaMId = variantPerolaM.id;

    const cancelledOrder = await prisma.order.create({
      data: {
        status: OrderStatus.CANCELLED,
        totalAmount: "59.90",
        createdAt: new Date("2026-11-14T01:00:00.000Z"),
        items: {
          create: [
            {
              variantId: variantPerolaMId,
              quantity: 1,
              unitPrice: "59.90",
            },
          ],
        },
      },
    });
    cancelledOrderId = cancelledOrder.id;

    const confirmedOrder = await prisma.order.create({
      data: {
        status: OrderStatus.CONFIRMED,
        totalAmount: "89.90",
        createdAt: new Date("2026-11-14T02:00:00.000Z"),
        items: {
          create: [
            {
              variantId: variantAuroraPId,
              quantity: 1,
              unitPrice: "89.90",
            },
          ],
        },
      },
    });
    confirmedOrderId = confirmedOrder.id;

    const pendingOrder = await prisma.order.create({
      data: {
        status: OrderStatus.PENDING,
        totalAmount: "149.80",
        createdAt: new Date("2026-11-14T03:00:00.000Z"),
        items: {
          create: [
            {
              variantId: variantAuroraPId,
              quantity: 1,
              unitPrice: "89.90",
            },
            {
              variantId: variantPerolaMId,
              quantity: 1,
              unitPrice: "59.90",
            },
          ],
        },
      },
    });
    pendingOrderId = pendingOrder.id;
  });

  afterAll(async () => {
    await truncateAllTables(prisma);
    await prisma.$disconnect();
  });

  it("Cenário 1: deve exigir autenticação ADMIN (401 Unauthorized sem token ou token inválido) em todas as rotas de /api/admin/orders", async () => {
    const getListNoToken = await request(app).get("/api/admin/orders");
    expect(getListNoToken.status).toBe(401);

    const getByIdInvalidToken = await request(app)
      .get(`/api/admin/orders/${pendingOrderId}`)
      .set("Authorization", "Bearer token-invalido");
    expect(getByIdInvalidToken.status).toBe(401);

    const confirmNoToken = await request(app).patch(`/api/admin/orders/${pendingOrderId}/confirm`);
    expect(confirmNoToken.status).toBe(401);

    const cancelNoToken = await request(app).patch(`/api/admin/orders/${pendingOrderId}/cancel`);
    expect(cancelNoToken.status).toBe(401);
  });

  it("Cenário 2: GET /api/admin/orders deve listar pedidos ordenados por createdAt desc com itens achatados, suportar filtro status e paginação, e não expor dados pessoais (RNF06)", async () => {
    const listRes = await request(app)
      .get("/api/admin/orders?page=1&limit=10")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.body.meta).toEqual({
      page: 1,
      limit: 10,
      total: 3,
      totalPages: 1,
    });
    expect(Array.isArray(listRes.body.data)).toBe(true);
    expect(listRes.body.data).toHaveLength(3);

    // Ordenação decrescente por createdAt: pending -> confirmed -> cancelled
    expect(listRes.body.data.map((o: { id: string }) => o.id)).toEqual([
      pendingOrderId,
      confirmedOrderId,
      cancelledOrderId,
    ]);

    const firstOrder = listRes.body.data[0];
    expect(firstOrder).toMatchObject({
      id: pendingOrderId,
      status: "PENDING",
    });
    expect(typeof firstOrder.orderNumber).toBe("number");
    expect(firstOrder.customerName).toBeNull();
    // RNF06 (Task #321): telefone opcional, null quando não informado; nada além de nome e telefone
    expect(firstOrder.customerPhone).toBeNull();
    expect(firstOrder).not.toHaveProperty("customerEmail");

    expect(firstOrder.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          variantId: variantAuroraPId,
          quantity: 1,
          size: "P",
          color: "Rubi",
          productName: "Conjunto Renda Aurora",
        }),
        expect.objectContaining({
          variantId: variantPerolaMId,
          quantity: 1,
          size: "M",
          color: "Branco",
          productName: "Sutiã Renda Pérola",
        }),
      ])
    );

    // Filtro por status=PENDING
    const filteredRes = await request(app)
      .get("/api/admin/orders?status=PENDING")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(filteredRes.status).toBe(200);
    expect(filteredRes.body.data).toHaveLength(1);
    expect(filteredRes.body.data[0].id).toBe(pendingOrderId);
    expect(filteredRes.body.meta.total).toBe(1);

    // Paginação page=1&limit=2
    const pagedRes = await request(app)
      .get("/api/admin/orders?page=1&limit=2")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.data).toHaveLength(2);
    expect(pagedRes.body.meta).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
    });

    // Status inválido ou paginação inválida -> 400 Bad Request
    const invalidStatusRes = await request(app)
      .get("/api/admin/orders?status=INVALIDO")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidStatusRes.status).toBe(400);

    const invalidPageRes = await request(app)
      .get("/api/admin/orders?page=0&limit=10")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(invalidPageRes.status).toBe(400);
  });

  it("Cenário 3: GET /api/admin/orders/:id deve retornar 200 OK com os detalhes do pedido e seus itens ou 404 Not Found se não existir", async () => {
    const detailRes = await request(app)
      .get(`/api/admin/orders/${pendingOrderId}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(detailRes.status).toBe(200);
    expect(detailRes.body).toMatchObject({
      id: pendingOrderId,
      status: "PENDING",
      // Padrões da migration do PBI #362 para pedidos que já existiam
      origin: "WHATSAPP",
      notes: null,
      discountType: null,
      discountValue: null,
      discountAmount: "0",
    });
    expect(detailRes.body.items).toHaveLength(2);
    expect(detailRes.body.items[0]).toEqual(
      expect.objectContaining({
        variantId: expect.any(String),
        quantity: 1,
        unitPrice: expect.anything(),
        size: expect.any(String),
        color: expect.any(String),
        productName: expect.any(String),
      })
    );

    const notFoundRes = await request(app)
      .get("/api/admin/orders/00000000-0000-4000-9000-999999999999")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(notFoundRes.status).toBe(404);
  });

  it("Cenário 4: PATCH /api/admin/orders/:id/confirm deve atualizar PENDING -> CONFIRMED (200 OK) e retornar 404 para inexistente ou 409 para pedido já finalizado", async () => {
    const confirmRes = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body).toMatchObject({
      id: pendingOrderId,
      status: "CONFIRMED",
    });

    const persisted = await prisma.order.findUnique({ where: { id: pendingOrderId } });
    expect(persisted?.status).toBe(OrderStatus.CONFIRMED);

    // Tentar confirmar novamente deve retornar 409 Conflict
    const confirmAgainRes = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmAgainRes.status).toBe(409);

    // Tentar confirmar um pedido CANCELLED deve retornar 409 Conflict
    const confirmCancelledRes = await request(app)
      .patch(`/api/admin/orders/${cancelledOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmCancelledRes.status).toBe(409);

    // Pedido inexistente -> 404 Not Found
    const confirmMissingRes = await request(app)
      .patch("/api/admin/orders/00000000-0000-4000-9000-999999999999/confirm")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmMissingRes.status).toBe(404);
  });

  it("Cenário 5: PATCH /api/admin/orders/:id/cancel deve atualizar PENDING -> CANCELLED (200 OK) e retornar 404 para inexistente ou 409 para pedido já finalizado", async () => {
    const cancelRes = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body).toMatchObject({
      id: pendingOrderId,
      status: "CANCELLED",
    });

    const persisted = await prisma.order.findUnique({ where: { id: pendingOrderId } });
    expect(persisted?.status).toBe(OrderStatus.CANCELLED);

    // Tentar cancelar novamente deve retornar 409 Conflict
    const cancelAgainRes = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(cancelAgainRes.status).toBe(409);

    // Pedido inexistente -> 404 Not Found
    const cancelMissingRes = await request(app)
      .patch("/api/admin/orders/00000000-0000-4000-9000-999999999999/cancel")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(cancelMissingRes.status).toBe(404);
  });

  it("Cenário 6: POST /api/orders deve criar pedidos sequencialmente sem token admin (201 Created), calcular preços no servidor, tratar customerName e exibir imediatamente no painel admin", async () => {
    const firstRes = await request(app)
      .post("/api/orders")
      .send({
        customerName: "  Maria Clara  ",
        items: [
          { variantId: variantAuroraPId, quantity: 2 },
          { variantId: variantPerolaMId, quantity: 1 },
        ],
      });

    expect(firstRes.status).toBe(201);
    expect(firstRes.body).toMatchObject({
      status: "PENDING",
      customerName: "Maria Clara",
    });
    expect(typeof firstRes.body.id).toBe("string");
    expect(typeof firstRes.body.orderNumber).toBe("number");
    expect(Number(firstRes.body.totalAmount)).toBeCloseTo(239.7, 2);
    expect(firstRes.body.items).toHaveLength(2);
    expect(firstRes.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          variantId: variantAuroraPId,
          quantity: 2,
          productName: "Conjunto Renda Aurora",
        }),
        expect.objectContaining({
          variantId: variantPerolaMId,
          quantity: 1,
          productName: "Sutiã Renda Pérola",
        }),
      ])
    );

    const auroraItem = firstRes.body.items.find(
      (item: { variantId: string }) => item.variantId === variantAuroraPId
    );
    expect(Number(auroraItem.unitPrice)).toBeCloseTo(89.9, 2);

    const secondRes = await request(app)
      .post("/api/orders")
      .send({
        customerName: "   ",
        items: [{ variantId: variantPerolaMId, quantity: 2 }],
      });

    expect(secondRes.status).toBe(201);
    expect(secondRes.body).toMatchObject({
      status: "PENDING",
      customerName: null,
    });
    expect(secondRes.body.orderNumber).toBe(firstRes.body.orderNumber + 1);
    expect(Number(secondRes.body.totalAmount)).toBeCloseTo(119.8, 2);

    // Visibilidade imediata na listagem administrativa filtrada por status=PENDING
    const adminListRes = await request(app)
      .get("/api/admin/orders?status=PENDING")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(adminListRes.status).toBe(200);
    expect(adminListRes.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: firstRes.body.id,
          orderNumber: firstRes.body.orderNumber,
          status: "PENDING",
          customerName: "Maria Clara",
        }),
        expect.objectContaining({
          id: secondRes.body.id,
          orderNumber: secondRes.body.orderNumber,
          status: "PENDING",
          customerName: null,
        }),
      ])
    );

    // Visibilidade imediata no detalhe administrativo GET /api/admin/orders/:id
    const adminDetailRes = await request(app)
      .get(`/api/admin/orders/${firstRes.body.id}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(adminDetailRes.status).toBe(200);
    expect(adminDetailRes.body).toMatchObject({
      id: firstRes.body.id,
      orderNumber: firstRes.body.orderNumber,
      status: "PENDING",
      customerName: "Maria Clara",
    });
    expect(adminDetailRes.body.items).toHaveLength(2);
  });

  it("Cenário 7: POST /api/orders deve rejeitar payloads inválidos (400), variação inexistente (404), produto inativo (422) e estoque insuficiente (422) sem criar pedido nem alterar estoque", async () => {
    const category = await prisma.category.findFirstOrThrow();
    const inactiveProduct = await prisma.product.create({
      data: {
        name: "Body Renda Descontinuado",
        description: "Produto inativo",
        price: "99.90",
        active: false,
        categoryId: category.id,
      },
    });
    const inactiveVariant = await prisma.productVariant.create({
      data: {
        productId: inactiveProduct.id,
        size: "G",
        color: "Preto",
        stock: 10,
      },
    });

    const initialOrderCount = await prisma.order.count();

    // 400: items vazio
    const emptyItemsRes = await request(app).post("/api/orders").send({ items: [] });
    expect(emptyItemsRes.status).toBe(400);

    // 400: quantity <= 0
    const zeroQtyRes = await request(app)
      .post("/api/orders")
      .send({ items: [{ variantId: variantAuroraPId, quantity: 0 }] });
    expect(zeroQtyRes.status).toBe(400);

    const negativeQtyRes = await request(app)
      .post("/api/orders")
      .send({ items: [{ variantId: variantAuroraPId, quantity: -2 }] });
    expect(negativeQtyRes.status).toBe(400);

    // 404: variação inexistente
    const notFoundVariantRes = await request(app)
      .post("/api/orders")
      .send({
        items: [{ variantId: "00000000-0000-4000-9000-999999999999", quantity: 1 }],
      });
    expect(notFoundVariantRes.status).toBe(404);

    // 422: produto inativo (active: false)
    const inactiveProductRes = await request(app)
      .post("/api/orders")
      .send({
        items: [{ variantId: inactiveVariant.id, quantity: 1 }],
      });
    expect(inactiveProductRes.status).toBe(422);

    // 422: estoque insuficiente (variantPerolaM tem stock = 5)
    const insufficientStockRes = await request(app)
      .post("/api/orders")
      .send({
        items: [{ variantId: variantPerolaMId, quantity: 6 }],
      });
    expect(insufficientStockRes.status).toBe(422);

    // Nenhum pedido deve ter sido criado e nenhum estoque alterado
    expect(await prisma.order.count()).toBe(initialOrderCount);

    const auroraAfter = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantAuroraPId },
    });
    const perolaAfter = await prisma.productVariant.findUniqueOrThrow({
      where: { id: variantPerolaMId },
    });
    const inactiveAfter = await prisma.productVariant.findUniqueOrThrow({
      where: { id: inactiveVariant.id },
    });

    expect(auroraAfter.stock).toBe(8);
    expect(perolaAfter.stock).toBe(5);
    expect(inactiveAfter.stock).toBe(10);
  });

  it("Cenário 6 (PBI #33 / Task #296 [red]): PATCH /api/admin/orders/:id/confirm deve debitar o estoque de cada variação atomicamente", async () => {
    const res = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("CONFIRMED");

    const [auroraAfter, perolaAfter] = await Promise.all([
      prisma.productVariant.findUnique({ where: { id: variantAuroraPId } }),
      prisma.productVariant.findUnique({ where: { id: variantPerolaMId } }),
    ]);

    expect(auroraAfter?.stock).toBe(7); // 8 - 1
    expect(perolaAfter?.stock).toBe(4); // 5 - 1
  });

  it("Cenário 7 (PBI #33 / Task #296 [red]): deve fazer rollback total (409 Conflict) quando algum item não tiver estoque suficiente, sem debitar os demais itens", async () => {
    await prisma.productVariant.update({
      where: { id: variantPerolaMId },
      data: { stock: 0 },
    });

    const res = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(409);
    expect(String(res.body.error ?? "").toLowerCase()).toContain("estoque");

    const [orderAfter, auroraAfter, perolaAfter] = await Promise.all([
      prisma.order.findUnique({ where: { id: pendingOrderId } }),
      prisma.productVariant.findUnique({ where: { id: variantAuroraPId } }),
      prisma.productVariant.findUnique({ where: { id: variantPerolaMId } }),
    ]);

    expect(orderAfter?.status).toBe(OrderStatus.PENDING);
    expect(auroraAfter?.stock).toBe(8);
    expect(perolaAfter?.stock).toBe(0);
  });

  it("Cenário 8 (PBI #33 / Task #296 [red]): confirmações simultâneas no mesmo pedido ou disputando a última unidade devem permitir apenas 1 sucesso (200) e retornar 409 na concorrente sem estoque negativo", async () => {
    // Parte A: 2 confirmações simultâneas para o mesmo pedido
    const [resA1, resA2] = await Promise.all([
      request(app)
        .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
        .set("Authorization", `Bearer ${adminToken}`),
      request(app)
        .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
        .set("Authorization", `Bearer ${adminToken}`),
    ]);

    const statusesA = [resA1.status, resA2.status].sort((a, b) => a - b);
    expect(statusesA).toEqual([200, 409]);

    const auroraAfterA = await prisma.productVariant.findUnique({
      where: { id: variantAuroraPId },
    });
    expect(auroraAfterA?.stock).toBe(7); // debitado apenas 1x

    // Parte B: 2 pedidos distintos disputando 1 única unidade restante em estoque
    await prisma.productVariant.update({
      where: { id: variantAuroraPId },
      data: { stock: 1 },
    });

    const [competingOrder1, competingOrder2] = await Promise.all([
      prisma.order.create({
        data: {
          status: OrderStatus.PENDING,
          totalAmount: "89.90",
          items: { create: [{ variantId: variantAuroraPId, quantity: 1, unitPrice: "89.90" }] },
        },
      }),
      prisma.order.create({
        data: {
          status: OrderStatus.PENDING,
          totalAmount: "89.90",
          items: { create: [{ variantId: variantAuroraPId, quantity: 1, unitPrice: "89.90" }] },
        },
      }),
    ]);

    const [resB1, resB2] = await Promise.all([
      request(app)
        .patch(`/api/admin/orders/${competingOrder1.id}/confirm`)
        .set("Authorization", `Bearer ${adminToken}`),
      request(app)
        .patch(`/api/admin/orders/${competingOrder2.id}/confirm`)
        .set("Authorization", `Bearer ${adminToken}`),
    ]);

    const statusesB = [resB1.status, resB2.status].sort((a, b) => a - b);
    expect(statusesB).toEqual([200, 409]);

    const auroraFinal = await prisma.productVariant.findUnique({ where: { id: variantAuroraPId } });
    expect(auroraFinal?.stock).toBe(0);
  });

  it("Cenário 9 (PBI #98 / Task #306): o 409 deve trazer code INSUFFICIENT_STOCK ou STATUS_CHANGED e o status em português", async () => {
    // Pedido já cancelado -> STATUS_CHANGED com status traduzido
    const confirmCancelledRes = await request(app)
      .patch(`/api/admin/orders/${cancelledOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmCancelledRes.status).toBe(409);
    expect(confirmCancelledRes.body).toEqual({
      error: "Não é possível alterar um pedido que já está com status Cancelado.",
      code: "STATUS_CHANGED",
    });

    // Pedido já confirmado -> STATUS_CHANGED com status traduzido
    const confirmAgainRes = await request(app)
      .patch(`/api/admin/orders/${confirmedOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmAgainRes.status).toBe(409);
    expect(confirmAgainRes.body).toEqual({
      error: "Não é possível alterar um pedido que já está com status Confirmado.",
      code: "STATUS_CHANGED",
    });

    // Estoque insuficiente -> INSUFFICIENT_STOCK, pedido continua pendente
    await prisma.productVariant.update({
      where: { id: variantPerolaMId },
      data: { stock: 0 },
    });
    const insufficientRes = await request(app)
      .patch(`/api/admin/orders/${pendingOrderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(insufficientRes.status).toBe(409);
    expect(insufficientRes.body.code).toBe("INSUFFICIENT_STOCK");
    expect(String(insufficientRes.body.error).toLowerCase()).toContain("estoque insuficiente");

    // 404 continua sem code
    const missingRes = await request(app)
      .patch("/api/admin/orders/00000000-0000-4000-9000-999999999999/confirm")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(missingRes.status).toBe(404);
    expect(missingRes.body).toEqual({ error: "Pedido não encontrado." });
  });

  it("Cenário 10 (Task #321 / RNF06): POST /api/orders grava o telefone opcional só com dígitos e o painel edita nome e telefone", async () => {
    const createRes = await request(app)
      .post("/api/orders")
      .send({
        customerName: "Ana",
        customerPhone: "(81) 99999-8888",
        items: [{ variantId: variantAuroraPId, quantity: 1 }],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body).toMatchObject({ customerName: "Ana", customerPhone: "81999998888" });

    const invalidCreate = await request(app)
      .post("/api/orders")
      .send({ customerPhone: "123", items: [{ variantId: variantAuroraPId, quantity: 1 }] });
    expect(invalidCreate.status).toBe(400);

    const orderId = createRes.body.id as string;

    // Edição exige token ADMIN
    const unauthorized = await request(app)
      .patch(`/api/admin/orders/${orderId}/customer`)
      .send({ customerName: "Ana Paula" });
    expect(unauthorized.status).toBe(401);

    const updateRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/customer`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ customerName: " Ana Paula ", customerPhone: "81 98888-7777" });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body).toMatchObject({
      id: orderId,
      status: "PENDING",
      customerName: "Ana Paula",
      customerPhone: "81988887777",
    });

    // Só o telefone; string vazia limpa
    const clearPhone = await request(app)
      .patch(`/api/admin/orders/${orderId}/customer`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ customerPhone: "" });
    expect(clearPhone.status).toBe(200);
    expect(clearPhone.body).toMatchObject({ customerName: "Ana Paula", customerPhone: null });

    // Pedido já finalizado também pode ter o contato corrigido
    const confirmedUpdate = await request(app)
      .patch(`/api/admin/orders/${confirmedOrderId}/customer`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ customerName: "Cliente do balcão" });
    expect(confirmedUpdate.status).toBe(200);
    expect(confirmedUpdate.body.status).toBe("CONFIRMED");

    const invalidUpdate = await request(app)
      .patch(`/api/admin/orders/${orderId}/customer`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ customerPhone: "99" });
    expect(invalidUpdate.status).toBe(400);

    const emptyUpdate = await request(app)
      .patch(`/api/admin/orders/${orderId}/customer`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({});
    expect(emptyUpdate.status).toBe(400);

    const missingUpdate = await request(app)
      .patch("/api/admin/orders/00000000-0000-4000-9000-999999999999/customer")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ customerName: "Ana" });
    expect(missingUpdate.status).toBe(404);

    const stored = await prisma.order.findUnique({ where: { id: orderId } });
    expect(stored).toMatchObject({ customerName: "Ana Paula", customerPhone: null });
  });

  async function stockOf(variantId: string): Promise<number | undefined> {
    return (await prisma.productVariant.findUnique({ where: { id: variantId } }))?.stock;
  }

  it("Cenário 11 (PBI #362 / Task #365): POST /api/admin/orders registra venda do painel com baixa imediata, desconto e produto oculto", async () => {
    expect((await request(app).post("/api/admin/orders").send({})).status).toBe(401);
    expect((await request(app).put(`/api/admin/orders/${pendingOrderId}`).send({})).status).toBe(
      401
    );

    // Produto oculto da vitrine ainda pode ser vendido na loja física
    const perola = await prisma.productVariant.findUnique({ where: { id: variantPerolaMId } });
    await prisma.product.update({ where: { id: perola!.productId }, data: { active: false } });

    const created = await request(app)
      .post("/api/admin/orders")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        items: [
          { variantId: variantAuroraPId, quantity: 2 },
          { variantId: variantPerolaMId, quantity: 1 },
        ],
        customerName: "Bia",
        notes: "Pagou no Pix",
        discountType: "PERCENT",
        discountValue: 10,
      });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      status: "CONFIRMED",
      origin: "IN_STORE",
      customerName: "Bia",
      notes: "Pagou no Pix",
      discountType: "PERCENT",
    });
    // Subtotal 239,70 - 10% (23,97) = 215,73
    expect(Number(created.body.discountAmount)).toBe(23.97);
    expect(Number(created.body.totalAmount)).toBe(215.73);
    expect(await stockOf(variantAuroraPId)).toBe(6);
    expect(await stockOf(variantPerolaMId)).toBe(4);

    const tooMuchDiscount = await request(app)
      .post("/api/admin/orders")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        items: [{ variantId: variantAuroraPId, quantity: 1 }],
        discountType: "FIXED",
        discountValue: 100,
      });
    expect(tooMuchDiscount.status).toBe(400);

    const pending = await request(app)
      .post("/api/admin/orders")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        items: [{ variantId: variantAuroraPId, quantity: 1 }],
        status: "PENDING",
        origin: "WHATSAPP",
        discountType: "FIXED",
        discountValue: 9.9,
      });
    expect(pending.status).toBe(201);
    expect(pending.body).toMatchObject({ status: "PENDING", origin: "WHATSAPP" });
    expect(Number(pending.body.totalAmount)).toBe(80);
    expect(await stockOf(variantAuroraPId)).toBe(6);

    const noStock = await request(app)
      .post("/api/admin/orders")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ items: [{ variantId: variantPerolaMId, quantity: 99 }] });
    expect(noStock.status).toBe(422);
    expect(await stockOf(variantPerolaMId)).toBe(4);

    const inStore = await request(app)
      .get("/api/admin/orders?origin=IN_STORE")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(inStore.body.meta.total).toBe(1);
    expect(inStore.body.data[0].id).toBe(created.body.id);

    const badOrigin = await request(app)
      .get("/api/admin/orders?origin=balcao")
      .set("Authorization", `Bearer ${adminToken}`);
    expect(badOrigin.status).toBe(400);
  });

  it("Cenário 12 (PBI #362 / Task #365): PUT ajusta o estoque pela diferença, mantém o preço original e o cancelamento de confirmado devolve as peças", async () => {
    const put = (id: string, body: object) =>
      request(app)
        .put(`/api/admin/orders/${id}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .send(body);

    // Preço mudou depois da venda: o item que já estava no pedido mantém 89,90
    const aurora = await prisma.productVariant.findUnique({ where: { id: variantAuroraPId } });
    await prisma.product.update({ where: { id: aurora!.productId }, data: { price: "99.90" } });

    const grown = await put(confirmedOrderId, {
      items: [
        { variantId: variantAuroraPId, quantity: 3 },
        { variantId: variantPerolaMId, quantity: 2 },
      ],
    });
    expect(grown.status).toBe(200);
    const auroraItem = grown.body.items.find(
      (item: { variantId: string }) => item.variantId === variantAuroraPId
    );
    expect(Number(auroraItem.unitPrice)).toBe(89.9);
    expect(Number(grown.body.totalAmount)).toBe(389.5); // 3 x 89,90 + 2 x 59,90
    expect(await stockOf(variantAuroraPId)).toBe(6); // 8 - 2 a mais
    expect(await stockOf(variantPerolaMId)).toBe(3); // 5 - 2 novas

    const shrunk = await put(confirmedOrderId, {
      items: [{ variantId: variantAuroraPId, quantity: 1 }],
    });
    expect(shrunk.status).toBe(200);
    expect(await stockOf(variantAuroraPId)).toBe(8);
    expect(await stockOf(variantPerolaMId)).toBe(5);

    const overStock = await put(confirmedOrderId, {
      items: [{ variantId: variantAuroraPId, quantity: 100 }],
    });
    expect(overStock.status).toBe(422);
    expect(await stockOf(variantAuroraPId)).toBe(8);

    // Pendente: edita sem mexer no estoque
    const pendingEdit = await put(pendingOrderId, {
      items: [{ variantId: variantAuroraPId, quantity: 2 }],
      notes: "Separar embrulho",
    });
    expect(pendingEdit.status).toBe(200);
    expect(pendingEdit.body).toMatchObject({ status: "PENDING", notes: "Separar embrulho" });
    expect(await stockOf(variantAuroraPId)).toBe(8);

    const cancelledEdit = await put(cancelledOrderId, {
      items: [{ variantId: variantAuroraPId, quantity: 1 }],
    });
    expect(cancelledEdit.status).toBe(409);
    expect(cancelledEdit.body.code).toBe("STATUS_CHANGED");

    const cancel = await request(app)
      .patch(`/api/admin/orders/${confirmedOrderId}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(cancel.status).toBe(200);
    expect(cancel.body.status).toBe("CANCELLED");
    expect(await stockOf(variantAuroraPId)).toBe(9); // a peça vendida voltou
  });
});
