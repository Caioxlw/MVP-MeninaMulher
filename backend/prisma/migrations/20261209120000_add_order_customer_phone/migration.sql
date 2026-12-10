-- AlterTable (Task #321 / RNF06: telefone opcional da cliente, so para identificar o pedido)
ALTER TABLE "Order" ADD COLUMN "customerPhone" TEXT;
