import {
  formatOrderCurrencyBRL,
  formatOrderNumberTag,
  sanitizeWhatsAppPhone,
} from "./whatsappOrderMessage";

/** Limites do telefone da cliente, iguais aos da API (Task #321 / RNF06). */
export const CUSTOMER_PHONE_MIN_DIGITS = 10;
export const CUSTOMER_PHONE_MAX_DIGITS = 13;
export const CUSTOMER_PHONE_ERROR =
  "Informe o número com DDD, ex.: (81) 99999-8888, ou deixe em branco.";

const CUSTOMER_PHONE_ALLOWED_CHARS = /^[\d\s()+.-]*$/;

export type ParsedCustomerPhone = { ok: true; digits: string | null } | { ok: false };

/**
 * Valida o telefone opcional da cliente: vazio vira `null`; preenchido precisa ter
 * de 10 a 13 dígitos (DDD + número, com ou sem o 55). Guarda só os dígitos.
 */
export function parseCustomerPhone(rawPhone: string): ParsedCustomerPhone {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return { ok: true, digits: null };
  }
  if (!CUSTOMER_PHONE_ALLOWED_CHARS.test(trimmed)) {
    return { ok: false };
  }
  const digits = trimmed.replace(/\D+/g, "");
  if (digits.length < CUSTOMER_PHONE_MIN_DIGITS || digits.length > CUSTOMER_PHONE_MAX_DIGITS) {
    return { ok: false };
  }
  return { ok: true, digits };
}

/** Mostra os dígitos salvos no formato brasileiro, ex.: `(81) 99999-8888`. */
export function formatCustomerPhone(digits: string): string {
  const hasCountryCode = digits.length >= 12 && digits.startsWith("55");
  const national = hasCountryCode ? digits.slice(2) : digits;
  const prefix = hasCountryCode ? "+55 " : "";
  if (national.length === 11) {
    return `${prefix}(${national.slice(0, 2)}) ${national.slice(2, 7)}-${national.slice(7)}`;
  }
  if (national.length === 10) {
    return `${prefix}(${national.slice(0, 2)}) ${national.slice(2, 6)}-${national.slice(6)}`;
  }
  return digits;
}

/**
 * Link `wa.me` para a empresária falar com a cliente sobre o pedido, com uma saudação
 * pronta. Usa o mesmo número de pedido que a cliente recebeu (`#42`). Sem telefone válido, `null`.
 */
export function buildCustomerWhatsAppUrl(
  phoneDigits: string,
  orderNumber: number,
  customerName?: string | null
): string | null {
  const text = `${customerGreeting(customerName)} Aqui é da Menina Mulher Lingerie, sobre o seu pedido ${formatOrderNumberTag(orderNumber)}.`;
  return buildCustomerWhatsAppLink(phoneDigits, text);
}

/** Link `wa.me` para o telefone da cliente com qualquer texto pronto; sem telefone válido, `null`. */
export function buildCustomerWhatsAppLink(phoneDigits: string, text: string): string | null {
  const phone = sanitizeWhatsAppPhone(phoneDigits);
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(text)}` : null;
}

function customerGreeting(customerName?: string | null): string {
  const firstName = customerName?.trim().split(/\s+/)[0];
  return firstName ? `Olá, ${firstName}!` : "Olá!";
}

function joinWithAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

export interface SoldOutNoticeInput {
  customerName?: string | null;
  orderNumber: number;
  /** Peças que esgotaram, ex.: `Sutiã Push-Up Pérola (Nude, Tam G)`. */
  soldOutPieces: string[];
  /** Produtos parecidos com estoque, com o link da página na loja. */
  suggestions: Array<{ name: string; price: number; url: string }>;
  /** Link do catálogo, usado quando não há sugestão. */
  catalogUrl: string;
}

/**
 * Mensagem para avisar a cliente que uma peça do pedido esgotou antes da confirmação
 * e levá-la para produtos parecidos na loja.
 */
export function buildSoldOutMessage(input: SoldOutNoticeInput): string {
  const isSingle = input.soldOutPieces.length === 1;
  const pieces = `${isSingle ? "a peça" : "as peças"} ${joinWithAnd(input.soldOutPieces)}`;
  const lines = [
    `${customerGreeting(input.customerName)} Aqui é da Menina Mulher Lingerie.`,
    `Infelizmente ${pieces} do seu pedido ${formatOrderNumberTag(input.orderNumber)} ${
      isSingle ? "esgotou" : "esgotaram"
    } antes de eu conseguir confirmar.`,
    "",
    ...(input.suggestions.length > 0
      ? [
          "Separei opções parecidas que estão disponíveis:",
          ...input.suggestions.map(
            (item) => `- ${item.name} (${formatOrderCurrencyBRL(item.price)}): ${item.url}`
          ),
        ]
      : [`Você pode ver as peças disponíveis no catálogo: ${input.catalogUrl}`]),
    "",
    "Se alguma te agradar, é só responder por aqui que eu separo para você!",
  ];
  return lines.join("\n");
}
