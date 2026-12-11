import { MessageCircle, Ruler, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Badge, Button, EmptyState, Modal, ProductCard } from "../../components/ui";
import { QuickAddToBagModal } from "../../components/store/QuickAddToBagModal";
import { StoreCategoryCarousel } from "../../components/store/StoreCategoryCarousel";
import { STORE_INFO } from "../../config/storeConfig";
import { useFavorites } from "../../contexts/StoreContext";
import { useFavoriteToggle } from "../../hooks/useFavoriteToggle";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  CATALOG_SORT_OPTIONS,
  DEFAULT_CATALOG_SORT,
  getCatalogSortLabel,
  isCatalogSortOption,
  sortCatalogProducts,
  type CatalogSortOption,
} from "../../services/catalogSort";
import { sortSizes } from "../../services/sizeOrder";
import {
  fetchPublicProducts,
  mapCatalogProductToFavorite,
  matchesCatalogCategoryFilter,
  matchesCatalogSearchQuery,
  resolveCategoryLabelFromSlug,
  type CatalogProductItem,
} from "../../services/catalogApi";
import { useRealtimeSubscription } from "../../services/realtimeEvents";

/**
 * C04 — Tela de Catálogo e Coleções por Categoria (/catalogo e /categoria/:slug)
 */
export function StoreCatalogScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const params = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const [selectedColor, setSelectedColor] = useState("Todas");
  const [selectedSize, setSelectedSize] = useState("Todos");
  const [quickAddProduct, setQuickAddProduct] = useState<CatalogProductItem | null>(null);
  const [sortOption, setSortOption] = useState<CatalogSortOption>(DEFAULT_CATALOG_SORT);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const searchQuery = searchParams.get("q") ?? "";
  const { isFavorite } = useFavorites();
  const toggleFavorite = useFavoriteToggle();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchCatalog = useCallback((silent: boolean) => {
    const requestId = ++requestIdRef.current;
    if (!silent) {
      setIsLoadingCatalog(true);
      setCatalogError(null);
    }

    fetchPublicProducts()
      .then((items) => {
        if (!isMountedRef.current || requestId !== requestIdRef.current) return;
        setCatalogProducts(items);
        setCatalogError(null);
      })
      .catch((err: unknown) => {
        if (!isMountedRef.current || requestId !== requestIdRef.current || silent) return;
        setCatalogProducts([]);
        setCatalogError(
          err instanceof Error ? err.message : "Não foi possível carregar os produtos do catálogo."
        );
      })
      .finally(() => {
        if (isMountedRef.current && requestId === requestIdRef.current && !silent) {
          setIsLoadingCatalog(false);
        }
      });
  }, []);

  useEffect(() => {
    fetchCatalog(false);
  }, [fetchCatalog]);

  useRealtimeSubscription(
    "public",
    ["catalog.updated", "stock.updated"],
    () => {
      fetchCatalog(true);
    },
    { debounceMs: 300 }
  );

  const loadCatalog = () => {
    fetchCatalog(false);
  };

  const routeCategoryLabel = resolveCategoryLabelFromSlug(params.slug);
  const selectedCategory = routeCategoryLabel ?? "Todas";
  const categoryFilterName = selectedCategory === "Todas" ? null : selectedCategory;

  const availableColors =
    catalogProducts.length > 0
      ? ["Todas", ...Array.from(new Set(catalogProducts.flatMap((p) => p.colorNames)))]
      : ["Todas", "Vermelho Rubi", "Preto", "Branco", "Nude", "Rosa Chá"];

  const availableSizes =
    catalogProducts.length > 0
      ? ["Todos", ...sortSizes(Array.from(new Set(catalogProducts.flatMap((p) => p.sizes))))]
      : ["Todos", "P", "M", "G", "GG"];

  const filteredProducts = catalogProducts.filter((p) => {
    const matchesCategory = matchesCatalogCategoryFilter(p, selectedCategory);
    const matchesColor = selectedColor === "Todas" || p.colorNames.includes(selectedColor);
    const matchesSize = selectedSize === "Todos" || p.sizes.includes(selectedSize);
    const matchesQuery = matchesCatalogSearchQuery(p, searchQuery);
    return matchesCategory && matchesColor && matchesSize && matchesQuery;
  });
  // A ordem escolhida vale para qualquer combinação de filtros (Task #351)
  const visibleProducts = sortCatalogProducts(filteredProducts, sortOption);

  const activeFilterCount =
    (selectedColor !== "Todas" ? 1 : 0) + (selectedSize !== "Todos" ? 1 : 0);
  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (selectedColor !== "Todas") {
    activeChips.push({
      key: "color",
      label: `Cor: ${selectedColor}`,
      onRemove: () => setSelectedColor("Todas"),
    });
  }
  if (selectedSize !== "Todos") {
    activeChips.push({
      key: "size",
      label: `Tam: ${selectedSize}`,
      onRemove: () => setSelectedSize("Todos"),
    });
  }
  if (sortOption !== DEFAULT_CATALOG_SORT) {
    activeChips.push({
      key: "sort",
      label: getCatalogSortLabel(sortOption),
      onRemove: () => setSortOption(DEFAULT_CATALOG_SORT),
    });
  }

  const clearColorAndSize = () => {
    setSelectedColor("Todas");
    setSelectedSize("Todos");
  };

  const renderColorOptions = () =>
    availableColors.map((color) => (
      <button
        key={color}
        type="button"
        aria-pressed={selectedColor === color}
        onClick={() => setSelectedColor(color)}
        className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
          selectedColor === color
            ? "bg-brand-primary text-white shadow-xs"
            : "bg-brand-soft text-text-primary hover:bg-brand-blush/50"
        }`}
      >
        {color}
      </button>
    ));

  const renderSizeOptions = () =>
    availableSizes.map((size) => (
      <button
        key={size}
        type="button"
        aria-pressed={selectedSize === size}
        onClick={() => setSelectedSize(size)}
        className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
          selectedSize === size
            ? "bg-brand-plum text-white shadow-xs"
            : "bg-brand-soft text-text-primary hover:bg-brand-blush/50"
        }`}
      >
        {size}
      </button>
    ));

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-8 space-y-6">
      {/* Carrossel Horizontal de Categorias */}
      <StoreCategoryCarousel products={catalogProducts} activeCategorySlug={params.slug} />

      {/* Cabeçalho da Categoria / Catálogo */}
      <section className="bg-brand-surface border border-brand-border rounded-2xl p-4 sm:p-7 shadow-xs space-y-3 md:space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 md:gap-4">
          <div>
            <div className="hidden sm:flex items-center gap-2 text-xs text-brand-muted mb-2">
              <span>Início</span>
              <span>›</span>
              <span className="font-bold text-brand-primary">
                {categoryFilterName ?? "Catálogo Completo"}
              </span>
            </div>
            <div className="flex items-baseline gap-3">
              <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum">
                {descriptor.title}
              </h1>
              <Badge variant="blush">{filteredProducts.length} peças</Badge>
            </div>
            <p className="hidden sm:block text-sm text-text-secondary mt-1 max-w-2xl">
              {categoryFilterName
                ? `Coleção ${categoryFilterName}: modelagens envolventes feitas em renda macia, toque sedoso e caimento impecável.`
                : descriptor.subtitle}
            </p>
          </div>

          {searchQuery.trim() && (
            <p className="text-xs text-brand-muted">
              Busca ativa: <strong className="text-brand-plum">"{searchQuery.trim()}"</strong>
            </p>
          )}
        </div>

        {/* Celular: filtros recolhidos num botão que abre a gaveta; os ativos viram etiquetas (Task #351) */}
        <div className="md:hidden pt-3 border-t border-brand-border flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="catalog-filter-button"
            onClick={() => setIsFilterSheetOpen(true)}
            className="touch-target inline-flex items-center gap-2 px-4 rounded-full border border-brand-border bg-brand-surface text-sm font-bold text-brand-plum shadow-xs hover:border-brand-primary/50 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-brand-primary" aria-hidden="true" />
            Filtrar e ordenar
            {activeFilterCount > 0 && (
              <span className="min-w-[20px] h-5 px-1 rounded-full bg-brand-primary text-white text-[11px] leading-5 text-center">
                {activeFilterCount}
              </span>
            )}
          </button>
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              data-testid={`catalog-chip-${chip.key}`}
              onClick={chip.onRemove}
              aria-label={`Remover ${chip.label}`}
              className="min-h-[36px] inline-flex items-center gap-1 pl-3 pr-2 rounded-full bg-brand-blush/60 text-xs font-semibold text-brand-plum cursor-pointer"
            >
              {chip.label}
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ))}
        </div>

        {/* Computador: filtros de cor e tamanho à vista (protótipo C04) e a ordenação ao lado */}
        <div className="hidden md:flex pt-4 border-t border-brand-border flex-col gap-4">
          <div className="flex flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-brand-muted mr-1">
                COR:
              </span>
              {renderColorOptions()}
            </div>
            <label className="shrink-0 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-brand-muted">
              Ordenar por
              <select
                data-testid="catalog-sort-select"
                value={sortOption}
                onChange={(event) => {
                  if (isCatalogSortOption(event.target.value)) setSortOption(event.target.value);
                }}
                className="min-h-[44px] rounded-full border border-brand-border bg-brand-soft px-4 text-sm font-semibold normal-case tracking-normal text-brand-plum cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-primary/40"
              >
                {CATALOG_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-muted mr-1">
              TAM:
            </span>
            {renderSizeOptions()}
          </div>
        </div>
      </section>

      <Modal
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        placement="sheet"
        title="Filtrar e ordenar"
        footer={
          <>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                clearColorAndSize();
                setSortOption(DEFAULT_CATALOG_SORT);
              }}
            >
              Limpar
            </Button>
            <Button
              variant="primary"
              size="sm"
              data-testid="catalog-filter-apply"
              onClick={() => setIsFilterSheetOpen(false)}
            >
              Ver {filteredProducts.length} {filteredProducts.length === 1 ? "peça" : "peças"}
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-2">
              Ordenar por
            </legend>
            <div className="flex flex-wrap gap-2">
              {CATALOG_SORT_OPTIONS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={sortOption === option.value}
                  data-testid={`catalog-sort-${option.value}`}
                  onClick={() => setSortOption(option.value)}
                  className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    sortOption === option.value
                      ? "bg-brand-plum text-white shadow-xs"
                      : "bg-brand-soft text-text-primary hover:bg-brand-blush/50"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-2">
              Cor
            </legend>
            <div className="flex flex-wrap gap-2">{renderColorOptions()}</div>
          </fieldset>
          <fieldset className="space-y-2">
            <legend className="text-xs font-bold uppercase tracking-wider text-brand-muted mb-2">
              Tamanho
            </legend>
            <div className="flex flex-wrap gap-2">{renderSizeOptions()}</div>
          </fieldset>
        </div>
      </Modal>

      {/* Grade de Peças Filtradas */}
      {catalogError ? (
        <div className="space-y-4">
          <Alert variant="error" title="Catálogo indisponível no momento">
            {catalogError} Verifique se o servidor da API está em execução.
          </Alert>
          <EmptyState
            title="Não foi possível carregar o catálogo"
            description="Ocorreu uma falha de comunicação ao buscar os produtos ativos no servidor."
            actionLabel="Tentar novamente"
            onAction={loadCatalog}
          />
        </div>
      ) : isLoadingCatalog ? (
        <div
          data-testid="catalog-loading"
          className="bg-brand-surface border border-brand-border rounded-2xl p-8 text-center text-sm text-brand-muted"
        >
          Carregando produtos ativos do catálogo...
        </div>
      ) : filteredProducts.length > 0 ? (
        <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {visibleProducts.map((product) => (
            <ProductCard
              key={product.id}
              id={product.id}
              name={product.name}
              category={product.category}
              price={product.price}
              imageUrl={product.imageUrl}
              imageAlt={product.imageAlt}
              sizes={product.sizes}
              colors={product.colors}
              stockStatus={product.stockStatus}
              isFavorite={isFavorite(product.id)}
              onToggleFavorite={() => toggleFavorite(mapCatalogProductToFavorite(product))}
              onCardClick={(id) => navigate(`/produto/${id}`)}
              actionLabel="Adicionar à sacola"
              onAction={() => setQuickAddProduct(product)}
            />
          ))}
        </section>
      ) : (
        <EmptyState
          title="Nenhuma peça encontrada com esses filtros"
          description="Tente selecionar outro termo de busca, cor ou tamanho para ver mais opções da coleção."
          actionLabel="Limpar Filtros"
          onAction={() => {
            setSelectedColor("Todas");
            setSelectedSize("Todos");
            if (searchParams.has("q")) {
              const nextParams = new URLSearchParams(searchParams);
              nextParams.delete("q");
              setSearchParams(nextParams, { replace: true });
            }
          }}
        />
      )}

      <QuickAddToBagModal product={quickAddProduct} onClose={() => setQuickAddProduct(null)} />

      {/* Banner de Apoio: Guia de Medidas (conforme C04 Categoria) */}
      <section className="bg-brand-soft border border-brand-border rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <span className="w-11 h-11 rounded-full bg-brand-surface text-brand-primary border border-brand-border inline-flex items-center justify-center shrink-0">
            <Ruler className="w-5 h-5" />
          </span>
          <div>
            <h2 className="font-editorial text-lg sm:text-xl font-bold text-brand-plum">
              Dúvidas sobre o tamanho ideal?
            </h2>
            <p className="text-xs sm:text-sm text-brand-muted">
              Consulte nosso Guia de Medidas com fita métrica ou fale com nossa consultora íntima
              pelo suporte.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.store.sizeGuide)}>
            Tabela Completa
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.open(STORE_INFO.whatsappUrl, "_blank", "noopener,noreferrer")}
          >
            <MessageCircle className="w-4 h-4" />
            Chamar no WhatsApp
          </Button>
        </div>
      </section>
    </div>
  );
}
