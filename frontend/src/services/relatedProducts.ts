import type { CatalogProductItem } from "./catalogApi";

/** Produto com ao menos uma variação em estoque. */
export function hasAvailableStock(product: CatalogProductItem): boolean {
  return product.variants.some((variant) => variant.stock > 0);
}

/**
 * Produtos relacionados: primeiro os da mesma categoria, depois os demais, sem o próprio
 * produto. Com `onlyAvailable`, só entram os que ainda têm estoque.
 */
export function findRelatedProducts(
  pool: CatalogProductItem[],
  product: { id: string; category: string; categorySlug?: string | null },
  options: { limit?: number; onlyAvailable?: boolean } = {}
): CatalogProductItem[] {
  const limit = options.limit ?? 4;
  const targetCategory = product.category.toLowerCase();
  const sameCategory: CatalogProductItem[] = [];
  const remaining: CatalogProductItem[] = [];

  for (const item of pool) {
    if (item.id === product.id) continue;
    if (options.onlyAvailable && !hasAvailableStock(item)) continue;
    const isSameCategory =
      (product.categorySlug && item.categorySlug === product.categorySlug) ||
      item.category.toLowerCase() === targetCategory;
    (isSameCategory ? sameCategory : remaining).push(item);
  }

  return [...sameCategory, ...remaining].slice(0, limit);
}

export interface SoldOutItem {
  variantId: string;
  quantity: number;
  /** Quanto ainda há em estoque (0 quando esgotou ou o produto saiu do catálogo). */
  available: number;
  /** Produto no catálogo público; `null` quando foi ocultado ou removido. */
  product: CatalogProductItem | null;
}

/** Itens cuja quantidade pedida passou do estoque atual do catálogo. */
export function findSoldOutItems(
  items: Array<{ variantId: string; quantity: number }>,
  pool: CatalogProductItem[]
): SoldOutItem[] {
  const soldOut: SoldOutItem[] = [];
  for (const item of items) {
    let product: CatalogProductItem | null = null;
    let stock = 0;
    for (const candidate of pool) {
      const variant = candidate.variants.find((v) => v.id === item.variantId);
      if (variant) {
        product = candidate;
        stock = variant.stock;
        break;
      }
    }
    if (!product || stock < item.quantity) {
      soldOut.push({
        variantId: item.variantId,
        quantity: item.quantity,
        available: product ? Math.max(0, stock) : 0,
        product,
      });
    }
  }
  return soldOut;
}

/**
 * Sugestões para quem perdeu peças por falta de estoque: produtos relacionados aos que
 * esgotaram e que ainda têm estoque, sem repetir. Sem relacionados, completa com outros disponíveis.
 */
export function suggestAlternatives(
  soldOut: SoldOutItem[],
  pool: CatalogProductItem[],
  limit = 3
): CatalogProductItem[] {
  const excluded = new Set(
    soldOut.map((item) => item.product?.id).filter((id): id is string => Boolean(id))
  );
  const suggestions: CatalogProductItem[] = [];
  const add = (candidate: CatalogProductItem) => {
    if (suggestions.length >= limit || excluded.has(candidate.id)) return;
    excluded.add(candidate.id);
    suggestions.push(candidate);
  };

  for (const item of soldOut) {
    if (!item.product) continue;
    findRelatedProducts(pool, item.product, { limit: pool.length, onlyAvailable: true }).forEach(
      add
    );
  }
  pool.filter(hasAvailableStock).forEach(add);
  return suggestions;
}
