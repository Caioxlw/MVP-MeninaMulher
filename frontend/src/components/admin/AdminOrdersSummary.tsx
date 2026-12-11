import { AlertTriangle, Clock, TrendingUp } from "lucide-react";
import type { ReactNode } from "react";
import type { AdminOrdersSummary as AdminOrdersSummaryData } from "../../services/ordersApi";
import { formatPriceBRL } from "../../services/productsApi";

export interface AdminOrdersSummaryProps {
  summary: AdminOrdersSummaryData;
  onShowPending: () => void;
  onShowConfirmed: () => void;
  onShowLowStock: () => void;
}

/** Nome do mês do resumo no fuso da loja ("dezembro"). */
function formatSummaryMonth(isoStart: string): string {
  const date = new Date(isoStart);
  if (Number.isNaN(date.getTime())) return "no mês";
  return date.toLocaleDateString("pt-BR", { month: "long", timeZone: "America/Recife" });
}

function SummaryCard({
  testId,
  label,
  shortLabel,
  value,
  detail,
  icon,
  highlight,
  onClick,
}: {
  testId: string;
  label: string;
  /** Rótulo para telas estreitas (celular de 360 px), quando o completo não cabe. */
  shortLabel?: string;
  value: string;
  detail: string;
  icon: ReactNode;
  highlight: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label={`${label}: ${value}, ${detail}`}
      className={`min-w-0 min-h-11 text-left rounded-2xl border p-2.5 sm:p-4 flex flex-col gap-0.5 sm:gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
        highlight
          ? "bg-brand-blush/50 border-brand-primary/40 hover:bg-brand-blush/70"
          : "bg-brand-surface border-brand-border hover:bg-brand-soft"
      }`}
    >
      <span className="flex items-center gap-1 text-[10px] sm:text-xs font-bold uppercase tracking-wide text-brand-muted">
        <span className="shrink-0 text-brand-primary-hover" aria-hidden="true">
          {icon}
        </span>
        {shortLabel ? (
          <>
            <span className="truncate sm:hidden">{shortLabel}</span>
            <span className="truncate hidden sm:inline">{label}</span>
          </>
        ) : (
          <span className="truncate">{label}</span>
        )}
      </span>
      <span className="font-editorial text-base sm:text-2xl font-bold text-brand-plum tabular-nums leading-tight truncate">
        {value}
      </span>
      <span className="text-[10px] sm:text-xs text-text-secondary leading-snug line-clamp-2">
        {detail}
      </span>
    </button>
  );
}

/**
 * Resumo do topo do painel (Task #352): o que precisa de ação primeiro. Cada bloco leva à tela
 * certa: pendentes e confirmados filtram a lista; variações acabando abrem o Estoque já filtrado.
 */
export function AdminOrdersSummary({
  summary,
  onShowPending,
  onShowConfirmed,
  onShowLowStock,
}: AdminOrdersSummaryProps) {
  const pending = summary.orders.PENDING;
  const { confirmedCount, confirmedTotal } = summary.month;
  const lowStock = summary.lowStock.variants;

  return (
    <section
      aria-label="Resumo do painel"
      data-testid="admin-orders-summary"
      className="grid grid-cols-3 gap-2 sm:gap-3"
    >
      <SummaryCard
        testId="summary-pending"
        label="Pendentes"
        value={String(pending)}
        detail={pending === 1 ? "pedido para confirmar" : "pedidos para confirmar"}
        icon={<Clock className="w-3.5 h-3.5" />}
        highlight={pending > 0}
        onClick={onShowPending}
      />
      <SummaryCard
        testId="summary-month"
        label="Vendido no mês"
        shortLabel="Vendido"
        value={formatPriceBRL(confirmedTotal)}
        detail={`${confirmedCount} ${confirmedCount === 1 ? "confirmado" : "confirmados"} em ${formatSummaryMonth(summary.month.start)}`}
        icon={<TrendingUp className="w-3.5 h-3.5" />}
        highlight={false}
        onClick={onShowConfirmed}
      />
      <SummaryCard
        testId="summary-low-stock"
        label="Acabando"
        value={String(lowStock)}
        detail={`${lowStock === 1 ? "variação" : "variações"} com até ${summary.lowStock.maxUnits} un.`}
        icon={<AlertTriangle className="w-3.5 h-3.5" />}
        highlight={lowStock > 0}
        onClick={onShowLowStock}
      />
    </section>
  );
}
