import {
  Ban,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Heart,
  MessageCircle,
  Ruler,
  ShoppingBag,
  Truck,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { QuickAddToBagModal } from "../../components/store/QuickAddToBagModal";
import {
  Alert,
  Badge,
  Button,
  ColorSwatch,
  EmptyState,
  ProductCard,
  QuantityStepper,
  useToast,
  type ProductStockStatus,
} from "../../components/ui";
import { useCart, useFavorites } from "../../contexts/StoreContext";
import { useFavoriteToggle } from "../../hooks/useFavoriteToggle";
import { pulse } from "../../hooks/useMotion";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { findRelatedProducts } from "../../services/relatedProducts";
import { resolveStoreWhatsAppNumber } from "../../services/whatsappOrderMessage";
import {
  fetchStoreProductVariants,
  getFallbackProductVariants,
  getProductColorsAvailability,
  getSizesAvailabilityForColor,
  type StoreProductVariant,
} from "../../services/availability";
import {
  fetchPublicProductDetail,
  fetchPublicProducts,
  mapCatalogProductToFavorite,
  resolveProductGalleryImages,
  type CatalogProductImage,
  type CatalogProductItem,
  type PublicProductDetailResult,
} from "../../services/catalogApi";
import { useRealtimeSubscription } from "../../services/realtimeEvents";

export interface StoreCatalogPreviewItem {
  id: string;
  category: string;
  categorySlug?: string | null;
  name: string;
  subtitle: string;
  description?: string | null;
  price: number;
  imageUrl?: string;
  imageAlt?: string;
  images?: CatalogProductImage[];
  sizes: string[];
  colors: string[];
  colorNames: string[];
  badgeText?: string;
  stockStatus: ProductStockStatus;
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function StoreProductDetailScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const params = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { addToCart } = useCart();
  const { isFavorite } = useFavorites();
  // Favoritar com toast de feedback (Task #322)
  const toggleFavorite = useFavoriteToggle();
  const [apiDetailMap, setApiDetailMap] = useState<Record<string, PublicProductDetailResult>>({});
  const [apiVariantsMap, setApiVariantsMap] = useState<Record<string, StoreProductVariant[]>>({});
  const [relatedPool, setRelatedPool] = useState<CatalogProductItem[]>([]);
  const [activeImageState, setActiveImageState] = useState<{ productId: string; index: number }>({
    productId: "",
    index: 0,
  });

  const targetId = params.id ?? "";
  const detailRequestIdRef = useRef(0);
  const realtimeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (realtimeTimerRef.current) {
        clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
    };
  }, []);

  const loadProductDetail = useCallback((productId: string, silent: boolean) => {
    if (!productId) return;
    const requestId = ++detailRequestIdRef.current;

    fetchPublicProductDetail(productId)
      .then((detailResult) => {
        if (!isMountedRef.current || requestId !== detailRequestIdRef.current) return;
        if (silent && detailResult.status === "error") return;

        setApiDetailMap((prev) => ({ ...prev, [productId]: detailResult }));
        if (detailResult.status === "not_found") {
          setApiVariantsMap((prev) => {
            if (!(productId in prev)) return prev;
            const next = { ...prev };
            delete next[productId];
            return next;
          });
          return;
        }
        if (detailResult.status === "ok" && detailResult.product) {
          setApiVariantsMap((prev) => ({
            ...prev,
            [productId]: detailResult.product!.variants,
          }));
        }
      })
      .catch(() => {
        // Mantém estado local caso falhe
      });

    fetchStoreProductVariants(productId)
      .then((loaded) => {
        if (!isMountedRef.current || requestId !== detailRequestIdRef.current) return;
        if (loaded.length > 0) {
          setApiVariantsMap((prev) => ({ ...prev, [productId]: loaded }));
        }
      })
      .catch(() => {
        // Mantém fallback local
      });
  }, []);

  useEffect(() => {
    loadProductDetail(targetId, false);
  }, [targetId, loadProductDetail]);

  useRealtimeSubscription(
    "public",
    ["catalog.updated", "stock.updated"],
    (event) => {
      if (!targetId) return;
      const eventProductId = "productId" in event.payload ? event.payload.productId : undefined;
      if (eventProductId && eventProductId !== targetId) return;

      if (realtimeTimerRef.current) {
        clearTimeout(realtimeTimerRef.current);
      }
      realtimeTimerRef.current = setTimeout(() => {
        realtimeTimerRef.current = null;
        loadProductDetail(targetId, true);
      }, 250);
    },
    { debounceMs: 0, enabled: Boolean(targetId) }
  );

  useEffect(() => {
    let active = true;
    fetchPublicProducts()
      .then((items) => {
        if (active) {
          setRelatedPool(items);
        }
      })
      .catch(() => {
        // Produtos relacionados são opcionais
      });
    return () => {
      active = false;
    };
  }, []);

  const detailResult = apiDetailMap[targetId];
  const product: StoreCatalogPreviewItem | null = detailResult?.product ?? null;
  const fallbackProductId = product?.id ?? targetId;

  const variants = useMemo(() => {
    if (apiVariantsMap[fallbackProductId] && apiVariantsMap[fallbackProductId].length > 0) {
      return apiVariantsMap[fallbackProductId];
    }
    if (detailResult?.product?.variants && detailResult.product.variants.length > 0) {
      return detailResult.product.variants;
    }
    return getFallbackProductVariants(fallbackProductId);
  }, [apiVariantsMap, detailResult, fallbackProductId]);

  const galleryImages = useMemo(
    () => (product ? resolveProductGalleryImages(product) : []),
    [product]
  );

  const safeImageIndex =
    product &&
    activeImageState.productId === product.id &&
    activeImageState.index >= 0 &&
    activeImageState.index < galleryImages.length
      ? activeImageState.index
      : 0;
  const activeImage = galleryImages[safeImageIndex] ?? null;

  const colorOptions = useMemo(() => getProductColorsAvailability(variants), [variants]);

  const firstAvailableColor =
    colorOptions.find((c) => c.availability.available)?.color ?? colorOptions[0]?.color ?? "Preto";

  const [selectedColorState, setSelectedColorState] = useState<{
    productId: string;
    color: string;
  }>({ productId: "", color: "" });
  const selectedColor =
    selectedColorState.productId === targetId ? selectedColorState.color : firstAvailableColor;

  const effectiveColor = colorOptions.some(
    (c) => c.color === selectedColor && c.availability.available
  )
    ? selectedColor
    : firstAvailableColor;

  const sizeOptions = useMemo(
    () => getSizesAvailabilityForColor(variants, effectiveColor),
    [variants, effectiveColor]
  );

  const firstAvailableSize =
    sizeOptions.find((s) => s.availability.available)?.size ?? sizeOptions[0]?.size ?? "P";

  const [selectedSizeState, setSelectedSizeState] = useState<{
    productId: string;
    size: string;
  }>({ productId: "", size: "" });
  const [qtyState, setQtyState] = useState<{ productId: string; value: number }>({
    productId: "",
    value: 1,
  });
  const [quickAddProduct, setQuickAddProduct] = useState<CatalogProductItem | null>(null);
  const { showToast } = useToast();

  const selectedSize =
    selectedSizeState.productId === targetId ? selectedSizeState.size : firstAvailableSize;
  const qty = qtyState.productId === targetId ? qtyState.value : 1;

  const effectiveSize = sizeOptions.some((s) => s.size === selectedSize && s.availability.available)
    ? selectedSize
    : firstAvailableSize;

  const activeColorOption =
    colorOptions.find((c) => c.color === effectiveColor) ?? colorOptions[0] ?? null;
  const activeSizeOption =
    sizeOptions.find((s) => s.size === effectiveSize) ?? sizeOptions[0] ?? null;
  const canAddToBag = Boolean(activeSizeOption && activeSizeOption.availability.available);
  const maxSelectableQty = activeSizeOption ? Math.max(1, activeSizeOption.stock) : 1;
  const effectiveQty = canAddToBag ? Math.min(qty, maxSelectableQty) : 0;

  const colorImageIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    galleryImages.forEach((img, idx) => {
      if (img.color) {
        const key = img.color.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, idx);
        }
      }
    });
    return map;
  }, [galleryImages]);

  const relatedProducts = useMemo(
    () => (product ? findRelatedProducts(relatedPool, product, { limit: 4 }) : []),
    [product, relatedPool]
  );

  // Faixa fixa de compra no celular: aparece enquanto o botão principal está fora da tela (Task #350)
  const mainCtaRef = useRef<HTMLDivElement>(null);
  const [isMainCtaOffscreen, setIsMainCtaOffscreen] = useState(false);
  const hasProduct = Boolean(product);
  useEffect(() => {
    const target = mainCtaRef.current;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setIsMainCtaOffscreen(!entry.isIntersecting)
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasProduct]);

  if (!product) {
    if (!detailResult) {
      return (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-6">
          <div className="flex items-center justify-between">
            <span className="text-xs text-brand-muted">Home › Catálogo</span>
            <Badge variant="blush">{descriptor.title}</Badge>
          </div>
          <div
            data-testid="product-detail-loading"
            className="bg-brand-surface border border-brand-border rounded-2xl p-10 text-center text-sm text-brand-muted"
          >
            Carregando detalhes da peça...
          </div>
        </div>
      );
    }

    return (
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate(ROUTES.store.catalog)}
            className="text-xs text-brand-primary font-semibold hover:underline cursor-pointer"
          >
            ← Voltar para o Catálogo
          </button>
          <Badge variant="blush">{descriptor.title}</Badge>
        </div>

        <Alert variant="error" title="Produto indisponível ou não encontrado">
          {detailResult.errorMessage ??
            "Não foi possível localizar esta peça no catálogo ativo da loja."}
        </Alert>

        <EmptyState
          title="Não encontramos esta peça"
          description="Este produto pode ter sido ocultado do catálogo ou o endereço informado não existe."
          actionLabel="Voltar ao Catálogo"
          onAction={() => navigate(ROUTES.store.catalog)}
        />
      </div>
    );
  }

  const questionPieceLabel = activeSizeOption
    ? `${product.name} (${effectiveColor}, Tam ${effectiveSize})`
    : `${product.name} (${effectiveColor})`;
  const questionWhatsAppUrl = `https://wa.me/${resolveStoreWhatsAppNumber()}?text=${encodeURIComponent(
    `Olá, Menina Mulher Lingerie! Tenho uma dúvida sobre a peça ${questionPieceLabel}: `
  )}`;

  // Volta para a tela anterior da loja (mantendo a rolagem); aberto por link direto, vai ao catálogo
  const handleGoBack = () => {
    if (location.key !== "default") {
      navigate(-1);
      return;
    }
    navigate(ROUTES.store.catalog);
  };

  const handleSelectImage = (index: number) => {
    setActiveImageState({ productId: product.id, index });
  };

  const handlePrevImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveImageState({
      productId: product.id,
      index: (safeImageIndex - 1 + galleryImages.length) % galleryImages.length,
    });
  };

  const handleNextImage = () => {
    if (galleryImages.length <= 1) return;
    setActiveImageState({
      productId: product.id,
      index: (safeImageIndex + 1) % galleryImages.length,
    });
  };

  const handleSelectColor = (color: string, available: boolean) => {
    if (!available) return;
    setSelectedColorState({ productId: targetId, color });
    setQtyState({ productId: targetId, value: 1 });
    const matchedImageIdx = colorImageIndexMap.get(color.trim().toLowerCase());
    if (matchedImageIdx !== undefined) {
      setActiveImageState({ productId: product.id, index: matchedImageIdx });
    }
  };

  const handleToggleProductFavorite = () => {
    toggleFavorite({
      productId: product.id,
      name: product.name,
      category: product.category,
      price: product.price,
      imageUrl: activeImage?.url ?? product.imageUrl,
      imageAlt: activeImage?.altText ?? product.imageAlt ?? product.name,
      ...(activeSizeOption && activeSizeOption.availability.available
        ? {
            variantId: activeSizeOption.id,
            color: effectiveColor,
            colorHex: activeColorOption?.colorHex ?? "#23101B",
            size: effectiveSize,
          }
        : {}),
    });
  };

  const handleSelectSize = (size: string, available: boolean) => {
    if (!available) return;
    setSelectedSizeState({ productId: targetId, size });
    setQtyState({ productId: targetId, value: 1 });
  };

  const handleAddToBag = () => {
    if (!canAddToBag || !activeSizeOption || effectiveQty <= 0) return;

    addToCart(
      {
        productId: product.id,
        variantId: activeSizeOption.id,
        name: product.name,
        category: product.category,
        color: effectiveColor,
        colorHex: activeColorOption?.colorHex ?? "#23101B",
        size: effectiveSize,
        unitPrice: product.price,
        imageUrl: activeImage?.url ?? product.imageUrl,
        imageAlt: activeImage?.altText ?? product.imageAlt ?? product.name,
      },
      effectiveQty
    );

    showToast({
      variant: "success",
      title: "Adicionado à sacola",
      description: `${effectiveQty}x ${product.name} • ${effectiveColor} • ${effectiveSize}`,
      action: { label: "Ver sacola", onClick: () => navigate(ROUTES.store.bag) },
    });
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-10">
      {/* Voltar + Trilha de Navegação */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          data-testid="product-back-button"
          onClick={handleGoBack}
          className="touch-target shrink-0 inline-flex items-center gap-1 pl-2 pr-3.5 rounded-full border border-brand-primary/40 bg-brand-blush/60 text-sm font-bold text-brand-primary-hover shadow-xs hover:bg-brand-primary hover:border-brand-primary hover:text-white transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          Voltar
        </button>
        <nav
          aria-label="Navegação estrutural"
          className="min-w-0 text-xs text-brand-muted flex flex-wrap items-center gap-1.5"
        >
          <button
            type="button"
            onClick={() => navigate(ROUTES.store.home)}
            className="hover:text-brand-primary transition-colors cursor-pointer"
          >
            Home
          </button>
          <span aria-hidden="true">›</span>
          <button
            type="button"
            onClick={() =>
              navigate(
                product.categorySlug ? `/categoria/${product.categorySlug}` : ROUTES.store.catalog
              )
            }
            className="hover:text-brand-primary transition-colors cursor-pointer"
          >
            {product.category}
          </button>
          <span aria-hidden="true">›</span>
          <span className="font-medium text-brand-plum">{product.name}</span>
        </nav>
      </div>

      {/* Grid Principal do Produto: Galeria à Esquerda + Seleção à Direita */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Galeria Interativa de Fotos (RF04, RNF01, RNF07 — PBI #22) */}
        <div data-testid="product-detail-gallery" className="lg:col-span-7 space-y-3.5">
          <div className="m-zoom aspect-3/4 rounded-2xl bg-brand-soft border border-brand-border/60 p-4 sm:p-5 flex flex-col justify-between relative overflow-hidden group">
            {activeImage && (
              // key: a troca de foto remonta a imagem e faz o fade de 200ms (Task #323)
              <img
                key={activeImage.url}
                data-testid="gallery-main-image"
                src={activeImage.url}
                alt={activeImage.altText}
                className="m-swap m-zoom-img absolute inset-0 w-full h-full object-cover"
              />
            )}

            <div className="relative z-10 flex items-start justify-end">
              <button
                type="button"
                data-testid="product-detail-favorite-btn"
                onClick={(e) => {
                  pulse(e.currentTarget.firstElementChild, "heart");
                  handleToggleProductFavorite();
                }}
                aria-pressed={isFavorite(product.id)}
                aria-label={
                  isFavorite(product.id)
                    ? `Remover ${product.name} dos favoritos`
                    : `Adicionar ${product.name} aos favoritos`
                }
                className="touch-target min-w-11 min-h-11 rounded-full bg-white/90 backdrop-blur-sm border border-brand-border/70 inline-flex items-center justify-center text-brand-primary shadow-xs hover:bg-white transition-colors duration-150 cursor-pointer"
              >
                <Heart
                  className={`w-5 h-5 ${isFavorite(product.id) ? "fill-brand-primary" : ""}`}
                />
              </button>
            </div>

            {galleryImages.length > 1 && (
              <div className="relative z-10 my-auto flex items-center justify-between gap-2 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity duration-200">
                <button
                  type="button"
                  data-testid="gallery-prev-btn"
                  aria-label="Foto anterior"
                  onClick={handlePrevImage}
                  className="m-press min-w-11 min-h-11 touch-target rounded-full bg-white/90 backdrop-blur-sm border border-brand-border/70 text-brand-plum hover:bg-white hover:text-brand-primary inline-flex items-center justify-center shadow-xs cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  data-testid="gallery-next-btn"
                  aria-label="Próxima foto"
                  onClick={handleNextImage}
                  className="m-press min-w-11 min-h-11 touch-target rounded-full bg-white/90 backdrop-blur-sm border border-brand-border/70 text-brand-plum hover:bg-white hover:text-brand-primary inline-flex items-center justify-center shadow-xs cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            )}

            {!activeImage && (
              <div className="relative z-10 my-auto text-center space-y-2 py-12">
                <span className="w-20 h-20 rounded-full bg-brand-blush text-brand-primary font-editorial text-3xl font-bold inline-flex items-center justify-center shadow-xs">
                  MM
                </span>
                <p className="font-editorial text-2xl font-bold text-brand-plum">{product.name}</p>
              </div>
            )}

            {galleryImages.length > 1 && (
              <div
                data-testid="gallery-dots"
                role="tablist"
                aria-label="Indicador de fotos do produto"
                className="relative z-10 flex items-center justify-center gap-1.5 pt-2"
              >
                {galleryImages.map((img, index) => {
                  const isCurrent = safeImageIndex === index;
                  return (
                    <button
                      key={img.id}
                      type="button"
                      role="tab"
                      data-testid={`gallery-dot-${index}`}
                      aria-label={`Ir para foto ${index + 1} de ${galleryImages.length}`}
                      aria-selected={isCurrent}
                      onClick={() => handleSelectImage(index)}
                      className={`h-2 rounded-full transition-colors duration-150 cursor-pointer ${
                        isCurrent
                          ? "w-5 bg-brand-primary shadow-xs"
                          : "w-2 bg-white/80 hover:bg-white border border-brand-border/60"
                      }`}
                    />
                  );
                })}
              </div>
            )}
          </div>

          {/* Miniaturas Clicáveis (Thumbnails >= 44px — RNF07) */}
          {galleryImages.length > 1 && (
            <div
              role="group"
              aria-label="Miniaturas de fotos do produto"
              className="flex flex-wrap items-center gap-2.5"
            >
              {galleryImages.map((img, index) => {
                const isCurrent = safeImageIndex === index;
                return (
                  <button
                    key={img.id}
                    type="button"
                    data-testid={`gallery-thumbnail-${index}`}
                    aria-label={`Ver foto ${index + 1}: ${img.altText}`}
                    aria-pressed={isCurrent}
                    onClick={() => handleSelectImage(index)}
                    className={`m-press min-w-14 min-h-14 w-16 h-20 touch-target rounded-xl overflow-hidden border relative cursor-pointer ${
                      isCurrent
                        ? "border-2 border-brand-primary ring-2 ring-brand-primary/25 shadow-xs"
                        : "border-brand-border opacity-75 hover:opacity-100 hover:border-brand-primary/50"
                    }`}
                  >
                    <img
                      src={img.url}
                      alt={img.altText}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Coluna Direita: Layout limpo sem blocos aninhados */}
        <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-6">
          {/* Categoria, Título e Preço */}
          <div className="space-y-3">
            <div className="space-y-1">
              <span className="text-xs font-semibold uppercase tracking-wider text-brand-muted">
                {product.category}
              </span>
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-brand-plum leading-tight">
                {product.name}
              </h1>
            </div>

            <div className="pt-1">
              <p className="text-[2rem] sm:text-[2.25rem] font-semibold tabular-nums tracking-tight text-brand-plum leading-none">
                {formatBRL(product.price)}
              </p>
            </div>

            {/* Entrega e pagamento junto ao preço (Task #350) */}
            <ul
              data-testid="product-purchase-info"
              className="flex flex-wrap gap-2 list-none p-0 m-0 text-xs text-text-primary"
            >
              <li className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-brand-soft">
                <Truck className="w-3.5 h-3.5 text-brand-primary" aria-hidden="true" />
                Entrega em Belo Jardim e região
              </li>
              <li className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-brand-soft">
                <CreditCard className="w-3.5 h-3.5 text-brand-primary" aria-hidden="true" />
                Pix, cartão ou link de pagamento
              </li>
            </ul>
          </div>

          {/* Seletor de Cor (foto vertical quando vinculada, ou swatch quando sem foto) */}
          <div className="space-y-2.5">
            <p className="text-sm text-brand-muted">
              Cor: <strong className="font-semibold text-text-primary">{effectiveColor}</strong>
            </p>

            <div className="flex flex-wrap items-stretch gap-2.5">
              {colorOptions.map((c) => {
                const isSelected = effectiveColor === c.color && c.availability.available;
                const isOut = !c.availability.available;
                const colorImageIdx = colorImageIndexMap.get(c.color.trim().toLowerCase());
                const colorImage =
                  colorImageIdx !== undefined ? galleryImages[colorImageIdx] : undefined;

                if (colorImage) {
                  return (
                    <button
                      key={c.color}
                      type="button"
                      disabled={isOut}
                      aria-disabled={isOut}
                      aria-pressed={isSelected}
                      aria-label={`Cor ${c.color} - ${c.availability.label}`}
                      onClick={() => handleSelectColor(c.color, c.availability.available)}
                      className={`m-press w-20 p-1.5 rounded-xl border flex flex-col items-center gap-1.5 ${
                        isOut
                          ? "bg-brand-soft border-dashed border-brand-border text-brand-muted opacity-50 cursor-not-allowed line-through"
                          : isSelected
                            ? "bg-brand-surface border-2 border-brand-plum text-brand-plum cursor-pointer"
                            : "m-zoom bg-brand-surface border-brand-border text-text-primary hover:border-brand-plum/50 cursor-pointer"
                      }`}
                    >
                      <div className="w-full aspect-square rounded-lg overflow-hidden bg-brand-soft">
                        <img
                          src={colorImage.url}
                          alt={colorImage.altText}
                          className="m-zoom-img w-full h-full object-cover"
                        />
                      </div>
                      <span className="text-[11px] font-medium leading-tight truncate w-full text-center">
                        {c.color}
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={c.color}
                    type="button"
                    disabled={isOut}
                    aria-disabled={isOut}
                    aria-pressed={isSelected}
                    aria-label={`Cor ${c.color} - ${c.availability.label}`}
                    onClick={() => handleSelectColor(c.color, c.availability.available)}
                    className={`m-press min-h-11 px-3.5 py-2 rounded-xl border inline-flex items-center gap-2 ${
                      isOut
                        ? "bg-brand-soft border-dashed border-brand-border text-brand-muted opacity-55 cursor-not-allowed line-through"
                        : isSelected
                          ? "bg-brand-surface border-2 border-brand-primary text-brand-plum cursor-pointer"
                          : "bg-brand-surface border-brand-border text-text-primary hover:border-brand-primary/60 cursor-pointer"
                    }`}
                  >
                    <ColorSwatch colorName={c.color} colorHex={c.colorHex} size="md" />
                    <span className="text-xs font-semibold">{c.color}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Seletor de Tamanho compacto e limpo */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-brand-muted">
                Tamanho:{" "}
                <strong className="font-semibold text-text-primary">
                  {activeSizeOption ? activeSizeOption.size : "Indisponível"}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => navigate(ROUTES.store.sizeGuide)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand-primary hover:underline cursor-pointer"
              >
                <Ruler className="w-3.5 h-3.5" /> Guia de Medidas
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sizeOptions.map((item) => {
                const isSelected = effectiveSize === item.size && item.availability.available;
                const isOut = !item.availability.available;

                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`size-option-${item.size}`}
                    disabled={isOut}
                    aria-disabled={isOut}
                    aria-pressed={isSelected}
                    aria-label={`Tamanho ${item.size} - ${item.availability.label}${
                      item.availability.available ? ` (${item.stock} un.)` : ""
                    }`}
                    onClick={() => handleSelectSize(item.size, item.availability.available)}
                    className={`m-press min-w-12 min-h-11 touch-target px-4 py-2 rounded-xl border inline-flex items-center justify-center text-sm font-semibold tabular-nums ${
                      isOut
                        ? "bg-transparent border-dashed border-brand-border text-brand-muted opacity-45 line-through cursor-not-allowed"
                        : isSelected
                          ? "bg-brand-plum text-white border-brand-plum cursor-pointer"
                          : "bg-brand-surface text-text-primary border-brand-border hover:border-brand-plum/60 cursor-pointer"
                    }`}
                  >
                    {item.size}
                  </button>
                );
              })}
            </div>

            {/* Status discreto da variação selecionada (sem caixa) */}
            {activeSizeOption && (
              <div
                data-testid="selected-variation-status"
                className="flex flex-wrap items-center gap-2 text-xs text-brand-muted pt-0.5"
              >
                {activeSizeOption.availability.status !== "available" && (
                  <Badge variant={activeSizeOption.availability.badgeVariant} dot>
                    {activeSizeOption.availability.label}
                  </Badge>
                )}
                {activeSizeOption.availability.available && (
                  <span>
                    {activeSizeOption.stock}{" "}
                    {activeSizeOption.stock === 1 ? "unidade disponível" : "unidades disponíveis"}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Quantidade + Botão Adicionar à Sacola */}
          <div
            ref={mainCtaRef}
            className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1"
          >
            <div className="self-start sm:self-auto">
              <QuantityStepper
                value={effectiveQty}
                min={1}
                max={maxSelectableQty}
                disabled={!canAddToBag}
                inputTestId="detail-selected-qty"
                onChange={(next) => setQtyState({ productId: targetId, value: next })}
              />
            </div>

            <Button
              variant={canAddToBag ? "primary" : "secondary"}
              fullWidth
              disabled={!canAddToBag}
              leftIcon={
                canAddToBag ? <ShoppingBag className="w-4 h-4" /> : <Ban className="w-4 h-4" />
              }
              onClick={handleAddToBag}
            >
              {canAddToBag ? "Adicionar à sacola" : "Variação Esgotada — Indisponível"}
            </Button>
          </div>

          {/* Dúvida sobre a peça direto no WhatsApp, já citando a peça escolhida (Task #350) */}
          <a
            href={questionWhatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="product-question-whatsapp"
            className="touch-target flex items-center justify-center gap-2 px-4 rounded-xl border-[1.5px] border-dashed border-brand-primary/60 text-sm font-semibold text-brand-primary-hover no-underline hover:bg-brand-soft transition-colors"
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            Dúvida sobre esta peça? Pergunte no WhatsApp
          </a>

          {/* Descrição do Produto */}
          <div className="pt-5 border-t border-brand-border space-y-2">
            <h2 className="text-sm font-semibold text-brand-plum">Descrição</h2>
            <p
              data-testid="product-detail-description"
              className="text-sm text-text-secondary leading-relaxed whitespace-pre-line"
            >
              {product.description?.trim() || product.subtitle}
            </p>
          </div>
        </div>
      </section>

      {/* Seção de Produtos Relacionados */}
      {relatedProducts.length > 0 && (
        <section
          data-testid="related-products-section"
          aria-labelledby="related-products-heading"
          className="pt-6 border-t border-brand-border space-y-5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2
              id="related-products-heading"
              className="font-editorial text-xl sm:text-2xl font-bold text-brand-plum"
            >
              Você também pode gostar
            </h2>
            <button
              type="button"
              onClick={() => navigate(ROUTES.store.catalog)}
              className="text-xs font-semibold text-brand-primary hover:underline cursor-pointer"
            >
              Ver catálogo →
            </button>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {relatedProducts.map((item) => (
              <ProductCard
                key={item.id}
                id={item.id}
                name={item.name}
                category={item.category}
                price={item.price}
                imageUrl={item.imageUrl}
                imageAlt={item.imageAlt}
                sizes={item.sizes}
                colors={item.colors}
                stockStatus={item.stockStatus}
                isFavorite={isFavorite(item.id)}
                onToggleFavorite={() => toggleFavorite(mapCatalogProductToFavorite(item))}
                onCardClick={(id) => navigate(`/produto/${id}`)}
                actionLabel="Adicionar à sacola"
                onAction={() => setQuickAddProduct(item)}
              />
            ))}
          </div>
        </section>
      )}

      {isMainCtaOffscreen && (
        <div
          data-testid="product-sticky-bar"
          className="m-bar-in md:hidden fixed inset-x-0 bottom-0 z-30 bg-brand-surface border-t border-brand-border shadow-[0_-6px_16px_rgba(82,1,57,0.08)] px-4 py-2.5 flex items-center gap-3"
        >
          <div className="min-w-0">
            <p className="text-[11px] text-brand-muted leading-tight truncate">
              {canAddToBag ? `${effectiveSize} · ${effectiveColor}` : "Variação indisponível"}
            </p>
            <p className="text-lg font-bold tabular-nums text-brand-plum leading-tight">
              {formatBRL(product.price)}
            </p>
          </div>
          <div className="flex-1">
            <Button
              variant={canAddToBag ? "primary" : "secondary"}
              fullWidth
              disabled={!canAddToBag}
              leftIcon={
                canAddToBag ? <ShoppingBag className="w-4 h-4" /> : <Ban className="w-4 h-4" />
              }
              onClick={handleAddToBag}
            >
              {canAddToBag ? "Adicionar à sacola" : "Esgotado"}
            </Button>
          </div>
        </div>
      )}

      <QuickAddToBagModal product={quickAddProduct} onClose={() => setQuickAddProduct(null)} />
    </div>
  );
}
