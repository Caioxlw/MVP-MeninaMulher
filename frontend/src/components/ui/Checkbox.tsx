import { Check, Minus } from "lucide-react";
import { type InputHTMLAttributes, type ReactNode, useEffect, useRef } from "react";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  /** Estado "parcialmente marcado" (ex.: "Selecionar todos" com só parte dos itens marcada). */
  indeterminate?: boolean;
  /** Texto ao lado da caixa. Sem ele, informe `aria-label`. */
  label?: ReactNode;
  /** Classes extras do contêiner clicável (área de toque >= 44px). */
  className?: string;
}

/**
 * Caixa de seleção da Menina Mulher (Task #322 / PBI #318 — RNF07).
 * Usa o input nativo (acessível e testável) escondido visualmente, com uma caixa
 * arredondada na cor da marca: rosa com ✓ quando marcada e com traço quando parcial.
 *
 * @example
 * ```tsx
 * <Checkbox checked={sel} onChange={() => setSel(!sel)} aria-label="Selecionar Sutiã Noir" />
 * <Checkbox checked={all} indeterminate={some} onChange={toggleAll} label="Selecionar todos" />
 * ```
 */
export function Checkbox({
  indeterminate = false,
  label,
  className = "",
  checked,
  disabled,
  ...inputProps
}: CheckboxProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isFilled = Boolean(checked) || indeterminate;

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  return (
    <label
      className={`touch-target inline-flex items-center gap-2.5 select-none ${
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"
      } ${label ? "" : "justify-center"} ${className}`}
    >
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        className="peer sr-only"
        {...inputProps}
      />
      <span
        aria-hidden="true"
        className={`w-5 h-5 shrink-0 rounded-md border-2 inline-flex items-center justify-center text-white transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-primary/40 peer-focus-visible:ring-offset-2 ${
          isFilled
            ? "bg-brand-primary border-brand-primary"
            : "bg-brand-surface border-brand-muted/60 hover:border-brand-primary"
        }`}
      >
        {indeterminate ? (
          <Minus className="w-3.5 h-3.5 m-check-in" strokeWidth={3} />
        ) : checked ? (
          <Check className="w-3.5 h-3.5 m-check-in" strokeWidth={3} />
        ) : null}
      </span>
      {label}
    </label>
  );
}
