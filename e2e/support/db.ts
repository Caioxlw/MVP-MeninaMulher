import { seedDatabase } from "../../backend/prisma/seed";
import { truncateAllTables } from "../../backend/src/__tests__/helpers/test-db";
import { prisma } from "../../backend/src/lib/prisma";

/** IDs fixos do seed do backend (`backend/prisma/seed.ts`). */
export const SEED = {
  admin: { email: "joana@meninamulher.com", password: "MeninaMulher@2026" },
  aurora: { id: "00000000-0000-4000-8000-000000000001", name: "Conjunto Renda Aurora" },
  perola: { id: "00000000-0000-4000-8000-000000000002", name: "Sutiã Push-Up Pérola" },
} as const;

/**
 * Volta o banco do E2E ao estado do seed: limpa tudo e recria produtos, estoque,
 * administradora e os 3 pedidos de exemplo (#1, #2 e #3). Os pedidos novos começam no #4.
 */
export async function resetDatabase(): Promise<void> {
  await truncateAllTables(prisma);
  await seedDatabase(prisma);
}

/** Estoque atual de uma variação, lido direto do banco (prova da baixa ou da ausência dela). */
export async function getVariantStock(productId: string, size: string, color: string) {
  const variant = await prisma.productVariant.findUniqueOrThrow({
    where: { productId_size_color: { productId, size, color } },
  });
  return variant.stock;
}

/** Muda o estoque direto no banco: simula outra venda acontecendo enquanto a cliente decide. */
export async function setVariantStock(
  productId: string,
  size: string,
  color: string,
  stock: number
): Promise<void> {
  await prisma.productVariant.update({
    where: { productId_size_color: { productId, size, color } },
    data: { stock },
  });
}

/** Quantos pedidos existem no banco (o seed cria 3). */
export async function countOrders(): Promise<number> {
  return prisma.order.count();
}

/** Pedido registrado no banco pelo número exibido para a cliente. */
export async function getOrderByNumber(orderNumber: number) {
  return prisma.order.findUniqueOrThrow({
    where: { orderNumber },
    include: { items: true },
  });
}
