import { Archive, LogOut, Package, ShoppingBag } from "lucide-react";
import { type ReactNode, useCallback, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ROUTES } from "../../routes/routes.config";
import { clearAdminSession, getAdminSession } from "../../services/authApi";
import { formatOrderNumber } from "../../services/ordersApi";
import {
  type OrderCreatedPayload,
  type RealtimeEvent,
  disconnectAdminRealtime,
  useRealtimeSubscription,
} from "../../services/realtimeEvents";
import { RealtimeToast } from "../ui";

export interface AdminLayoutProps {
  children?: ReactNode;
  pendingOrdersCount?: number;
}

interface AdminNavSection {
  key: "orders" | "products" | "stock";
  label: string;
  path: string;
  matchPrefix: string;
  icon: typeof ShoppingBag;
  badge?: number;
}

export function AdminLayout({ children, pendingOrdersCount = 0 }: AdminLayoutProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const session = getAdminSession();
  const [toastState, setToastState] = useState<{ title: string; message: string } | null>(null);

  const handleOrderCreated = useCallback((event: RealtimeEvent) => {
    const payload = event.payload as Partial<OrderCreatedPayload> | undefined;
    const orderTag =
      typeof payload?.orderNumber === "number" ? formatOrderNumber(payload.orderNumber) : null;
    const customer = payload?.customerName?.trim();

    const message = orderTag
      ? customer
        ? `O pedido ${orderTag} de ${customer} acabou de chegar na loja.`
        : `O pedido ${orderTag} acabou de chegar na loja.`
      : "Um novo pedido acabou de chegar na loja.";

    setToastState({ title: "Novo pedido recebido", message });
  }, []);

  useRealtimeSubscription("admin", ["order.created"], handleOrderCreated, { debounceMs: 150 });

  const handleCloseToast = useCallback(() => {
    setToastState(null);
  }, []);

  const handleLogout = () => {
    disconnectAdminRealtime();
    clearAdminSession();
    navigate(ROUTES.admin.login, { replace: true });
  };

  const sections: AdminNavSection[] = [
    {
      key: "orders",
      label: "Pedidos",
      path: ROUTES.admin.orders,
      matchPrefix: "/painel/pedidos",
      icon: ShoppingBag,
      badge: pendingOrdersCount,
    },
    {
      key: "products",
      label: "Produtos",
      path: ROUTES.admin.products,
      matchPrefix: "/painel/produtos",
      icon: Package,
    },
    {
      key: "stock",
      label: "Estoque",
      path: ROUTES.admin.stock,
      matchPrefix: "/painel/estoque",
      icon: Archive,
    },
  ];

  const isSectionActive = (section: AdminNavSection) =>
    location.pathname.startsWith(section.matchPrefix);

  const activeSection = sections.find((section) => isSectionActive(section)) ?? sections[0];

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-brand-bg text-text-primary flex">
      {/* Menu Lateral no Computador (>= 768px) */}
      <aside
        aria-label="Menu lateral do painel administrativo"
        className="hidden md:flex md:w-60 lg:w-64 md:flex-col md:fixed md:inset-y-0 bg-brand-surface border-r border-brand-border justify-between z-30"
      >
        <div>
          {/* Logo na Sidebar */}
          <div className="h-16 px-6 flex items-center border-b border-brand-border">
            <Link to={ROUTES.admin.orders} className="no-underline">
              <span className="font-editorial text-xl font-bold text-[#520139] block leading-tight">
                Menina Mulher
              </span>
            </Link>
          </div>

          {/* Links da Sidebar */}
          <nav aria-label="Navegação lateral do painel" className="p-3 space-y-1">
            {sections.map((section) => {
              const Icon = section.icon;
              const active = isSectionActive(section);
              return (
                <Link
                  key={section.key}
                  to={section.path}
                  aria-current={active ? "page" : undefined}
                  data-testid={`admin-sidebar-link-${section.key}`}
                  className={`touch-target flex items-center justify-between px-4 py-2.5 rounded-xl text-sm no-underline transition-colors ${
                    active
                      ? "bg-brand-blush/40 text-brand-primary font-semibold"
                      : "text-[#520139]/80 font-medium hover:bg-brand-soft hover:text-[#520139]"
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-5 h-5" />
                    <span>{section.label}</span>
                  </span>
                  {typeof section.badge === "number" && section.badge > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                        active ? "bg-brand-primary text-white" : "bg-brand-blush text-[#520139]"
                      }`}
                    >
                      {section.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Rodapé da Sidebar: Sair do Painel */}
        <div className="p-4 border-t border-brand-border">
          <button
            type="button"
            data-testid="admin-sidebar-logout"
            onClick={handleLogout}
            className="w-full touch-target flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium text-text-secondary hover:bg-brand-surface hover:text-brand-primary cursor-pointer transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sair do Painel</span>
          </button>
        </div>
      </aside>

      {/* Coluna Principal (Cabeçalho + Conteúdo + Navegação Inferior Mobile) */}
      <div className="flex-1 flex flex-col md:pl-60 lg:pl-64 min-w-0">
        {/* Cabeçalho Superior do Painel */}
        <header className="sticky top-0 z-20 bg-brand-surface border-b border-brand-border px-4 md:px-6 lg:px-8 py-2.5 md:h-16 flex items-center justify-between gap-3">
          {/* Identificação Mobile (< 768px) */}
          <div className="md:hidden">
            <p className="font-editorial text-xl font-bold text-[#520139] leading-tight">
              {activeSection.label}
            </p>
          </div>

          {/* Identificação Desktop (>= 768px) */}
          <div className="hidden md:flex items-center gap-3">
            <p className="text-sm font-semibold text-[#520139] leading-tight">
              {activeSection.label}
            </p>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-blush/40 text-[#520139]">
              <span className="w-2 h-2 rounded-full bg-status-success" />
              Boutique Aberta
            </span>
          </div>

          {/* Avatar / Selo MM à Direita */}
          <div className="flex items-center gap-3">
            <span className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-brand-blush text-brand-plum whitespace-nowrap shrink-0">
              <span className="w-2 h-2 rounded-full bg-status-success" />
              Boutique Aberta
            </span>
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-full bg-brand-blush text-brand-plum font-editorial font-bold inline-flex items-center justify-center text-sm">
                MM
              </span>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-bold text-text-primary leading-tight">
                  {session?.user.name ?? "Proprietária MM"}
                </p>
                <p className="text-[11px] text-brand-muted">
                  {session?.user.email ?? "Empresária & Vendedora"}
                </p>
              </div>
              <button
                type="button"
                data-testid="admin-mobile-logout"
                aria-label="Sair do Painel"
                onClick={handleLogout}
                className="md:hidden min-w-11 min-h-11 rounded-xl border border-brand-border bg-brand-soft text-brand-plum hover:text-brand-primary inline-flex items-center justify-center cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Conteúdo Principal do Painel */}
        <main className="flex-1 w-full pb-24 md:pb-8">{children ?? <Outlet />}</main>

        <RealtimeToast
          visible={toastState !== null}
          title={toastState?.title ?? ""}
          message={toastState?.message}
          actionLabel={
            location.pathname.startsWith(ROUTES.admin.orders) ? undefined : "Ver pedidos"
          }
          onAction={() => {
            setToastState(null);
            navigate(ROUTES.admin.orders);
          }}
          onClose={handleCloseToast}
        />

        {/* Navegação Inferior no Celular (< 768px) */}
        <nav
          aria-label="Navegação inferior do painel mobile"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-brand-surface border-t border-brand-border px-2 py-1 flex items-center justify-around"
        >
          {sections.map((section) => {
            const Icon = section.icon;
            const active = isSectionActive(section);
            return (
              <Link
                key={section.key}
                to={section.path}
                aria-current={active ? "page" : undefined}
                data-testid={`admin-bottom-link-${section.key}`}
                className={`touch-target relative flex flex-col items-center justify-center px-4 py-1.5 rounded-xl text-xs no-underline transition-colors ${
                  active
                    ? "text-brand-primary font-bold"
                    : "text-brand-muted font-medium hover:text-brand-plum"
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" />
                  {typeof section.badge === "number" && section.badge > 0 && (
                    <span
                      data-testid={`admin-bottom-badge-${section.key}`}
                      className="absolute -top-1.5 -right-2.5 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-primary text-white text-[10px] font-bold inline-flex items-center justify-center"
                    >
                      {section.badge}
                    </span>
                  )}
                </div>
                <span className="mt-0.5">{section.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
