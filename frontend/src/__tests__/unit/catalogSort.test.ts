import { describe, expect, it } from "vitest";
import {
  getCatalogSortLabel,
  isCatalogSortOption,
  sortCatalogProducts,
} from "../../services/catalogSort";

const PRODUCTS = [
  { id: "nova", price: 89.9 },
  { id: "media", price: 49.9 },
  { id: "antiga", price: 129.9 },
  { id: "mais-antiga", price: 49.9 },
];

const ids = (list: Array<{ id: string }>) => list.map((p) => p.id);

describe("sortCatalogProducts (Task #351)", () => {
  it("Novidades mantém a ordem recebida da API (mais nova primeiro)", () => {
    expect(ids(sortCatalogProducts(PRODUCTS, "novidades"))).toEqual([
      "nova",
      "media",
      "antiga",
      "mais-antiga",
    ]);
  });

  it("Menor preço ordena do mais barato ao mais caro, empatando pela novidade", () => {
    expect(ids(sortCatalogProducts(PRODUCTS, "menor-preco"))).toEqual([
      "media",
      "mais-antiga",
      "nova",
      "antiga",
    ]);
  });

  it("Maior preço ordena do mais caro ao mais barato, empatando pela novidade", () => {
    expect(ids(sortCatalogProducts(PRODUCTS, "maior-preco"))).toEqual([
      "antiga",
      "nova",
      "media",
      "mais-antiga",
    ]);
  });

  it("não altera a lista original", () => {
    const original = [...PRODUCTS];
    sortCatalogProducts(PRODUCTS, "maior-preco");
    expect(PRODUCTS).toEqual(original);
  });

  it("reconhece as opções e dá o rótulo de cada uma", () => {
    expect(isCatalogSortOption("menor-preco")).toBe(true);
    expect(isCatalogSortOption("qualquer")).toBe(false);
    expect(getCatalogSortLabel("maior-preco")).toBe("Maior preço");
  });
});
