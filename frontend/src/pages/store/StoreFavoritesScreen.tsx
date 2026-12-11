import { Heart, ShoppingBag, Ban } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  ColorSwatch,
  EmptyState,
  useToast,
  type BadgeVariant,
} from "../../components/ui";
import { QuickAddToBagModal } from "../../components/store/QuickAddToBagModal";
import { useFavorites } from "../../contexts/StoreContext";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { fetchPublicProducts, type CatalogProductItem } from "../../services/catalogApi";
import { useRealtimeSubscription } from "../../services/realtimeEvents";
import { formatOrderCurrencyBRL } from "../../services/whatsappOrderMessage";
import type { FavoriteItem } from "../../types/cart";

interface FavoriteAvailability {
  hasCompleteVariant: boolean;
  isProductOutOfStock: boolean;
  isVariantUnavailable: boolean;
  canAddToBag: boolean;
  badge: { label: string; variant: BadgeVariant } | null;
}

function resolveFavoriteAvailability(
  fav: FavoriteItem,
  catalogMatch: CatalogProductItem | undefined,
  hasLoadedCatalog: boolean
): FavoriteAvailability {
  const hasCompleteVariant = Boolean(
    fav.variantId?.trim() && fav.color?.trim() && fav.size?.trim()
  );
  const isHiddenOrRemoved = hasLoadedCatalog && !catalogMatch;
  const isProductOutOfStock = isHiddenOrRemoved || catalogMatch?.stockStatus === "out_of_stock";
  // Sem catálogo carregado (API fora do ar), confia no dado salvo; o back-end valida o estoque no pedido.
  const variant = catalogMatch?.variants.find((v) => v.id === fav.variantId);
  const isVariantUnavailable =
    hasCompleteVariant && Boolean(catalogMatch) && (!variant || variant.stock <= 0);

  let badge: FavoriteAvailability["badge"] = null;
  if (isHiddenOrRemoved) {
    badge = { label: "Indisponível", variant: "outOfStock" };
  } else if (catalogMatch?.stockStatus === "out_of_stock") {
    badge = { label: "Esgotado", variant: "outOfStock" };
  } else if (isVariantUnavailable) {
    badge = { label: "Tamanho/cor esgotado", variant: "outOfStock" };
  } else if (catalogMatch?.stockStatus === "low_stock") {
    badge = { label: "Últimas unidades", variant: "lowStock" };
  }

  return {
    hasCompleteVariant,
    isProductOutOfStock,
    isVariantUnavailable,
    canAddToBag: hasCompleteVariant && !isProductOutOfStock && !isVariantUnavailable,
    badge,
  };
}

/**
 * C11 — Tela de Favoritos (/favoritos)
 * Task #322 / PBI #318: cards no padrão horizontal da sacola com caixa de seleção,
 * adicionar à sacola sem tirar o item dos favoritos e sem redirecionar, e toasts de feedback.
 */
