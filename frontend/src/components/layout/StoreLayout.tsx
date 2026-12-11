import {
  ChevronDown,
  Grid,
  Heart,
  Home,
  Menu,
  MessageCircle,
  Ruler,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { OFFICIAL_STORE_CATEGORIES, STORE_INFO } from "../../config/storeConfig";
import {
  fetchPublicCategories,
  fetchPublicProducts,
  filterCategoriesWithProducts,
} from "../../services/catalogApi";
import { useOptionalCart, useOptionalFavorites } from "../../contexts/StoreContext";
import { usePresence, usePulseOnIncrease } from "../../hooks/useMotion";
import { useStoreScrollRestoration } from "../../hooks/useStoreScrollRestoration";
import { ROUTES } from "../../routes/routes.config";

export interface StoreLayoutProps {
  children?: ReactNode;
  bagCount?: number;
  favoritesCount?: number;
}

const DESKTOP_NAV_LINKS = [
  { label: "Início", path: ROUTES.store.home },
  { label: "Catálogo", path: ROUTES.store.catalog },
  { label: "Guia de Medidas", path: ROUTES.store.sizeGuide },
];

export function StoreLayout({ children, bagCount, favoritesCount }: StoreLayoutProps) {
  useStoreScrollRestoration();
  const [drawerOpenPath, setDrawerOpenPath] = useState<string | null>(null);
  const [openCategoriesPath, setOpenCategoriesPath] = useState<string | null>(null);
  const categoriesMenuRef = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearchQuery = searchParams.get("q") ?? "";
  const [draftSearch, setDraftSearch] = useState<{ pathname: string; value: string } | null>(null);
  const cartContext = useOptionalCart();
  const favoritesContext = useOptionalFavorites();

  const [navCategories, setNavCategories] =
    useState<ReadonlyArray<{ name: string; slug: string }>>(OFFICIAL_STORE_CATEGORIES);

  useEffect(() => {
    if (import.meta.env.MODE === "test") return;
    let active = true;
    Promise.allSettled([fetchPublicCategories(), fetchPublicProducts()]).then(
      ([catRes, prodRes]) => {
        if (!active) return;
        const cats =
          catRes.status === "fulfilled" && catRes.value.length > 0
            ? catRes.value
            : OFFICIAL_STORE_CATEGORIES;
        const prods = prodRes.status === "fulfilled" ? prodRes.value : [];
        setNavCategories(filterCategoriesWithProducts(cats, prods));
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const resolvedBagCount = bagCount ?? cartContext?.totalCount ?? 0;
  const resolvedFavoritesCount = favoritesCount ?? favoritesContext?.favoritesCount ?? 0;
  const isDrawerOpen = drawerOpenPath === location.pathname;
  const isCategoriesOpen = openCategoriesPath === location.pathname;
  // Motion (Task #323): saída de 120ms do menu e da gaveta; pulso nos contadores ao aumentar
  const drawerPresence = usePresence(isDrawerOpen);
  const categoriesPresence = usePresence(isCategoriesOpen);
  const bagBadgeRef = useRef<HTMLSpanElement>(null);
  const favoritesBadgeRef = useRef<HTMLSpanElement>(null);
  usePulseOnIncrease(bagBadgeRef, resolvedBagCount);
  usePulseOnIncrease(favoritesBadgeRef, resolvedFavoritesCount);
  const hideMobileNav = location.pathname.startsWith("/produto/");
  const isCatalogRoute =
    location.pathname.startsWith(ROUTES.store.catalog) ||
    location.pathname.startsWith("/categoria");
  const mobileNavItems = [
    {
      key: "home",
      label: "Início",
      path: ROUTES.store.home,
      icon: Home,
      active: location.pathname === ROUTES.store.home,
      count: 0,
    },
    {
      key: "catalog",
      label: "Catálogo",
      path: ROUTES.store.catalog,
      icon: Grid,
      active: isCatalogRoute,
      count: 0,
    },
    {
      key: "favorites",
      label: "Favoritos",
      path: ROUTES.store.favorites,
      icon: Heart,
      active: location.pathname === ROUTES.store.favorites,
      count: resolvedFavoritesCount,
    },
    {
      key: "bag",
      label: "Sacola",
      path: ROUTES.store.bag,
      icon: ShoppingBag,
      active: location.pathname === ROUTES.store.bag,
      count: resolvedBagCount,
    },
  ];
  const isSearchableListingRoute =
    location.pathname === ROUTES.store.home ||
    location.pathname === ROUTES.store.catalog ||
    location.pathname.startsWith("/categoria");

  const searchQuery = isSearchableListingRoute
    ? urlSearchQuery
    : draftSearch?.pathname === location.pathname
      ? draftSearch.value
      : urlSearchQuery;

  useEffect(() => {
    if (!isDrawerOpen) return;

    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOpenPath(null);
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDrawerOpen]);

  const scrollToTopIfNeeded = () => {
    if (
      typeof window !== "undefined" &&
      typeof window.scrollTo === "function" &&
      window.scrollY > 0
    ) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSearchChange = (value: string) => {
    if (!isSearchableListingRoute) {
      setDraftSearch({ pathname: location.pathname, value });
      return;
    }

    const nextParams = new URLSearchParams(searchParams);
    if (value.trim()) {
      nextParams.set("q", value);
      scrollToTopIfNeeded();
    } else {
      nextParams.delete("q");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    event.currentTarget.querySelector("input")?.blur();
    const trimmed = searchQuery.trim();
    if (isSearchableListingRoute) {
      const nextParams = new URLSearchParams(searchParams);
      if (trimmed) {
        nextParams.set("q", trimmed);
        scrollToTopIfNeeded();
      } else {
        nextParams.delete("q");
      }
      setSearchParams(nextParams, { replace: true });
      return;
    }

    setDraftSearch(null);
    navigate(
      trimmed ? `${ROUTES.store.catalog}?q=${encodeURIComponent(trimmed)}` : ROUTES.store.catalog
    );
  };

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo(0, 0);
    }
  }, [location.pathname]);

  useEffect(() => {
    if (!isCategoriesOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (categoriesMenuRef.current && !categoriesMenuRef.current.contains(event.target as Node)) {
        setOpenCategoriesPath(null);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isCategoriesOpen]);

  const isActivePath = (targetPath: string) => {
    if (targetPath === ROUTES.store.home) {
      return location.pathname === ROUTES.store.home;
    }
    return location.pathname.startsWith(targetPath);
  };

  const isCategoryRouteActive = location.pathname.startsWith("/categoria");

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-brand-bg text-text-primary flex flex-col">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-brand-primary focus:text-white focus:text-sm focus:font-semibold focus:shadow-md"
      >
        Pular para o conteúdo principal
      </a>
      <div
        aria-hidden={isDrawerOpen || undefined}
        inert={isDrawerOpen || undefined}
        className={`flex-1 flex flex-col ${isDrawerOpen ? "pointer-events-none select-none" : ""}`}
      >
        {/* Barra Superior de Anúncio (Topbar) */}
        <div className="bg-brand-blush/45 text-brand-plum border-b border-brand-border text-[11px] sm:text-xs font-medium py-1.5 px-3 text-center">
          <span className="inline-flex items-center justify-center gap-1.5 flex-wrap">
            <span>Atendimento via WhatsApp {STORE_INFO.whatsappDisplay}</span>
            <span aria-hidden="true" className="text-brand-primary">
              •
            </span>
            <span>{STORE_INFO.hours}</span>
          </span>
        </div>

        {/* Cabeçalho da Loja (Mobile-First + Desktop >= 768px/1024px) */}
        <header className="sticky top-0 z-30 bg-brand-surface/95 backdrop-blur-md border-b border-brand-border">
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 lg:h-20 flex items-center justify-between gap-2 sm:gap-3">
            {/* Botão Menu Gaveta (Mobile / Tablet < 1024px) */}
            <div className="flex items-center lg:hidden shrink-0">
              <button
                type="button"
                onClick={() => setDrawerOpenPath(location.pathname)}
                aria-label="Abrir menu de navegação"
                aria-expanded={isDrawerOpen}
                className="touch-target inline-flex items-center justify-center rounded-xl text-brand-plum hover:bg-brand-soft transition-colors"
              >
                <Menu className="w-6 h-6" />
              </button>
            </div>

            {/* Logo Menina Mulher */}
            <Link
              to={ROUTES.store.home}
              className="touch-target inline-flex flex-col items-center lg:items-start justify-center no-underline min-w-0 shrink-0"
            >
              <span className="font-editorial text-lg sm:text-xl lg:text-2xl font-bold tracking-tight text-brand-plum leading-none whitespace-nowrap">
                MM <span className="text-brand-primary">Menina Mulher</span>
              </span>
              <span className="text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-muted mt-0.5 whitespace-nowrap">
                Boutique Lingerie
              </span>
            </Link>

            {/* Navegação Horizontal Desktop (>= 1024px) */}
            <nav
              aria-label="Navegação principal da loja"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setOpenCategoriesPath(null);
                }
              }}
              className="hidden lg:flex items-center gap-1 xl:gap-2 shrink-0"
            >
              {DESKTOP_NAV_LINKS.slice(0, 1).map((item) => {
                const active = isActivePath(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={active ? "page" : undefined}
                    className={`m-underline touch-target shrink-0 relative inline-flex items-center whitespace-nowrap px-2.5 xl:px-3 py-2 rounded-xl text-sm font-medium no-underline transition-colors after:content-[''] after:absolute after:left-2.5 after:right-2.5 after:bottom-1 after:h-0.5 after:bg-[#D1025A] ${
                      active
                        ? "text-brand-primary font-semibold after:scale-x-100"
                        : "text-text-secondary hover:text-brand-plum hover:bg-brand-soft/60 after:scale-x-0 hover:after:scale-x-100"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}

              {/* Dropdown Acessível de Categorias Oficiais */}
              <div ref={categoriesMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  aria-haspopup="menu"
                  aria-expanded={isCategoriesOpen}
                  onClick={() =>
                    setOpenCategoriesPath((prev) =>
                      prev === location.pathname ? null : location.pathname
                    )
                  }
                  className={`touch-target shrink-0 relative inline-flex items-center gap-1 whitespace-nowrap px-2.5 xl:px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
                    isCategoryRouteActive || isCategoriesOpen
                      ? "text-brand-primary font-semibold bg-brand-soft/70"
                      : "text-text-secondary hover:text-brand-plum hover:bg-brand-soft/60"
                  }`}
                >
                  <span>Categorias</span>
                  <ChevronDown
                    className={`w-4 h-4 transition-transform duration-150 ${
                      isCategoriesOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {categoriesPresence.isMounted && (
                  <div
                    role="menu"
                    aria-label="Categorias oficiais"
                    className={`absolute left-0 top-full mt-2 w-72 bg-brand-surface border border-brand-border rounded-2xl shadow-lg py-2 z-40 ${
                      categoriesPresence.isClosing ? "m-drop-out pointer-events-none" : "m-drop-in"
                    }`}
                  >
                    {navCategories.map((category) => (
                      <Link
                        key={category.slug}
                        role="menuitem"
                        to={`/categoria/${category.slug}`}
                        onClick={() => setOpenCategoriesPath(null)}
                        className="flex items-center justify-between px-4 py-2.5 text-sm font-medium text-text-primary hover:bg-brand-soft hover:text-brand-primary no-underline transition-colors"
                      >
                        <span>{category.name}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              {DESKTOP_NAV_LINKS.slice(1).map((item) => {
                const active = isActivePath(item.path);
                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    aria-current={active ? "page" : undefined}
                    className={`m-underline touch-target shrink-0 relative inline-flex items-center whitespace-nowrap px-2.5 xl:px-3 py-2 rounded-xl text-sm font-medium no-underline transition-colors after:content-[''] after:absolute after:left-2.5 after:right-2.5 after:bottom-1 after:h-0.5 after:bg-[#D1025A] ${
                      active
                        ? "text-brand-primary font-semibold after:scale-x-100"
                        : "text-text-secondary hover:text-brand-plum hover:bg-brand-soft/60 after:scale-x-0 hover:after:scale-x-100"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {/* Ações à Direita: Busca, Favoritos e Sacola com Contador */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Barra de Busca Desktop */}
              <form
                role="search"
                aria-label="Buscar produtos na loja"
                onSubmit={handleSearchSubmit}
                className="hidden lg:flex items-center bg-brand-soft border border-brand-border rounded-full px-3 min-h-[44px] w-44 xl:w-64 focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-blush"
              >
                <Search className="w-4 h-4 text-brand-muted shrink-0 mr-2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  placeholder="Buscar peças..."
                  aria-label="Buscar peças"
                  className="search-no-native-cancel bg-transparent border-none outline-none text-sm text-text-primary placeholder:text-brand-muted w-full"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => handleSearchChange("")}
                    aria-label="Limpar busca"
                    className="touch-target min-w-11 min-h-11 -mr-2 inline-flex items-center justify-center rounded-full text-brand-muted hover:text-brand-plum cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </form>

              {/* Atalho Favoritos */}
              <Link
                to={ROUTES.store.favorites}
                aria-label={`Favoritos (${resolvedFavoritesCount} itens)`}
                className="touch-target relative inline-flex items-center justify-center rounded-xl text-brand-plum hover:bg-brand-soft transition-colors no-underline"
              >
                <Heart className="w-5 h-5" />
                {resolvedFavoritesCount > 0 && (
                  <span
                    ref={favoritesBadgeRef}
                    data-testid="store-favorites-count"
                    className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-blush text-brand-plum text-[11px] font-bold inline-flex items-center justify-center"
                  >
                    {resolvedFavoritesCount}
                  </span>
                )}
              </Link>

              {/* Atalho Sacola com Contador */}
              <Link
                to={ROUTES.store.bag}
                aria-label={`Sacola de compras (${resolvedBagCount} itens)`}
                className="touch-target relative inline-flex items-center justify-center rounded-xl text-brand-plum hover:bg-brand-soft transition-colors no-underline"
              >
                <ShoppingBag className="w-5 h-5" />
                {resolvedBagCount > 0 && (
                  <span
                    ref={bagBadgeRef}
                    data-testid="store-bag-count"
                    className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-primary text-white text-[11px] font-bold inline-flex items-center justify-center"
                  >
                    {resolvedBagCount}
                  </span>
                )}
              </Link>
            </div>
          </div>

          {/* Barra de Busca Mobile/Tablet Sempre Visível (< 1024px) */}
          <div className="lg:hidden px-3 pb-2.5 pt-1 bg-brand-surface border-t border-brand-border/60">
            <form
              role="search"
              aria-label="Buscar produtos no mobile"
              onSubmit={handleSearchSubmit}
              className="flex items-center bg-brand-soft border border-brand-border rounded-xl px-3.5 min-h-[44px] focus-within:border-brand-primary focus-within:ring-2 focus-within:ring-brand-blush"
            >
              <Search className="w-4 h-4 text-brand-muted shrink-0 mr-2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Buscar sutiã, calcinha, conjunto..."
                aria-label="Buscar peças no catálogo mobile"
                className="search-no-native-cancel bg-transparent border-none outline-none text-sm text-text-primary placeholder:text-brand-muted w-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="Limpar busca mobile"
                  className="touch-target min-w-11 min-h-11 -mr-2 inline-flex items-center justify-center rounded-full text-brand-muted hover:text-brand-plum cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </form>
          </div>
        </header>

        {/* Conteúdo Principal da Rota */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex-1 w-full pb-20 md:pb-0 focus:outline-none"
        >
          {children ?? <Outlet />}
        </main>

        {/* Rodapé da Loja (StoreFooter) */}
        <footer
          aria-label="Rodapé da loja"
          className="bg-brand-soft border-t border-brand-border text-text-secondary pb-20 md:pb-0"
        >
          {/* Rodapé enxuto: as categorias já estão no menu do topo, na gaveta e no carrossel, e
              o contato aparece só aqui (sem repetir a seção do início) */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 md:py-8 grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-8">
            {/* Identidade */}
            <div>
              <p className="font-editorial text-lg font-bold text-brand-plum mb-1">
                MM <span className="text-brand-primary">{STORE_INFO.name}</span>
              </p>
              <p className="text-xs leading-relaxed text-brand-muted">{STORE_INFO.slogan}</p>
              <p className="mt-1 text-xs text-brand-muted">Instagram: {STORE_INFO.instagram}</p>
            </div>

            {/* Atendimento */}
            <div>
              <h2 className="font-editorial text-sm font-bold text-brand-plum uppercase tracking-wider mb-2">
                Atendimento
              </h2>
              <ul className="space-y-1 text-xs text-brand-muted list-none p-0 m-0">
                <li>
                  <strong className="text-text-primary">WhatsApp:</strong>{" "}
                  <a
                    href={STORE_INFO.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="m-link text-brand-primary font-semibold"
                  >
                    {STORE_INFO.whatsappDisplay}
                  </a>{" "}
                  · {STORE_INFO.hours}
                </li>
                <li>{STORE_INFO.address}</li>
              </ul>
            </div>

            {/* Compra */}
            <div>
              <h2 className="font-editorial text-sm font-bold text-brand-plum uppercase tracking-wider mb-2">
                Compra
              </h2>
              <p className="text-xs text-brand-muted leading-relaxed">
                <strong className="text-text-primary">Pagamento:</strong>{" "}
                {STORE_INFO.paymentMethods}
              </p>
              <Link
                to={ROUTES.store.sizeGuide}
                className="m-link mt-1 inline-flex items-center min-h-11 touch-target text-xs text-brand-muted hover:text-brand-primary transition-colors no-underline"
              >
                Guia de Medidas & Tamanhos
              </Link>
            </div>
          </div>

          <div className="border-t border-[#F5CCD0] py-3 px-4 sm:px-6 lg:px-8">
            <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-brand-muted">
              <p>© 2026 {STORE_INFO.name}. Feito com delicadeza e amor próprio.</p>
              <span className="inline-flex items-center gap-1.5 font-medium text-[#520139]">
                <ShieldCheck className="w-4 h-4 text-brand-primary" />
                Compra 100% Protegida via WhatsApp
              </span>
            </div>
          </div>
        </footer>

        {/* Navegação Inferior Mobile da Loja (< 768px): sacola e favoritos ao alcance do polegar.
            No produto, a faixa de compra ocupa o rodapé no lugar dela; na sacola, a faixa de envio
            fica logo acima (Task #350) */}
        {!hideMobileNav && (
          <nav
            aria-label="Navegação inferior mobile da loja"
            className="md:hidden fixed bottom-0 inset-x-0 z-30 h-14 bg-brand-surface border-t border-brand-border grid grid-cols-4"
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  aria-current={item.active ? "page" : undefined}
                  aria-label={item.count > 0 ? `${item.label} (${item.count})` : undefined}
                  data-testid={`store-bottom-link-${item.key}`}
                  className={`touch-target relative flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-semibold no-underline ${
                    item.active ? "text-brand-primary" : "text-brand-muted"
                  }`}
                >
                  <Icon className="w-5 h-5" aria-hidden="true" />
                  <span>{item.label}</span>
                  {item.count > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 left-1/2 ml-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-primary text-white text-[10px] font-bold leading-[18px] text-center"
                    >
                      {item.count > 99 ? "99+" : item.count}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {/* Menu Gaveta Mobile/Tablet (C02 Menu Gaveta Mobile) */}
      {drawerPresence.isMounted && (
        <div
          className={`fixed inset-0 z-50 lg:hidden flex ${
            drawerPresence.isClosing ? "pointer-events-none" : ""
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="Menu de navegação da loja"
        >
          <div
            className={`fixed inset-0 bg-black/40 backdrop-blur-xs touch-none ${
              drawerPresence.isClosing ? "m-backdrop-out" : "m-backdrop-in"
            }`}
            onClick={() => setDrawerOpenPath(null)}
          />
          <aside
            className={`relative z-10 w-[85%] max-w-xs bg-brand-surface h-full flex flex-col justify-between overflow-y-auto overscroll-contain shadow-xl ${
              drawerPresence.isClosing ? "m-drawer-out" : "m-drawer-in"
            }`}
          >
            <div>
              {/* Topo da Gaveta */}
              <div className="p-4 bg-brand-soft border-b border-brand-border">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-10 h-10 rounded-full bg-brand-blush text-brand-primary-hover font-editorial font-bold inline-flex items-center justify-center text-base">
                      MM
                    </span>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-brand-primary">
                        Menina Mulher
                      </p>
                      <p className="text-xs text-brand-muted">Lingerie & Sensualidade</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDrawerOpenPath(null)}
                    aria-label="Fechar menu de navegação"
                    className="touch-target inline-flex items-center justify-center rounded-full bg-brand-surface text-brand-plum border border-brand-border"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="bg-brand-surface rounded-xl p-3 border border-brand-border flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-brand-plum">Bem-vinda à Menina Mulher</p>
                    <p className="text-xs text-brand-muted">Realce o seu encanto todos os dias</p>
                  </div>
                </div>
              </div>

              {/* Links de Categorias da Gaveta */}
              <nav aria-label="Links do menu gaveta" className="p-4 flex flex-col gap-1">
                <Link
                  to={ROUTES.store.home}
                  onClick={() => setDrawerOpenPath(null)}
                  className="touch-target flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-text-primary hover:bg-brand-soft no-underline border-b border-brand-border/60"
                >
                  <span>Início</span>
                </Link>
                <Link
                  to={ROUTES.store.catalog}
                  onClick={() => setDrawerOpenPath(null)}
                  className="touch-target flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-text-primary hover:bg-brand-soft no-underline border-b border-brand-border/60"
                >
                  <span>Catálogo Completo</span>
                </Link>

                <p className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                  Categorias
                </p>
                {navCategories.map((category) => (
                  <Link
                    key={category.slug}
                    to={`/categoria/${category.slug}`}
                    onClick={() => setDrawerOpenPath(null)}
                    className="touch-target flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-text-primary hover:bg-brand-soft no-underline border-b border-brand-border/60 last:border-b-0"
                  >
                    <span>{category.name}</span>
                  </Link>
                ))}

                <Link
                  to={ROUTES.store.favorites}
                  onClick={() => setDrawerOpenPath(null)}
                  className="touch-target flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-brand-primary hover:bg-brand-soft no-underline"
                >
                  <span className="inline-flex items-center gap-2">
                    <Heart className="w-4 h-4" />
                    Favoritos
                  </span>
                  {resolvedFavoritesCount > 0 && (
                    <span
                      data-testid="drawer-favorites-count"
                      className="px-2 py-0.5 rounded-full text-xs font-bold bg-brand-primary text-white"
                    >
                      {resolvedFavoritesCount}
                    </span>
                  )}
                </Link>

                <Link
                  to={ROUTES.store.sizeGuide}
                  onClick={() => setDrawerOpenPath(null)}
                  className="touch-target mt-2 flex items-center justify-between px-3.5 py-3 rounded-xl bg-brand-soft text-text-primary hover:bg-brand-blush/50 no-underline"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Ruler className="w-4 h-4 text-brand-plum" />
                    <span>
                      <strong className="block text-sm text-brand-plum">Guia de Medidas</strong>
                      <span className="block text-xs text-brand-muted">Acerte o tamanho ideal</span>
                    </span>
                  </span>
                </Link>
              </nav>
            </div>

            {/* Rodapé da Gaveta */}
            <div className="p-4 bg-brand-soft border-t border-brand-border flex flex-col gap-3">
              <a
                href={STORE_INFO.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-primary w-full text-sm"
              >
                <MessageCircle className="w-4 h-4" />
                Fale com a dona da loja
              </a>
              <div className="bg-brand-surface rounded-xl p-3 border border-brand-border text-xs text-brand-muted">
                <p className="font-bold text-text-primary mb-0.5">Atendimento Humanizado</p>
                <p>{STORE_INFO.hours}</p>
                <p className="mt-1">{STORE_INFO.address}</p>
              </div>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
