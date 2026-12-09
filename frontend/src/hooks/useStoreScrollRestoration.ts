import { useEffect, useRef } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

/**
 * Controla a rolagem das rotas da loja pública:
 * - PUSH / REPLACE em mudança de rota: posiciona no topo (0, 0).
 * - POP (voltar/avançar): restaura a posição Y salva anteriormente, inclusive
 *   após carregamento assíncrono do catálogo.
 */
export function useStoreScrollRestoration() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const scrollPositionsRef = useRef<Map<string, number>>(new Map());
  const previousPathnameRef = useRef<string>(location.pathname);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previousRestoration;
    };
  }, []);

  useEffect(() => {
    const currentKey = location.key || location.pathname;
    const positions = scrollPositionsRef.current;
    const handleScroll = () => {
      positions.set(currentKey, window.scrollY);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      positions.set(currentKey, window.scrollY);
      window.removeEventListener("scroll", handleScroll);
    };
  }, [location.key, location.pathname]);

  useEffect(() => {
    if (previousPathnameRef.current === location.pathname) {
      return;
    }
    previousPathnameRef.current = location.pathname;

    if (navigationType !== "POP") {
      window.scrollTo(0, 0);
      return;
    }

    const currentKey = location.key || location.pathname;
    const targetY = scrollPositionsRef.current.get(currentKey) ?? 0;
    window.scrollTo(0, targetY);

    if (targetY <= 0) {
      return;
    }

    let cancelled = false;
    const cancelRestoration = () => {
      cancelled = true;
    };

    window.addEventListener("wheel", cancelRestoration, { once: true, passive: true });
    window.addEventListener("touchstart", cancelRestoration, { once: true, passive: true });
    window.addEventListener("keydown", cancelRestoration, { once: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        if (cancelled) return;
        window.scrollTo(0, targetY);
        if (document.documentElement.scrollHeight >= targetY + window.innerHeight) {
          observer?.disconnect();
        }
      });
      observer.observe(document.body);
    }

    const timeoutId = window.setTimeout(() => {
      observer?.disconnect();
    }, 1500);

    return () => {
      cancelled = true;
      observer?.disconnect();
      window.clearTimeout(timeoutId);
      window.removeEventListener("wheel", cancelRestoration);
      window.removeEventListener("touchstart", cancelRestoration);
      window.removeEventListener("keydown", cancelRestoration);
    };
  }, [location.key, location.pathname, navigationType]);
}
