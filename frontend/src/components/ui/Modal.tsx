import { X } from "lucide-react";
import { type ReactNode, useEffect } from "react";
import { usePresence } from "../../hooks/useMotion";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  description?: string;
  icon?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  /** "sheet" abre como gaveta presa à base da tela no celular; no computador fica centralizada. */
  placement?: "center" | "sheet";
}

/**
 * Componente base de Janela / Modal da Menina Mulher (PBI #69 — RNF01, RNF07).
 * Fiel ao modal de confirmação de reserva e baixa no estoque do protótipo.
 * Suporta fechamento por tecla Escape, clique no overlay e botão fechar de 44px.
 *
 * @example
 * ```tsx
 * <Modal
 *   isOpen={isModalOpen}
 *   onClose={() => setIsModalOpen(false)}
 *   subtitle="CONFIRMAÇÃO DE RESERVA • PEDIDO #1042"
 *   title="Confirmar Pedido & Baixa no Estoque"
 *   footer={
 *     <>
 *       <Button variant="secondary" onClick={() => setIsModalOpen(false)}>Voltar</Button>
 *       <Button variant="primary" onClick={handleConfirm}>Sim, Confirmar Pedido</Button>
 *     </>
 *   }
 * >
 *   <p>As peças serão debitadas automaticamente do estoque.</p>
 * </Modal>
 * ```
 */
export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  description,
  icon,
  children,
  footer,
  placement = "center",
}: ModalProps) {
  const isSheet = placement === "sheet";
  // Mantém a janela montada durante a saída de 120ms (Task #323)
  const { isMounted, isClosing } = usePresence(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isMounted) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      // m-0: dentro de listas com space-y, a margem herdada encolheria a janela fixa
      className={`fixed inset-0 m-0 z-50 flex justify-center ${
        isSheet ? "items-end sm:items-center sm:p-4" : "items-center p-4"
      } ${isClosing ? "pointer-events-none" : ""}`}
    >
      <div
        data-testid="modal-backdrop"
        onClick={onClose}
        className={`fixed inset-0 bg-black/45 backdrop-blur-xs ${
          isClosing ? "m-backdrop-out" : "m-backdrop-in"
        }`}
      />

      <div
        className={`relative z-10 w-full max-w-lg flex flex-col bg-brand-surface border border-brand-border overflow-hidden shadow-xl ${
          isSheet
            ? "max-h-[85dvh] sm:max-h-[calc(100dvh-2rem)] rounded-t-2xl sm:rounded-2xl"
            : "max-h-[calc(100dvh-2rem)] rounded-2xl"
        } ${isClosing ? "m-panel-out" : "m-panel-in"}`}
      >
        <div className="shrink-0 bg-brand-soft border-b border-brand-border px-5 sm:px-6 py-4 sm:py-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {icon && (
              <span className="w-11 h-11 rounded-2xl bg-brand-blush text-brand-primary-hover inline-flex items-center justify-center shrink-0">
                {icon}
              </span>
            )}
            <div>
              {subtitle && (
                <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary mb-0.5">
                  {subtitle}
                </p>
              )}
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-brand-plum leading-snug">
                {title}
              </h2>
              {description && (
                <p className="text-xs sm:text-sm text-text-secondary mt-1">{description}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela modal"
            className="touch-target rounded-xl text-brand-muted hover:text-brand-plum hover:bg-brand-surface/80 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Conteúdo longo rola dentro da janela no celular, mantendo os botões à vista */}
        {children && (
          <div className="min-h-0 overflow-y-auto px-5 sm:px-6 py-4 text-sm text-text-primary">
            {children}
          </div>
        )}

        {footer && (
          <div className="shrink-0 px-5 sm:px-6 py-3.5 border-t border-brand-border flex flex-wrap items-center justify-end gap-2.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
