import type { Product, ProductImage } from "@prisma/client";
import { emitCatalogUpdated } from "../lib/realtime";
import { ProductImageRepository } from "../repositories/product-image.repository";
import { ProductRepository } from "../repositories/product.repository";

export interface AddProductImageInput {
  url?: unknown;
  altText?: unknown;
  color?: unknown;
  position?: unknown;
  isPrimary?: unknown;
}

export interface UpdateProductImageInput {
  altText?: unknown;
  color?: unknown;
  position?: unknown;
  isPrimary?: unknown;
}

export interface ProductLookupPort {
  findAdminById: (id: string) => Promise<Pick<Product, "id" | "name"> | null>;
}

export interface ProductImageServicePort {
  listByProduct: (productId: string) => Promise<ProductImage[]>;
  addProductImage: (productId: string, input: AddProductImageInput) => Promise<ProductImage>;
  updateProductImage: (
    productId: string,
    imageId: string,
    input: UpdateProductImageInput
  ) => Promise<ProductImage>;
  deleteProductImage: (productId: string, imageId: string) => Promise<void>;
}

export class ProductImageError extends Error {
  public readonly statusCode: number;

  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = "ProductImageError";
    this.statusCode = statusCode;
  }
}

function parseOptionalPosition(rawPosition: unknown): number | undefined {
  if (rawPosition === undefined || rawPosition === null || rawPosition === "") {
    return undefined;
  }
  const parsed = typeof rawPosition === "number" ? rawPosition : Number(rawPosition);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new ProductImageError(
      "A posição da foto deve ser um número inteiro maior ou igual a zero.",
      400
    );
  }
  return parsed;
}

function parseOptionalBoolean(raw: unknown): boolean {
  return raw === true || raw === "true";
}

function parseOptionalColor(raw: unknown): string | null | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (raw === null) {
    return null;
  }
  if (typeof raw !== "string") {
    throw new ProductImageError("A cor vinculada à foto deve ser um texto válido.", 400);
  }
  const trimmed = raw.trim();
  if (trimmed.length > 60) {
    throw new ProductImageError("A cor vinculada à foto deve ter no máximo 60 caracteres.", 400);
  }
  return trimmed ? trimmed : null;
}

/**
 * Camada de regras de negócio da galeria de fotos de produtos (`ProductImage` - PBI #17).
 * Garante texto alternativo acessível (`RNF07`) e consistência da foto principal (`position: 0`).
 */
export class ProductImageService implements ProductImageServicePort {
  private readonly imageRepository: ProductImageRepository;
  private readonly productRepository: ProductLookupPort;

  constructor(
    imageRepository: ProductImageRepository = new ProductImageRepository(),
    productRepository: ProductLookupPort = new ProductRepository()
  ) {
    this.imageRepository = imageRepository;
    this.productRepository = productRepository;
  }

  private async ensureProductExists(productId: string): Promise<Pick<Product, "id" | "name">> {
    const trimmedId = productId.trim();
    if (!trimmedId) {
      throw new ProductImageError("Produto não encontrado.", 404);
    }
    const product = await this.productRepository.findAdminById(trimmedId);
    if (!product) {
      throw new ProductImageError("Produto não encontrado.", 404);
    }
    return product;
  }

  async listByProduct(productId: string): Promise<ProductImage[]> {
    await this.ensureProductExists(productId);
    return this.imageRepository.findByProductId(productId);
  }

