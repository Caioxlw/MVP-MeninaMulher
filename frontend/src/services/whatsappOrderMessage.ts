import type { CartItem } from "../types/cart";
import { createPublicOrder } from "./ordersApi";

export const ORDER_NUMBER_STORAGE_KEY = "menina-mulher:last-order-number";
export const INITIAL_ORDER_NUMBER = 1001;
export const DEFAULT_STORE_WHATSAPP_NUMBER = "5581999295127";
/** Texto da prévia no lugar do número, que só existe depois que o pedido é registrado. */
export const ORDER_NUMBER_PENDING_LABEL = "número gerado ao enviar";

export const PAYMENT_METHOD_OPTIONS = [
  "Combinar no WhatsApp",
  "Pix",
  "Cartão de Crédito/Débito",
  "Dinheiro",
] as const;

export type PaymentMethodOption = (typeof PAYMENT_METHOD_OPTIONS)[number];
export const DEFAULT_PAYMENT_METHOD: PaymentMethodOption = "Combinar no WhatsApp";

export interface WhatsAppOrderMessageInput {
  orderNumber?: number | string | null;
  items: CartItem[];
  totalAmount?: number;
  totalCount?: number;
  customerName?: string;
  notes?: string;
  shippingLabel?: string;
  paymentMethod?: string;
}

export interface WhatsAppCheckoutUrlInput extends WhatsAppOrderMessageInput {
  phone?: string | null;
}

export interface CheckoutOrderNumberResult {
  orderNumber: number;
  source: "api";
}

/**
 * Sanitiza um número de telefone para o padrão internacional do WhatsApp (`wa.me`),
 * mantendo apenas dígitos e prefixando `55` quando informado apenas DDD + número (10 ou 11 dígitos).
 */
export function sanitizeWhatsAppPhone(rawPhone?: string | null): string {
  if (!rawPhone || typeof rawPhone !== "string") {
    return "";
  }
  const digits = rawPhone.replace(/\D+/g, "");
  if (digits.length === 10 || digits.length === 11) {
    return `55${digits}`;
  }
  return digits.length >= 12 ? digits : "";
}

/**
 * Resolve o número de WhatsApp da loja a partir de um override explícito, da variável
 * de ambiente `VITE_STORE_WHATSAPP_NUMBER` (em desenvolvimento/produção) ou do fallback padrão.
 */
export function resolveStoreWhatsAppNumber(overridePhone?: string | null): string {
  const sanitizedOverride = sanitizeWhatsAppPhone(overridePhone);
  if (sanitizedOverride) {
    return sanitizedOverride;
  }

  const envMode = import.meta.env?.MODE;
  const rawEnvPhone =
    envMode !== "test"
      ? (import.meta.env?.VITE_STORE_WHATSAPP_NUMBER as string | undefined)
      : undefined;
  const sanitizedEnv = sanitizeWhatsAppPhone(rawEnvPhone);
  return sanitizedEnv || DEFAULT_STORE_WHATSAPP_NUMBER;
}

/**
 * Formata um valor numérico como moeda brasileira (`R$ XX,XX`).
 */
