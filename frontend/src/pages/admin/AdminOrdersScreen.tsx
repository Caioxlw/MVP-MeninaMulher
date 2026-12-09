import {
  CheckCircle2,
  ClipboardCheck,
  RefreshCw,
  Search,
  ShoppingBag,
  User,
  X,
  XCircle,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Alert, Badge, Button, EmptyState, Input, Modal } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  type AdminOrder,
  type OrderStatusFilter,
  OrdersApiError,
  type OrdersPaginationMeta,
  cancelAdminOrder,
  confirmAdminOrder,
  formatOrderDateTime,
  formatOrderNumber,
  getAdminOrders,
  getOrderStatusMeta,
  sortOrdersNewestFirst,
} from "../../services/ordersApi";
import { formatPriceBRL } from "../../services/productsApi";

export interface AdminOrdersScreenProps {
  descriptor: RouteDescriptor;
  renderOrderActions?: (order: AdminOrder) => ReactNode;
}

type PendingOrderAction = {
  order: AdminOrder;
  type: "CONFIRM" | "CANCEL";
};

type ActionFeedbackState = {
  variant: "success" | "error";
  title: string;
  message: string;
  isInsufficientStock?: boolean;
};

const ORDER_STATUS_FILTERS: Array<{ id: OrderStatusFilter; label: string }> = [
  { id: "ALL", label: "Todos" },
  { id: "PENDING", label: "Pendentes" },
  { id: "CONFIRMED", label: "Confirmados" },
  { id: "CANCELLED", label: "Cancelados" },
];

const EMPTY_COPY_BY_FILTER: Record<
  OrderStatusFilter,
  { title: string; description: string; actionLabel: string }
