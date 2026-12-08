import { Heart, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Button, EmptyState, ProductCard } from "../../components/ui";
import { useCart, useFavorites } from "../../contexts/StoreContext";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { fetchPublicProducts, type CatalogProductItem } from "../../services/catalogApi";

/**
 * C11 — Tela de Favoritos (/favoritos)
 */
export function StoreFavoritesScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const { favorites, favoritesCount, removeFromFavorites, clearFavorites, moveAllFavoritesToCart } =
    useFavorites();
  const { addToCart } = useCart();
  const [catalogById, setCatalogById] = useState<Record<string, CatalogProductItem>>({});
  const [transferNotice, setTransferNotice] = useState<{
    variant: "warning" | "success" | "info";
    title: string;
    message: string;
    showBagAction?: boolean;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetchPublicProducts()
      .then((items) => {
        if (!active) return;
        const indexed: Record<string, CatalogProductItem> = {};
        for (const item of items) {
          indexed[item.id] = item;
        }
        setCatalogById(indexed);
      })
      .catch(() => {
        // Mantém exibição com os dados persistidos em localStorage
      });
    return () => {
      active = false;
    };
  }, []);

  const handleClearFavorites = () => {
    setTransferNotice(null);
    clearFavorites();
  };

  const handleAddAllToBag = () => {
    if (favorites.length === 0) return;

    const result = moveAllFavoritesToCart();

    if (result.pendingFavorites.length === 0 && result.transferredCount > 0) {
      setTransferNotice(null);
      navigate(ROUTES.store.bag);
      return;
    }

    if (result.transferredCount > 0 && result.pendingFavorites.length > 0) {
      setTransferNotice({
        variant: "warning",
        title: `${result.transferredCount} peça(s) adicionada(s) à sacola`,
        message: `${result.pendingFavorites.length} peça(s) ainda precisa(m) da escolha de tamanho e cor (ou está(ão) sem estoque) antes de ir para a sacola.`,
        showBagAction: true,
      });
      return;
    }

    setTransferNotice({
      variant: "warning",
      title: "Escolha o tamanho e a cor antes de adicionar",
      message:
        "As peças favoritadas precisam ter uma variação disponível selecionada. Abra o produto desejado para escolher cor e tamanho.",
      showBagAction: false,
    });
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-brand-soft/60 border border-brand-border rounded-2xl p-5 sm:p-7 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 rounded-full bg-brand-blush text-brand-primary inline-flex items-center justify-center shrink-0">
            <Heart className="w-5 h-5 fill-brand-primary" />
          </span>
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-brand-plum">
              {descriptor.title}
            </h1>
            <p className="text-xs sm:text-sm text-brand-muted">
              Peças que você se apaixonou{" "}
              <strong data-testid="favorites-saved-count" className="text-brand-primary">
                ({favoritesCount} {favoritesCount === 1 ? "peça salva" : "peças salvas"} neste
                aparelho)
              </strong>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {favorites.length > 0 && (
            <Button variant="secondary" size="sm" onClick={handleClearFavorites}>
              Limpar Favoritos
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            disabled={favorites.length === 0}
            onClick={handleAddAllToBag}
          >
            <ShoppingBag className="w-4 h-4" />
            Adicionar todos à sacola
          </Button>
        </div>
      </div>

      {transferNotice && (
        <Alert
          variant={transferNotice.variant}
          title={transferNotice.title}
          onClose={() => setTransferNotice(null)}
        >
          <span>{transferNotice.message}</span>
          {transferNotice.showBagAction && (
            <button
              type="button"
              onClick={() => navigate(ROUTES.store.bag)}
              className="font-bold underline text-brand-primary ml-2 cursor-pointer"
            >
              Ir para a Sacola →
            </button>
          )}
        </Alert>
      )}

      {favorites.length === 0 ? (
        <EmptyState
          title="Sua lista de desejos está vazia"
          description="Toque no coração das peças que você mais gostar no catálogo para salvá-las aqui."
          actionLabel="Explorar Coleção"
          onAction={() => navigate(ROUTES.store.catalog)}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {favorites.map((fav) => {
            const catalogMatch = catalogById[fav.productId];
            const hasCompleteVariant = Boolean(
              fav.variantId?.trim() && fav.color?.trim() && fav.size?.trim()
            );
            const isOutOfStock = catalogMatch?.stockStatus === "out_of_stock";

            const cardSubtitle =
              catalogMatch?.subtitle ??
              (hasCompleteVariant
                ? `Cor ${fav.color} • Tamanho ${fav.size}`
                : "Selecione tamanho e cor na página do produto");

            const cardSizes = catalogMatch?.sizes ?? (fav.size ? [fav.size] : undefined);
            const cardColors = catalogMatch?.colors ?? (fav.colorHex ? [fav.colorHex] : undefined);

            const handleCardAction = () => {
              if (hasCompleteVariant && fav.variantId && fav.color && fav.size && !isOutOfStock) {
                addToCart(
                  {
                    productId: fav.productId,
                    variantId: fav.variantId,
                    name: fav.name,
                    category: fav.category,
                    color: fav.color,
                    colorHex: fav.colorHex || "#23101B",
                    size: fav.size,
                    unitPrice: fav.price,
                    imageUrl: fav.imageUrl,
                    imageAlt: fav.imageAlt,
                  },
                  1
                );
                removeFromFavorites(fav.productId);
                navigate(ROUTES.store.bag);
                return;
              }

              navigate(`/produto/${fav.productId}`);
            };

            return (
              <ProductCard
                key={fav.productId}
                id={fav.productId}
                name={fav.name}
                category={fav.category}
                subtitle={cardSubtitle}
                price={fav.price}
                installmentText={catalogMatch?.installmentText}
                imageUrl={fav.imageUrl ?? catalogMatch?.imageUrl}
                imageAlt={fav.imageAlt || catalogMatch?.imageAlt || fav.name}
                sizes={cardSizes}
                colors={cardColors}
                badgeText={catalogMatch?.badgeText}
                stockStatus={catalogMatch?.stockStatus ?? "available"}
                isFavorite={true}
                onToggleFavorite={(id) => removeFromFavorites(id)}
                onCardClick={(id) => navigate(`/produto/${id}`)}
                actionLabel={
                  hasCompleteVariant && !isOutOfStock
                    ? "Adicionar à sacola"
                    : "Escolher tamanho e cor"
                }
                onAction={handleCardAction}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