export function formatOrderCurrencyBRL(value: number): string {
  const safeValue = Number.isFinite(value) && value >= 0 ? value : 0;
  return safeValue.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/**
 * Normaliza o identificador numérico do pedido (ex.: `1001` -> `"#1001"`).
 * Retorna string vazia quando ainda não há número oficial gerado pelo servidor.
 */
export function formatOrderNumberTag(orderNumber?: number | string | null): string {
  if (typeof orderNumber === "number" && Number.isInteger(orderNumber) && orderNumber > 0) {
    return `#${orderNumber}`;
  }
  if (typeof orderNumber === "string" && orderNumber.trim().length > 0) {
    const cleaned = orderNumber.trim().replace(/^#+/, "");
    return cleaned.length > 0 ? `#${cleaned}` : `#${INITIAL_ORDER_NUMBER}`;
  }
  return `#${INITIAL_ORDER_NUMBER}`;
}

/**
 * Consulta o próximo número sequencial local de pedido sem avançar o contador no `localStorage`.
 */
export function peekNextLocalOrderNumber(
  storage: Storage | undefined = globalThis.localStorage
): number {
  try {
    const raw = storage?.getItem(ORDER_NUMBER_STORAGE_KEY);
    if (!raw) {
      return INITIAL_ORDER_NUMBER;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isInteger(parsed) || parsed < INITIAL_ORDER_NUMBER) {
      return INITIAL_ORDER_NUMBER;
    }
    return parsed + 1;
  } catch {
    return INITIAL_ORDER_NUMBER;
  }
}

/**
 * Avança e persiste o contador sequencial local de pedidos no `localStorage`.
 */
export function consumeNextLocalOrderNumber(
  storage: Storage | undefined = globalThis.localStorage
): number {
  const nextNumber = peekNextLocalOrderNumber(storage);
  try {
    storage?.setItem(ORDER_NUMBER_STORAGE_KEY, String(nextNumber));
  } catch {
    // Ignora falha de escrita em ambientes com storage restrito
  }
  return nextNumber;
}

/**
 * Registra o pedido em `POST /api/orders` via `createPublicOrder` e propaga
 * qualquer erro de validação, estoque ou rede sem fallback numérico local.
 */
export async function resolveOrderNumberForCheckout(
  items: CartItem[],
  customerNameOrStorage?: string | Storage,
  customerName?: string,
  customerPhone?: string | null
): Promise<CheckoutOrderNumberResult> {
  const resolvedCustomerName =
    typeof customerNameOrStorage === "string" ? customerNameOrStorage : customerName;

  const createdOrder = await createPublicOrder({
    items: items.map((item) => ({
      variantId: item.variantId,
      quantity: item.quantity,
    })),
    customerName: resolvedCustomerName,
    customerPhone,
  });

  return {
    orderNumber: createdOrder.orderNumber,
    source: "api",
  };
}

/**
 * Constrói as linhas da mensagem padronizada do pedido para o WhatsApp (`PBI #24` — `RF08`, `US06`, `US08`).
 */
export function buildWhatsAppOrderMessageLines(input: WhatsAppOrderMessageInput): string[] {
  const items = Array.isArray(input.items) ? input.items : [];
  const calculatedTotalCount =
    typeof input.totalCount === "number"
      ? input.totalCount
      : items.reduce((sum, item) => sum + item.quantity, 0);
  const calculatedTotalAmount =
    typeof input.totalAmount === "number"
      ? input.totalAmount
      : items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  // Sem número (prévia antes do envio), não inventa um: o oficial vem da API (Task #349)
  const hasOrderNumber =
    input.orderNumber !== undefined && String(input.orderNumber).trim().length > 0;
  const orderLine = hasOrderNumber
    ? `*Pedido:* ${formatOrderNumberTag(input.orderNumber)}`
    : `*Pedido:* ${ORDER_NUMBER_PENDING_LABEL}`;
  const totalPiecesLabel = calculatedTotalCount === 1 ? "1 peça" : `${calculatedTotalCount} peças`;
  const shippingText = input.shippingLabel?.trim() || "A definir no WhatsApp";
  const paymentText = input.paymentMethod?.trim() || DEFAULT_PAYMENT_METHOD;
  const trimmedCustomer = input.customerName?.trim() || "";
  const trimmedNotes = input.notes?.trim() || "";

  // Com nome, a saudação já apresenta a cliente (Task #321)
  // Usa apenas pontuação compatível com wa.me/WhatsApp Desktop (evita  em emojis fora do Win-1252)
  const customerIntroLine = trimmedCustomer
    ? `Olá! Aqui é *${trimmedCustomer}* e gostaria de fazer o pedido:`
    : "Olá! Gostaria de fazer o pedido:";

  const lines: string[] = [
    "*Menina Mulher Lingerie*",
    customerIntroLine,
    "",
    orderLine,
    "",
    "*Peças escolhidas:*",
    ...items.map(
      (item) =>
        `• ${item.quantity}x ${item.name} (${item.color}, Tam ${item.size}) — *${formatOrderCurrencyBRL(
          item.unitPrice * item.quantity
        )}*`
    ),
    "",
    "*Resumo:*",
    `• Quantidade total: ${totalPiecesLabel}`,
    `• Forma de envio: ${shippingText}`,
    `• Pagamento: ${paymentText}`,
    ...(trimmedNotes ? [`• Obs: ${trimmedNotes}`] : []),
    "",
    `*Total do pedido:* *${formatOrderCurrencyBRL(calculatedTotalAmount)}*`,
  ];

  return lines;
}

/**
 * Constrói o texto completo da mensagem padronizada do pedido separado por quebras de linha (`\n`).
 */
export function buildWhatsAppOrderMessage(input: WhatsAppOrderMessageInput): string {
  return buildWhatsAppOrderMessageLines(input).join("\n");
}

/**
 * Constrói a URL oficial de redirecionamento para o WhatsApp (`https://wa.me/<phone>?text=<encoded>`)
 * com a mensagem padronizada do pedido pré-preenchida (`PBI #25` — `RF09`, `RNF03`, `US06`).
 */
export function buildWhatsAppCheckoutUrl(input: WhatsAppCheckoutUrlInput): string {
  const phone = resolveStoreWhatsAppNumber(input.phone);
  const message = buildWhatsAppOrderMessage(input);
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
