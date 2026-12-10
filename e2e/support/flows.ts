import { expect, type Page } from "@playwright/test";
import { SEED } from "./db";

export interface PieceChoice {
  productName: string;
  color: string;
  size: string;
  quantity?: number;
}

/** Cliente: abre o catálogo, entra no produto pelo card, escolhe cor, tamanho e quantidade. */
export async function openProductFromCatalog(page: Page, productName: string): Promise<void> {
  await page.goto("/catalogo");
  await page.getByRole("heading", { name: productName }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: productName })).toBeVisible();
}

export async function choosePiece(page: Page, choice: PieceChoice): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^Cor ${choice.color} - `) }).click();
  await page.getByRole("button", { name: new RegExp(`^Tamanho ${choice.size} - `) }).click();
  if (choice.quantity && choice.quantity > 1) {
    const qty = page.getByTestId("detail-selected-qty");
    await qty.fill(String(choice.quantity));
    await qty.press("Enter");
    await expect(qty).toHaveValue(String(choice.quantity));
  }
}

/** Cliente: coloca a peça na sacola pela página do produto. */
export async function addPieceToBag(page: Page, choice: PieceChoice): Promise<void> {
  await openProductFromCatalog(page, choice.productName);
  await choosePiece(page, choice);
  // O 1º botão é o da peça principal; os seguintes são dos produtos relacionados
  await page.getByRole("button", { name: "Adicionar à sacola", exact: true }).first().click();
  await expect(
    page.getByRole("region", { name: "Notificações" }).getByText(choice.productName).first()
  ).toBeVisible();
}

export interface SentOrder {
  orderNumber: number;
}

/**
 * Cliente: na sacola, revisa e envia o pedido pelo WhatsApp (nome e telefone opcionais).
 * Devolve o número oficial do pedido registrado na API.
 */
export async function sendBagToWhatsApp(
  page: Page,
  contact: { name?: string; phone?: string } = {}
): Promise<SentOrder> {
  await page.goto("/sacola");
  await page.getByRole("button", { name: "Enviar Pedido pelo WhatsApp" }).click();

  const dialog = page.getByRole("dialog", { name: "Enviar pedido pelo WhatsApp" });
  await expect(dialog).toBeVisible();
  if (contact.name) {
    await dialog.getByLabel("Seu nome ou apelido (opcional)").fill(contact.name);
  }
  if (contact.phone) {
    await dialog.getByLabel("Seu WhatsApp (opcional)").fill(contact.phone);
  }
  await dialog.getByRole("button", { name: "Enviar pelo WhatsApp" }).click();

  const confirmation = page.getByTestId("whatsapp-sent-confirmation");
  await expect(confirmation).toBeVisible();
  const text = (await confirmation.textContent()) ?? "";
  const match = text.match(/Pedido #(\d+) pronto para envio/);
  expect(match, `número do pedido na confirmação: "${text}"`).not.toBeNull();
  return { orderNumber: Number(match![1]) };
}

/** Empresária: entra no painel com a conta do seed. */
export async function loginAsOwner(page: Page): Promise<void> {
  await page.goto("/painel/login");
  await page.getByLabel("E-mail da Empresária").fill(SEED.admin.email);
  await page.getByLabel("Senha de Acesso").fill(SEED.admin.password);
  await page.getByRole("button", { name: "Entrar no Painel" }).click();
  // Só segue quando o login terminou e o painel abriu (senão o próximo goto cancela o login)
  await expect(page).not.toHaveURL(/\/painel\/login/);
}

/** Número como o painel mostra: `#0004`. */
export function panelOrderTag(orderNumber: number): string {
  return `#${String(orderNumber).padStart(4, "0")}`;
}

/** Empresária: abre a lista de pedidos pendentes e devolve o card do pedido. */
export async function openPendingOrderCard(page: Page, orderNumber: number) {
  await page.goto("/painel/pedidos");
  // A aba mostra o contador ao lado do nome ("Pendentes 3") quando o resumo carrega.
  await page
    .getByRole("group", { name: "Filtrar pedidos por status" })
    .getByRole("button", { name: /^Pendentes/ })
    .click();
  const card = page.getByRole("article").filter({ hasText: panelOrderTag(orderNumber) });
  await expect(card).toBeVisible();
  return card;
}
