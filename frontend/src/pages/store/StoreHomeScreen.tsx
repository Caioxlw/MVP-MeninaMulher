import {
  ChevronRight,
  Clock,
  CreditCard,
  MapPin,
  MessageCircle,
  Ruler,
  ShieldCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Alert, Badge, Button, EmptyState, ProductCard } from "../../components/ui";
import { QuickAddToBagModal } from "../../components/store/QuickAddToBagModal";
import { StoreCategoryCarousel } from "../../components/store/StoreCategoryCarousel";
import { STORE_INFO } from "../../config/storeConfig";
import { useFavorites } from "../../contexts/StoreContext";
import { useFavoriteToggle } from "../../hooks/useFavoriteToggle";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  fetchPublicProducts,
  mapCatalogProductToFavorite,
  matchesCatalogSearchQuery,
  type CatalogProductItem,
} from "../../services/catalogApi";

/** Marca que o Hero já fez a entrada nesta aba do navegador (Task #323). */
let heroHasEntered = false;

export function StoreHomeScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const [quickAddProduct, setQuickAddProduct] = useState<CatalogProductItem | null>(null);
  const { isFavorite } = useFavorites();
  const toggleFavorite = useFavoriteToggle();
  const searchQuery = searchParams.get("q") ?? "";
  // O Hero entra só na primeira visita à Home nesta aba (nunca ao rolar nem ao voltar)
  const [animateHero] = useState(() => !heroHasEntered);
  useEffect(() => {
    heroHasEntered = true;
  }, []);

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

  const filteredProducts = catalogProducts.filter((p) => matchesCatalogSearchQuery(p, searchQuery));
  // Foto do destaque (Task #351): a peça marcada como destaque que tiver foto; senão, a mais nova com foto
  const productsWithPhoto = catalogProducts.filter((p) => Boolean(p.imageUrl?.trim()));
  const heroProduct = productsWithPhoto.find((p) => p.featured) ?? productsWithPhoto[0] ?? null;

  const clearSearchQuery = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete("q");
    setSearchParams(nextParams, { replace: true });
  };

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-3.5 md:py-6 space-y-5 md:space-y-8">
      {/* Hero Editorial Enxuto */}
      {/* Entrada única por visita (Task #323): o nome chega primeiro, depois o que fazer */}
      <section
        data-enter={animateHero ? "" : undefined}
        className="bg-brand-surface border border-brand-border rounded-2xl p-3.5 sm:p-5 md:p-6 shadow-xs"
      >
        <div className="flex items-stretch gap-3 sm:gap-5 md:gap-8">
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-3 md:gap-5">
            <div className="space-y-1 max-w-2xl">
              <h1
                className={`font-editorial text-lg sm:text-2xl md:text-3xl font-bold text-brand-plum leading-tight ${
                  animateHero ? "m-hero-rise" : ""
                }`}
              >
                {descriptor.title}
              </h1>
              <p
                className={`font-editorial text-sm sm:text-base font-semibold text-brand-primary ${
                  animateHero ? "m-hero-rise m-delay-1" : ""
                }`}
              >
                {STORE_INFO.slogan}
              </p>
              <p
                className={`text-xs sm:text-sm text-text-secondary leading-snug ${
                  animateHero ? "m-hero-follow m-delay-2" : ""
                }`}
              >
                {descriptor.subtitle}
              </p>
            </div>

            <div
              className={`flex flex-wrap items-center gap-2.5 shrink-0 ${
                animateHero ? "m-hero-follow m-delay-3" : ""
              }`}
            >
              <Button size="sm" variant="primary" onClick={() => navigate(ROUTES.store.catalog)}>
                Explorar Coleção
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => navigate(ROUTES.store.sizeGuide)}
              >
                <Ruler className="w-3.5 h-3.5" />
                Guia de Medidas
              </Button>
            </div>
          </div>

          {heroProduct && (
            <Link
              to={`/produto/${heroProduct.id}`}
              data-testid="home-hero-product"
              aria-label={`Ver a peça em destaque: ${heroProduct.name}`}
              className={`group relative shrink-0 self-center w-28 sm:w-36 md:w-44 aspect-[3/4] rounded-xl overflow-hidden bg-brand-soft border border-brand-border no-underline ${
                animateHero ? "m-hero-follow m-delay-2" : ""
              }`}
            >
              <img
                src={heroProduct.imageUrl}
                alt={heroProduct.imageAlt || heroProduct.name}
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-2 pb-2 pt-6 md:px-3 md:pb-3 text-white">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-brand-blush">
                  Destaque
                </span>
                <span className="hidden sm:block text-xs md:text-sm font-semibold leading-tight line-clamp-2">
                  {heroProduct.name}
                </span>
              </span>
            </Link>
          )}
        </div>
      </section>

      {/* Carrossel Horizontal de Categorias (estilo ML/Shopee) */}
      <StoreCategoryCarousel products={catalogProducts} />

      {/* Grade Responsiva do Catálogo */}
      <section aria-label="Prévia da grade responsiva da loja" className="space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-brand-primary block">
              CATÁLOGO SELECIONADO
            </span>
            <h2 className="font-editorial text-lg sm:text-2xl md:text-3xl font-bold text-brand-plum">
              Explore Nossas Peças
            </h2>
          </div>
          {searchQuery.trim() && (
            <p className="text-xs text-brand-muted">
              Resultados para <strong className="text-brand-plum">"{searchQuery.trim()}"</strong>
            </p>
          )}
        </div>

        {catalogError ? (
          <div className="space-y-4">
            <Alert variant="error" title="Catálogo indisponível no momento">
              {catalogError} Verifique se o servidor da API está em execução.
            </Alert>
            <EmptyState
              title="Não foi possível carregar as peças"
              description="Ocorreu uma falha de comunicação ao buscar os produtos ativos no servidor."
              actionLabel="Tentar novamente"
              onAction={loadCatalog}
            />
          </div>
        ) : isLoadingCatalog ? (
          <div
            data-testid="home-catalog-loading"
            className="bg-brand-surface border border-brand-border rounded-2xl p-8 text-center text-sm text-brand-muted"
          >
            Carregando catálogo de produtos ativos...
          </div>
        ) : filteredProducts.length > 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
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
          </div>
        ) : (
          <EmptyState
            title="Nenhuma peça encontrada"
            description="Não encontramos peças ativas para a busca informada. Limpe o filtro para ver toda a coleção."
            actionLabel="Limpar filtro"
            onAction={clearSearchQuery}
          />
        )}
        <QuickAddToBagModal product={quickAddProduct} onClose={() => setQuickAddProduct(null)} />
      </section>

      {/* Seção Editorial "Nossa Essência" */}
      <section className="bg-brand-surface border border-brand-border rounded-2xl p-6 md:p-10 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-10 items-center">
          <div className="md:col-span-5 bg-brand-soft border border-brand-border rounded-2xl p-8 flex flex-col items-center justify-center text-center min-h-[220px]">
            <span className="w-16 h-16 rounded-full bg-brand-blush text-brand-primary font-editorial text-2xl font-bold inline-flex items-center justify-center mb-3">
              MM
            </span>
            <p className="font-editorial text-2xl font-bold text-brand-plum">{STORE_INFO.name}</p>
            <p className="text-xs uppercase tracking-widest text-brand-muted mt-1">
              BOUTIQUE ÍNTIMA • BELO JARDIM/PE
            </p>
          </div>

          <div className="md:col-span-7 space-y-4">
            <Badge variant="blush">♥ Nossa Essência</Badge>
            <h2 className="font-editorial text-2xl md:text-3xl font-bold text-brand-plum leading-snug">
              Feito com carinho para celebrar a mulher em todas as suas fases
            </h2>
            <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
              A <strong>{STORE_INFO.name}</strong> nasceu do desejo de transformar o vestir íntimo
              em um ritual de autoestima, afeto e liberdade. Acreditamos que a lingerie certa não
              aperta, não incomoda: ela abraça suas curvas com a sutileza da renda e a suavidade da
              microfibra premium.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="bg-brand-soft rounded-xl p-3 border border-brand-border">
                <p className="font-editorial text-lg font-bold text-brand-primary">8 anos</p>
                <p className="text-[11px] text-brand-muted">
                  Completando 8 anos de mercado em janeiro
                </p>
              </div>
              <div className="bg-brand-soft rounded-xl p-3 border border-brand-border">
                <p className="font-editorial text-lg font-bold text-brand-primary">
                  Belo Jardim e região
                </p>
                <p className="text-[11px] text-brand-muted">Entregas rápidas na cidade e região</p>
              </div>
              <div className="bg-brand-soft rounded-xl p-3 border border-brand-border">
                <p className="font-editorial text-lg font-bold text-brand-primary">
                  P ao Plus Size
                </p>
                <p className="text-[11px] text-brand-muted">Grade completa do 38 ao 52</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Seção "Visita & Contato" */}
      <section className="space-y-4">
        <div className="text-center max-w-xl mx-auto">
          <span className="text-[11px] font-bold uppercase tracking-wider text-brand-primary block">
            VISITA & CONTATO
          </span>
          <h2 className="font-editorial text-2xl md:text-3xl font-bold text-brand-plum">
            Atendimento Próximo e Acolhedor
          </h2>
          <p className="text-xs sm:text-sm text-brand-muted">
            Tire todas as suas dúvidas diretamente com nossa fundadora pelo WhatsApp.
          </p>
        </div>

        <div className="max-w-2xl mx-auto bg-brand-surface border border-brand-border rounded-2xl p-6 space-y-4 shadow-xs">
          <h3 className="font-editorial text-lg font-bold text-brand-plum">
            Canais Diretos de Atendimento
          </h3>
          <a
            href={STORE_INFO.whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="group bg-brand-soft border border-brand-border rounded-xl p-3.5 flex items-center gap-3 hover:border-brand-primary/50 hover:-translate-y-0.5 transition-all duration-200 no-underline"
          >
            <span className="w-10 h-10 rounded-xl bg-brand-primary text-white inline-flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-brand-primary">
                WHATSAPP OFICIAL
              </p>
              <p className="text-sm font-bold text-brand-plum">{STORE_INFO.whatsappDisplay}</p>
              <p className="text-[11px] text-brand-muted">Clique para iniciar conversa imediata</p>
            </div>
            <ChevronRight
              className="w-5 h-5 text-brand-primary shrink-0 transition-transform duration-200 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </a>
          <div className="space-y-2.5 text-xs text-brand-muted">
            <p className="flex items-start gap-2">
              <MapPin className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
              <span>
                <strong className="text-text-primary block">Endereço da Loja</strong>
                {STORE_INFO.address}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <Clock className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
              <span>
                <strong className="text-text-primary block">Horário de Atendimento</strong>
                {STORE_INFO.hours}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <CreditCard className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
              <span>
                <strong className="text-text-primary block">Formas de Pagamento</strong>
                {STORE_INFO.paymentMethods}
              </span>
            </p>
            <p className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
              <span>
                <strong className="text-text-primary block">Compra Segura e Humanizada</strong>
                Seu pedido é separado e embalado diretamente com a proprietária.
              </span>
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
