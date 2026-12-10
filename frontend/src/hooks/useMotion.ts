import { type RefObject, useEffect, useRef, useState } from "react";

/** Duração da saída de painéis, modais, menus e toasts (token --m-close). */
export const MOTION_EXIT_MS = 120;

/**
 * Diz se a página pode animar: o navegador precisa suportar `matchMedia` e a pessoa
 * não pode ter pedido para reduzir o movimento. Em testes (jsdom) é sempre falso,
 * então modais e toasts somem na hora, como antes da camada de motion.
 */
export function canAnimate(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: no-preference)").matches
  );
}

/**
 * Mantém um elemento montado durante a animação de saída (Task #323).
 * Sem animação possível, desmonta na mesma hora em que `isOpen` vira falso.
 */
export function usePresence(isOpen: boolean, exitMs = MOTION_EXIT_MS) {
  const [isRendered, setIsRendered] = useState(isOpen);
  const [prevOpen, setPrevOpen] = useState(isOpen);

  if (isOpen !== prevOpen) {
    setPrevOpen(isOpen);
    setIsRendered(isOpen || canAnimate());
  }

  useEffect(() => {
    if (isOpen || !isRendered) return;
    const timer = setTimeout(() => setIsRendered(false), exitMs);
    return () => clearTimeout(timer);
  }, [isOpen, isRendered, exitMs]);

  return { isMounted: isOpen || isRendered, isClosing: !isOpen && isRendered };
}

const PULSE_SCALES = {
  /** Contadores do cabeçalho ao aumentar. */
  badge: [1, 1.12, 1],
  /** Coração ao favoritar/desfavoritar. */
  heart: [0.92, 1.08, 1],
} as const;

/**
 * Micro-pulso de 180ms com a Web Animations API, sem remontar o elemento.
 * Não faz nada sem suporte (jsdom) ou com "reduzir movimento".
 */
export function pulse(element: Element | null | undefined, kind: keyof typeof PULSE_SCALES) {
  if (!element || typeof (element as HTMLElement).animate !== "function" || !canAnimate()) return;
  (element as HTMLElement).animate(
    PULSE_SCALES[kind].map((scale) => ({ transform: `scale(${scale})` })),
    { duration: 180, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }
  );
}

/** Pulsa o elemento quando o número aumenta (ex.: contador da sacola no cabeçalho). */
export function usePulseOnIncrease(ref: RefObject<Element | null>, value: number) {
  const previous = useRef(value);
  useEffect(() => {
    if (value > previous.current) pulse(ref.current, "badge");
    previous.current = value;
  }, [ref, value]);
}
