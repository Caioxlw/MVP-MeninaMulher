import { EventEmitter } from "node:events";
import type { Response } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  emitCatalogUpdated,
  emitOrderCreated,
  emitOrderUpdated,
  emitStockUpdated,
  formatSseEvent,
  RealtimeHub,
  realtimeHub,
} from "../../lib/realtime";
import { app } from "../../server";
import { ColorService } from "../../services/color.service";
import { OrderService } from "../../services/order.service";
import { ProductImageService } from "../../services/product-image.service";
import { ProductService } from "../../services/product.service";
import { VariantService } from "../../services/variant.service";

function createMockSseResponse() {
  const chunks: string[] = [];
  const res = new EventEmitter() as unknown as Response &
    EventEmitter & {
      writableEnded: boolean;
      destroyed: boolean;
      write: ReturnType<typeof vi.fn>;
      flushHeaders: ReturnType<typeof vi.fn>;
      setHeader: ReturnType<typeof vi.fn>;
      status: ReturnType<typeof vi.fn>;
    };

  res.writableEnded = false;
  res.destroyed = false;
  res.write = vi.fn((chunk: string) => {
    chunks.push(chunk);
    return true;
  });
  res.flushHeaders = vi.fn();
  res.setHeader = vi.fn();
  res.status = vi.fn().mockReturnValue(res);

  return { res, chunks };
}

describe("RealtimeHub & SSE Infrastructure — Unit (Task #339)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    realtimeHub.closeAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("formata frames SSE no padrão event + data + linha em branco dupla", () => {
    const frame = formatSseEvent("catalog.updated", { action: "created", entity: "product" });
    expect(frame).toBe('event: catalog.updated\ndata: {"action":"created","entity":"product"}\n\n');
  });

  it("isola eventos de pedido apenas no canal admin e entrega catálogo/estoque em ambos os canais", () => {
    const hub = new RealtimeHub();
    const publicClient = createMockSseResponse();
    const adminClient = createMockSseResponse();

    const cleanupPublic = hub.addClient("public", publicClient.res);
    const cleanupAdmin = hub.addClient("admin", adminClient.res);

    hub.publish(["admin"], "order.created", {
      orderId: "ord-1",
      orderNumber: 101,
      status: "PENDING",
      customerName: "Ana",
      totalAmount: "150.00",
      timestamp: "2026-01-01T00:00:00.000Z",
    });

    hub.publish(["admin"], "order.updated", {
      orderId: "ord-1",
      orderNumber: 101,
      previousStatus: "PENDING",
      status: "CONFIRMED",
      timestamp: "2026-01-01T00:01:00.000Z",
    });

    hub.publish(["public", "admin"], "catalog.updated", {
      action: "updated",
      entity: "product",
      productId: "prod-1",
      timestamp: "2026-01-01T00:02:00.000Z",
    });

    hub.publish(["public", "admin"], "stock.updated", {
      action: "updated",
      productId: "prod-1",
      variantId: "var-1",
      stock: 5,
      timestamp: "2026-01-01T00:03:00.000Z",
    });

    const publicOutput = publicClient.chunks.join("");
    const adminOutput = adminClient.chunks.join("");

    expect(publicOutput).not.toContain("order.created");
    expect(publicOutput).not.toContain("order.updated");
    expect(publicOutput).toContain("event: catalog.updated");
    expect(publicOutput).toContain("event: stock.updated");

    expect(adminOutput).toContain("event: order.created");
    expect(adminOutput).toContain("event: order.updated");
    expect(adminOutput).toContain("event: catalog.updated");
    expect(adminOutput).toContain("event: stock.updated");

    cleanupPublic();
    cleanupAdmin();
  });

  it("envia heartbeat periódico (: ping) a cada 25s e limpa timer e listeners ao desconectar", () => {
    const hub = new RealtimeHub();
    const client = createMockSseResponse();

    const cleanup = hub.addClient("public", client.res);
    expect(hub.getClientCount("public")).toBe(1);

    vi.advanceTimersByTime(25_000);
    expect(client.chunks).toContain(": ping\n\n");

    const countBeforeCleanup = client.chunks.length;
    cleanup();
    cleanup(); // idempotente

    expect(hub.getClientCount("public")).toBe(0);

    vi.advanceTimersByTime(50_000);
    expect(client.chunks.length).toBe(countBeforeCleanup);
  });

  it("remove automaticamente cliente com socket encerrado ou erro de escrita", () => {
    const hub = new RealtimeHub();
    const brokenClient = createMockSseResponse();
    brokenClient.res.write = vi.fn(() => {
      throw new Error("socket closed");
    });

    hub.addClient("public", brokenClient.res);
    expect(hub.getClientCount("public")).toBe(1);

    hub.publish(["public"], "catalog.updated", {
      action: "created",
      entity: "color",
      colorId: "col-1",
      timestamp: "2026-01-01T00:00:00.000Z",
    });

    expect(hub.getClientCount("public")).toBe(0);
  });

  it("helpers tipados publicam no singleton realtimeHub sem vazar order.* para public", () => {
    const publicClient = createMockSseResponse();
    const adminClient = createMockSseResponse();

    realtimeHub.addClient("public", publicClient.res);
    realtimeHub.addClient("admin", adminClient.res);

    emitOrderCreated({
      orderId: "o1",
      orderNumber: 1,
      status: "PENDING",
      customerName: null,
      totalAmount: "99.90",
    });
    emitOrderUpdated({
      orderId: "o1",
      orderNumber: 1,
      previousStatus: "PENDING",
      status: "CONFIRMED",
    });
    emitCatalogUpdated({ action: "created", entity: "product", productId: "p1" });
    emitStockUpdated({ action: "updated", productId: "p1", variantId: "v1", stock: 2 });

    expect(publicClient.chunks.join("")).not.toContain("order.");
    expect(publicClient.chunks.join("")).toContain("catalog.updated");
    expect(publicClient.chunks.join("")).toContain("stock.updated");
    expect(adminClient.chunks.join("")).toContain("order.created");
    expect(adminClient.chunks.join("")).toContain("order.updated");
  });
});

