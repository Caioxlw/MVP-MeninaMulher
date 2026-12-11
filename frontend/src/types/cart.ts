import type { CatalogProductItem } from "../services/catalogApi";

export type CartItemUnavailableReason =
  "product_hidden_or_removed" | "variant_removed" | "out_of_stock";

export interface CartSyncSummary {
  updatedPricesCount: number;
  unavailableCount: number;
  reducedStockCount: number;
  hasChanges: boolean;
}

export interface CartItem {
  /** Identificador único do item na sacola (ex.: `${productId}-${variantId}`) */
  id: string;
  /** ID ou slug do produto */
  productId: string;
  /** ID da variação (ProductVariant) para rastreabilidade com o estoque do back-end */
  variantId: string;
  name: string;
  category: string;
  color: string;
  colorHex: string;
  size: string;
  unitPrice: number;
  quantity: number;
  imageUrl?: string;
  imageAlt: string;
  previousUnitPrice?: number;
  availableStock?: number;
  unavailableReason?: CartItemUnavailableReason;
}

export type AddToCartInput = Omit<CartItem, "quantity" | "id"> & {
  id?: string;
};

export interface FavoriteItem {
  productId: string;
  name: string;
  category: string;
  price: number;
  imageUrl?: string;
  imageAlt: string;
  /** Campos opcionais da variante padrão para suportar transferência direta à sacola */
  variantId?: string;
  color?: string;
  colorHex?: string;
  size?: string;
}

export interface AddFavoritesToCartOptions {
  /** IDs dos produtos favoritados a enviar à sacola. Se omitido, usa todos os favoritos. */
  productIds?: string[];
  /** Regra extra de disponibilidade (ex.: estoque da variação no catálogo). */
  isAvailable?: (favorite: FavoriteItem) => boolean;
}

export interface AddFavoritesToCartResult {
  transferredCount: number;
  transferredItems: CartItem[];
  /** Favoritos que não foram para a sacola (sem variação definida ou indisponíveis). */
  pendingFavorites: FavoriteItem[];
}

export interface CartContextValue {
  items: CartItem[];
  totalCount: number;
  totalAmount: number;
  hasUnavailableItems: boolean;
  addToCart: (item: AddToCartInput, quantity?: number) => void;
  updateQuantity: (id: string, delta: number) => void;
  /** Define a quantidade exata de um item; 0 ou menos remove o item (Task #321). */
  setItemQuantity: (id: string, quantity: number) => void;
  /**
   * Troca a variação (cor/tamanho) de um item mantendo a posição na sacola. Se a nova variação
   * já estiver na sacola, as duas viram um item só com a quantidade informada (Task #321).
   * Retorna o id do item atualizado, ou null se os dados forem inválidos.
   */
  changeItemVariant: (id: string, item: AddToCartInput, quantity: number) => string | null;
  removeFromCart: (id: string) => void;
  clearCart: () => void;
  syncCartWithCatalog: (catalogProducts: CatalogProductItem[]) => CartSyncSummary;
}

export interface FavoritesContextValue {
  favorites: FavoriteItem[];
  favoritesCount: number;
  addToFavorites: (item: FavoriteItem) => void;
  removeFromFavorites: (productId: string) => void;
  toggleFavorite: (item: FavoriteItem) => void;
  isFavorite: (productId: string) => boolean;
  clearFavorites: () => void;
  /** Adiciona favoritos à sacola sem removê-los da lista de favoritos (Task #322). */
  addFavoritesToCart: (options?: AddFavoritesToCartOptions) => AddFavoritesToCartResult;
}
