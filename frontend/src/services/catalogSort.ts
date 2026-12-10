/**
 * Ordenação do catálogo da loja (Task #351).
 *
 * "Novidades" mantém a ordem da API, que já devolve as peças da mais nova para a mais
 * antiga (`createdAt desc`). As ordens por preço não alteram a lista recebida e mantêm a
 * ordem de novidades entre peças de mesmo preço.
 */
export type CatalogSortOption = "novidades" | "menor-preco" | "maior-preco";

export const DEFAULT_CATALOG_SORT: CatalogSortOption = "novidades";

export const CATALOG_SORT_OPTIONS: ReadonlyArray<{ value: CatalogSortOption; label: string }> = [
  { value: "novidades", label: "Novidades" },
  { value: "menor-preco", label: "Menor preço" },
  { value: "maior-preco", label: "Maior preço" },
];

export function getCatalogSortLabel(option: CatalogSortOption): string {
  return CATALOG_SORT_OPTIONS.find((item) => item.value === option)?.label ?? "Novidades";
}

export function isCatalogSortOption(value: unknown): value is CatalogSortOption {
  return CATALOG_SORT_OPTIONS.some((item) => item.value === value);
}

export function sortCatalogProducts<T extends { price: number }>(
  products: readonly T[],
  option: CatalogSortOption
): T[] {
  if (option === "novidades") return [...products];
  const direction = option === "menor-preco" ? 1 : -1;
  return products
    .map((product, index) => ({ product, index }))
    .sort((a, b) => (a.product.price - b.product.price) * direction || a.index - b.index)
    .map(({ product }) => product);
}
