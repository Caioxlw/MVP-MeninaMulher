import {
  AlertTriangle,
  Archive,
  CalendarCheck,
  Clock,
  ExternalLink,
  PackageCheck,
  Plus,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { SummaryCard } from "../../components/admin/AdminOrdersSummary";
import { Alert, Badge, Button, EmptyState } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  DashboardApiError,
  type DashboardSummary,
  formatSummaryMonth,
  getAdminDashboardSummary,
} from "../../services/dashboardApi";
import { formatOrderDateTime, formatOrderNumber } from "../../services/ordersApi";
import { formatPriceBRL } from "../../services/productsApi";

const PENDING_ORDERS_PATH = `${ROUTES.admin.orders}?status=PENDING`;
const CONFIRMED_ORDERS_PATH = `${ROUTES.admin.orders}?status=CONFIRMED`;

function stockPath(status: "low_stock" | "out_of_stock") {
  return `${ROUTES.admin.stock}?status=${status}`;
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

function DashboardSkeleton() {
  return (
    <div role="status" aria-label="Carregando resumo do painel" className="space-y-6">
      <span className="sr-only">Carregando resumo do painel...</span>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="h-28 rounded-2xl bg-brand-soft animate-pulse" />
        ))}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {[0, 1].map((index) => (
          <div key={index} className="h-56 rounded-2xl bg-brand-soft animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function Shortcut({
  to,
  icon,
  label,
  detail,
  external,
}: {
  to: string;
  icon: ReactNode;
  label: string;
  detail: string;
  external?: boolean;
}) {
  return (
    <Link
      to={to}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="min-h-11 flex items-center gap-3 rounded-2xl border border-brand-border bg-brand-surface p-3 no-underline hover:bg-brand-soft transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
    >
      <span
        className="w-9 h-9 shrink-0 rounded-xl bg-brand-blush text-brand-primary-hover inline-flex items-center justify-center"
        aria-hidden="true"
      >
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-bold text-brand-plum">{label}</span>
        <span className="hidden sm:block text-xs text-text-secondary truncate">{detail}</span>
      </span>
    </Link>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-brand-border bg-brand-surface p-4 sm:p-5 space-y-3"
    >
      <h2 className="font-editorial text-lg font-bold text-brand-plum">{title}</h2>
      {children}
    </section>
  );
}

/**
 * Tela inicial do Painel (/painel, PBI #290 / Task #294): números do dia e do mês, atalhos e as
 * duas listas que pedem ação. Cada item leva à tela certa já filtrada (?status=).
 */
export function AdminDashboardScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getAdminDashboardSummary(controller.signal)
      .then((result) => {
        setSummary(result);
        setErrorMessage(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DashboardApiError && err.code === "UNAUTHORIZED") {
          navigate(ROUTES.admin.login, { replace: true, state: { from: location.pathname } });
          return;
        }
        setErrorMessage(
          err instanceof Error ? err.message : "Não foi possível carregar o resumo do painel."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });
    return () => controller.abort();
  }, [reloadTick, navigate, location.pathname]);

  const reload = () => {
    setIsLoading(true);
    setReloadTick((tick) => tick + 1);
  };

  const kpis = summary?.kpis;

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-brand-border">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-brand-plum">
            {descriptor.title}
          </h1>
          <p className="text-sm text-text-secondary max-w-2xl">{descriptor.subtitle}</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={reload}
          disabled={isLoading}
          leftIcon={<RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />}
        >
          Atualizar
        </Button>
      </header>

      {isLoading && !summary ? (
        <DashboardSkeleton />
      ) : errorMessage || !summary || !kpis ? (
        <Alert
          variant="error"
          title="Não foi possível carregar o resumo"
          action={
            <Button variant="secondary" size="sm" onClick={reload}>
              Tentar novamente
            </Button>
          }
        >
          {errorMessage ?? "Não foi possível carregar o resumo do painel."}
        </Alert>
      ) : (
        <>
          <section
            aria-label="Números do painel"
            data-testid="dashboard-kpis"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3"
          >
            <SummaryCard
              testId="kpi-pending"
              label="Pendentes"
              value={String(kpis.pendingOrdersCount)}
              detail={`${formatPriceBRL(kpis.pendingOrdersTotal)} para confirmar`}
              icon={<Clock className="w-3.5 h-3.5" />}
              highlight={kpis.pendingOrdersCount > 0}
              onClick={() => navigate(PENDING_ORDERS_PATH)}
            />
            <SummaryCard
              testId="kpi-today"
              label="Vendido hoje"
              shortLabel="Hoje"
              value={formatPriceBRL(kpis.confirmedTodayTotal)}
              detail={plural(kpis.confirmedTodayCount, "pedido confirmado", "pedidos confirmados")}
              icon={<CalendarCheck className="w-3.5 h-3.5" />}
              highlight={false}
              onClick={() => navigate(CONFIRMED_ORDERS_PATH)}
            />
            <SummaryCard
              testId="kpi-month"
              label="Vendido no mês"
              shortLabel="No mês"
              value={formatPriceBRL(kpis.confirmedMonthTotal)}
              detail={`${plural(kpis.confirmedMonthCount, "confirmado", "confirmados")} em ${formatSummaryMonth(summary)}`}
              icon={<TrendingUp className="w-3.5 h-3.5" />}
              highlight={false}
              onClick={() => navigate(CONFIRMED_ORDERS_PATH)}
            />
            <SummaryCard
              testId="kpi-stock"
              label="Estoque crítico"
              shortLabel="Estoque"
              value={String(kpis.criticalStockAlertsCount)}
              detail={`${kpis.outOfStockVariantsCount} esgotadas · ${kpis.lowStockVariantsCount} com até ${summary.lowStockThreshold} un.`}
              icon={<AlertTriangle className="w-3.5 h-3.5" />}
              highlight={kpis.criticalStockAlertsCount > 0}
              onClick={() =>
                navigate(stockPath(kpis.outOfStockVariantsCount > 0 ? "out_of_stock" : "low_stock"))
              }
            />
          </section>

          <nav
            aria-label="Atalhos rápidos"
            className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3"
          >
            <Shortcut
              to={ROUTES.admin.newProduct}
              icon={<Plus className="w-4 h-4" />}
              label="Novo Produto"
              detail="Cadastrar peça com fotos e grade"
            />
            <Shortcut
              to={PENDING_ORDERS_PATH}
              icon={<Clock className="w-4 h-4" />}
              label="Ver Pendentes"
              detail={plural(
                kpis.pendingOrdersCount,
                "pedido para confirmar",
                "pedidos para confirmar"
              )}
            />
            <Shortcut
              to={ROUTES.admin.stock}
              icon={<Archive className="w-4 h-4" />}
              label="Ajustar Estoque"
              detail="Quantidades por tamanho e cor"
            />
            <Shortcut
              to={ROUTES.store.catalog}
              external
              icon={<ExternalLink className="w-4 h-4" />}
              label="Ver catálogo"
              detail={`${kpis.activeProductsCount} de ${plural(kpis.totalProductsCount, "produto", "produtos")} na vitrine`}
            />
          </nav>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            <Panel title="Pedidos para confirmar">
              {summary.recentPendingOrders.length === 0 ? (
                <EmptyState
                  icon={<PackageCheck className="w-6 h-6" />}
                  title="Tudo confirmado"
                  description="Nenhum pedido esperando confirmação agora."
                />
              ) : (
                <ul className="divide-y divide-brand-border/70">
                  {summary.recentPendingOrders.map((order) => (
                    <li key={order.id}>
                      <Link
                        to={PENDING_ORDERS_PATH}
                        data-testid={`dashboard-pending-${order.id}`}
                        className="min-h-11 flex items-start justify-between gap-3 py-3 no-underline hover:bg-brand-soft/60 rounded-lg -mx-2 px-2"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-bold text-brand-plum">
                            {formatOrderNumber(order.orderNumber)} ·{" "}
                            {order.customerName ?? "Cliente sem nome"}
                          </span>
                          <span className="block text-xs text-text-secondary truncate">
                            {order.previewText}
                          </span>
                          <span className="block text-[11px] text-brand-muted">
                            {formatOrderDateTime(order.createdAt)}
                          </span>
                        </span>
                        <span className="font-editorial text-sm font-bold text-brand-plum whitespace-nowrap">
                          {formatPriceBRL(order.totalAmount)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>

            <Panel title="Estoque crítico">
              {summary.criticalStockVariants.length === 0 ? (
                <EmptyState
                  icon={<PackageCheck className="w-6 h-6" />}
                  title="Estoque em dia"
                  description={`Nenhuma variação esgotada ou com até ${summary.lowStockThreshold} unidades.`}
                />
              ) : (
                <ul className="divide-y divide-brand-border/70">
                  {summary.criticalStockVariants.map((variant) => {
                    const soldOut = variant.availabilityStatus === "OUT_OF_STOCK";
                    return (
                      <li key={variant.variantId}>
                        <Link
                          to={stockPath(soldOut ? "out_of_stock" : "low_stock")}
                          data-testid={`dashboard-stock-${variant.variantId}`}
                          className="min-h-11 flex items-center justify-between gap-3 py-3 no-underline hover:bg-brand-soft/60 rounded-lg -mx-2 px-2"
                        >
                          <span className="min-w-0">
                            <span className="block text-sm font-bold text-brand-plum truncate">
                              {variant.productName}
                            </span>
                            <span className="block text-xs text-text-secondary">
                              Tam {variant.size} · {variant.color}
                            </span>
                          </span>
                          <Badge variant={soldOut ? "outOfStock" : "lowStock"}>
                            {soldOut ? "Esgotada" : `${variant.stock} un.`}
                          </Badge>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
