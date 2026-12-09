import { Minus, Plus } from "lucide-react";
import { type KeyboardEvent, useState } from "react";

export interface QuantityStepperProps {
  /** Quantidade atual. */
  value: number;
  /** Chamado com a nova quantidade (botões ou digitação confirmada com Enter/saída do campo). */
  onChange: (next: number) => void;
  /** Mínimo aceito (padrão 0: o pai decide o que fazer ao zerar). */
  min?: number;
  /** Máximo disponível (ex.: estoque). Sem valor, não há limite. */
  max?: number;
  /** Nome da peça para os rótulos acessíveis ("Aumentar quantidade de ..."). */
  itemLabel?: string;
  disabled?: boolean;
  /** data-testid do campo digitável (útil em telas com mais de um seletor). */
  inputTestId?: string;
}

/**
 * Seletor de quantidade com botões − / + e campo digitável (Task #321 / PBI #318 — RNF07).
 * A digitação só é aplicada ao confirmar (Enter ou ao sair do campo); valores acima do
 * máximo são ajustados para o máximo e entradas inválidas voltam ao valor anterior.
 */
export function QuantityStepper({
  value,
  onChange,
  min = 0,
  max,
  itemLabel,
  disabled = false,
  inputTestId,
}: QuantityStepperProps) {
  const [draft, setDraft] = useState(String(value));
  const [syncedValue, setSyncedValue] = useState(value);

  // Quando a quantidade muda por fora (botões, outra aba), o campo acompanha
  if (value !== syncedValue) {
    setSyncedValue(value);
    setDraft(String(value));
  }

  const suffix = itemLabel ? ` de ${itemLabel}` : "";
  const hasMax = typeof max === "number" && Number.isFinite(max);
  const canIncrease = !disabled && (!hasMax || value < (max as number));
  const canDecrease = !disabled && value > min;

  const commitDraft = () => {
    const digits = draft.replace(/\D/g, "");
    if (digits === "") {
      setDraft(String(value));
      return;
    }
    let next = Math.max(min, Number.parseInt(digits, 10));
    if (hasMax) next = Math.min(next, max as number);
    // Volta ao valor atual: se o pai aceitar a mudança, a sincronização acima atualiza o campo
    setDraft(String(value));
    if (next !== value) onChange(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitDraft();
    } else if (event.key === "Escape") {
      setDraft(String(value));
    }
  };

  const buttonClass =
    "touch-target min-w-11 min-h-11 rounded-lg bg-brand-surface text-brand-plum hover:text-brand-primary transition-colors inline-flex items-center justify-center cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:text-brand-plum";

  return (
    <div className="inline-flex items-center gap-1 bg-brand-soft border border-brand-border rounded-xl p-1">
      <button
        type="button"
        aria-label={`Diminuir quantidade${suffix}`}
        disabled={!canDecrease}
        onClick={() => onChange(value - 1)}
        className={buttonClass}
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        data-testid={inputTestId}
        aria-label={`Quantidade${suffix}`}
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, "").slice(0, 3))}
        onBlur={commitDraft}
        onKeyDown={handleKeyDown}
        onFocus={(e) => e.target.select()}
        className="w-10 min-h-11 text-center text-sm font-bold text-brand-plum bg-transparent rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
      />
      <button
        type="button"
        aria-label={`Aumentar quantidade${suffix}`}
        disabled={!canIncrease}
        onClick={() => onChange(value + 1)}
        className={buttonClass}
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
