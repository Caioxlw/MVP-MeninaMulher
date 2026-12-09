import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import {
  createContext,
  type CSSProperties,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { canAnimate, MOTION_EXIT_MS } from "../../hooks/useMotion";

export type ToastVariant = "success" | "info" | "warning" | "error";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  action?: ToastAction;
  /** Tempo em ms até fechar sozinho. Padrão: 4000 (6000 quando há ação). */
  duration?: number;
}

export interface ToastContextValue {
  showToast: (options: ToastOptions) => string;
  dismissToast: (id: string) => void;
}

interface ToastEntry extends ToastOptions {
  id: string;
  /** Em saída (animação de 120ms antes de sair da lista). */
  leaving?: boolean;
}

/** Quantidade máxima de toasts visíveis ao mesmo tempo (os mais antigos saem primeiro). */
export const MAX_VISIBLE_TOASTS = 3;
const DEFAULT_DURATION_MS = 4000;
const DEFAULT_DURATION_WITH_ACTION_MS = 6000;

const ToastContext = createContext<ToastContextValue | null>(null);

const NOOP_TOAST: ToastContextValue = {
  showToast: () => "",
  dismissToast: () => {},
};

const ICON_STYLES: Record<ToastVariant, string> = {
  success: "bg-status-success text-white",
  info: "bg-brand-primary text-white",
  warning: "bg-status-warning text-white",
  error: "bg-status-danger text-white",
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  switch (variant) {
    case "success":
      return <CheckCircle2 className="w-4 h-4" />;
    case "warning":
      return <TriangleAlert className="w-4 h-4" />;
    case "error":
      return <AlertCircle className="w-4 h-4" />;
    default:
      return <Info className="w-4 h-4" />;
  }
}

function ToastItem({ toast, onDismiss }: { toast: ToastEntry; onDismiss: (id: string) => void }) {
  const variant = toast.variant ?? "success";
  const duration =
    toast.duration ?? (toast.action ? DEFAULT_DURATION_WITH_ACTION_MS : DEFAULT_DURATION_MS);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  // Muda a cada reinício do tempo para recriar a barra cheia (decisão 2B da Task #322)
  const [countdownRun, setCountdownRun] = useState(0);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleDismiss = useCallback(() => {
    clearTimer();
    if (duration > 0) {
      timerRef.current = setTimeout(() => onDismiss(toast.id), duration);
    }
  }, [clearTimer, duration, onDismiss, toast.id]);

  useEffect(() => {
    scheduleDismiss();
    return clearTimer;
  }, [scheduleDismiss, clearTimer]);

  const pause = () => {
    clearTimer();
    setIsPaused(true);
  };

  const resume = () => {
    setIsPaused(false);
    setCountdownRun((run) => run + 1);
    scheduleDismiss();
  };

  const countdownStyle = {
    "--toast-duration": `${duration}ms`,
    animationPlayState: isPaused ? "paused" : "running",
  } as CSSProperties;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      data-testid="store-toast"
      onMouseEnter={pause}
      onMouseLeave={resume}
      onFocus={pause}
      onBlur={resume}
      className={`relative overflow-hidden w-full max-w-sm bg-brand-plum text-white rounded-2xl shadow-lg border border-white/10 p-3 pl-3.5 flex items-center gap-3 ${
        toast.leaving ? "m-toast-out pointer-events-none" : "m-toast-in pointer-events-auto"
      }`}
    >
      <span
        className={`w-8 h-8 rounded-xl inline-flex items-center justify-center shrink-0 ${ICON_STYLES[variant]}`}
      >
        <ToastIcon variant={variant} />
      </span>

      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold leading-snug">{toast.title}</p>
        {toast.description && (
          <p className="text-xs text-white/80 leading-snug truncate">{toast.description}</p>
        )}
      </div>

      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            onDismiss(toast.id);
          }}
          className="touch-target shrink-0 px-2.5 rounded-xl text-xs font-bold text-brand-blush underline underline-offset-2 hover:bg-white/10 cursor-pointer"
        >
          {toast.action.label}
        </button>
      )}

      <button
        type="button"
        aria-label="Fechar notificação"
        onClick={() => onDismiss(toast.id)}
        className="touch-target shrink-0 rounded-xl inline-flex items-center justify-center text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
      >
        <X className="w-4 h-4" />
      </button>

      {duration > 0 && (
        <span
          key={countdownRun}
          aria-hidden="true"
          data-testid="toast-countdown"
          style={countdownStyle}
          className="absolute inset-x-0 bottom-0 h-[3px] bg-brand-blush origin-left animate-toast-countdown motion-reduce:animate-none"
        />
      )}
    </div>
  );
}

/**
 * Provedor de notificações rápidas (toast) da loja (Task #322 / PBI #318 — RNF07).
 * Os toasts aparecem acima da barra inferior no celular, fecham sozinhos e pausam
 * o tempo enquanto o mouse ou o foco do teclado estiver sobre eles.
 *
 * @example
 * ```tsx
 * const { showToast } = useToast();
 * showToast({ title: "Adicionado à sacola", action: { label: "Ver sacola", onClick: abrirSacola } });
 * ```
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  const sequenceRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const remove = () => setToasts((prev) => prev.filter((toast) => toast.id !== id));
    if (!canAnimate()) {
      remove();
      return;
    }
    // Marca a saída (120ms) e só então tira da lista (Task #323)
    setToasts((prev) =>
      prev.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast))
    );
    setTimeout(remove, MOTION_EXIT_MS);
  }, []);

  const showToast = useCallback((options: ToastOptions) => {
    sequenceRef.current += 1;
    const id = `toast-${sequenceRef.current}`;
    setToasts((prev) => [...prev, { ...options, id }].slice(-MAX_VISIBLE_TOASTS));
    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ showToast, dismissToast }),
    [showToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-live="polite"
        aria-label="Notificações"
        className="pointer-events-none fixed inset-x-0 bottom-[var(--toast-mobile-bottom,5rem)] md:bottom-6 z-40 flex flex-col items-center gap-2 px-4"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismissToast} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

/**
 * Retorna as funções de toast. Fora de um `ToastProvider`, devolve funções vazias,
 * para que componentes reutilizados (ex.: em testes isolados) não quebrem.
 */
export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? NOOP_TOAST;
}