describe("Rotas SSE — Segurança e Headers (Task #339)", () => {
  it("GET /api/admin/events retorna 401 sem token JWT válido", async () => {
    const response = await request(app).get("/api/admin/events");
    expect(response.status).toBe(401);
  });

  it("GET /api/events envia headers anti-buffering, não consome apiLimiter e transmite eventos", async () => {
    const server = app.listen(0);
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;

    const controller = new AbortController();
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/events`, {
        signal: controller.signal,
      });

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("text/event-stream");
      expect(response.headers.get("cache-control")).toBe("no-cache, no-transform");
      expect(response.headers.get("x-accel-buffering")).toBe("no");
      expect(response.headers.get("ratelimit-limit")).toBeNull();

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();

      const firstChunk = await reader.read();
      expect(decoder.decode(firstChunk.value)).toContain(": connected");

      emitCatalogUpdated({ action: "created", entity: "product", productId: "prod-sse-1" });
      const secondChunk = await reader.read();
      const text = decoder.decode(secondChunk.value);
      expect(text).toContain("event: catalog.updated");
      expect(text).toContain("prod-sse-1");
    } finally {
      controller.abort();
      realtimeHub.closeAll();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("Emissão de Eventos nos Serviços de Domínio (Task #339)", () => {
  afterEach(() => {
    realtimeHub.closeAll();
    vi.restoreAllMocks();
  });

  it("OrderService emite order.created + stock.updated em createOrder e order.updated + stock.updated em confirmOrder/cancelOrder", async () => {
    const adminClient = createMockSseResponse();
    const publicClient = createMockSseResponse();
    realtimeHub.addClient("admin", adminClient.res);
    realtimeHub.addClient("public", publicClient.res);

    const rawOrder = {
      id: "ord-1",
      orderNumber: 42,
      status: "PENDING" as const,
      customerName: "Maria",
      totalAmount: "120.00",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date("2026-01-01T00:00:00Z"),
      items: [
        {
          id: "oi-1",
          orderId: "ord-1",
          variantId: "var-1",
          quantity: 1,
          unitPrice: "120.00",
          variant: {
            id: "var-1",
            size: "M",
            color: "Preto",
            productId: "prod-1",
            product: { id: "prod-1", name: "Vestido" },
          },
        },
      ],
    };

    const repo = {
      findAll: vi.fn(),
      findById: vi.fn().mockResolvedValue(rawOrder),
      updateStatus: vi.fn().mockResolvedValue({ ...rawOrder, status: "CANCELLED" as const }),
      findVariantsByIds: vi.fn().mockResolvedValue([
        {
          id: "var-1",
          size: "M",
          color: "Preto",
          stock: 5,
          productId: "prod-1",
          product: { id: "prod-1", name: "Vestido", price: "120.00", active: true },
        },
      ]),
      createOrder: vi.fn().mockResolvedValue(rawOrder),
      confirmWithStockDebit: vi
        .fn()
        .mockResolvedValue({ ...rawOrder, status: "CONFIRMED" as const }),
    };

    const service = new OrderService(repo as any, vi.fn());

    await service.createOrder({
      items: [{ variantId: "var-1", quantity: 1 }],
      customerName: "Maria",
    });
    await service.confirmOrder("ord-1", "admin-1");
    await service.cancelOrder("ord-1", "admin-1");

    const adminText = adminClient.chunks.join("");
    const publicText = publicClient.chunks.join("");

    expect(adminText).toContain("event: order.created");
    expect(adminText).toContain("event: order.updated");
    expect(adminText).toContain("event: stock.updated");
    expect(publicText).not.toContain("event: order.created");
    expect(publicText).not.toContain("event: order.updated");
    expect(publicText).toContain("event: stock.updated");
  });

  it("ProductService emite catalog.updated em createProduct, updateProduct e deleteProduct", async () => {
    const publicClient = createMockSseResponse();
    realtimeHub.addClient("public", publicClient.res);

    const productRepo = {
      create: vi.fn().mockResolvedValue({ id: "p1", name: "Saia", active: true }),
      findAdminById: vi.fn().mockResolvedValue({ id: "p1", name: "Saia", active: true }),
      update: vi.fn().mockResolvedValue({ id: "p1", name: "Saia Midi", active: false }),
      hasOrderItems: vi.fn().mockResolvedValue(false),
      delete: vi.fn().mockResolvedValue(undefined),
    };
    const categoryRepo = { findById: vi.fn() };
    const service = new ProductService(productRepo as any, categoryRepo as any);

    await service.createProduct({ name: "Saia", price: 89.9 });
    await service.updateProduct("p1", { name: "Saia Midi", active: false });
    await service.deleteProduct("p1");

    const output = publicClient.chunks.join("");
    expect(output.match(/event: catalog\.updated/g)).toHaveLength(3);
  });

  it("VariantService emite stock.updated em createVariants, updateVariant e deleteVariant", async () => {
    const publicClient = createMockSseResponse();
    realtimeHub.addClient("public", publicClient.res);

    const variantRepo = {
      findByProductId: vi.fn(),
      findById: vi
        .fn()
        .mockResolvedValue({ id: "v1", productId: "p1", size: "M", color: "Preto", stock: 3 }),
      findByProductSizeColorInsensitive: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockResolvedValue({ id: "v1", productId: "p1", size: "M", color: "Preto", stock: 3 }),
      createManyAtomic: vi
        .fn()
        .mockResolvedValue([{ id: "v2", productId: "p1", size: "G", color: "Preto", stock: 2 }]),
      update: vi
        .fn()
        .mockResolvedValue({ id: "v1", productId: "p1", size: "M", color: "Preto", stock: 10 }),
      delete: vi.fn().mockResolvedValue({ id: "v1" }),
      hasOrderItems: vi.fn().mockResolvedValue(false),
    };
    const productRepo = { findById: vi.fn().mockResolvedValue({ id: "p1" }) };
    const service = new VariantService(variantRepo as any, productRepo as any, vi.fn());

    await service.createVariants("p1", { size: "M", color: "Preto", stock: 3 });
    await service.createVariants("p1", { variants: [{ size: "G", color: "Preto", stock: 2 }] });
    await service.updateVariant("p1", "v1", { stock: 10 });
    await service.deleteVariant("p1", "v1");

    const output = publicClient.chunks.join("");
    expect(output.match(/event: stock\.updated/g)).toHaveLength(4);
  });

  it("ProductImageService emite catalog.updated em addProductImage, updateProductImage e deleteProductImage", async () => {
    const publicClient = createMockSseResponse();
    realtimeHub.addClient("public", publicClient.res);

    const imageRepo = {
      findByProductId: vi.fn().mockResolvedValue([]),
      create: vi
        .fn()
        .mockResolvedValue({
          id: "img-1",
          productId: "p1",
          url: "/uploads/a.jpg",
          altText: "Vestido",
          position: 0,
        }),
      findById: vi
        .fn()
        .mockResolvedValue({
          id: "img-1",
          productId: "p1",
          url: "/uploads/a.jpg",
          altText: "Vestido",
          position: 0,
        }),
      update: vi
        .fn()
        .mockResolvedValue({
          id: "img-1",
          productId: "p1",
          url: "/uploads/a.jpg",
          altText: "Novo",
          position: 0,
        }),
      delete: vi.fn().mockResolvedValue(undefined),
      reorderPositions: vi.fn().mockResolvedValue(undefined),
    };
    const productRepo = { findAdminById: vi.fn().mockResolvedValue({ id: "p1", name: "Vestido" }) };
    const service = new ProductImageService(imageRepo as any, productRepo as any);

    await service.addProductImage("p1", { url: "/uploads/a.jpg" });
    await service.updateProductImage("p1", "img-1", { altText: "Novo" });
    await service.deleteProductImage("p1", "img-1");

    const output = publicClient.chunks.join("");
    expect(output.match(/event: catalog\.updated/g)).toHaveLength(3);
  });

  it("ColorService emite catalog.updated em createColor", async () => {
    const publicClient = createMockSseResponse();
    realtimeHub.addClient("public", publicClient.res);

    const colorRepo = {
      findAll: vi.fn(),
      findBySlug: vi.fn().mockResolvedValue(null),
      create: vi
        .fn()
        .mockResolvedValue({ id: "c1", name: "Marsala", slug: "marsala", visualType: "SOLID" }),
    };
    const service = new ColorService(colorRepo as any);

    await service.createColor({ name: "Marsala", visualType: "SOLID", hexPrimary: "#6B1D2F" });

    const output = publicClient.chunks.join("");
    expect(output).toContain("event: catalog.updated");
    expect(output).toContain("c1");
  });
});
