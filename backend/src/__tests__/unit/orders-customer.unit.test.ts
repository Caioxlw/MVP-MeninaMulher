import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { OrderController } from "../../controllers/order.controller";
import {
  OrderRepository,
  type RawOrderRecord,
  type RawOrderVariantRecord,
} from "../../repositories/order.repository";
import { OrderError, OrderService } from "../../services/order.service";

function sampleOrder(overrides: Partial<RawOrderRecord> = {}): RawOrderRecord {
  const now = new Date("2026-12-09T12:00:00.000Z");
  return {
    id: "ord-1",
    orderNumber: 7,
    status: "PENDING",
    customerName: null,
    customerPhone: null,
    totalAmount: "89.90",
    items: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

const VARIANT: RawOrderVariantRecord = {
  id: "var-1",
  size: "P",
  color: "Preto",
  stock: 5,
  productId: "prod-1",
  product: { id: "prod-1", name: "Sutiã Renda", price: "89.90", active: true },
};

function createRepoMock() {
  return {
    findAll: vi.fn(),
    findById: vi.fn(),
    updateStatus: vi.fn(),
    findVariantsByIds: vi.fn().mockResolvedValue([VARIANT]),
    createOrder: vi.fn(),
    updateCustomer: vi.fn(),
  };
}

function createMockResponse() {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
  return res as unknown as Response & typeof res;
}

describe("Task #321 — telefone opcional da cliente no pedido (RNF06)", () => {
  it("createOrder guarda só os dígitos do telefone e trata vazio como null", async () => {
    const repo = createRepoMock();
    repo.createOrder.mockResolvedValue(sampleOrder({ customerPhone: "81999998888" }));
    const service = new OrderService(repo, () => {});

    const result = await service.createOrder({
      items: [{ variantId: "var-1", quantity: 1 }],
      customerName: "Ana",
      customerPhone: " (81) 99999-8888 ",
    });
    expect(repo.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ customerName: "Ana", customerPhone: "81999998888" })
    );
    expect(result.customerPhone).toBe("81999998888");

    repo.createOrder.mockResolvedValue(sampleOrder());
    for (const empty of [undefined, null, "", "   "]) {
      await service.createOrder({
        items: [{ variantId: "var-1", quantity: 1 }],
        customerPhone: empty,
      });
      expect(repo.createOrder).toHaveBeenLastCalledWith(
        expect.objectContaining({ customerPhone: null })
      );
    }

    // Com o código do país também vale (12 ou 13 dígitos)
    await service.createOrder({
      items: [{ variantId: "var-1", quantity: 1 }],
      customerPhone: "+55 81 99999-8888",
    });
    expect(repo.createOrder).toHaveBeenLastCalledWith(
      expect.objectContaining({ customerPhone: "5581999998888" })
    );
  });

  it("createOrder rejeita telefone inválido com 400 sem criar o pedido", async () => {
    const repo = createRepoMock();
    const service = new OrderService(repo, () => {});

    for (const customerPhone of [
      "123456789",
      "81999998888123",
      "81 9999-abcd",
      81999998888,
      true,
    ]) {
      await expect(
        service.createOrder({
          items: [{ variantId: "var-1", quantity: 1 }],
          customerPhone: customerPhone as unknown as string,
        })
      ).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it("formatOrder devolve customerPhone null quando o registro não tem telefone", async () => {
    const repo = createRepoMock();
    const withoutField = sampleOrder();
    delete (withoutField as Partial<RawOrderRecord>).customerPhone;
    repo.findById.mockResolvedValue(withoutField);
    const service = new OrderService(repo, () => {});

    const order = await service.getOrderById("ord-1");
    expect(order.customerPhone).toBeNull();
  });

  it("updateCustomer atualiza só os campos enviados, em qualquer status, sem gravar log", async () => {
    const repo = createRepoMock();
    const logger = vi.fn();
    repo.findById.mockResolvedValue(sampleOrder({ status: "CONFIRMED" }));
    repo.updateCustomer.mockResolvedValue(
      sampleOrder({ status: "CONFIRMED", customerName: "Ana Paula", customerPhone: "81988887777" })
    );
    const service = new OrderService(repo, logger);

    const result = await service.updateCustomer("ord-1", {
      customerName: "  Ana Paula ",
      customerPhone: "(81) 98888-7777",
    });
    expect(repo.updateCustomer).toHaveBeenCalledWith("ord-1", {
      customerName: "Ana Paula",
      customerPhone: "81988887777",
    });
    expect(result).toMatchObject({ customerName: "Ana Paula", customerPhone: "81988887777" });
    expect(logger).not.toHaveBeenCalled();

    // Só o telefone, e limpar com string vazia
    await service.updateCustomer("ord-1", { customerPhone: "" });
    expect(repo.updateCustomer).toHaveBeenLastCalledWith("ord-1", { customerPhone: null });
  });

  it("updateCustomer: 400 sem campos ou com dados inválidos, 404 para pedido inexistente", async () => {
    const repo = createRepoMock();
    const service = new OrderService(repo, () => {});

    for (const payload of [null, "texto", {}, { outro: "x" }]) {
      await expect(service.updateCustomer("ord-1", payload)).rejects.toMatchObject({
        statusCode: 400,
      });
    }
    await expect(service.updateCustomer("ord-1", { customerPhone: "999" })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      service.updateCustomer("ord-1", { customerName: "a".repeat(121) })
    ).rejects.toMatchObject({ statusCode: 400 });

    repo.findById.mockResolvedValue(null);
    await expect(service.updateCustomer("ord-x", { customerName: "Ana" })).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(repo.updateCustomer).not.toHaveBeenCalled();
  });

  it("OrderRepository.updateCustomer envia só os campos informados ao Prisma", async () => {
    const update = vi.fn().mockResolvedValue(sampleOrder({ customerPhone: "81999998888" }));
    const repo = new OrderRepository({
      order: {
        findMany: vi.fn(),
        count: vi.fn(),
        findUnique: vi.fn(),
        update,
        create: vi.fn(),
      },
      productVariant: { findMany: vi.fn() },
    });

    await repo.updateCustomer("ord-1", { customerPhone: "81999998888" });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "ord-1" },
        data: { customerPhone: "81999998888" },
        include: expect.objectContaining({ items: expect.anything() }),
      })
    );
  });

  it("OrderController.updateCustomer responde 200, repassa erros de validação e 500 inesperado", async () => {
    const updated = sampleOrder({ customerName: "Ana" });
    const updateCustomer = vi
      .fn()
      .mockResolvedValueOnce(updated)
      .mockRejectedValueOnce(new OrderError("Pedido não encontrado.", 404))
      .mockRejectedValueOnce(new Error("falha"));
    const controller = new OrderController({
      listOrders: vi.fn(),
      getOrderById: vi.fn(),
      createOrder: vi.fn(),
      confirmOrder: vi.fn(),
      cancelOrder: vi.fn(),
      updateCustomer,
    });
    const req = { params: { id: "ord-1" }, body: { customerName: "Ana" } } as unknown as Request;

    const ok = createMockResponse();
    await controller.updateCustomer(req, ok);
    expect(updateCustomer).toHaveBeenCalledWith("ord-1", { customerName: "Ana" });
    expect(ok.status).toHaveBeenCalledWith(200);
    expect(ok.json).toHaveBeenCalledWith(updated);

    const notFound = createMockResponse();
    await controller.updateCustomer(req, notFound);
    expect(notFound.status).toHaveBeenCalledWith(404);
    expect(notFound.json).toHaveBeenCalledWith({ error: "Pedido não encontrado." });

    const failure = createMockResponse();
    await controller.updateCustomer(req, failure);
    expect(failure.status).toHaveBeenCalledWith(500);
  });
});
