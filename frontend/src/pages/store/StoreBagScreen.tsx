import {
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  ExternalLink,
  MessageCircle,
  Pencil,
  Phone,
  Trash2,
  User,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  ColorSwatch,
  EmptyState,
  Input,
  Modal,
  QuantityStepper,
  useToast,
} from "../../components/ui";
import {
  VariantPickerModal,
  type VariantPickerSelection,
} from "../../components/store/VariantPickerModal";
import { useCart } from "../../contexts/StoreContext";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { fetchPublicProducts, type CatalogProductItem } from "../../services/catalogApi";
import { CUSTOMER_PHONE_ERROR, parseCustomerPhone } from "../../services/customerContact";
import { findSoldOutItems, suggestAlternatives } from "../../services/relatedProducts";
import { useRealtimeSubscription } from "../../services/realtimeEvents";
import {
  buildWhatsAppCheckoutUrl,
  buildWhatsAppOrderMessageLines,
  formatOrderCurrencyBRL,
  formatOrderNumberTag,
  resolveOrderNumberForCheckout,
} from "../../services/whatsappOrderMessage";
import type { CartItem } from "../../types/cart";

/** Peças que esgotaram enquanto a cliente decidia, com opções parecidas (Task #34). */
interface SoldOutState {
  pieces: string[];
  suggestions: CatalogProductItem[];
}

interface LastSentOrderState {
  orderTag: string;
  whatsappUrl: string;
  messageText: string;
  signature: string;
}

/** Distância do toast até a base da tela quando a barra fixa da sacola aparece (celular). */
const TOAST_OFFSET_WITH_BAG_BAR = "8.5rem";
const PREVIEW_PANEL_ID = "whatsapp-order-preview-panel";

/**
 * C09 / Desktop Sacola de Compras (/sacola)
 */
