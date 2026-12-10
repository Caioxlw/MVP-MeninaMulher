import { describe, expect, it } from "vitest";
import type { CatalogProductItem } from "../../services/catalogApi";
import {
  findRelatedProducts,
  findSoldOutItems,
  hasAvailableStock,
  suggestAlternatives,
} from "../../services/relatedProducts";

function product(
  id: string,
  category: string,
  variants: Array<{ id: string; stock: number }>
): CatalogProductItem {
  return {
    id,
    name: `Produto ${id}`,
    category,
    categorySlug: category.toLowerCase().replace(/\s+/g, "-"),
    subtitle: "",
    price: 50,
    imageAlt: id,
    images: [],
    sizes: [],
    colors: [],
    colorNames: [],
    featured: false,
    stockStatus: "available",
    variants: variants.map((v) => ({ ...v, size: "M", color: "Preto", colorHex: "#000" })),
  } as CatalogProductItem;
}

const SUTIA = product("sutia", "Sutiãs", [{ id: "sutia-g", stock: 0 }]);
const SUTIA_2 = product("sutia-2", "Sutiãs", [{ id: "sutia-2-m", stock: 3 }]);
const SUTIA_ESGOTADO = product("sutia-3", "Sutiãs", [{ id: "sutia-3-m", stock: 0 }]);
const CALCINHA = product("calcinha", "Calcinhas", [{ id: "calcinha-p", stock: 5 }]);
const POOL = [SUTIA, CALCINHA, SUTIA_ESGOTADO, SUTIA_2];

describe("Produtos relacionados e peças esgotadas — relatedProducts (Task #34)", () => {
  it("relacionados vêm primeiro da mesma categoria, sem o próprio produto", () => {
    expect(findRelatedProducts(POOL, SUTIA).map((p) => p.id)).toEqual([
      "sutia-3",
      "sutia-2",
      "calcinha",
    ]);
    expect(findRelatedProducts(POOL, SUTIA, { limit: 1 }).map((p) => p.id)).toEqual(["sutia-3"]);
  });

  it("com onlyAvailable, descarta os que estão sem estoque", () => {
    expect(findRelatedProducts(POOL, SUTIA, { onlyAvailable: true }).map((p) => p.id)).toEqual([
      "sutia-2",
      "calcinha",
    ]);
    expect(hasAvailableStock(SUTIA)).toBe(false);
    expect(hasAvailableStock(CALCINHA)).toBe(true);
  });

  it("acha os itens que passaram do estoque ou sumiram do catálogo", () => {
    const soldOut = findSoldOutItems(
      [
        { variantId: "sutia-g", quantity: 1 },
        { variantId: "calcinha-p", quantity: 2 },
        { variantId: "calcinha-p", quantity: 9 },
        { variantId: "oculto", quantity: 1 },
      ],
      POOL
    );
    expect(soldOut).toEqual([
      { variantId: "sutia-g", quantity: 1, available: 0, product: SUTIA },
      { variantId: "calcinha-p", quantity: 9, available: 5, product: CALCINHA },
      { variantId: "oculto", quantity: 1, available: 0, product: null },
    ]);
  });

  it("sugere alternativas com estoque, sem repetir nem incluir as esgotadas", () => {
    const soldOut = findSoldOutItems([{ variantId: "sutia-g", quantity: 1 }], POOL);
    expect(suggestAlternatives(soldOut, POOL).map((p) => p.id)).toEqual(["sutia-2", "calcinha"]);
    expect(suggestAlternatives(soldOut, POOL, 1).map((p) => p.id)).toEqual(["sutia-2"]);

    // Produto que saiu do catálogo: completa com qualquer peça disponível
    const hidden = findSoldOutItems([{ variantId: "oculto", quantity: 1 }], POOL);
    expect(suggestAlternatives(hidden, POOL).map((p) => p.id)).toEqual(["calcinha", "sutia-2"]);
  });
});
