import { formatOrderNumberTag, sanitizeWhatsAppPhone } from "./whatsappOrderMessage";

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
  const phone = sanitizeWhatsAppPhone(phoneDigits);
  if (!phone) {
    return null;
  }
  const firstName = customerName?.trim().split(/\s+/)[0];
  const greeting = firstName ? `Olá, ${firstName}!` : "Olá!";
  const text = `${greeting} Aqui é da Menina Mulher Lingerie, sobre o seu pedido ${formatOrderNumberTag(orderNumber)}.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}
