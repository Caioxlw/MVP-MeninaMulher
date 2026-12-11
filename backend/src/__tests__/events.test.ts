import fs from "fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "path";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emitCatalogUpdated,
  emitOrderCreated,
  emitOrderUpdated,
  emitStockUpdated,
  realtimeHub,
} from "../lib/realtime";
import { signJwt } from "../lib/security";
import { app, prisma } from "../server";
import { truncateAllTables } from "./helpers/test-db";

interface ParsedSseEvent {
  type: string;
  data: Record<string, unknown>;
}

interface SseStreamClient {
  status: number;
  headers: Headers;
  nextEvent: (timeoutMs?: number) => Promise<ParsedSseEvent>;
  expectNoEvent: (windowMs?: number) => Promise<void>;
  close: () => void;
}

describe("Integração HTTP — Server-Sent Events (SSE) e Emissão nas Mutações (Task #342)", () => {
  let server: http.Server;
  let baseUrl: string;
  let adminToken: string;
  let customerToken: string;
  let categoryId: string;
  let productId: string;
  let variantId: string;
  const openControllers: AbortController[] = [];
  const createdFiles: string[] = [];

  async function openSseStream(
    routePath: string,
    headers: Record<string, string> = {}
  ): Promise<SseStreamClient> {
    const controller = new AbortController();
    openControllers.push(controller);

    const response = await fetch(`${baseUrl}${routePath}`, {
      headers,
      signal: controller.signal,
    });

    const reader = response.body?.getReader();
    const decoder = new TextDecoder();
    const queue: ParsedSseEvent[] = [];
    const waiters: Array<{ resolve: (event: ParsedSseEvent) => void }> = [];
    let buffer = "";

    const pump = async () => {
      if (!reader) return;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const lines = frame.split("\n").filter((line) => line && !line.startsWith(":"));
            if (lines.length === 0) continue;

            let eventType = "message";
            let dataRaw = "{}";
            for (const line of lines) {
              if (line.startsWith("event:")) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith("data:")) {
                dataRaw = line.slice(5).trim();
              }
            }

            const parsed: ParsedSseEvent = {
              type: eventType,
              data: JSON.parse(dataRaw) as Record<string, unknown>,
            };

            const waiter = waiters.shift();
            if (waiter) {
              waiter.resolve(parsed);
            } else {
              queue.push(parsed);
            }
          }
        }
      } catch {
        // Stream encerrado via AbortController no teardown
      }
    };

    void pump();

    const nextEvent = (timeoutMs = 3000): Promise<ParsedSseEvent> => {
      const queued = queue.shift();
      if (queued) return Promise.resolve(queued);

      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.indexOf(entry);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Timeout aguardando evento SSE em ${routePath}`));
        }, timeoutMs);

        const entry = {
          resolve: (event: ParsedSseEvent) => {
            clearTimeout(timer);
            resolve(event);
          },
        };
        waiters.push(entry);
      });
    };

    const expectNoEvent = async (windowMs = 120): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, windowMs));
      expect(queue).toHaveLength(0);
    };

    const close = () => {
      controller.abort();
      void reader?.cancel().catch(() => undefined);
    };

    return {
      status: response.status,
      headers: response.headers,
      nextEvent,
      expectNoEvent,
      close,
    };
  }

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-menina-mulher";
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    for (const filePath of createdFiles) {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }
    realtimeHub.closeAll();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await prisma.$disconnect();
  });

  beforeEach(async () => {
    await truncateAllTables(prisma);

    const admin = await prisma.user.create({
      data: {
        name: "Joana Admin",
        email: "joana.sse@meninamulher.com",
        passwordHash: "hash-admin",
        role: "ADMIN",
      },
    });
    adminToken = signJwt({ sub: admin.id, role: admin.role });
    customerToken = signJwt({ sub: "customer-1", role: "CUSTOMER" });

    const category = await prisma.category.create({
      data: { name: "Conjuntos", slug: "conjuntos" },
    });
    categoryId = category.id;

    const product = await prisma.product.create({
      data: {
        name: "Conjunto Renda Aurora",
        description: "Conjunto em renda floral",
        price: "89.90",
        active: true,
        categoryId,
      },
    });
    productId = product.id;

    const variant = await prisma.productVariant.create({
      data: {
        productId,
        size: "P",
        color: "Preto",
        stock: 10,
      },
    });
    variantId = variant.id;
  });

  afterEach(() => {
    while (openControllers.length > 0) {
      openControllers.pop()?.abort();
    }
    realtimeHub.closeAll();
  });

  it("GET /api/events retorna 200 text/event-stream, recebe catalog.updated e stock.updated e isola eventos de pedidos", async () => {
    const publicStream = await openSseStream("/api/events");

    expect(publicStream.status).toBe(200);
    expect(publicStream.headers.get("content-type")).toContain("text/event-stream");
    expect(publicStream.headers.get("cache-control")).toBe("no-cache, no-transform");
    expect(publicStream.headers.get("x-accel-buffering")).toBe("no");

    emitOrderCreated({
      orderId: "ord-secret",
      orderNumber: 99,
      status: "PENDING",
      customerName: "Cliente Privado",
      totalAmount: "89.90",
    });
    emitOrderUpdated({
      orderId: "ord-secret",
      orderNumber: 99,
      previousStatus: "PENDING",
      status: "CONFIRMED",
    });
    await publicStream.expectNoEvent(100);

    emitCatalogUpdated({ action: "updated", entity: "product", productId });
    const catalogEvent = await publicStream.nextEvent();
    expect(catalogEvent.type).toBe("catalog.updated");
    expect(catalogEvent.data).toMatchObject({
      action: "updated",
      entity: "product",
      productId,
    });

    emitStockUpdated({ action: "updated", productId, variantId, stock: 7 });
    const stockEvent = await publicStream.nextEvent();
    expect(stockEvent.type).toBe("stock.updated");
    expect(stockEvent.data).toMatchObject({
      action: "updated",
      productId,
      variantId,
      stock: 7,
    });

    publicStream.close();
  });

  it("GET /api/admin/events exige JWT ADMIN (401) e transmite todos os eventos quando autenticado (200)", async () => {
    const noTokenRes = await request(app).get("/api/admin/events");
    expect(noTokenRes.status).toBe(401);

    const invalidTokenRes = await request(app)
      .get("/api/admin/events")
      .set("Authorization", "Bearer token-invalido");
    expect(invalidTokenRes.status).toBe(401);

    const wrongRoleRes = await request(app)
      .get("/api/admin/events")
      .set("Authorization", `Bearer ${customerToken}`);
    expect(wrongRoleRes.status).toBe(401);

    const adminStream = await openSseStream("/api/admin/events", {
      Authorization: `Bearer ${adminToken}`,
    });

    expect(adminStream.status).toBe(200);
    expect(adminStream.headers.get("content-type")).toContain("text/event-stream");

    emitOrderCreated({
      orderId: "ord-1",
      orderNumber: 1,
      status: "PENDING",
      customerName: "Maria",
      totalAmount: "89.90",
    });
    expect((await adminStream.nextEvent()).type).toBe("order.created");

    emitOrderUpdated({
      orderId: "ord-1",
      orderNumber: 1,
      previousStatus: "PENDING",
      status: "CONFIRMED",
    });
    expect((await adminStream.nextEvent()).type).toBe("order.updated");

    emitCatalogUpdated({ action: "created", entity: "product", productId });
    expect((await adminStream.nextEvent()).type).toBe("catalog.updated");

    emitStockUpdated({ action: "updated", productId, variantId, stock: 5 });
    expect((await adminStream.nextEvent()).type).toBe("stock.updated");

    adminStream.close();
  });

  it("emite eventos automaticamente nas mutações reais de pedidos (criar, confirmar e cancelar)", async () => {
    const publicStream = await openSseStream("/api/events");
    const adminStream = await openSseStream("/api/admin/events", {
      Authorization: `Bearer ${adminToken}`,
    });

    const createOrderRes = await request(app)
      .post("/api/orders")
      .send({
        customerName: "Ana Clara",
        items: [{ variantId, quantity: 2 }],
      });
    expect(createOrderRes.status).toBe(201);
    const orderId = createOrderRes.body.id as string;

    const publicOnCreate = await publicStream.nextEvent();
    expect(publicOnCreate.type).toBe("stock.updated");
    expect(publicOnCreate.data).toMatchObject({ action: "order_created", orderId });
    await publicStream.expectNoEvent(80);

    const adminCreateEvents = [await adminStream.nextEvent(), await adminStream.nextEvent()];
    expect(adminCreateEvents.map((e) => e.type).sort()).toEqual(["order.created", "stock.updated"]);

    const confirmRes = await request(app)
      .patch(`/api/admin/orders/${orderId}/confirm`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(confirmRes.status).toBe(200);

    const publicOnConfirm = await publicStream.nextEvent();
    expect(publicOnConfirm.type).toBe("stock.updated");
    expect(publicOnConfirm.data).toMatchObject({ action: "order_confirmed", orderId });

    const adminConfirmEvents = [await adminStream.nextEvent(), await adminStream.nextEvent()];
    expect(adminConfirmEvents.map((e) => e.type).sort()).toEqual([
      "order.updated",
      "stock.updated",
    ]);

    const secondOrderRes = await request(app)
      .post("/api/orders")
      .send({
        customerName: "Beatriz Lima",
        items: [{ variantId, quantity: 1 }],
      });
    expect(secondOrderRes.status).toBe(201);
    const secondOrderId = secondOrderRes.body.id as string;

    // Drena os eventos da criação do segundo pedido
    await publicStream.nextEvent();
    await adminStream.nextEvent();
    await adminStream.nextEvent();

    const cancelRes = await request(app)
      .patch(`/api/admin/orders/${secondOrderId}/cancel`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(cancelRes.status).toBe(200);

    const publicOnCancel = await publicStream.nextEvent();
    expect(publicOnCancel.type).toBe("stock.updated");
    expect(publicOnCancel.data).toMatchObject({
      action: "order_cancelled",
      orderId: secondOrderId,
    });

    const adminCancelEvents = [await adminStream.nextEvent(), await adminStream.nextEvent()];
    expect(adminCancelEvents.map((e) => e.type).sort()).toEqual(["order.updated", "stock.updated"]);

    publicStream.close();
    adminStream.close();
  });

  it("emite catalog.updated e stock.updated nas mutações reais de produtos, variações, imagens e cores", async () => {
    const publicStream = await openSseStream("/api/events");

    // 1. Produtos: POST, PATCH, DELETE
    const createdProductRes = await request(app)
      .post("/api/products")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({
        name: "Body Renda Sol",
        description: "Body elegante",
        price: 129.9,
        categoryId,
      });
    expect(createdProductRes.status).toBe(201);
    const newProductId = createdProductRes.body.id as string;
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "created", entity: "product", productId: newProductId },
    });

    const updatedProductRes = await request(app)
      .patch(`/api/products/${newProductId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ price: 139.9, active: false });
    expect(updatedProductRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "updated", entity: "product", productId: newProductId },
    });

    // 2. Variações / Estoque: POST, PATCH, DELETE
    const createdVariantRes = await request(app)
      .post(`/api/products/${newProductId}/variants`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ size: "M", color: "Branco", stock: 5 });
    expect(createdVariantRes.status).toBe(201);
    const newVariantId = createdVariantRes.body.id as string;
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "stock.updated",
      data: { action: "created", productId: newProductId },
    });

    const updatedVariantRes = await request(app)
      .patch(`/api/products/${newProductId}/variants/${newVariantId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ stock: 2 });
    expect(updatedVariantRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "stock.updated",
      data: { action: "updated", productId: newProductId, variantId: newVariantId, stock: 2 },
    });

    const deletedVariantRes = await request(app)
      .delete(`/api/products/${newProductId}/variants/${newVariantId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deletedVariantRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "stock.updated",
      data: { action: "deleted", productId: newProductId, variantId: newVariantId },
    });

    // 3. Imagens: POST, PATCH, DELETE
    const fakePngBuffer = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const uploadRes = await request(app)
      .post(`/api/products/${newProductId}/images`)
      .set("Authorization", `Bearer ${adminToken}`)
      .attach("image", fakePngBuffer, {
        filename: "body-sol.png",
        contentType: "image/png",
      });
    expect(uploadRes.status).toBe(201);
    const imageId = uploadRes.body.id as string;
    const fileName = String(uploadRes.body.url).split("/uploads/")[1];
    if (fileName) {
      createdFiles.push(path.resolve(__dirname, "../../uploads", fileName));
    }
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "created", entity: "image", productId: newProductId, imageId },
    });

    const patchImgRes = await request(app)
      .patch(`/api/products/${newProductId}/images/${imageId}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ altText: "Body Renda Sol Frente" });
    expect(patchImgRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "updated", entity: "image", productId: newProductId, imageId },
    });

    const deleteImgRes = await request(app)
      .delete(`/api/products/${newProductId}/images/${imageId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deleteImgRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "deleted", entity: "image", productId: newProductId, imageId },
    });

    // 4. Delete Produto
    const deletedProductRes = await request(app)
      .delete(`/api/products/${newProductId}`)
      .set("Authorization", `Bearer ${adminToken}`);
    expect(deletedProductRes.status).toBe(200);
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "deleted", entity: "product", productId: newProductId },
    });

    // 5. Cores: POST /api/admin/colors
    const colorRes = await request(app)
      .post("/api/admin/colors")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ name: "Lavanda", visualType: "SOLID", hexPrimary: "#C4B5FD" });
    expect(colorRes.status).toBe(201);
    const createdColorId = colorRes.body.data.id as string;
    expect(await publicStream.nextEvent()).toMatchObject({
      type: "catalog.updated",
      data: { action: "created", entity: "color", colorId: createdColorId },
    });

    publicStream.close();
  });

  it("remove o cliente do hub ao encerrar a conexão SSE sem vazar listeners", async () => {
    const publicStream = await openSseStream("/api/events");
    expect(realtimeHub.getClientCount("public")).toBe(1);

    publicStream.close();
    await vi.waitFor(() => expect(realtimeHub.getClientCount("public")).toBe(0));
    expect(() =>
      emitCatalogUpdated({ action: "updated", entity: "product", productId })
    ).not.toThrow();
  });
});
