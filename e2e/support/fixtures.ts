import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { resetDatabase } from "./db";

declare global {
  interface Window {
    __whatsappUrls?: string[];
  }
}

/**
 * Deixa a página pronta para o teste:
 * - sem internet: imagens externas (Unsplash do seed) caem no visual de reserva;
 * - `window.open` é trocado por um registro, para ler o link do WhatsApp sem sair do site.
 */
export async function preparePage(page: Page): Promise<void> {
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (route) => route.abort());
  await page.addInitScript(() => {
    window.__whatsappUrls = [];
    window.open = ((url?: string | URL) => {
      window.__whatsappUrls?.push(String(url ?? ""));
      return null;
    }) as typeof window.open;
  });
}

/** Abre uma nova aba "limpa" (outra cliente, sem a sacola da primeira). */
export async function openNewCustomerPage(browser: Browser, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ baseURL, locale: "pt-BR" });
  const page = await context.newPage();
  await preparePage(page);
  return page;
}

/** Links do WhatsApp que a loja tentou abrir nesta página. */
export async function getOpenedWhatsAppUrls(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__whatsappUrls ?? []);
}

/** Texto da mensagem do último link `wa.me` aberto pela loja. */
export async function getLastWhatsAppMessage(page: Page): Promise<{ url: string; text: string }> {
  const urls = await getOpenedWhatsAppUrls(page);
  const url = urls.at(-1) ?? "";
  const encoded = url.split("?text=")[1] ?? "";
  // A moeda (Intl pt-BR) usa espaço inquebrável em "R$ 10,00": troca por espaço comum
  return { url, text: decodeURIComponent(encoded).replace(/ /g, " ") };
}

export const test = base.extend<{ freshDatabase: void }>({
  // Cada cenário começa do seed, sem pedidos ou baixas deixados por outro cenário
  freshDatabase: [
    async ({}, use) => {
      await resetDatabase();
      await use();
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    await preparePage(page);
    await use(page);
  },
});

export { expect };
