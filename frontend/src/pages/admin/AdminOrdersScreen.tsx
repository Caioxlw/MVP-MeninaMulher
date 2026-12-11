import {
  CheckCircle2,
  ClipboardCheck,
  Copy,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  User,
  X,
  XCircle,
} from "lucide-react";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { AdminOrdersSummary } from "../../components/admin/AdminOrdersSummary";
import { SoldOutNoticeModal } from "../../components/admin/SoldOutNoticeModal";
import { Alert, Badge, Button, EmptyState, Input, Modal } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  CUSTOMER_PHONE_ERROR,
  buildCustomerWhatsAppUrl,
  formatCustomerPhone,
  parseCustomerPhone,
} from "../../services/customerContact";
import {
  DashboardApiError,
  type DashboardSummary,
  getAdminDashboardSummary,
} from "../../services/dashboardApi";
import {
  type AdminOrder,
  type OrderOrigin,
  type OrderStatus,
  type OrderStatusFilter,
  OrdersApiError,
  type OrdersPaginationMeta,
  buildOrderSummaryText,
  cancelAdminOrder,
  confirmAdminOrder,
  formatOrderDateTime,
  formatOrderNumber,
  getAdminOrders,
  getOrderOriginMeta,
  getOrderStatusMeta,
  sortOrdersNewestFirst,
  updateAdminOrderCustomer,
} from "../../services/ordersApi";
import { formatPriceBRL } from "../../services/productsApi";

/** Volta da tela de criar/editar pedido (PBI #362): mensagem de sucesso e aba a abrir. */
export interface AdminOrdersLocationState {
  flashMessage?: string;
  status?: OrderStatus;
}

export interface AdminOrdersScreenProps {
  descriptor: RouteDescriptor;
  renderOrderActions?: (order: AdminOrder) => ReactNode;
}

type PendingOrderAction = {
  order: AdminOrder;
  type: "CONFIRM" | "CANCEL";
};

type ContactDraft = {
  order: AdminOrder;
  name: string;
  phone: string;
};

type ActionFeedbackState = {
  variant: "success" | "error";
  title: string;
  message: string;
  isInsufficientStock?: boolean;
  /** Pedido barrado por falta de estoque, para avisar a cliente (Task #34). */
  order?: AdminOrder;
};

const ORDER_STATUS_FILTERS: Array<{ id: OrderStatusFilter; label: string }> = [
  { id: "ALL", label: "Todos" },
  { id: "PENDING", label: "Pendentes" },
  { id: "CONFIRMED", label: "Confirmados" },
  { id: "CANCELLED", label: "Cancelados" },
];

