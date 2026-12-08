import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../components/ui";
import { useFavorites } from "../contexts/StoreContext";
import { ROUTES } from "../routes/routes.config";
import type { FavoriteItem } from "../types/cart";

/**
 * Favorita/desfavorita uma peça e mostra o toast de feedback (Task #322 / PBI #318).
 * - Ao favoritar: "Adicionado aos favoritos" com atalho "Ver favoritos".
 * - Ao desfavoritar: "Removido dos favoritos" com "Desfazer".
 *
 * Reutilizável em qualquer tela da loja (vitrine, catálogo, página do produto).
 */
export function useFavoriteToggle(): (item: FavoriteItem) => void {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { isFavorite, toggleFavorite, addToFavorites } = useFavorites();

  return useCallback(
    (item: FavoriteItem) => {
      const wasFavorite = isFavorite(item.productId);
      toggleFavorite(item);

      if (wasFavorite) {
        showToast({
          variant: "info",
          title: "Removido dos favoritos",
          description: item.name,
          action: { label: "Desfazer", onClick: () => addToFavorites(item) },
        });
        return;
      }

      showToast({
        variant: "success",
        title: "Adicionado aos favoritos",
        description: item.name,
        action: { label: "Ver favoritos", onClick: () => navigate(ROUTES.store.favorites) },
      });
    },
    [addToFavorites, isFavorite, navigate, showToast, toggleFavorite]
  );
}