  async addProductImage(productId: string, input: AddProductImageInput): Promise<ProductImage> {
    const product = await this.ensureProductExists(productId);

    const trimmedUrl = typeof input?.url === "string" ? input.url.trim() : "";
    if (!trimmedUrl) {
      throw new ProductImageError("A URL ou arquivo da foto é obrigatório.", 400);
    }

    const rawAltText = typeof input?.altText === "string" ? input.altText.trim() : "";
    const resolvedAltText = rawAltText || product.name;
    const resolvedColor = parseOptionalColor(input?.color) ?? null;

    const existingImages = await this.imageRepository.findByProductId(productId);
    const requestedPosition = parseOptionalPosition(input?.position);
    const wantsPrimary = parseOptionalBoolean(input?.isPrimary) || requestedPosition === 0;

    if (existingImages.length === 0) {
      const created = await this.imageRepository.create({
        productId,
        url: trimmedUrl,
        altText: resolvedAltText,
        color: resolvedColor,
        position: 0,
      });
      emitCatalogUpdated({ action: "created", entity: "image", productId, imageId: created.id });
      return created;
    }

    if (wantsPrimary) {
      const created = await this.imageRepository.create({
        productId,
        url: trimmedUrl,
        altText: resolvedAltText,
        color: resolvedColor,
        position: 0,
      });

      const reorderUpdates = [
        { id: created.id, position: 0 },
        ...existingImages.map((img, idx) => ({ id: img.id, position: idx + 1 })),
      ];
      await this.imageRepository.reorderPositions(reorderUpdates);
      emitCatalogUpdated({ action: "created", entity: "image", productId, imageId: created.id });
      return { ...created, position: 0 };
    }

    const targetPosition =
      requestedPosition !== undefined
        ? Math.min(requestedPosition, existingImages.length)
        : existingImages.length;

    const created = await this.imageRepository.create({
      productId,
      url: trimmedUrl,
      altText: resolvedAltText,
      color: resolvedColor,
      position: targetPosition,
    });

    if (targetPosition < existingImages.length) {
      const reordered = [...existingImages];
      reordered.splice(targetPosition, 0, created);
      await this.imageRepository.reorderPositions(
        reordered.map((img, idx) => ({ id: img.id, position: idx }))
      );
    }

    emitCatalogUpdated({ action: "created", entity: "image", productId, imageId: created.id });
    return created;
  }

  async updateProductImage(
    productId: string,
    imageId: string,
    input: UpdateProductImageInput
  ): Promise<ProductImage> {
    const product = await this.ensureProductExists(productId);
    const existing = await this.imageRepository.findById(imageId);

    if (!existing || existing.productId !== productId) {
      throw new ProductImageError("Foto não encontrada para este produto.", 404);
    }

    let nextAltText = existing.altText;
    if (input?.altText !== undefined) {
      if (input.altText !== null && typeof input.altText !== "string") {
        throw new ProductImageError("O texto alternativo da foto deve ser um texto válido.", 400);
      }
      const trimmedAlt = typeof input.altText === "string" ? input.altText.trim() : "";
      nextAltText = trimmedAlt || product.name;
    }

    const parsedColor = parseOptionalColor(input?.color);
    const nextColor = parsedColor !== undefined ? parsedColor : existing.color;
    const colorChanged = parsedColor !== undefined && nextColor !== existing.color;

    const requestedPosition = parseOptionalPosition(input?.position);
    const wantsPrimary = parseOptionalBoolean(input?.isPrimary);
    const targetPosition = wantsPrimary ? 0 : requestedPosition;

    if (targetPosition !== undefined) {
      const allImages = await this.imageRepository.findByProductId(productId);
      const others = allImages.filter((img) => img.id !== imageId);
      const clampedIndex = Math.min(targetPosition, others.length);
      const ordered = [...others];
      ordered.splice(clampedIndex, 0, { ...existing, altText: nextAltText, color: nextColor });

      await this.imageRepository.reorderPositions(
        ordered.map((img, idx) => ({ id: img.id, position: idx }))
      );

      if (nextAltText !== existing.altText || colorChanged) {
        const updated = await this.imageRepository.update(imageId, {
          altText: nextAltText,
          ...(colorChanged ? { color: nextColor } : {}),
          position: clampedIndex,
        });
        emitCatalogUpdated({ action: "updated", entity: "image", productId, imageId });
        return updated;
      }

      emitCatalogUpdated({ action: "updated", entity: "image", productId, imageId });
      return {
        ...existing,
        altText: nextAltText,
        color: nextColor,
        position: clampedIndex,
      };
    }

    const updated = await this.imageRepository.update(imageId, {
      altText: nextAltText,
      ...(colorChanged ? { color: nextColor } : {}),
    });
    emitCatalogUpdated({ action: "updated", entity: "image", productId, imageId });
    return updated;
  }

  async deleteProductImage(productId: string, imageId: string): Promise<void> {
    await this.ensureProductExists(productId);
    const existing = await this.imageRepository.findById(imageId);

    if (!existing || existing.productId !== productId) {
      throw new ProductImageError("Foto não encontrada para este produto.", 404);
    }

    await this.imageRepository.delete(imageId);

    const remaining = await this.imageRepository.findByProductId(productId);
    if (remaining.length > 0) {
      await this.imageRepository.reorderPositions(
        remaining.map((img, idx) => ({ id: img.id, position: idx }))
      );
    }

    emitCatalogUpdated({ action: "deleted", entity: "image", productId, imageId });
  }
}
