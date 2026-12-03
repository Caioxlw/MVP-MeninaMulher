-- CreateEnum
CREATE TYPE "ColorVisualType" AS ENUM ('SOLID', 'BICOLOR', 'PATTERN');

-- CreateTable
CREATE TABLE "ColorOption" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "visualType" "ColorVisualType" NOT NULL DEFAULT 'SOLID',
    "hexPrimary" TEXT,
    "hexSecondary" TEXT,
    "patternImageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ColorOption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ColorOption_name_key" ON "ColorOption"("name");

-- CreateIndex
CREATE UNIQUE INDEX "ColorOption_slug_key" ON "ColorOption"("slug");

-- CreateIndex
CREATE INDEX "ColorOption_name_idx" ON "ColorOption"("name");
