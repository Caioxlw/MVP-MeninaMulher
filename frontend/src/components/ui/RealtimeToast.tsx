import { BellRing, X } from "lucide-react";
import { type ReactNode, useEffect, useRef } from "react";

export interface RealtimeToastProps {
  visible: boolean;
  title: string;
  message?: string;
  autoDismissMs?: number;
  actionLabel?: string;
  onAction?: () => void;
  onClose: () => void;
  icon?: ReactNode;
}

export function RealtimeToast({
  visible,
  title,
  message,
  autoDismissMs = 6000,
  actionLabel,
  onAction,
  onClose,
  icon,
}: RealtimeToastProps) {
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!visible || autoDismissMs <= 0) return;

    const timer = setTimeout(() => {
      onCloseRef.current();
    }, autoDismissMs);

    return () => clearTimeout(timer);
  }, [visible, autoDismissMs, title, message]);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="realtime-toast"
      className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-40 max-w-sm w-[calc(100vw-2rem)] bg-brand-surface border border-brand-border rounded-2xl shadow-lg p-4 flex items-start justify-between gap-3"
    >
      <div className="flex items-start gap-3 min-w-0">
        <span className="w-9 h-9 rounded-xl bg-brand-primary text-white inline-flex items-center justify-center shrink-0 mt-0.5">
          {icon ?? <BellRing className="w-4 h-4" />}
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-bold text-brand-plum leading-snug">{title}</p>
          {message && <p className="text-xs text-text-secondary leading-relaxed">{message}</p>}
          {actionLabel && onAction && (
            <button
              type="button"
              onClick={onAction}
              className="mt-1 text-xs font-bold text-brand-primary hover:underline cursor-pointer"
            >
              {actionLabel}
            </button>
          )}
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar notificação"
        className="touch-target rounded-xl inline-flex items-center justify-center shrink-0 text-brand-muted hover:text-brand-plum hover:bg-brand-soft cursor-pointer transition-colors"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