/** Contadores das abas a partir do resumo do dashboard (fonte única dos números do painel). */
function countOrdersByFilter(kpis: DashboardSummary["kpis"]): Record<OrderStatusFilter, number> {
  const { pendingOrdersCount, confirmedOrdersCount, cancelledOrdersCount } = kpis;
  return {
    ALL: pendingOrdersCount + confirmedOrdersCount + cancelledOrdersCount,
    PENDING: pendingOrdersCount,
    CONFIRMED: confirmedOrdersCount,
    CANCELLED: cancelledOrdersCount,
  };
}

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

  // Abre no que precisa de ação (pendentes), ou no status vindo do dashboard (?status=, Task #294)
  // Voltando do formulário de pedido, abre na aba do pedido salvo e mostra o aviso (PBI #362)
  const locationState = (location.state as AdminOrdersLocationState | null) ?? null;
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>(() => {
    const fromUrl = locationState?.status ?? new URLSearchParams(location.search).get("status");
    return ORDER_STATUS_FILTERS.find((filter) => filter.id === fromUrl)?.id ?? "PENDING";
  });
  const [originFilter, setOriginFilter] = useState<OrderOrigin | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [summaryTick, setSummaryTick] = useState(0);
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
  const [actionFeedback, setActionFeedback] = useState<ActionFeedbackState | null>(() =>
    locationState?.flashMessage
      ? { variant: "success", title: "Pedido salvo", message: locationState.flashMessage }
      : null
  );
  const actionFeedbackRef = useRef<HTMLDivElement>(null);
  // Contato da cliente (Task #321 / RNF06): o rascunho fica guardado para a janela animar a saída
  const [contactDraft, setContactDraft] = useState<ContactDraft | null>(null);
  const [isContactOpen, setIsContactOpen] = useState(false);
  const [isSavingContact, setIsSavingContact] = useState(false);
  const [contactPhoneError, setContactPhoneError] = useState<string | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  // Aviso de peça esgotada para a cliente: cada abertura recomeça (key) e a janela anima a saída
  const [soldOutNotice, setSoldOutNotice] = useState<{ order: AdminOrder; id: number } | null>(
    null
  );
  const [isSoldOutNoticeOpen, setIsSoldOutNoticeOpen] = useState(false);

  const openSoldOutNotice = (order: AdminOrder) => {
    setSoldOutNotice((current) => ({ order, id: (current?.id ?? 0) + 1 }));
    setIsSoldOutNoticeOpen(true);
  };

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

    getAdminOrders({
      ...(statusFilter === "ALL" ? {} : { status: statusFilter }),
      ...(originFilter ? { origin: originFilter } : {}),
    })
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
  }, [statusFilter, originFilter, reloadTick, redirectToLogin]);

  // Resumo e contadores das abas: some em caso de falha, sem atrapalhar a lista de pedidos
  useEffect(() => {
    let active = true;
    getAdminDashboardSummary()
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof DashboardApiError && err.code === "UNAUTHORIZED") {
          redirectToLogin();
          return;
        }
        setSummary(null);
      });
    return () => {
      active = false;
    };
  }, [reloadTick, summaryTick, redirectToLogin]);

  const handleFilterChange = (nextFilter: OrderStatusFilter) => {
    // Mesmo filtro: a busca não roda de novo, então não liga o carregamento (ficaria preso)
    if (nextFilter === statusFilter) return;
    setIsLoading(true);
    setErrorMessage(null);
    setActionFeedback(null);
    setStatusFilter(nextFilter);
  };

  const handleOriginChange = (nextOrigin: OrderOrigin | "") => {
    if (nextOrigin === originFilter) return;
    setIsLoading(true);
    setErrorMessage(null);
    setActionFeedback(null);
    setOriginFilter(nextOrigin);
  };

  const handleCopySummary = async (order: AdminOrder) => {
    const orderTag = formatOrderNumber(order.orderNumber);
    try {
      await navigator.clipboard.writeText(buildOrderSummaryText(order));
      setActionFeedback({
        variant: "success",
        title: `Resumo do pedido ${orderTag} copiado`,
        message: "Cole na conversa com a cliente.",
      });
    } catch {
      setActionFeedback({
        variant: "error",
        title: "Não foi possível copiar o resumo",
        message: "O navegador bloqueou a área de transferência. Tente de novo.",
      });
    }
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

      // O card sai da aba quando o novo status não pertence mais a ela
      if (statusFilter !== "ALL" && updatedOrder.status !== statusFilter) {
        const remainingOrders = orders.filter((item) => item.id !== updatedOrder.id);
        const remainingTotal = Math.max(0, meta.total - 1);
        setOrders(remainingOrders);
        setMeta((prev) => ({ ...prev, total: remainingTotal }));

        // A tela carrega só a 1ª página: se ela esvaziar e ainda houver pedidos, busca de novo
        if (remainingOrders.length === 0 && remainingTotal > 0) {
          reloadOrdersSilently();
        }
      } else {
        setOrders((prev) =>
          prev.map((item) => (item.id === updatedOrder.id ? updatedOrder : item))
        );
      }

      const orderTag = formatOrderNumber(updatedOrder.orderNumber);
      setSummaryTick((tick) => tick + 1);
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
                order.status === "CONFIRMED"
                  ? "O pedido foi marcado como Cancelado e as peças voltaram para o estoque."
                  : "O pedido foi marcado como Cancelado e nenhuma peça foi debitada do estoque.",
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
        order: isInsufficientStock ? order : undefined,
      });

      // O pedido mudou em outra sessão (ou sumiu): busca o status real em vez de manter o card antigo
      if (isOutdatedOrder) {
        reloadOrdersSilently();
      }
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleOpenContact = (order: AdminOrder) => {
    setActionFeedback(null);
    setContactDraft({
      order,
      name: order.customerName ?? "",
      phone: order.customerPhone ? formatCustomerPhone(order.customerPhone) : "",
    });
    setContactPhoneError(null);
    setContactError(null);
    setIsContactOpen(true);
  };

  const handleCloseContact = () => {
    if (isSavingContact) return;
    setIsContactOpen(false);
  };

  const handleSaveContact = async () => {
    if (!contactDraft || isSavingContact) return;
    const phone = parseCustomerPhone(contactDraft.phone);
    if (!phone.ok) {
      setContactPhoneError(CUSTOMER_PHONE_ERROR);
      return;
    }

    const orderTag = formatOrderNumber(contactDraft.order.orderNumber);
    setIsSavingContact(true);
    setContactError(null);

    try {
      const updatedOrder = await updateAdminOrderCustomer(contactDraft.order.id, {
        customerName: contactDraft.name.trim() || null,
        customerPhone: phone.digits,
      });
      setOrders((prev) => prev.map((item) => (item.id === updatedOrder.id ? updatedOrder : item)));
      setIsContactOpen(false);
      setActionFeedback({
        variant: "success",
        title: `Contato do pedido ${orderTag} atualizado`,
        message: "O nome e o telefone ficam salvos só neste pedido.",
      });
    } catch (err: unknown) {
      const apiError = err instanceof OrdersApiError ? err : null;
      if (apiError?.code === "UNAUTHORIZED") {
        setIsContactOpen(false);
        redirectToLogin();
        return;
      }
      const message =
        err instanceof Error ? err.message : "Não foi possível salvar o contato. Tente novamente.";
      if (apiError?.code === "NOT_FOUND") {
        setIsContactOpen(false);
        setActionFeedback({
          variant: "error",
          title: `O pedido ${orderTag} não foi encontrado`,
          message: `${message} A lista foi atualizada.`,
        });
        reloadOrdersSilently();
        return;
      }
      setContactError(message);
    } finally {
      setIsSavingContact(false);
    }
  };

  const renderDefaultOrderActions = (order: AdminOrder): ReactNode => {
    const orderTag = formatOrderNumber(order.orderNumber);
    const isOpen = order.status !== "CANCELLED";

    return (
      <>
        <Button
          variant="ghost"
          size="sm"
          leftIcon={<Copy className="w-4 h-4" />}
          aria-label={`Copiar resumo do pedido ${orderTag}`}
          onClick={() => void handleCopySummary(order)}
        >
          Copiar resumo
        </Button>
        {isOpen && (
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Pencil className="w-4 h-4" />}
            aria-label={`Editar pedido ${orderTag}`}
            onClick={() => navigate(ROUTES.admin.editOrder.replace(":id", order.id))}
          >
            Editar
          </Button>
        )}
        {isOpen && (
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
        )}
        {order.status === "PENDING" && (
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
        )}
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
  const isCancellingConfirmed =
    pendingAction?.type === "CANCEL" && pendingAction.order.status === "CONFIRMED";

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
          <Button
            size="sm"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => navigate(ROUTES.admin.newOrder)}
          >
            Novo Pedido
          </Button>
        </div>
      </header>

      {summary && (
        <AdminOrdersSummary
          summary={summary}
          onShowPending={() => handleFilterChange("PENDING")}
          onShowConfirmed={() => handleFilterChange("CONFIRMED")}
          onShowLowStock={() => navigate(`${ROUTES.admin.stock}?status=low_stock`)}
        />
      )}

      {/* Busca rápida por cliente ou número + filtros por origem e status */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="w-full md:max-w-md grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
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
          <div className="space-y-1.5">
            <label
              htmlFor="order-origin-filter"
              className="text-xs sm:text-sm font-semibold text-text-primary"
            >
              Origem
            </label>
            <select
              id="order-origin-filter"
              value={originFilter}
              onChange={(e) => handleOriginChange(e.target.value as OrderOrigin | "")}
              className="w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-brand-border bg-brand-surface text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            >
              <option value="">Todas</option>
              <option value="IN_STORE">Loja Física</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>
          </div>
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
                {summary && (
                  <span
                    data-testid={`order-filter-count-${filter.id}`}
                    className={`ml-1.5 tabular-nums ${isSelected ? "text-white/85" : "text-brand-muted"}`}
                  >
                    {countOrdersByFilter(summary.kpis)[filter.id]}
                  </span>
                )}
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
                <div className="flex flex-wrap gap-2">
                  {actionFeedback.order && (
                    <Button
                      variant="primary"
                      size="sm"
                      leftIcon={<MessageCircle className="w-4 h-4" />}
                      onClick={() => {
                        if (actionFeedback.order) openSoldOutNotice(actionFeedback.order);
                      }}
                    >
                      Avisar cliente
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigate(ROUTES.admin.stock)}
                  >
                    Ajustar Estoque
                  </Button>
                </div>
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
            const originMeta = getOrderOriginMeta(order.origin);
            const totalPieces = order.items.reduce((sum, item) => sum + item.quantity, 0);
            const actionsNode = renderOrderActions
              ? renderOrderActions(order)
              : renderDefaultOrderActions(order);
            const orderTag = formatOrderNumber(order.orderNumber);
            const hasContact = Boolean(order.customerName || order.customerPhone);
            const customerWhatsAppUrl = order.customerPhone
              ? buildCustomerWhatsAppUrl(order.customerPhone, order.orderNumber, order.customerName)
              : null;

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
                      <Badge variant={originMeta.variant}>{originMeta.label}</Badge>
                      <span className="text-xs sm:text-sm text-text-secondary tabular-nums">
                        {formatOrderDateTime(order.createdAt)}
                      </span>
                    </div>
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

                {/* Contato opcional da cliente: nome, telefone e atalho para o WhatsApp (Task #321) */}
                <div
                  data-testid={`order-contact-${order.id}`}
                  className="px-4 sm:px-6 py-3 border-b border-brand-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <dt className="shrink-0 text-brand-muted">
                        <User className="w-4 h-4" aria-hidden="true" />
                        <span className="sr-only">Cliente</span>
                      </dt>
                      <dd
                        className={
                          order.customerName
                            ? "font-semibold text-text-primary truncate"
                            : "text-text-secondary"
                        }
                      >
                        {order.customerName ?? "Nome não informado"}
                      </dd>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <dt className="shrink-0 text-brand-muted">
                        <Phone className="w-4 h-4" aria-hidden="true" />
                        <span className="sr-only">Telefone</span>
                      </dt>
                      <dd
                        className={
                          order.customerPhone
                            ? "font-semibold text-text-primary tabular-nums"
                            : "text-text-secondary"
                        }
                      >
                        {order.customerPhone
                          ? formatCustomerPhone(order.customerPhone)
                          : "Telefone não informado"}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {customerWhatsAppUrl && (
                      <a
                        href={customerWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Enviar mensagem no WhatsApp para a cliente do pedido ${orderTag}`}
                        className="m-btn touch-target inline-flex items-center justify-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border border-brand-primary bg-brand-primary text-white text-xs font-semibold no-underline hover:opacity-90"
                      >
                        <MessageCircle className="w-4 h-4" />
                        Enviar mensagem
                      </a>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      leftIcon={<Pencil className="w-4 h-4" />}
                      aria-label={`${hasContact ? "Editar" : "Adicionar"} contato do pedido ${orderTag}`}
                      onClick={() => handleOpenContact(order)}
                    >
                      {hasContact ? "Editar contato" : "Adicionar contato"}
                    </Button>
                  </div>
                </div>

                {/* Lista de itens separada por linhas sutis (sem caixas aninhadas) */}
                <ul
                  aria-label={`Itens do pedido ${orderTag}`}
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

                {/* Desconto e observação do pedido feito no painel (PBI #362) */}
                {(order.discountAmount > 0 || order.notes) && (
                  <div className="px-4 sm:px-6 py-3 border-t border-brand-border/70 space-y-1.5 text-sm">
                    {order.discountAmount > 0 && (
                      <dl className="space-y-1 tabular-nums">
                        <div className="flex justify-between gap-4 text-text-secondary">
                          <dt>Subtotal</dt>
                          <dd>{formatPriceBRL(order.totalAmount + order.discountAmount)}</dd>
                        </div>
                        <div className="flex justify-between gap-4 text-status-success">
                          <dt>
                            Desconto
                            {order.discountType === "PERCENT" && order.discountValue !== null
                              ? ` (${String(order.discountValue).replace(".", ",")}%)`
                              : ""}
                          </dt>
                          <dd>− {formatPriceBRL(order.discountAmount)}</dd>
                        </div>
                      </dl>
                    )}
                    {order.notes && (
                      <p className="text-text-secondary break-words">
                        <span className="font-semibold text-text-primary">Obs.:</span> {order.notes}
                      </p>
                    )}
                  </div>
                )}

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
            ? isCancellingConfirmed
              ? "Cancelar Pedido Confirmado?"
              : "Cancelar Pedido Pendente?"
            : "Confirmar Pedido & Baixa no Estoque"
        }
        description={
          pendingAction?.type === "CANCEL"
            ? isCancellingConfirmed
              ? "Atenção: este pedido já deu baixa no estoque. Ao cancelar, as peças abaixo voltam automaticamente para o estoque."
              : "Ao cancelar, este pedido ficará marcado como Cancelado e nenhuma peça será debitada do estoque."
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
                <Badge
                  variant={
                    pendingAction.type === "CONFIRM"
                      ? "outOfStock"
                      : isCancellingConfirmed
                        ? "available"
                        : "neutral"
                  }
                >
                  {pendingAction.type === "CONFIRM"
                    ? `-${item.quantity} un. do estoque`
                    : isCancellingConfirmed
                      ? `+${item.quantity} un. ao estoque`
                      : `${item.quantity} un.`}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {soldOutNotice && (
        <SoldOutNoticeModal
          key={soldOutNotice.id}
          isOpen={isSoldOutNoticeOpen}
          order={soldOutNotice.order}
          onClose={() => setIsSoldOutNoticeOpen(false)}
        />
      )}

      {/* Edição manual do contato da cliente (Task #321 / RNF06) */}
      <Modal
        isOpen={isContactOpen}
        onClose={handleCloseContact}
        subtitle={
          contactDraft
            ? `CONTATO • PEDIDO ${formatOrderNumber(contactDraft.order.orderNumber)}`
            : undefined
        }
        title="Contato da cliente"
        description="Opcional. Fica salvo só neste pedido, para você identificar a cliente e falar com ela pelo WhatsApp."
        icon={<User className="w-5 h-5" />}
        footer={
          <>
            <Button variant="secondary" onClick={handleCloseContact} disabled={isSavingContact}>
              Voltar
            </Button>
            <Button
              variant="primary"
              loading={isSavingContact}
              onClick={() => void handleSaveContact()}
            >
              Salvar contato
            </Button>
          </>
        }
      >
        {contactDraft && (
          <div className="space-y-3">
            <Input
              label="Nome ou apelido"
              placeholder="Ex.: Amanda Ferreira"
              value={contactDraft.name}
              onChange={(e) => {
                const name = e.target.value;
                setContactDraft((draft) => (draft ? { ...draft, name } : draft));
              }}
              maxLength={120}
              autoComplete="off"
              leftIcon={<User className="w-4 h-4" />}
            />
            <Input
              label="WhatsApp / telefone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="Ex.: (81) 99999-8888"
              value={contactDraft.phone}
              onChange={(e) => {
                const phone = e.target.value;
                setContactDraft((draft) => (draft ? { ...draft, phone } : draft));
                setContactPhoneError(null);
              }}
              maxLength={20}
              error={contactPhoneError ?? undefined}
              helperText="Com DDD. Deixe em branco para apagar."
              leftIcon={<Phone className="w-4 h-4" />}
            />
            {contactError && (
              <Alert variant="error" title="Não foi possível salvar o contato">
                {contactError}
              </Alert>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
