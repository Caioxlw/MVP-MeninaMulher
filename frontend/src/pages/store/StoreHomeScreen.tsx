import {
  Clock,
  CreditCard,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  Ruler,
  Search,
  ShieldCheck,
  Sparkles,
  Truck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Badge, Button, EmptyState, Input, ProductCard } from "../../components/ui";
import { OFFICIAL_STORE_CATEGORIES, STORE_INFO } from "../../config/storeConfig";
import { useFavorites } from "../../contexts/StoreContext";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  fetchPublicProducts,
  mapCatalogProductToFavorite,
  matchesCatalogCategoryFilter,
  type CatalogProductItem,
} from "../../services/catalogApi";

export function StoreHomeScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState<number>(0);
  const { isFavorite, toggleFavorite } = useFavorites();
  const [filterText, setFilterText] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Todos");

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

  const categoryTabs =
    catalogProducts.length > 0
      ? ["Todos", ...Array.from(new Set(catalogProducts.map((p) => p.category)))]
      : ["Todos"];

  const filteredProducts = catalogProducts.filter((p) => {
    const query = filterText.trim().toLowerCase();
    const matchesSearch =
      !query || p.name.toLowerCase().includes(query) || p.subtitle.toLowerCase().includes(query);
    const matchesCategory =
      selectedCategory === "Todos" || matchesCatalogCategoryFilter(p, selectedCategory);
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-8 md:space-y-12">
      {/* Hero Editorial Responsivo: 1 coluna no Mobile, 2 colunas (7 + 5) no Desktop */}
      <section className="bg-gradient-to-br from-brand-soft via-brand-surface to-brand-blush/35 border border-brand-border rounded-2xl p-6 sm:p-8 md:p-10 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-center">
          <div className="md:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="blush">Nova Coleção • Boutique Íntima</Badge>
            </div>

            <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum leading-tight">
              {descriptor.title}
            </h1>
            <p className="font-editorial text-base sm:text-lg font-semibold text-brand-primary">
              {STORE_INFO.slogan}
            </p>
            <p className="text-sm sm:text-base text-text-secondary max-w-2xl leading-relaxed">
              {descriptor.subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="primary" onClick={() => navigate(ROUTES.store.catalog)}>
                Explorar Coleção
              </Button>
              <Button variant="secondary" onClick={() => navigate(ROUTES.store.sizeGuide)}>
                <Ruler className="w-4 h-4" />
                Guia de Medidas
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <div className="bg-brand-surface border border-brand-border rounded-xl p-3 flex items-center gap-2.5">
                <Truck className="w-4 h-4 text-brand-primary shrink-0" />
                <div>
                  <p className="text-xs font-bold text-brand-plum">Frete Facilitado</p>
                  <p className="text-[11px] text-brand-muted">Envio rápido e discreto</p>
                </div>
              </div>
              <div className="bg-brand-surface border border-brand-border rounded-xl p-3 flex items-center gap-2.5">
                <MessageCircle className="w-4 h-4 text-brand-primary shrink-0" />
                <div>
                  <p className="text-xs font-bold text-brand-plum">Atendimento 1 a 1</p>
                  <p className="text-[11px] text-brand-muted">Consultoria por WhatsApp</p>
                </div>
              </div>
              <div className="bg-brand-surface border border-brand-border rounded-xl p-3 flex items-center gap-2.5">
                <Lock className="w-4 h-4 text-brand-primary shrink-0" />
                <div>
                  <p className="text-xs font-bold text-brand-plum">Sem Cadastro</p>
                  <p className="text-[11px] text-brand-muted">Rápido e sem senhas</p>
                </div>
              </div>
            </div>
          </div>

          <div className="md:col-span-5">
            <div className="bg-brand-surface border border-brand-border rounded-2xl p-6 md:p-7 flex flex-col justify-between min-h-[240px] md:min-h-[300px] shadow-xs relative overflow-hidden">
              <div className="space-y-3">
                <Badge variant="blush">SENSUALIDADE & CUIDADO</Badge>
                <h2 className="font-editorial text-xl md:text-2xl font-bold text-brand-plum leading-snug">
                  Realce sua <span className="italic text-brand-primary">beleza</span> com
                  delicadeza e conforto.
                </h2>
                <p className="text-xs sm:text-sm text-brand-muted leading-relaxed">
                  Peças exclusivas em renda nobre, microfibra e algodão pensadas no seu bem-estar
                  diário. Monte sua sacola e finalize pelo WhatsApp sem burocracia.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-brand-border flex items-center justify-between gap-2 text-xs bg-brand-soft/60 -mx-6 -mb-6 p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-brand-primary" />
                  <div>
                    <span className="font-bold text-brand-plum block">Rendas Nobres</span>
                    <span className="text-[11px] text-brand-muted">Toque macio que não marca</span>
                  </div>
                </div>
                <Badge variant="blush">100% Brasil</Badge>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Categorias em Destaque */}
      <section aria-label="Categorias em destaque" className="space-y-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary block">
              Curadoria por Estilo
            </span>
            <h2 className="font-editorial text-xl sm:text-2xl font-bold text-brand-plum">
              Categorias em Destaque
            </h2>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          {OFFICIAL_STORE_CATEGORIES.map((category) => (
            <button
              key={category.slug}
              type="button"
              onClick={() => navigate(`/categoria/${category.slug}`)}
              className="group text-left bg-brand-surface hover:bg-brand-soft/80 border border-brand-border rounded-2xl p-4 sm:p-5 transition-all duration-200 hover:-translate-y-0.5 shadow-xs cursor-pointer min-h-[44px]"
            >
              <p className="font-editorial text-base sm:text-lg font-bold text-brand-plum group-hover:text-brand-primary transition-colors">
                {category.name}
              </p>
              <p className="text-xs text-brand-muted mt-0.5">Explorar peças da categoria</p>
            </button>
          ))}
        </div>
      </section>

      {/* Grade Responsiva do Catálogo */}
      <section aria-label="Prévia da grade responsiva da loja" className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-brand-primary block">
              CATÁLOGO SELECIONADO
            </span>
            <h2 className="font-editorial text-xl sm:text-2xl md:text-3xl font-bold text-brand-plum">
              Explore Nossas Peças
            </h2>
            <p className="text-xs text-brand-muted">Conforto absoluto do amanhecer ao anoitecer</p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-brand-soft p-1.5 rounded-xl border border-brand-border">
              {categoryTabs.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    selectedCategory === cat
                      ? "bg-brand-primary text-white shadow-xs"
                      : "text-brand-muted hover:text-brand-plum"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="w-full sm:w-64">
              <Input
                label="Filtrar vitrine"
                placeholder="Ex.: Sutiã, Calcinha..."
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                leftIcon={<Search className="w-4 h-4" />}
              />
            </div>
          </div>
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
                subtitle={product.subtitle}
                price={product.price}
                installmentText={product.installmentText}
                imageUrl={product.imageUrl}
                imageAlt={product.imageAlt}
                sizes={product.sizes}
                colors={product.colors}
                badgeText={product.badgeText}
                stockStatus={product.stockStatus}
                isFavorite={isFavorite(product.id)}
                onToggleFavorite={() => toggleFavorite(mapCatalogProductToFavorite(product))}
                onAction={(id) => navigate(`/produto/${id}`)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            title="Nenhuma peça encontrada"
            description="Não encontramos peças ativas para o filtro selecionado. Limpe a busca para ver toda a coleção."
            actionLabel="Limpar filtro"
            onAction={() => {
              setFilterText("");
              setSelectedCategory("Todos");
            }}
          />
        )}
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
              A <strong>{STORE_INFO.name}</strong> nasceu do desejo de transformar o vestir íntimo em
              um ritual de autoestima, afeto e liberdade. Acreditamos que a lingerie certa não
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

        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-5 bg-brand-surface border border-brand-border rounded-2xl p-6 space-y-4 shadow-xs">
            <h3 className="font-editorial text-lg font-bold text-brand-plum">
              Canais Diretos de Atendimento
            </h3>
            <a
              href={STORE_INFO.whatsappUrl}
              target="_blank"
              rel="noreferrer"
              className="bg-brand-soft border border-brand-border rounded-xl p-3.5 flex items-center gap-3 hover:border-brand-primary/50 transition-colors"
            >
              <span className="w-10 h-10 rounded-xl bg-brand-primary text-white inline-flex items-center justify-center shrink-0">
                <MessageCircle className="w-5 h-5" />
              </span>
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-primary">
                  WHATSAPP OFICIAL
                </p>
                <p className="text-sm font-bold text-brand-plum">{STORE_INFO.whatsappDisplay}</p>
                <p className="text-[11px] text-brand-muted">
                  Clique para iniciar conversa imediata
                </p>
              </div>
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

          <div className="md:col-span-7 bg-brand-soft border border-brand-border rounded-2xl p-6 flex flex-col items-center justify-center text-center min-h-[240px]">
            <span className="w-12 h-12 rounded-full bg-brand-primary text-white inline-flex items-center justify-center mb-3 shadow-xs">
              <Heart className="w-6 h-6" />
            </span>
            <p className="font-editorial text-xl font-bold text-brand-plum mb-1">
              {STORE_INFO.name}
            </p>
            <p className="text-xs text-brand-muted max-w-md mb-4">
              Atendimento consultivo pelo WhatsApp para ajudar você a escolher o caimento ideal em
              cada modelagem de renda, microfibra e algodão.
            </p>
            <Button
              variant="primary"
              onClick={() => window.open(STORE_INFO.whatsappUrl, "_blank")}
            >
              <MessageCircle className="w-4 h-4" />
              Falar com a Dona da Loja
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