> = {
  ALL: {
    title: "Nenhum pedido registrado",
    description:
      "Os pedidos enviados pelas clientes pelo WhatsApp aparecerão aqui assim que forem registrados.",
    actionLabel: "Atualizar lista",
  },
  PENDING: {
    title: "Nenhum pedido pendente",
    description: "Não há pedidos aguardando confirmação neste momento.",
    actionLabel: "Ver todos os pedidos",
  },
  CONFIRMED: {
    title: "Nenhum pedido confirmado",
    description: "Nenhum pedido confirmado foi encontrado para este filtro.",
    actionLabel: "Ver todos os pedidos",
  },
  CANCELLED: {
    title: "Nenhum pedido cancelado",
    description: "Nenhum pedido cancelado foi encontrado para este filtro.",
    actionLabel: "Ver todos os pedidos",
  },
};

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function matchesOrderSearch(order: AdminOrder, rawQuery: string): boolean {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  const formattedNumber = formatOrderNumber(order.orderNumber).toLowerCase();
  const rawNumber = String(order.orderNumber);
  const queryWithoutHash = query.replace(/^#+/, "");

  if (
    formattedNumber.includes(query) ||
    (queryWithoutHash !== "" &&
      (formattedNumber.includes(queryWithoutHash) || rawNumber.includes(queryWithoutHash)))
  ) {
    return true;
  }

  const customerName = order.customerName?.trim();
  if (!customerName) return false;

  return normalizeSearchText(customerName).includes(query);
}

function OrdersLoadingSkeleton() {
  return (
    <div role="status" aria-label="Carregando pedidos" className="space-y-4">
      <span className="sr-only">Carregando pedidos...</span>
      {[0, 1, 2].map((index) => (
        <div
          key={index}
          className="bg-brand-surface border border-brand-border rounded-2xl p-5 sm:p-6 animate-pulse space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-brand-border/60">
            <div className="flex items-center gap-3">
              <div className="h-5 w-16 rounded-md bg-brand-soft" />
              <div className="h-5 w-24 rounded-full bg-brand-soft" />
              <div className="h-4 w-32 rounded-md bg-brand-soft" />
            </div>
            <div className="h-6 w-24 rounded-md bg-brand-soft" />
          </div>
          <div className="space-y-2.5">
            <div className="h-4 w-2/3 rounded-md bg-brand-soft" />
            <div className="h-4 w-1/2 rounded-md bg-brand-soft" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminOrdersScreen({ descriptor, renderOrderActions }: AdminOrdersScreenProps) {
  const location = useLocation();
  const navigate = useNavigate();

  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [meta, setMeta] = useState<OrdersPaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [pendingAction, setPendingAction] = useState<PendingOrderAction | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<ActionFeedbackState | null>(null);
  const actionFeedbackRef = useRef<HTMLDivElement>(null);

  // No celular o alerta pode ficar fora da tela depois que o modal fecha: rola até ele e foca
  useEffect(() => {
    const node = actionFeedbackRef.current;
    if (!actionFeedback || !node) return;
    node.scrollIntoView?.({ behavior: "smooth", block: "center" });
    node.focus({ preventScroll: true });
  }, [actionFeedback]);

  const redirectToLogin = useCallback(() => {
    navigate(ROUTES.admin.login, {
      replace: true,
      state: { from: location.pathname },
    });
  }, [navigate, location.pathname]);

  useEffect(() => {
    let active = true;

    getAdminOrders(statusFilter === "ALL" ? {} : { status: statusFilter })
      .then((result) => {
        if (!active) return;
        setOrders(sortOrdersNewestFirst(result.data));
        setMeta(result.meta);
        setErrorMessage(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof OrdersApiError && err.code === "UNAUTHORIZED") {
          redirectToLogin();
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Não foi possível carregar os pedidos. Tente novamente."
        );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [statusFilter, reloadTick, redirectToLogin]);

  const handleFilterChange = (nextFilter: OrderStatusFilter) => {
    setIsLoading(true);
    setErrorMessage(null);
    setActionFeedback(null);
    setStatusFilter(nextFilter);
  };

  const handleRetry = () => {
    setIsLoading(true);
    setErrorMessage(null);
    setActionFeedback(null);
    setReloadTick((tick) => tick + 1);
  };

  /** Recarrega a lista sem o esqueleto de carregamento e sem apagar o alerta da última ação. */
  const reloadOrdersSilently = () => {
    setReloadTick((tick) => tick + 1);
  };

  const handleCloseActionModal = () => {
    if (isSubmittingAction) return;
    setPendingAction(null);
  };

  const handleExecuteOrderAction = async () => {
    if (!pendingAction || isSubmittingAction) return;
    const { order, type } = pendingAction;

    setIsSubmittingAction(true);
    setActionFeedback(null);

    try {
      const updatedOrder =
        type === "CONFIRM" ? await confirmAdminOrder(order.id) : await cancelAdminOrder(order.id);

      if (statusFilter === "PENDING") {
        const remainingOrders = orders.filter((item) => item.id !== updatedOrder.id);
        const remainingTotal = Math.max(0, meta.total - 1);
        setOrders(remainingOrders);
        setMeta((prev) => ({ ...prev, total: remainingTotal }));

        // A tela carrega só a 1ª página: se ela esvaziar e ainda houver pendentes, busca de novo
        if (remainingOrders.length === 0 && remainingTotal > 0) {
          reloadOrdersSilently();
        }
      } else {
        setOrders((prev) =>
          prev.map((item) => (item.id === updatedOrder.id ? updatedOrder : item))
        );
      }

      const orderTag = formatOrderNumber(updatedOrder.orderNumber);
      setPendingAction(null);
      setActionFeedback(
        type === "CONFIRM"
          ? {
              variant: "success",
              title: `Pedido ${orderTag} confirmado com sucesso`,
              message:
                "O status foi atualizado para Confirmado e as peças foram debitadas automaticamente do estoque.",
            }
          : {
              variant: "success",
              title: `Pedido ${orderTag} cancelado`,
              message:
                "O pedido foi marcado como Cancelado e nenhuma peça foi debitada do estoque.",
            }
      );
    } catch (err: unknown) {
      if (err instanceof OrdersApiError && err.code === "UNAUTHORIZED") {
        setPendingAction(null);
        redirectToLogin();
        return;
      }

      setPendingAction(null);
      const apiError = err instanceof OrdersApiError ? err : null;
      const message =
        err instanceof Error
          ? err.message
          : "Não foi possível atualizar o status do pedido. Tente novamente.";
      const isInsufficientStock = apiError?.conflictReason === "INSUFFICIENT_STOCK";
      const isOutdatedOrder =
        apiError?.code === "NOT_FOUND" || (apiError?.code === "CONFLICT" && !isInsufficientStock);
      const orderTag = formatOrderNumber(order.orderNumber);

      setActionFeedback({
        variant: "error",
        title: isInsufficientStock
          ? `Estoque insuficiente para o pedido ${orderTag}`
          : isOutdatedOrder
            ? `O pedido ${orderTag} já tinha sido alterado`
            : "Erro ao processar ação do pedido",
        message: isOutdatedOrder ? `${message} A lista foi atualizada.` : message,
        isInsufficientStock,
      });

      // O pedido mudou em outra sessão (ou sumiu): busca o status real em vez de manter o card antigo
      if (isOutdatedOrder) {
        reloadOrdersSilently();
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const renderDefaultOrderActions = (order: AdminOrder): ReactNode => {
    if (order.status !== "PENDING") {
      return null;
    }

    const orderTag = formatOrderNumber(order.orderNumber);

    return (
      <>
        <Button
          variant="danger"
          size="sm"
          disabled={isSubmittingAction}
          leftIcon={<XCircle className="w-4 h-4" />}
          aria-label={`Cancelar pedido ${orderTag}`}
          onClick={() => {
            setActionFeedback(null);
            setPendingAction({ order, type: "CANCEL" });
          }}
        >
          Cancelar Pedido
        </Button>
        <Button
          variant="primary"
          size="sm"
          disabled={isSubmittingAction}
          leftIcon={<CheckCircle2 className="w-4 h-4" />}
          aria-label={`Confirmar pedido ${orderTag}`}
          onClick={() => {
            setActionFeedback(null);
            setPendingAction({ order, type: "CONFIRM" });
          }}
        >
          Confirmar Pedido
        </Button>
      </>
    );
  };

  const trimmedSearchQuery = searchQuery.trim();
  const hasActiveSearch = trimmedSearchQuery.length > 0;
  const filteredOrders = useMemo(
    () => orders.filter((order) => matchesOrderSearch(order, searchQuery)),
    [orders, searchQuery]
  );

  const emptyCopy = EMPTY_COPY_BY_FILTER[statusFilter];

  return (
    <div className="max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Cabeçalho editorial direto sobre a superfície da página */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-brand-border">
        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-brand-plum">
            {descriptor.title}
          </h1>
          <p className="text-sm text-text-secondary max-w-2xl">{descriptor.subtitle}</p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!isLoading && !errorMessage && (
            <span className="text-xs sm:text-sm font-medium text-text-secondary tabular-nums">
              {hasActiveSearch
                ? `${filteredOrders.length} de ${meta.total} ${meta.total === 1 ? "pedido" : "pedidos"}`
                : `${meta.total} ${meta.total === 1 ? "pedido" : "pedidos"}`}
            </span>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRetry}
            disabled={isLoading}
            leftIcon={<RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />}
          >
            Atualizar
          </Button>
        </div>
      </header>

      {/* Busca rápida por cliente ou número + filtros por status */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="w-full md:max-w-sm">
          <Input
            type="search"
            label="Buscar pedido"
            placeholder="Nome da cliente ou #0001"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" aria-hidden="true" />}
            rightElement={
              hasActiveSearch ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Limpar busca"
                  className="min-h-11 min-w-11 -mr-2 inline-flex items-center justify-center rounded-lg text-brand-muted hover:text-brand-plum transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : undefined
            }
          />
        </div>

        <div
          role="group"
          aria-label="Filtrar pedidos por status"
          className="flex flex-wrap items-center gap-2"
        >
          {ORDER_STATUS_FILTERS.map((filter) => {
            const isSelected = statusFilter === filter.id;
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => handleFilterChange(filter.id)}
                aria-pressed={isSelected}
                className={`min-h-11 px-4 py-2 rounded-full text-sm font-semibold border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 ${
                  isSelected
                    ? "bg-brand-primary text-white border-brand-primary"
                    : "bg-brand-surface text-brand-plum border-brand-border hover:bg-brand-soft"
                }`}
              >
                {filter.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Feedback de confirmação, cancelamento ou aviso de estoque insuficiente (RF15) */}
      {actionFeedback && (
        <div
          ref={actionFeedbackRef}
          tabIndex={-1}
          data-testid="order-action-feedback"
          className="outline-none scroll-mt-24"
        >
          <Alert
            variant={actionFeedback.variant}
            role={actionFeedback.variant === "success" ? "status" : "alert"}
            title={actionFeedback.title}
            onClose={() => setActionFeedback(null)}
            action={
              actionFeedback.isInsufficientStock ? (
                <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.admin.stock)}>
                  Ajustar Estoque
                </Button>
              ) : undefined
            }
          >
            {actionFeedback.message}
          </Alert>
        </div>
      )}

      {/* Área principal: carregamento, erro, vazio ou lista de pedidos */}
      {isLoading ? (
        <OrdersLoadingSkeleton />
      ) : errorMessage ? (
        <Alert
          variant="error"
          title="Não foi possível carregar os pedidos"
          action={
            <Button variant="secondary" size="sm" onClick={handleRetry}>
              Tentar novamente
            </Button>
          }
        >
          {errorMessage}
        </Alert>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={<ShoppingBag className="w-6 h-6" />}
          title={emptyCopy.title}
          description={emptyCopy.description}
          actionLabel={emptyCopy.actionLabel}
          onAction={() => {
            if (statusFilter === "ALL") {
              handleRetry();
            } else {
              handleFilterChange("ALL");
            }
          }}
        />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={<Search className="w-6 h-6" />}
          title="Nenhum pedido encontrado"
          description={`Não encontramos pedidos para "${trimmedSearchQuery}". Tente buscar pelo nome da cliente ou número (#0001).`}
          actionLabel="Limpar busca"
          onAction={() => setSearchQuery("")}
        />
      ) : (
        <section aria-label="Lista de pedidos registrados" className="space-y-4">
          {filteredOrders.map((order) => {
            const statusMeta = getOrderStatusMeta(order.status);
            const totalPieces = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const customerName = order.customerName?.trim() || null;
            const actionsNode = renderOrderActions
              ? renderOrderActions(order)
              : renderDefaultOrderActions(order);

            return (
              <article
                key={order.id}
                data-testid={`order-card-${order.id}`}
                data-order-status={order.status}
                className="bg-brand-surface border border-brand-border rounded-2xl overflow-hidden"
              >
                {/* Cabeçalho do pedido */}
                <div className="px-4 sm:px-6 py-4 border-b border-brand-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-sans text-lg font-bold text-brand-plum tabular-nums">
                        {formatOrderNumber(order.orderNumber)}
                      </span>
                      <Badge variant={statusMeta.variant} dot>
                        {statusMeta.label}
                      </Badge>
                      <span className="text-xs sm:text-sm text-text-secondary tabular-nums">
                        {formatOrderDateTime(order.createdAt)}
                      </span>
                    </div>

                    {customerName && (
                      <p
                        data-testid={`order-customer-${order.id}`}
                        className="flex items-center gap-1.5 text-sm font-medium text-text-primary min-w-0"
                      >
                        <User className="w-4 h-4 text-brand-muted shrink-0" aria-hidden="true" />
                        <span className="text-text-secondary shrink-0">Cliente:</span>
                        <span className="truncate">{customerName}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex items-baseline justify-between sm:justify-end gap-3 shrink-0">
                    <span className="text-xs text-text-secondary tabular-nums">
                      {totalPieces} {totalPieces === 1 ? "peça" : "peças"}
                    </span>
                    <span className="text-base sm:text-lg font-bold text-text-primary tabular-nums">
                      {formatPriceBRL(order.totalAmount)}
                    </span>
                  </div>
                </div>

                {/* Lista de itens separada por linhas sutis (sem caixas aninhadas) */}
                <ul
                  aria-label={`Itens do pedido ${formatOrderNumber(order.orderNumber)}`}
                  className="divide-y divide-brand-border/60 px-4 sm:px-6"
                >
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-text-primary truncate">
                          {item.productName}
                        </p>
                        <p className="text-xs sm:text-sm text-text-secondary">
                          Tam: {item.size} · Cor: {item.color}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 tabular-nums">
                        <span className="text-xs sm:text-sm text-text-secondary">
                          {item.quantity} un. × {formatPriceBRL(item.unitPrice)}
                        </span>
                        <span className="text-sm font-semibold text-text-primary">
                          {formatPriceBRL(item.quantity * item.unitPrice)}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Container de ações de confirmação/cancelamento (PBI #98) */}
                <div
                  data-testid={`order-actions-${order.id}`}
                  className={
                    actionsNode
                      ? "px-4 sm:px-6 py-3.5 border-t border-brand-border/70 bg-brand-soft/40 flex flex-wrap items-center justify-end gap-2"
                      : undefined
                  }
                >
                  {actionsNode}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Modal de confirmação em 2 cliques (RNF04) */}
      <Modal
        isOpen={pendingAction !== null}
        onClose={handleCloseActionModal}
        subtitle={
          pendingAction
            ? pendingAction.type === "CONFIRM"
              ? `CONFIRMAÇÃO • PEDIDO ${formatOrderNumber(pendingAction.order.orderNumber)}`
              : `CANCELAMENTO • PEDIDO ${formatOrderNumber(pendingAction.order.orderNumber)}`
            : undefined
        }
        title={
          pendingAction?.type === "CANCEL"
            ? "Cancelar Pedido Pendente?"
            : "Confirmar Pedido & Baixa no Estoque"
        }
        description={
          pendingAction?.type === "CANCEL"
            ? "Ao cancelar, este pedido ficará marcado como Cancelado e nenhuma peça será debitada do estoque."
            : "Ao confirmar este pedido, as peças abaixo serão debitadas automaticamente do estoque da loja:"
        }
        icon={
          pendingAction?.type === "CANCEL" ? (
            <XCircle className="w-5 h-5" />
          ) : (
            <ClipboardCheck className="w-5 h-5" />
          )
        }
        footer={
          <>
            <Button
              variant="secondary"
              onClick={handleCloseActionModal}
              disabled={isSubmittingAction}
            >
              Voltar
            </Button>
            <Button
              variant={pendingAction?.type === "CANCEL" ? "danger" : "primary"}
              loading={isSubmittingAction}
              onClick={() => void handleExecuteOrderAction()}
            >
              {pendingAction?.type === "CANCEL" ? "Sim, Cancelar Pedido" : "Sim, Confirmar Pedido"}
            </Button>
          </>
        }
      >
        {pendingAction && (
          <div className="bg-brand-soft rounded-xl p-3 space-y-2 border border-brand-border">
            {pendingAction.order.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-text-primary">
                  {item.productName} ({item.size} · {item.color})
                </span>
                <Badge variant={pendingAction.type === "CANCEL" ? "neutral" : "outOfStock"}>
                  {pendingAction.type === "CANCEL"
                    ? `${item.quantity} un.`
                    : `-${item.quantity} un. do estoque`}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
