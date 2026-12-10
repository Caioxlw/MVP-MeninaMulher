import { MessageCircle, Ruler } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Alert, Badge, Button, EmptyState, ProductCard } from "../../components/ui";
import { QuickAddToBagModal } from "../../components/store/QuickAddToBagModal";
import { StoreCategoryCarousel } from "../../components/store/StoreCategoryCarousel";
import { useFavorites } from "../../contexts/StoreContext";
import { useFavoriteToggle } from "../../hooks/useFavoriteToggle";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { sortSizes } from "../../services/sizeOrder";
import {
  fetchPublicProducts,
  mapCatalogProductToFavorite,
  matchesCatalogCategoryFilter,
  matchesCatalogSearchQuery,
  resolveCategoryLabelFromSlug,
  type CatalogProductItem,
} from "../../services/catalogApi";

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
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [selectedColor, setSelectedColor] = useState("Todas");
  const [selectedSize, setSelectedSize] = useState("Todos");
  const [quickAddProduct, setQuickAddProduct] = useState<CatalogProductItem | null>(null);
  const searchQuery = searchParams.get("q") ?? "";
  const { isFavorite } = useFavorites();
  const toggleFavorite = useFavoriteToggle();

  useEffect(() => {
    let active = true;
    fetchPublicProducts()
      .then((items) => {
        if (!active) return;
        setCatalogProducts(items);
        setCatalogError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCatalogProducts([]);
        setCatalogError(
          err instanceof Error ? err.message : "Não foi possível carregar os produtos do catálogo."
        );
      })
      .finally(() => {
        if (active) setIsLoadingCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  const loadCatalog = () => {
    setIsLoadingCatalog(true);
    setCatalogError(null);
    setReloadKey((k) => k + 1);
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

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-8 space-y-6">
      {/* Carrossel Horizontal de Categorias */}
      <StoreCategoryCarousel products={catalogProducts} activeCategorySlug={params.slug} />

      {/* Cabeçalho da Categoria / Catálogo */}
      <section className="bg-brand-surface border border-brand-border rounded-2xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-brand-muted mb-2">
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
            <p className="text-sm text-text-secondary mt-1 max-w-2xl">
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

        {/* Filtros de Cor e Tamanho (conforme protótipo C04 Categoria) */}
        <div className="pt-4 border-t border-brand-border flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-muted mr-1">
              COR:
            </span>
            {availableColors.map((color) => (
              <button
                key={color}
                type="button"
                onClick={() => setSelectedColor(color)}
                className={`min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedColor === color
                    ? "bg-brand-primary text-white shadow-xs"
                    : "bg-brand-soft text-text-primary hover:bg-brand-blush/50"
                }`}
              >
                {color}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-brand-muted mr-1">
              TAM:
            </span>
            {availableSizes.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setSelectedSize(size)}
                className={`min-h-[44px] min-w-[44px] px-4 py-2 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                  selectedSize === size
                    ? "bg-brand-plum text-white shadow-xs"
                    : "bg-brand-soft text-text-primary hover:bg-brand-blush/50"
                }`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </section>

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
          {filteredProducts.map((product) => (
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
            onClick={() => window.open("https://wa.me/5511987654321", "_blank")}
          >
            <MessageCircle className="w-4 h-4" />
            Chamar no WhatsApp
          </Button>
        </div>
      </section>
    </div>
  );
}