export function StoreFavoritesScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const {
    favorites,
    favoritesCount,
    addToFavorites,
    removeFromFavorites,
    clearFavorites,
    addFavoritesToCart,
  } = useFavorites();
  const [catalogById, setCatalogById] = useState<Record<string, CatalogProductItem>>({});
  const [hasLoadedCatalog, setHasLoadedCatalog] = useState(false);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [quickAddProduct, setQuickAddProduct] = useState<CatalogProductItem | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [transferNotice, setTransferNotice] = useState<{
    variant: "warning" | "success" | "info";
    title: string;
    message: string;
    showBagAction?: boolean;
  } | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadCatalogMap = useCallback(() => {
    const requestId = ++requestIdRef.current;
    fetchPublicProducts()
      .then((items) => {
        if (!isMountedRef.current || requestId !== requestIdRef.current) return;
        const indexed: Record<string, CatalogProductItem> = {};
        for (const item of items) {
          indexed[item.id] = item;
        }
        setCatalogById(indexed);
        setHasLoadedCatalog(true);
      })
      .catch(() => {
        // Mantém exibição com os dados persistidos em localStorage
      });
  }, []);

  useEffect(() => {
    loadCatalogMap();
  }, [loadCatalogMap]);

  useRealtimeSubscription("public", ["catalog.updated", "stock.updated"], loadCatalogMap, {
    debounceMs: 300,
  });

  // Seleção considera apenas favoritos que ainda existem na lista
  const selectedFavorites = useMemo(
    () => favorites.filter((fav) => selectedIds.has(fav.productId)),
    [favorites, selectedIds]
  );
  const selectedCount = selectedFavorites.length;
  const allSelected = favorites.length > 0 && selectedCount === favorites.length;

  const isAvailableForBag = (fav: FavoriteItem) =>
    resolveFavoriteAvailability(fav, catalogById[fav.productId], hasLoadedCatalog).canAddToBag;

  const goToBag = () => navigate(ROUTES.store.bag);

  const toggleSelected = (productId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    setSelectedIds(allSelected ? new Set() : new Set(favorites.map((fav) => fav.productId)));
  };

  const restoreFavorites = (items: FavoriteItem[]) => {
    for (const item of items) addToFavorites(item);
  };

  const handleRemoveOne = (fav: FavoriteItem) => {
    removeFromFavorites(fav.productId);
    showToast({
      variant: "info",
      title: "Removido dos favoritos",
      description: fav.name,
      action: { label: "Desfazer", onClick: () => addToFavorites(fav) },
    });
  };

  const handleRemoveSelected = () => {
    const removed = selectedFavorites;
    if (removed.length === 0) return;
    for (const fav of removed) removeFromFavorites(fav.productId);
    setSelectedIds(new Set());
    setTransferNotice(null);
    showToast({
      variant: "info",
      title:
        removed.length === 1
          ? "1 peça removida dos favoritos"
          : `${removed.length} peças removidas dos favoritos`,
      action: { label: "Desfazer", onClick: () => restoreFavorites(removed) },
    });
  };

  const handleClearFavorites = () => {
    const removed = favorites;
    setTransferNotice(null);
    setSelectedIds(new Set());
    clearFavorites();
    showToast({
      variant: "info",
      title: "Favoritos limpos",
      action: { label: "Desfazer", onClick: () => restoreFavorites(removed) },
    });
  };

  const handleAddOneToBag = (fav: FavoriteItem) => {
    if (!isAvailableForBag(fav)) {
      // Com o catálogo carregado, escolhe cor/tamanho ali mesmo; sem ele, vai para a página da peça
      const catalogMatch = catalogById[fav.productId];
      if (catalogMatch) setQuickAddProduct(catalogMatch);
      else navigate(`/produto/${fav.productId}`);
      return;
    }

    addFavoritesToCart({ productIds: [fav.productId], isAvailable: isAvailableForBag });
    showToast({
      variant: "success",
      title: "Adicionado à sacola",
      description: `${fav.name} • ${fav.color} • ${fav.size}`,
      action: { label: "Ver sacola", onClick: goToBag },
    });
  };

  const handleAddSelectionToBag = () => {
    if (favorites.length === 0) return;

    const result = addFavoritesToCart({
      productIds: selectedCount > 0 ? selectedFavorites.map((fav) => fav.productId) : undefined,
      isAvailable: isAvailableForBag,
    });

    if (result.transferredCount > 0) {
      setSelectedIds(new Set());
    }

    if (result.pendingFavorites.length === 0 && result.transferredCount > 0) {
      setTransferNotice(null);
      showToast({
        variant: "success",
        title:
          result.transferredCount === 1
            ? "1 peça adicionada à sacola"
            : `${result.transferredCount} peças adicionadas à sacola`,
        action: { label: "Ver sacola", onClick: goToBag },
      });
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

  const addButtonLabel =
    selectedCount > 0
      ? `Adicionar selecionados à sacola (${selectedCount})`
      : "Adicionar todos à sacola";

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
          {favorites.length > 0 &&
            (selectedCount > 0 ? (
              <Button variant="secondary" size="sm" onClick={handleRemoveSelected}>
                Remover selecionados
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={handleClearFavorites}>
                Limpar Favoritos
              </Button>
            ))}
          <Button
            variant="primary"
            size="sm"
            disabled={favorites.length === 0}
            onClick={handleAddSelectionToBag}
          >
            <ShoppingBag className="w-4 h-4" />
            {addButtonLabel}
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
              onClick={goToBag}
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
        <section aria-label="Peças favoritas" className="space-y-3">
          <Checkbox
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            onChange={handleToggleSelectAll}
            className="px-1 text-sm font-semibold text-brand-plum"
            label={
              <span>
                Selecionar todos
                {selectedCount > 0 && (
                  <span
                    data-testid="favorites-selected-count"
                    className="text-brand-muted font-normal"
                  >
                    {" "}
                    ({selectedCount} {selectedCount === 1 ? "selecionada" : "selecionadas"})
                  </span>
                )}
              </span>
            }
          />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-4">
            {favorites.map((fav) => {
              const catalogMatch = catalogById[fav.productId];
              const availability = resolveFavoriteAvailability(fav, catalogMatch, hasLoadedCatalog);
              const displayName = catalogMatch?.name ?? fav.name;
              const displayCategory = catalogMatch?.category ?? fav.category;
              const displayPrice = catalogMatch?.price ?? fav.price;
              const imageUrl = catalogMatch?.imageUrl ?? fav.imageUrl;
              const imageKey = imageUrl ? `${fav.productId}:${imageUrl}` : "";
              const showImage = Boolean(imageUrl) && !failedImages[imageKey];
              const productPath = `/produto/${fav.productId}`;
              const isSelected = selectedIds.has(fav.productId);

              return (
                <article
                  key={fav.productId}
                  data-testid={`favorite-card-${fav.productId}`}
                  className={`bg-brand-surface border rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col gap-3 transition-colors duration-150 ${
                    isSelected
                      ? "border-brand-primary/60"
                      : "border-brand-border hover:border-brand-primary/30"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <Checkbox
                      checked={isSelected}
                      onChange={() => toggleSelected(fav.productId)}
                      aria-label={`Selecionar ${fav.name}`}
                      className="-ml-1.5 shrink-0 self-center"
                    />

                    <Link
                      to={productPath}
                      aria-label={`Ver detalhes de ${fav.name}`}
                      className="shrink-0 rounded-xl"
                    >
                      {showImage ? (
                        <img
                          src={imageUrl}
                          alt={fav.imageAlt || catalogMatch?.imageAlt || fav.name}
                          onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                          className={`w-20 h-24 object-cover rounded-xl bg-brand-soft border border-brand-border ${
                            availability.isProductOutOfStock ? "grayscale opacity-65" : ""
                          }`}
                        />
                      ) : (
                        <div className="w-20 h-24 rounded-xl bg-brand-soft border border-brand-border flex flex-col items-center justify-center p-2">
                          <span className="text-[9px] font-bold uppercase text-brand-primary text-center leading-tight mb-1">
                            {fav.category}
                          </span>
                          <span className="font-editorial font-bold text-brand-plum">MM</span>
                        </div>
                      )}
                    </Link>

                    <div className="flex-1 min-w-0 space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-muted">
                        {displayCategory}
                      </p>
                      <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum leading-snug">
                        <Link to={productPath} className="hover:text-brand-primary">
                          {displayName}
                        </Link>
                      </h2>
                      {availability.hasCompleteVariant ? (
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-muted">
                          <ColorSwatch colorName={fav.color} colorHex={fav.colorHex} size="xs" />
                          <span>
                            Cor: <strong className="text-text-primary">{fav.color}</strong>
                          </span>
                          <span aria-hidden="true">•</span>
                          <span>
                            Tamanho: <strong className="text-text-primary">{fav.size}</strong>
                          </span>
                        </div>
                      ) : (
                        <p className="text-xs text-brand-muted">
                          Selecione tamanho e cor na página do produto
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="font-editorial text-lg font-bold text-brand-plum">
                          {formatOrderCurrencyBRL(displayPrice)}
                        </span>
                        {availability.badge && (
                          <Badge variant={availability.badge.variant}>
                            {availability.badge.label}
                          </Badge>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleRemoveOne(fav)}
                      aria-label={`Remover ${fav.name} dos favoritos`}
                      aria-pressed={true}
                      className="touch-target -mr-1.5 -mt-1 shrink-0 rounded-full inline-flex items-center justify-center text-brand-primary hover:bg-brand-soft transition-colors cursor-pointer"
                    >
                      <Heart className="w-4 h-4 fill-brand-primary" />
                    </button>
                  </div>

                  {availability.isProductOutOfStock ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      fullWidth
                      disabled
                      leftIcon={<Ban className="w-4 h-4" />}
                    >
                      {hasLoadedCatalog && !catalogMatch
                        ? "Indisponível no catálogo"
                        : "Indisponível"}
                    </Button>
                  ) : (
                    <Button
                      variant={availability.canAddToBag ? "primary" : "secondary"}
                      size="sm"
                      fullWidth
                      leftIcon={<ShoppingBag className="w-4 h-4" />}
                      onClick={() => handleAddOneToBag(fav)}
                    >
                      {availability.canAddToBag ? "Adicionar à sacola" : "Escolher tamanho e cor"}
                    </Button>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      <QuickAddToBagModal product={quickAddProduct} onClose={() => setQuickAddProduct(null)} />
    </div>
  );
}
