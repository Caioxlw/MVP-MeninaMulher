import { useCallback, useEffect, useRef, useState } from "react";
import { fetchPublicProducts, type CatalogProductItem } from "../services/catalogApi";
import { useRealtimeSubscription } from "../services/realtimeEvents";

export function usePublicCatalog() {
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchCatalog = useCallback((silent: boolean, resetLoading = false) => {
    const requestId = ++requestIdRef.current;
    if (!silent && resetLoading) {
      setIsLoadingCatalog(true);
      setCatalogError(null);
    }

    fetchPublicProducts()
      .then((items) => {
        if (!isMountedRef.current || requestId !== requestIdRef.current) return;
        setCatalogProducts(items);
        setCatalogError(null);
      })
      .catch((err: unknown) => {
        if (!isMountedRef.current || requestId !== requestIdRef.current || silent) return;
        setCatalogProducts([]);
        setCatalogError(
          err instanceof Error ? err.message : "Não foi possível carregar os produtos do catálogo."
        );
      })
      .finally(() => {
        if (isMountedRef.current && requestId === requestIdRef.current) {
          setIsLoadingCatalog(false);
        }
      });
  }, []);

  useEffect(() => {
    fetchCatalog(false);
  }, [fetchCatalog]);

  useRealtimeSubscription(
    "public",
    ["catalog.updated", "stock.updated"],
    () => {
      fetchCatalog(true);
    },
    { debounceMs: 300 }
  );

  const loadCatalog = useCallback(() => {
    fetchCatalog(false, true);
  }, [fetchCatalog]);

  return { catalogProducts, isLoadingCatalog, catalogError, loadCatalog };
}
