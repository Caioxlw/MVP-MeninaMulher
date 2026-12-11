-- CreateEnum (Task #364 - PBI #362: origem e desconto do pedido)
CREATE TYPE "OrderOrigin" AS ENUM ('WHATSAPP', 'IN_STORE');

-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('FIXED', 'PERCENT');

-- AlterTable: pedidos existentes ficam com origin = WHATSAPP e discountAmount = 0
ALTER TABLE "Order" ADD COLUMN "origin" "OrderOrigin" NOT NULL DEFAULT 'WHATSAPP',
ADD COLUMN "notes" TEXT,
ADD COLUMN "discountType" "DiscountType",
ADD COLUMN "discountValue" DECIMAL(10,2),
ADD COLUMN "discountAmount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Integridade do desconto (o servidor também valida)
ALTER TABLE "Order" ADD CONSTRAINT "Order_discountAmount_non_negative_chk" CHECK ("discountAmount" >= 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_discountValue_non_negative_chk" CHECK ("discountValue" IS NULL OR "discountValue" >= 0);

-- CreateIndex
CREATE INDEX "Order_origin_status_createdAt_idx" ON "Order"("origin", "status", "createdAt");
