import {
  Check,
  ChevronDown,
  ChevronLeft,
  Copy,
  CreditCard,
  Heart,
  MessageCircle,
  Pencil,
  Phone,
  Send,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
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
import {
  buildWhatsAppCheckoutUrl,
  buildWhatsAppOrderMessageLines,
  DEFAULT_PAYMENT_METHOD,
  formatOrderCurrencyBRL,
  formatOrderNumberTag,
  PAYMENT_METHOD_OPTIONS,
  resolveOrderNumberForCheckout,
  type PaymentMethodOption,
} from "../../services/whatsappOrderMessage";
import type { CartItem } from "../../types/cart";

/** Peças que esgotaram enquanto a cliente decidia, com opções parecidas (Task #34). */
interface SoldOutState {
  pieces: string[];
  suggestions: CatalogProductItem[];
}

interface LastSentOrderState {
  orderNumber: number;
  orderTag: string;
  whatsappUrl: string;
  messageText: string;
  items: CartItem[];
  totalCount: number;
  totalAmount: number;
  paymentMethod: PaymentMethodOption;
}

/** Distância do toast até a base da tela quando a barra fixa da sacola aparece (celular). */
const TOAST_OFFSET_WITH_BAG_BAR = "8.5rem";
const PREVIEW_PANEL_ID = "whatsapp-order-preview-panel";

function PaymentMethodSelector({
  value,
  onChange,
  testIdPrefix,
}: {
  value: PaymentMethodOption;
  onChange: (next: PaymentMethodOption) => void;
  testIdPrefix: string;
}) {
  return (
    <fieldset className="space-y-2 border-0 p-0 m-0">
      <legend className="text-xs font-bold text-brand-plum flex items-center gap-1.5">
        <CreditCard className="w-3.5 h-3.5 text-brand-primary" aria-hidden="true" />
        Forma de pagamento
      </legend>
      <div className="flex flex-wrap gap-2">
        {PAYMENT_METHOD_OPTIONS.map((option) => {
          const active = value === option;
          return (
            <button
              key={option}
              type="button"
              data-testid={`${testIdPrefix}-${option}`}
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={`min-h-11 px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? "bg-brand-primary text-white border-brand-primary shadow-xs"
                  : "bg-brand-soft/60 text-text-primary border-brand-border hover:border-brand-primary/50"
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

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
  const { items, addToCart, setItemQuantity, changeItemVariant, removeFromCart, clearCart } =
    useCart();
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
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodOption>(DEFAULT_PAYMENT_METHOD);
  const [notes, setNotes] = useState("");
  const [isClearModalOpen, setIsClearModalOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [lastSentOrder, setLastSentOrder] = useState<LastSentOrderState | null>(null);
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [soldOut, setSoldOut] = useState<SoldOutState | null>(null);
  const isSubmittingRef = useRef(false);

  const hasItems = items.length > 0;

  useEffect(() => {
    if (!hasItems) return;
    let active = true;
    fetchPublicProducts()
      .then((products) => {
        if (active) setCatalogProducts(products);
      })
      .catch(() => {
        // Sem catálogo: a sacola continua funcionando sem limite de estoque
      });
    return () => {
      active = false;
    };
  }, [hasItems]);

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
    paymentMethod,
  };
  const whatsappMessageLines = buildWhatsAppOrderMessageLines(messageInput);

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

  const handleOpenCheckout = () => {
    if (!hasSelection) return;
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
    if (isSubmittingRef.current || !hasSelection) return;
    const phone = parseCustomerPhone(customerPhone);
    if (!phone.ok) {
      setPhoneError(CUSTOMER_PHONE_ERROR);
      return;
    }
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    setSoldOut(null);

    try {
      const sentSnapshot = [...selectedItems];
      const sentCount = selectedCount;
      const sentAmount = selectedAmount;
      const sentPaymentMethod = paymentMethod;
      const result = await resolveOrderNumberForCheckout(
        sentSnapshot,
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

      for (const item of sentSnapshot) {
        removeFromCart(item.id);
      }
      setExcludedIds(new Set());
      setIsCheckoutOpen(false);
      setLastSentOrder({
        orderNumber: result.orderNumber,
        orderTag: finalOrderTag,
        whatsappUrl: finalWhatsappUrl,
        messageText: finalMessageText,
        items: sentSnapshot,
        totalCount: sentCount,
        totalAmount: sentAmount,
        paymentMethod: sentPaymentMethod,
      });
      setCopiedMessage(false);
      if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
        window.scrollTo(0, 0);
      }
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

  if (lastSentOrder) {
    return (
      <div
        role="status"
        data-testid="whatsapp-sent-confirmation"
        className="max-w-xl w-full mx-auto px-4 sm:px-6 py-6 md:py-10 space-y-5"
      >
        <div className="text-center space-y-3">
          <div className="relative inline-flex items-center justify-center w-20 h-20 rounded-full bg-brand-blush/50 ring-8 ring-brand-soft mx-auto">
            <Heart className="w-8 h-8 text-brand-primary fill-current" aria-hidden="true" />
            <span className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-brand-primary text-white border-2 border-brand-surface inline-flex items-center justify-center shadow-xs">
              <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden="true" />
            </span>
          </div>

          <div>
            <Badge
              variant="blush"
              icon={<ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />}
            >
              PEDIDO {lastSentOrder.orderTag} • PENDENTE
            </Badge>
          </div>

          <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum leading-tight">
            Pedido registrado com carinho!
          </h1>
          <p className="text-sm text-text-secondary max-w-md mx-auto leading-relaxed">
            A mensagem com seus detalhes foi preparada com todo amor para o WhatsApp da nossa
            boutique.
          </p>
        </div>

        <section className="bg-brand-soft/65 border border-brand-border rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand-blush/70 text-brand-primary inline-flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="space-y-0.5 min-w-0">
              <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum leading-snug">
                O WhatsApp não abriu automaticamente?
              </h2>
              <p className="text-xs sm:text-sm text-text-secondary leading-relaxed">
                Não se preocupe, você pode iniciar o contato agora ou copiar os detalhes da sacola.
              </p>
            </div>
          </div>

          <div className="space-y-2.5">
            <a
              href={lastSentOrder.whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary w-full text-sm no-underline"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              Toque aqui para abrir a conversa
            </a>
            <button
              type="button"
              onClick={() => void handleCopyOrderMessage(lastSentOrder.messageText)}
              className="btn btn-secondary w-full text-sm bg-brand-surface border-brand-border"
            >
              {copiedMessage ? (
                <>
                  <Check className="w-4 h-4 text-status-success" aria-hidden="true" />
                  Mensagem copiada!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" aria-hidden="true" />
                  Copiar texto do pedido
                </>
              )}
            </button>
          </div>
        </section>

        <section className="bg-brand-surface border border-brand-border rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-brand-primary" aria-hidden="true" />
              Resumo da Sacola
            </h2>
            <Badge variant="neutral">
              {lastSentOrder.totalCount} {lastSentOrder.totalCount === 1 ? "item" : "itens"}
            </Badge>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 no-scrollbar">
            {lastSentOrder.items.map((item) => {
              const imageKey = item.imageUrl ? `${item.id}:${item.imageUrl}` : "";
              const showImage = Boolean(item.imageUrl) && !failedImages[imageKey];
              return (
                <div key={item.id} className="w-24 shrink-0 space-y-1.5">
                  <div className="relative w-24 h-24 rounded-xl overflow-hidden bg-brand-soft border border-brand-border">
                    {showImage ? (
                      <img
                        src={item.imageUrl}
                        alt={item.imageAlt || item.name}
                        onError={() => setFailedImages((prev) => ({ ...prev, [imageKey]: true }))}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-1.5">
                        <span className="text-[9px] font-bold uppercase text-brand-primary text-center leading-tight line-clamp-2">
                          {item.category}
                        </span>
                        <span className="font-editorial font-bold text-brand-plum text-sm">MM</span>
                      </div>
                    )}
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-brand-surface/95 text-[10px] font-bold text-brand-plum shadow-xs">
                      {item.size}
                    </span>
                  </div>
                  <p className="text-xs font-medium text-brand-plum truncate">
                    {item.quantity > 1 ? `${item.quantity}x ` : ""}
                    {item.name}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="bg-brand-soft/60 border border-brand-border rounded-xl p-3.5 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-brand-plum">Valor Estimado</p>
              <p className="text-xs text-brand-muted">{lastSentOrder.paymentMethod}</p>
            </div>
            <span className="font-editorial text-xl sm:text-2xl font-bold text-brand-primary whitespace-nowrap">
              {formatOrderCurrencyBRL(lastSentOrder.totalAmount)}
            </span>
          </div>
        </section>

        <section className="bg-brand-soft/50 border border-brand-border rounded-2xl p-4 sm:p-5 space-y-4 shadow-xs">
          <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-brand-primary" aria-hidden="true" />
            Próximos passos
          </h2>
          <ol className="space-y-3.5">
            {[
              {
                title: "Conferência cuidadosa",
                description:
                  "A dona da boutique confere pessoalmente suas peças, cores e tamanhos em estoque.",
                tone: "bg-brand-primary",
              },
              {
                title: "Entrega e pagamento pelo WhatsApp",
                description:
                  "Vocês combinam a entrega em Belo Jardim/PE e região e finalizam o pagamento escolhido.",
                tone: "bg-brand-plum",
              },
              {
                title: "Atendimento personalizado",
                description:
                  "Qualquer dúvida sobre medidas ou troca de peças é resolvida diretamente com a loja.",
                tone: "bg-brand-primary/80",
              },
            ].map((step, index) => (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  className={`w-6 h-6 rounded-full ${step.tone} text-white text-xs font-bold inline-flex items-center justify-center shrink-0 mt-0.5`}
                >
                  {index + 1}
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-brand-plum">{step.title}</p>
                  <p className="text-xs text-text-secondary leading-relaxed">{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <Button
          variant="secondary"
          fullWidth
          className="bg-brand-soft/70 border-brand-border text-brand-plum"
          onClick={() => navigate(ROUTES.store.home)}
        >
          <Store className="w-4 h-4" aria-hidden="true" />
          Voltar à Loja &amp; Continuar Navegando
        </Button>
      </div>
    );
  }

  return (
    <div
      className={`max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-5 md:py-8 space-y-3 sm:space-y-4 md:space-y-6 ${
        hasItems ? "pb-24 md:pb-8" : ""
      }`}
    >
      {/* Cabeçalho da Sacola */}
      <div className="flex items-center gap-2.5 sm:gap-3">
        <button
          type="button"
          data-testid="bag-back-button"
          onClick={handleGoBack}
          className="touch-target shrink-0 inline-flex items-center gap-1 pl-2 pr-3.5 rounded-full border border-brand-primary/40 bg-brand-blush/60 text-sm font-bold text-brand-primary-hover shadow-xs hover:bg-brand-primary hover:border-brand-primary hover:text-white transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          Voltar
        </button>
        <h1 className="font-editorial text-xl sm:text-3xl md:text-4xl font-bold text-brand-plum leading-tight">
          {descriptor.title}
        </h1>
      </div>

      {!hasItems ? (
        <EmptyState
          title="Sua sacola está vazia"
          description="Explore o catálogo da Menina Mulher para adicionar suas peças favoritas e enviar o pedido pronto pelo WhatsApp."
          actionLabel="Explorar Catálogo"
          onAction={() => navigate(ROUTES.store.home)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 md:gap-8 items-start">
          {/* Coluna Esquerda: Lista de Itens na Sacola */}
          <section className="md:col-span-7 space-y-2.5 sm:space-y-3 min-w-0">
            <div className="bg-brand-surface border border-brand-border rounded-2xl px-3 py-1 flex items-center justify-between gap-2 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:gap-2.5 min-w-0">
                <Checkbox
                  checked={allSelected}
                  indeterminate={hasSelection && !allSelected}
                  onChange={handleToggleSelectAll}
                  className="text-xs sm:text-sm font-semibold text-brand-plum"
                  label="Selecionar todos"
                />
                <Badge variant="blush" className="w-fit -mt-2 mb-1.5 ml-7.5 sm:my-0 sm:ml-0">
                  {countLabel}
                </Badge>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
                {hasSelection && !allSelected && (
                  <button
                    type="button"
                    onClick={() => removeWithUndo(selectedItems)}
                    className="touch-target inline-flex items-center gap-1 px-2 rounded-xl text-xs font-semibold text-brand-muted hover:text-status-danger hover:bg-brand-soft transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remover selecionados
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsClearModalOpen(true)}
                  className="touch-target inline-flex items-center gap-1 px-2 rounded-xl text-xs font-semibold text-brand-muted hover:text-status-danger hover:bg-brand-soft transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar sacola
                </button>
              </div>
            </div>
            <div className="space-y-3">
              {items.map((item) => {
                const imageKey = item.imageUrl ? `${item.id}:${item.imageUrl}` : "";
                const showImage = Boolean(item.imageUrl) && !failedImages[imageKey];
                const isSelected = !excludedIds.has(item.id);
                const stock = stockByVariant[item.variantId];
                const hasStockInfo = typeof stock === "number";
                const isSoldOut = hasStockInfo && stock <= 0;
                const isAboveStock = hasStockInfo && stock > 0 && item.quantity > stock;
                const isAtStock = hasStockInfo && stock > 0 && item.quantity === stock;
                return (
                  <article
                    key={item.id}
                    data-testid={`bag-item-${item.id}`}
                    className={`bg-brand-surface border border-brand-border hover:border-brand-primary/30 transition-colors rounded-2xl p-3.5 sm:p-5 flex flex-col gap-3 shadow-xs min-w-0 ${
                      isSelected ? "" : "opacity-60"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5 sm:gap-3.5">
                      <div className="flex items-start gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                        <Checkbox
                          checked={isSelected}
                          onChange={() => toggleItemSelected(item.id)}
                          aria-label={`Selecionar ${item.name} (${item.color}, Tam ${item.size})`}
                          className="-ml-2 -mr-1.5 shrink-0 mt-1"
                        />
                        {showImage ? (
                          <img
                            src={item.imageUrl}
                            alt={item.imageAlt || item.name}
                            onError={() =>
                              setFailedImages((prev) => ({ ...prev, [imageKey]: true }))
                            }
                            className="w-16 h-20 sm:w-20 sm:h-24 object-cover rounded-xl bg-brand-soft border border-brand-border shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-20 sm:w-20 sm:h-24 rounded-xl bg-brand-soft border border-brand-border flex flex-col items-center justify-center p-2 shrink-0">
                            <span className="text-[9px] font-bold uppercase text-brand-primary text-center leading-tight mb-1">
                              {item.category}
                            </span>
                            <span className="font-editorial font-bold text-brand-plum">MM</span>
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h2 className="font-editorial text-sm sm:text-lg font-bold text-brand-plum leading-snug break-words">
                            {item.name}
                          </h2>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-brand-muted">
                            <ColorSwatch
                              colorName={item.color}
                              colorHex={item.colorHex}
                              size="xs"
                            />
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

                          {isSoldOut && (
                            <p
                              data-testid={`bag-stock-hint-${item.id}`}
                              className="text-[11px] font-semibold text-status-danger"
                            >
                              Esgotado no momento. Remova ou toque em Alterar para escolher outra
                              cor ou tamanho.
                            </p>
                          )}
                          {isAboveStock && (
                            <p
                              data-testid={`bag-stock-hint-${item.id}`}
                              className="text-[11px] font-semibold text-status-warning"
                            >
                              Só restam {stock} em estoque. Diminua a quantidade.
                            </p>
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

                      <button
                        type="button"
                        aria-label={`Remover ${item.name} da sacola`}
                        onClick={() => removeWithUndo([item])}
                        className="touch-target shrink-0 -mt-1 -mr-1 inline-flex items-center justify-center text-brand-muted hover:text-status-danger rounded-xl cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-brand-border/70 sm:pl-9">
                      <QuantityStepper
                        value={item.quantity}
                        max={hasStockInfo && stock > 0 ? stock : undefined}
                        disabled={isSoldOut}
                        itemLabel={item.name}
                        onChange={(next) => handleQuantityChange(item, next)}
                      />

                      <div className="text-right ml-auto">
                        {item.quantity > 1 && (
                          <span className="text-[11px] text-brand-muted block">
                            {item.quantity}x {formatOrderCurrencyBRL(item.unitPrice)}
                          </span>
                        )}
                        <span className="font-editorial text-base sm:text-lg font-bold text-brand-plum whitespace-nowrap">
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
          <section className="md:col-span-5 md:sticky md:top-6 bg-brand-surface border border-brand-border rounded-2xl p-4 sm:p-6 shadow-xs space-y-5 min-w-0">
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
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-brand-muted">Envio & Entrega</span>
                <span className="font-bold text-brand-primary text-right">
                  A definir no WhatsApp
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-brand-muted">Pagamento</span>
                <span
                  data-testid="summary-payment-method"
                  className="font-bold text-brand-plum text-right"
                >
                  {paymentMethod}
                </span>
              </div>

              <div className="pt-3 border-t border-brand-border flex items-baseline justify-between">
                <span className="text-sm font-bold text-brand-plum">Total estimado</span>
                <span className="font-editorial text-2xl font-bold text-brand-primary">
                  {formatOrderCurrencyBRL(selectedAmount)}
                </span>
              </div>
            </div>

            <PaymentMethodSelector
              value={paymentMethod}
              onChange={setPaymentMethod}
              testIdPrefix="summary-payment"
            />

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

            <Button
              variant="primary"
              fullWidth
              disabled={!hasSelection}
              onClick={handleOpenCheckout}
            >
              <MessageCircle className="w-4 h-4" />
              Enviar Pedido pelo WhatsApp
            </Button>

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
          <Button variant="primary" size="sm" disabled={!hasSelection} onClick={handleOpenCheckout}>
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
          <PaymentMethodSelector
            value={paymentMethod}
            onChange={setPaymentMethod}
            testIdPrefix="modal-payment"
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