export function StoreBagScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const location = useLocation();
  /** Volta para a tela anterior; aberta por link direto, leva ao catálogo (Task #350). */
  const handleGoBack = () => {
    if (location.key !== "default") {
      navigate(-1);
      return;
    }
    navigate(ROUTES.store.catalog);
  };
  const {
    items,
    hasUnavailableItems,
    addToCart,
    setItemQuantity,
    changeItemVariant,
    removeFromCart,
    clearCart,
    syncCartWithCatalog,
  } = useCart();
  const { showToast } = useToast();
  // Guarda os itens DESMARCADOS: peças novas entram marcadas por padrão (Task #321)
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());
  const selectedItems = useMemo(
    () => items.filter((item) => !excludedIds.has(item.id)),
    [items, excludedIds]
  );
  const selectedCount = selectedItems.reduce((acc, item) => acc + item.quantity, 0);
  const selectedAmount =
    Math.round(selectedItems.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0) * 100) /
    100;
  const hasSelection = selectedItems.length > 0;
  const allSelected = items.length > 0 && selectedItems.length === items.length;

  // Catálogo público: estoque por variação e troca de cor/tamanho. Sem resposta da API,
  // a sacola não limita a quantidade (o back-end valida) e esconde o botão "Alterar".
  const [catalogProducts, setCatalogProducts] = useState<CatalogProductItem[]>([]);
  const { stockByVariant, productsById } = useMemo(() => {
    const stock: Record<string, number> = {};
    const byId: Record<string, CatalogProductItem> = {};
    for (const product of catalogProducts) {
      byId[product.id] = product;
      for (const variant of product.variants) {
        stock[variant.id] = variant.stock;
      }
    }
    return { stockByVariant: stock, productsById: byId };
  }, [catalogProducts]);
  const [pendingRemoval, setPendingRemoval] = useState<CartItem | null>(null);
  const [editingItem, setEditingItem] = useState<CartItem | null>(null);
  const editingProduct = editingItem ? productsById[editingItem.productId] : undefined;
  // Mantém a última peça editada para a janela animar a saída (Task #323); cada abertura recomeça
  const [editSession, setEditSession] = useState<{
    item: CartItem;
    product: CatalogProductItem;
    id: number;
  } | null>(null);
  const [prevEditingItem, setPrevEditingItem] = useState<CartItem | null>(null);
  if (editingItem !== prevEditingItem) {
    setPrevEditingItem(editingItem);
    if (editingItem && editingProduct) {
      setEditSession((current) => ({
        item: editingItem,
        product: editingProduct,
        id: (current?.id ?? 0) + 1,
      }));
    }
  }
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  // Nome e telefone opcionais, pedidos na janela de envio (Task #321 / RNF06)
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [lastSentOrder, setLastSentOrder] = useState<LastSentOrderState | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [soldOut, setSoldOut] = useState<SoldOutState | null>(null);
  const isSubmittingRef = useRef(false);
  const syncRequestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const hasItems = items.length > 0;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const syncBagWithCatalog = useCallback(() => {
    if (!hasItems) return;
    const requestId = ++syncRequestIdRef.current;
    fetchPublicProducts()
      .then((products) => {
        if (!isMountedRef.current || requestId !== syncRequestIdRef.current) return;
        setCatalogProducts(products);
        syncCartWithCatalog(products);
      })
      .catch(() => {
        // Sem catálogo: a sacola continua funcionando sem limite de estoque
      });
  }, [hasItems, syncCartWithCatalog]);

  useEffect(() => {
    syncBagWithCatalog();
  }, [syncBagWithCatalog]);

  useRealtimeSubscription("public", ["catalog.updated", "stock.updated"], syncBagWithCatalog, {
    debounceMs: 300,
    enabled: hasItems,
  });

  // Sobe os toasts para não ficarem atrás da barra fixa do celular
  useEffect(() => {
    if (!hasItems || typeof document === "undefined") return;
    const root = document.documentElement;
    root.style.setProperty("--toast-mobile-bottom", TOAST_OFFSET_WITH_BAG_BAR);
    return () => {
      root.style.removeProperty("--toast-mobile-bottom");
    };
  }, [hasItems]);

  // A prévia não tem número: o oficial só existe depois que a API registra o pedido (Task #349)
  const messageInput = {
    items: selectedItems,
    totalCount: selectedCount,
    totalAmount: selectedAmount,
    customerName,
    notes,
  };
  const whatsappMessageLines = buildWhatsAppOrderMessageLines(messageInput);
  const checkoutSignature = JSON.stringify({
    items: selectedItems.map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
    customerName: customerName.trim(),
    customerPhone: customerPhone.trim(),
    notes: notes.trim(),
  });

  const toggleItemSelected = (itemId: string) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) {
        next.delete(itemId);
      } else {
        next.add(itemId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    setExcludedIds(allSelected ? new Set(items.map((item) => item.id)) : new Set());
  };

  const restoreItems = (removed: CartItem[]) => {
    for (const item of removed) {
      const { quantity, ...input } = item;
      addToCart(input, quantity);
    }
  };

  const removeWithUndo = (removed: CartItem[]) => {
    if (removed.length === 0) return;
    for (const item of removed) removeFromCart(item.id);
    showToast({
      variant: "info",
      title:
        removed.length === 1
          ? "1 peça removida da sacola"
          : `${removed.length} peças removidas da sacola`,
      description: removed.length === 1 ? removed[0].name : undefined,
      action: { label: "Desfazer", onClick: () => restoreItems(removed) },
    });
  };

  const handleQuantityChange = (item: CartItem, next: number) => {
    if (next <= 0) {
      setPendingRemoval(item);
      return;
    }
    setItemQuantity(item.id, next);
  };

  const handleChangeVariant = (item: CartItem, selection: VariantPickerSelection) => {
    setEditingItem(null);
    const isSameVariant = selection.variantId === item.variantId;
    if (isSameVariant && selection.quantity === item.quantity) return;

    // Se a nova variação já estava na sacola, soma as quantidades (sem passar do estoque)
    const twin = isSameVariant
      ? undefined
      : items.find((other) => other.id !== item.id && other.variantId === selection.variantId);
    const quantity = Math.min(selection.quantity + (twin?.quantity ?? 0), selection.stock);

    const nextId = changeItemVariant(
      item.id,
      {
        productId: item.productId,
        variantId: selection.variantId,
        name: item.name,
        category: item.category,
        color: selection.color,
        colorHex: selection.colorHex,
        size: selection.size,
        unitPrice: item.unitPrice,
        imageUrl: selection.imageUrl ?? item.imageUrl,
        imageAlt: selection.imageAlt || item.imageAlt,
      },
      quantity
    );
    if (!nextId) return;

    // A peça alterada continua marcada (ou desmarcada) como estava
    setExcludedIds((prev) => {
      const next = new Set(prev);
      const wasExcluded = next.has(item.id);
      next.delete(item.id);
      next.delete(nextId);
      if (wasExcluded) next.add(nextId);
      return next;
    });

    showToast({
      variant: "success",
      title: "Peça atualizada",
      description: twin
        ? `${item.name} • ${selection.color} • ${selection.size}: somada à peça igual que já estava na sacola (${quantity} un.)`
        : `${quantity}x ${item.name} • ${selection.color} • ${selection.size}`,
    });
  };

  const confirmPendingRemoval = () => {
    if (pendingRemoval) removeFromCart(pendingRemoval.id);
    setPendingRemoval(null);
  };

  const unavailableBagItems = useMemo(
    () => items.filter((item) => Boolean(item.unavailableReason)),
    [items]
  );
  const reducedStockBagItems = useMemo(
    () =>
      items.filter(
        (item) =>
          !item.unavailableReason &&
          typeof item.availableStock === "number" &&
          item.availableStock > 0 &&
          item.quantity > item.availableStock
      ),
    [items]
  );
  const priceUpdatedBagItems = useMemo(
    () =>
      items.filter(
        (item) =>
          typeof item.previousUnitPrice === "number" && item.previousUnitPrice !== item.unitPrice
      ),
    [items]
  );
  const hasBlockingIssues = hasUnavailableItems;
  const canSubmitOrder = hasSelection && !hasBlockingIssues;

  const handleOpenCheckout = () => {
    if (!canSubmitOrder) return;
    setSubmitError(null);
    setSoldOut(null);
    setPhoneError(null);
    setIsCheckoutOpen(true);
  };

  const handleCloseCheckout = () => {
    if (isSubmitting) return;
    setIsCheckoutOpen(false);
  };

  const handleSendToWhatsApp = async () => {
    if (isSubmittingRef.current || !canSubmitOrder) return;
    const phone = parseCustomerPhone(customerPhone);
    if (!phone.ok) {
      setPhoneError(CUSTOMER_PHONE_ERROR);
      return;
    }
    if (lastSentOrder && lastSentOrder.signature === checkoutSignature) {
      window.open(lastSentOrder.whatsappUrl, "_blank", "noopener,noreferrer");
      setIsCheckoutOpen(false);
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setSoldOut(null);

    try {
      const result = await resolveOrderNumberForCheckout(
        selectedItems,
        undefined,
        customerName,
        phone.digits
      );
      const finalOrderTag = formatOrderNumberTag(result.orderNumber);
      const finalMessageInput = {
        ...messageInput,
        orderNumber: result.orderNumber,
      };
      const finalMessageText = buildWhatsAppOrderMessageLines(finalMessageInput).join("\n");
      const finalWhatsappUrl = buildWhatsAppCheckoutUrl(finalMessageInput);

      window.open(finalWhatsappUrl, "_blank", "noopener,noreferrer");

      setIsCheckoutOpen(false);
      setLastSentOrder({
        orderTag: finalOrderTag,
        whatsappUrl: finalWhatsappUrl,
        messageText: finalMessageText,
        signature: checkoutSignature,
      });
      setCopiedMessage(false);
    } catch (err) {
      setLastSentOrder(null);
      setSubmitError(
        err instanceof Error && err.message.trim()
          ? err.message
          : "Não foi possível registrar seu pedido. Tente novamente."
      );
      await checkSoldOutPieces();
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  /**
   * Se o envio falhou porque alguma peça esgotou enquanto a cliente decidia, mostra quais
   * e sugere produtos parecidos com estoque. Também atualiza os avisos de estoque da sacola.
   */
  const checkSoldOutPieces = async () => {
    try {
      const freshCatalog = await fetchPublicProducts();
      setCatalogProducts(freshCatalog);
      syncCartWithCatalog(freshCatalog);
      const soldOutItems = findSoldOutItems(selectedItems, freshCatalog);
      if (soldOutItems.length === 0) return;
      setSoldOut({
        pieces: soldOutItems.map((soldOutItem) => {
          const item = selectedItems.find(
            (candidate) => candidate.variantId === soldOutItem.variantId
          );
          return item ? `${item.name} (${item.color}, Tam ${item.size})` : "Peça da sacola";
        }),
        suggestions: suggestAlternatives(soldOutItems, freshCatalog, 3),
      });
    } catch {
      // Sem catálogo: fica só a mensagem de erro do envio
    }
  };

  const handleCopyOrderMessage = async (textToCopy: string) => {
    try {
      await navigator.clipboard?.writeText(textToCopy);
      setCopiedMessage(true);
    } catch {
      setCopiedMessage(true);
    }
  };

  const countLabel =
    selectedCount === 1 ? "1 item selecionado" : `${selectedCount} itens selecionados`;
  const piecesLabel = `${selectedCount} ${selectedCount === 1 ? "peça" : "peças"}`;

  return (
    <div
      className={`max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 md:py-8 space-y-6 ${
        hasItems ? "pb-24 md:pb-8" : ""
      }`}
    >
      {/* Cabeçalho da Sacola */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="bag-back-button"
            onClick={handleGoBack}
            className="touch-target shrink-0 inline-flex items-center gap-1 pl-2 pr-3.5 rounded-full border border-brand-primary/40 bg-brand-blush/60 text-sm font-bold text-brand-primary-hover shadow-xs hover:bg-brand-primary hover:border-brand-primary hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            Voltar
          </button>
          <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum">
            {descriptor.title}
          </h1>
          <Badge variant="blush">{countLabel}</Badge>
        </div>

        {hasItems && (
          <div className="flex flex-wrap items-center gap-1">
            {hasSelection && !allSelected && (
              <button
                type="button"
                onClick={() => removeWithUndo(selectedItems)}
                className="touch-target inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-brand-muted hover:text-status-danger hover:bg-brand-soft transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remover selecionados
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsClearModalOpen(true)}
              className="touch-target inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-semibold text-brand-muted hover:text-status-danger hover:bg-brand-soft transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Limpar sacola
            </button>
          </div>
        )}
      </div>

      {!hasItems ? (
        <EmptyState
          title="Sua sacola está vazia"
          description="Explore o catálogo da Menina Mulher para adicionar suas peças favoritas e enviar o pedido pronto pelo WhatsApp."
          actionLabel="Explorar Catálogo"
          onAction={() => navigate(ROUTES.store.home)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start">
          {/* Coluna Esquerda: Lista de Itens na Sacola */}
          <section className="md:col-span-7 space-y-3">
            {unavailableBagItems.length > 0 && (
              <Alert variant="error" title="Atenção: há itens indisponíveis na sua sacola">
                Uma ou mais peças foram ocultadas ou esgotaram. Remova os itens indisponíveis antes
                de finalizar o pedido.
              </Alert>
            )}
            {reducedStockBagItems.length > 0 && (
              <Alert variant="warning" title="Estoque reduzido em itens da sacola">
                Algumas peças têm menos unidades disponíveis do que a quantidade selecionada. Ajuste
                a quantidade para continuar.
              </Alert>
            )}
            {priceUpdatedBagItems.length > 0 && (
              <Alert variant="info" title="Preços atualizados automaticamente">
                Os valores de {priceUpdatedBagItems.length}{" "}
                {priceUpdatedBagItems.length === 1 ? "item foram" : "itens foram"} sincronizados com
                o catálogo atual.
              </Alert>
            )}
            <Checkbox
              checked={allSelected}
              indeterminate={hasSelection && !allSelected}
              onChange={handleToggleSelectAll}
              className="px-1 text-sm font-semibold text-brand-plum"
              label="Selecionar todos"
            />
            <div className="space-y-3">
              {items.map((item) => {
                const imageKey = item.imageUrl ? `${item.id}:${item.imageUrl}` : "";
                const showImage = Boolean(item.imageUrl) && !failedImages[imageKey];
                const isSelected = !excludedIds.has(item.id);
                const stock =
                  typeof stockByVariant[item.variantId] === "number"
                    ? stockByVariant[item.variantId]
                    : item.availableStock;
                const hasStockInfo = typeof stock === "number";
                const unavailableReason = item.unavailableReason;
                const isUnavailable = Boolean(unavailableReason);
                const isSoldOut = isUnavailable || (hasStockInfo && stock <= 0);
                const isAboveStock =
                  !isUnavailable && hasStockInfo && stock > 0 && item.quantity > stock;
                const isAtStock =
                  !isUnavailable && hasStockInfo && stock > 0 && item.quantity === stock;
                const hasPriceChange =
                  typeof item.previousUnitPrice === "number" &&
                  item.previousUnitPrice !== item.unitPrice;
                const unavailableLabel =
                  unavailableReason === "product_hidden_or_removed"
                    ? "Produto indisponível"
                    : unavailableReason === "variant_removed"
                      ? "Variação removida"
                      : "Variação esgotada";
                return (
                  <article
                    key={item.id}
                    data-testid={`bag-item-${item.id}`}
                    className={`bg-brand-surface border transition-colors rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 sm:gap-4 shadow-xs ${
                      isUnavailable
                        ? "border-status-danger/50 bg-status-danger-bg/20"
                        : isAboveStock
                          ? "border-status-warning/50"
                          : "border-brand-border hover:border-brand-primary/30"
                    } ${isSelected ? "" : "opacity-60"}`}
                  >
                    <div className="flex items-center gap-3 sm:gap-4">
                      <Checkbox
                        checked={isSelected}
                        onChange={() => toggleItemSelected(item.id)}
                        aria-label={`Selecionar ${item.name} (${item.color}, Tam ${item.size})`}
                        className="-ml-2 -mr-1 shrink-0"
                      />
                      {showImage ? (
                        <img
                          src={item.imageUrl}
                          alt={item.imageAlt || item.name}
                          onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                          className="w-20 h-24 object-cover rounded-xl bg-brand-soft border border-brand-border shrink-0"
                        />
                      ) : (
                        <div className="w-20 h-24 rounded-xl bg-brand-soft border border-brand-border flex flex-col items-center justify-center p-2 shrink-0">
                          <span className="text-[9px] font-bold uppercase text-brand-primary text-center leading-tight mb-1">
                            {item.category}
                          </span>
                          <span className="font-editorial font-bold text-brand-plum">MM</span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum">
                          {item.name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-brand-muted">
                          <ColorSwatch colorName={item.color} colorHex={item.colorHex} size="xs" />
                          <span>
                            Cor: <strong className="text-text-primary">{item.color}</strong>
                          </span>
                          <span>•</span>
                          <span>
                            Tamanho: <strong className="text-text-primary">{item.size}</strong>
                          </span>
                          {productsById[item.productId] && (
                            <button
                              type="button"
                              aria-label={`Alterar cor ou tamanho de ${item.name} (${item.color}, Tam ${item.size})`}
                              onClick={() => setEditingItem(item)}
                              className="touch-target inline-flex items-center gap-1 -my-2 px-2 rounded-lg font-semibold text-brand-primary hover:bg-brand-soft cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Alterar
                            </button>
                          )}
                        </div>

                        <div className="mt-1">
                          <QuantityStepper
                            value={item.quantity}
                            max={hasStockInfo && stock > 0 ? stock : undefined}
                            disabled={isSoldOut}
                            itemLabel={item.name}
                            onChange={(next) => handleQuantityChange(item, next)}
                          />
                        </div>

                        {isUnavailable && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outOfStock">{unavailableLabel}</Badge>
                            <p
                              data-testid={`bag-stock-hint-${item.id}`}
                              className="text-[11px] font-semibold text-status-danger"
                            >
                              {unavailableReason === "out_of_stock"
                                ? "Esgotado no momento. Remova ou toque em Alterar para escolher outra cor ou tamanho."
                                : "Remova este item para continuar com o pedido."}
                            </p>
                          </div>
                        )}
                        {!isUnavailable && isSoldOut && (
                          <p
                            data-testid={`bag-stock-hint-${item.id}`}
                            className="text-[11px] font-semibold text-status-danger"
                          >
                            Esgotado no momento. Remova ou toque em Alterar para escolher outra cor
                            ou tamanho.
                          </p>
                        )}
                        {isAboveStock && (
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="lowStock">Apenas {stock} un. em estoque</Badge>
                            <p
                              data-testid={`bag-stock-hint-${item.id}`}
                              className="text-[11px] font-semibold text-status-warning"
                            >
                              Só restam {stock} em estoque. Diminua a quantidade.
                            </p>
                            <button
                              type="button"
                              onClick={() => setItemQuantity(item.id, stock)}
                              className="text-[11px] font-bold text-brand-primary underline hover:text-brand-primary-hover cursor-pointer"
                            >
                              Ajustar para {stock} un.
                            </button>
                          </div>
                        )}
                        {isAtStock && (
                          <p
                            data-testid={`bag-stock-hint-${item.id}`}
                            className="text-[11px] text-brand-muted"
                          >
                            Máximo disponível em estoque: {stock}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end justify-between self-stretch">
                      <button
                        type="button"
                        aria-label={`Remover ${item.name} da sacola`}
                        onClick={() => removeWithUndo([item])}
                        className="touch-target inline-flex items-center justify-center text-brand-muted hover:text-status-danger rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <div className="text-right">
                        {hasPriceChange && (
                          <div className="flex items-center justify-end gap-1.5 mb-0.5">
                            <Badge variant="blush">Preço atualizado</Badge>
                            <span className="text-[11px] text-brand-muted line-through">
                              {formatOrderCurrencyBRL(item.previousUnitPrice!)}
                            </span>
                          </div>
                        )}
                        {item.quantity > 1 && (
                          <span className="text-[11px] text-brand-muted block">
                            {item.quantity}x {formatOrderCurrencyBRL(item.unitPrice)}
                          </span>
                        )}
                        <span className="font-editorial text-lg font-bold text-brand-plum">
                          {formatOrderCurrencyBRL(item.unitPrice * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Coluna Direita: Resumo do Pedido & Prévia Automática do WhatsApp */}
          <section className="md:col-span-5 md:sticky md:top-6 bg-brand-surface border border-brand-border rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-brand-border">
              <h2 className="font-editorial text-xl font-bold text-brand-plum">Resumo do Pedido</h2>
              <Badge variant="blush">ETAPA FINAL</Badge>
            </div>

            <div className="bg-brand-blush/20 rounded-xl p-4 space-y-3 border border-brand-border">
              <div className="flex items-center justify-between text-xs">
                <span className="text-brand-muted">Subtotal ({piecesLabel})</span>
                <strong className="text-text-primary">
                  {formatOrderCurrencyBRL(selectedAmount)}
                </strong>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-brand-muted">Envio & Entrega</span>
                <span className="font-bold text-brand-primary">A definir no WhatsApp</span>
              </div>

              <div className="pt-3 border-t border-brand-border flex items-baseline justify-between">
                <span className="text-sm font-bold text-brand-plum">Total estimado</span>
                <span className="font-editorial text-2xl font-bold text-brand-primary">
                  {formatOrderCurrencyBRL(selectedAmount)}
                </span>
              </div>
            </div>

            <Input
              label="Observações do pedido (opcional)"
              placeholder="Ex.: Embalagem para presente, tirar etiqueta..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />

            {/* Prévia da Mensagem do WhatsApp (PBI #24 / #25 — RF08, RF09; recolhível na Task #321) */}
            <div className="bg-status-success-bg/50 border border-status-success/25 rounded-xl p-2 space-y-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-expanded={isPreviewOpen}
                  aria-controls={PREVIEW_PANEL_ID}
                  onClick={() => setIsPreviewOpen((open) => !open)}
                  className="touch-target inline-flex items-center gap-1.5 px-1.5 rounded-lg text-xs font-bold text-status-success hover:bg-status-success/10 cursor-pointer"
                >
                  <ChevronDown
                    className={`w-4 h-4 transition-transform ${isPreviewOpen ? "rotate-180" : ""}`}
                  />
                  {isPreviewOpen ? "Ocultar prévia da mensagem" : "Ver prévia da mensagem"}
                </button>
              </div>
              <div
                id={PREVIEW_PANEL_ID}
                hidden={!isPreviewOpen}
                className={`px-1.5 pb-1.5 ${isPreviewOpen ? "m-reveal" : ""}`}
              >
                <pre
                  data-testid="whatsapp-order-preview"
                  className="text-xs text-text-primary whitespace-pre-wrap font-sans leading-relaxed"
                >
                  {whatsappMessageLines.join("\n")}
                </pre>
              </div>
            </div>

            {!hasSelection && (
              <p
                data-testid="bag-no-selection-hint"
                className="text-xs text-status-warning text-center"
              >
                Marque ao menos uma peça para enviar o pedido.
              </p>
            )}
            {hasBlockingIssues && (
              <p
                data-testid="bag-blocking-issues-hint"
                className="text-xs font-semibold text-status-danger text-center"
              >
                Resolva ou remova os itens indisponíveis/com estoque reduzido antes de enviar.
              </p>
            )}

            <Button
              variant="primary"
              fullWidth
              disabled={!canSubmitOrder}
              onClick={handleOpenCheckout}
            >
              <MessageCircle className="w-4 h-4" />
              Enviar Pedido pelo WhatsApp
            </Button>

            {lastSentOrder && (
              <div
                role="status"
                data-testid="whatsapp-sent-confirmation"
                className="bg-brand-soft border border-brand-border rounded-xl p-3.5 space-y-2.5 text-xs"
              >
                <p className="font-bold text-brand-plum">
                  ✅ Pedido {lastSentOrder.orderTag} pronto para envio no WhatsApp!
                </p>
                <p className="text-brand-muted">
                  Se a janela do WhatsApp não abriu automaticamente, use uma das opções abaixo:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={lastSentOrder.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-primary text-white font-semibold no-underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir WhatsApp novamente
                  </a>
                  <button
                    type="button"
                    onClick={() => void handleCopyOrderMessage(lastSentOrder.messageText)}
                    className="touch-target inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-surface text-brand-plum border border-brand-border font-semibold cursor-pointer"
                  >
                    {copiedMessage ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-status-success" />
                        Mensagem copiada!
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copiar mensagem
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <p className="text-[11px] text-brand-muted text-center">
              🔒 <strong>Nenhum pagamento é cobrado online.</strong> A dona da boutique confirmará
              as peças em estoque e combinará a entrega no WhatsApp.
            </p>
          </section>
        </div>
      )}

      {/* Barra fixa inferior (celular): total dos itens marcados + envio (Task #321) */}
      {hasItems && (
        <div
          data-testid="bag-mobile-bar"
          className="m-bar-in md:hidden fixed inset-x-0 bottom-14 z-30 bg-brand-surface border-t border-brand-border shadow-[0_-6px_16px_rgba(82,1,57,0.08)] px-4 py-2.5 flex items-center justify-between gap-3"
        >
          <div className="min-w-0">
            <p className="text-[11px] text-brand-muted leading-tight">Total ({piecesLabel})</p>
            <p className="font-editorial text-xl font-bold text-brand-primary leading-tight">
              {formatOrderCurrencyBRL(selectedAmount)}
            </p>
          </div>
          <Button
            variant="primary"
            size="sm"
            disabled={!canSubmitOrder}
            onClick={handleOpenCheckout}
          >
            <MessageCircle className="w-4 h-4" />
            Enviar pelo WhatsApp
          </Button>
        </div>
      )}

      {/* Janela de revisão antes de abrir o WhatsApp: mensagem + nome e telefone opcionais (Task #321) */}
      <Modal
        isOpen={isCheckoutOpen}
        onClose={handleCloseCheckout}
        subtitle="REVISAR ENVIO"
        title="Enviar pedido pelo WhatsApp"
        description="Confira a mensagem. Nome e WhatsApp são opcionais e servem só para a loja identificar o seu pedido."
        icon={<MessageCircle className="w-5 h-5" />}
        footer={
          <>
            <Button variant="secondary" onClick={handleCloseCheckout} disabled={isSubmitting}>
              Voltar
            </Button>
            <Button
              variant="primary"
              disabled={isSubmitting}
              aria-busy={isSubmitting || undefined}
              onClick={() => void handleSendToWhatsApp()}
            >
              <MessageCircle className="w-4 h-4" />
              {isSubmitting ? "Registrando pedido..." : "Enviar pelo WhatsApp"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Seu nome ou apelido (opcional)"
            placeholder="Ex.: Amanda Ferreira"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            autoComplete="name"
            maxLength={120}
            leftIcon={<User className="w-4 h-4" />}
          />
          <Input
            label="Seu WhatsApp (opcional)"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="Ex.: (81) 99999-8888"
            value={customerPhone}
            onChange={(e) => {
              setCustomerPhone(e.target.value);
              setPhoneError(null);
            }}
            maxLength={20}
            error={phoneError ?? undefined}
            helperText="Com DDD. A loja usa só para falar sobre este pedido."
            leftIcon={<Phone className="w-4 h-4" />}
          />
          <div className="bg-status-success-bg/50 border border-status-success/25 rounded-xl p-3 space-y-1.5">
            <p className="text-xs font-bold text-status-success">Mensagem que será enviada</p>
            <pre
              data-testid="whatsapp-checkout-preview"
              className="max-h-48 overflow-y-auto text-xs text-text-primary whitespace-pre-wrap font-sans leading-relaxed"
            >
              {whatsappMessageLines.join("\n")}
            </pre>
          </div>
          {soldOut ? (
            <Alert
              variant="warning"
              title={
                soldOut.pieces.length === 1
                  ? "Esta peça acabou de esgotar"
                  : "Algumas peças acabaram de esgotar"
              }
            >
              <div data-testid="bag-sold-out-notice" className="space-y-2">
                <p>
                  {soldOut.pieces.join(", ")}{" "}
                  {soldOut.pieces.length === 1
                    ? "não está mais disponível."
                    : "não estão mais disponíveis."}{" "}
                  Remova da sacola ou troque por outra opção.
                </p>
                {soldOut.suggestions.length > 0 && (
                  <>
                    <p className="font-semibold">Veja opções parecidas:</p>
                    <ul className="space-y-1.5">
                      {soldOut.suggestions.map((product) => (
                        <li key={product.id}>
                          <Link
                            to={ROUTES.store.productDetail.replace(":id", product.id)}
                            onClick={() => setIsCheckoutOpen(false)}
                            className="touch-target inline-flex items-center gap-2 font-semibold text-brand-primary underline underline-offset-2"
                          >
                            {product.name}
                            <span className="text-brand-muted no-underline">
                              {formatOrderCurrencyBRL(product.price)}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            </Alert>
          ) : (
            submitError && (
              <Alert
                variant="error"
                role="alert"
                title="Não foi possível enviar o pedido"
                onClose={() => setSubmitError(null)}
              >
                {submitError}
              </Alert>
            )
          )}
        </div>
      </Modal>

      {editSession && (
        <VariantPickerModal
          key={editSession.id}
          isOpen={Boolean(editingItem && editingProduct)}
          product={editSession.product}
          onClose={() => setEditingItem(null)}
          subtitle="ALTERAR PEÇA"
          confirmLabel="Salvar alteração"
          confirmIcon={<Check className="w-4 h-4" />}
          initialColor={editSession.item.color}
          initialVariantId={editSession.item.variantId}
          initialQuantity={editSession.item.quantity}
          onConfirm={(selection) => handleChangeVariant(editSession.item, selection)}
          secondaryAction={{ label: "Cancelar", onClick: () => setEditingItem(null) }}
        />
      )}

      <Modal
        isOpen={pendingRemoval !== null}
        onClose={() => setPendingRemoval(null)}
        subtitle="CONFIRMAÇÃO"
        title="Remover peça da sacola?"
        description={
          pendingRemoval
            ? `${pendingRemoval.name} (${pendingRemoval.color}, Tam ${pendingRemoval.size}) será removida da sua sacola.`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingRemoval(null)}>
              Manter na sacola
            </Button>
            <Button variant="primary" onClick={confirmPendingRemoval}>
              Sim, remover
            </Button>
          </>
        }
      />

      <Modal
        isOpen={isClearModalOpen}
        onClose={() => setIsClearModalOpen(false)}
        subtitle="CONFIRMAÇÃO"
        title="Limpar sacola?"
        description="Todas as peças selecionadas serão removidas da sua sacola."
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsClearModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                clearCart();
                setIsClearModalOpen(false);
              }}
            >
              Sim, limpar sacola
            </Button>
          </>
        }
      />
    </div>
  );
}
