import {
  countOrders,
  getOrderByNumber,
  getVariantStock,
  SEED,
  setVariantStock,
} from "../support/db";
import {
  expect,
  getLastWhatsAppMessage,
  getOpenedWhatsAppUrls,
  openNewCustomerPage,
  test,
} from "../support/fixtures";
import {
  addPieceToBag,
  choosePiece,
  loginAsOwner,
  openPendingOrderCard,
  openProductFromCatalog,
  panelOrderTag,
  sendBagToWhatsApp,
} from "../support/flows";

/**
 * PBI #34: testes funcionais ponta a ponta do fluxo de compra até a baixa de estoque.
 * Navegador real + frontend (Vite) + API Express + PostgreSQL, sem mocks.
 * Roteiro e resultados em docs/testes-funcionais-e2e.md.
 */
test.describe("Fluxo de compra até a baixa de estoque (PBI #34)", () => {
  test("CT01: cliente monta a sacola e envia pelo WhatsApp; empresária confirma e o estoque é debitado", async ({
    page,
  }) => {
    // Vitrine → produto → sacola (RF02, RF04, RF05, RF06, US01, US03, US05)
    await addPieceToBag(page, {
      productName: SEED.aurora.name,
      color: "Vermelho Rubi",
      size: "P",
      quantity: 2,
    });

    await page.goto("/sacola");
    await expect(page.getByText("Subtotal (2 peças)")).toBeVisible();
    await expect(page.getByText("R$ 179,80").first()).toBeVisible();

    // Envio pelo WhatsApp com nome e telefone opcionais (RF07, RF08, RF09, US05, US06, US08)
    const { orderNumber } = await sendBagToWhatsApp(page, {
      name: "Amanda Ferreira",
      phone: "(81) 99999-8888",
    });
    const { url, text } = await getLastWhatsAppMessage(page);
    expect(url).toMatch(/^https:\/\/wa\.me\/\d{12,13}\?text=/);
    expect(text).toContain("Olá! Aqui é *Amanda Ferreira* e gostaria de fazer o pedido:");
    expect(text).toContain(`*Pedido:* #${orderNumber}`);
    expect(text).toContain("• 2x Conjunto Renda Aurora (Vermelho Rubi, Tam P) — *R$ 179,80*");
    expect(text).toContain("• Quantidade total: 2 peças");
    expect(text).toContain("• Pagamento: Combinar no WhatsApp");
    expect(text).toContain("*Total do pedido:* *R$ 179,80*");

    // Pedido fica pendente e o estoque ainda não muda (RF14)
    const pending = await getOrderByNumber(orderNumber);
    expect(pending.status).toBe("PENDING");
    expect(pending.customerName).toBe("Amanda Ferreira");
    expect(pending.customerPhone).toBe("81999998888");
    expect(Number(pending.totalAmount)).toBeCloseTo(179.8);
    expect(await getVariantStock(SEED.aurora.id, "P", "Vermelho Rubi")).toBe(8);

    // Empresária vê o pedido com o contato e confirma em 2 cliques (RF11, RF15, RNF04, US12)
    await loginAsOwner(page);
    const card = await openPendingOrderCard(page, orderNumber);
    const tag = panelOrderTag(orderNumber);
    await expect(card.getByText("Amanda Ferreira")).toBeVisible();
    await expect(card.getByText("(81) 99999-8888")).toBeVisible();
    await expect(card.getByText("Conjunto Renda Aurora")).toBeVisible();

    await card.getByRole("button", { name: `Confirmar pedido ${tag}` }).click();
    const dialog = page.getByRole("dialog", { name: "Confirmar Pedido & Baixa no Estoque" });
    await expect(dialog.getByText("-2 un. do estoque")).toBeVisible();
    await dialog.getByRole("button", { name: "Sim, Confirmar Pedido" }).click();
    await expect(page.getByText(`Pedido ${tag} confirmado com sucesso`)).toBeVisible();

    // Baixa automática: 8 - 2 = 6, no banco, no painel de estoque e na vitrine (RF13, RNF09)
    expect(await getVariantStock(SEED.aurora.id, "P", "Vermelho Rubi")).toBe(6);
    expect((await getOrderByNumber(orderNumber)).status).toBe("CONFIRMED");

    await page.goto("/painel/estoque");
    const decrease = page.getByRole("button", { name: "Diminuir estoque de P · Vermelho Rubi" });
    await expect(decrease.locator("xpath=following-sibling::span[1]")).toHaveText("6");

    await openProductFromCatalog(page, SEED.aurora.name);
    await page.getByRole("button", { name: /^Cor Vermelho Rubi - / }).click();
    await expect(page.getByRole("button", { name: /^Tamanho P - .*\(6 un\.\)$/ })).toBeVisible();
  });

  test("CT02: pedido cancelado pela empresária não mexe no estoque", async ({ page }) => {
    await addPieceToBag(page, {
      productName: SEED.perola.name,
      color: "Branco",
      size: "M",
      quantity: 3,
    });
    // Sem nome e telefone: o pedido não guarda dado pessoal (RNF06)
    const { orderNumber } = await sendBagToWhatsApp(page);
    const { text } = await getLastWhatsAppMessage(page);
    expect(text).toContain("*Menina Mulher Lingerie*");
    expect(text).toContain("Olá! Gostaria de fazer o pedido:");

    const pending = await getOrderByNumber(orderNumber);
    expect(pending.customerName).toBeNull();
    expect(pending.customerPhone).toBeNull();

    await loginAsOwner(page);
    const card = await openPendingOrderCard(page, orderNumber);
    const tag = panelOrderTag(orderNumber);
    await expect(card.getByText("Nome não informado")).toBeVisible();

    await card.getByRole("button", { name: `Cancelar pedido ${tag}` }).click();
    const dialog = page.getByRole("dialog", { name: "Cancelar Pedido Pendente?" });
    await dialog.getByRole("button", { name: "Sim, Cancelar Pedido" }).click();
    await expect(page.getByText(`Pedido ${tag} cancelado`)).toBeVisible();

    expect((await getOrderByNumber(orderNumber)).status).toBe("CANCELLED");
    expect(await getVariantStock(SEED.perola.id, "M", "Branco")).toBe(6);
  });

  test("CT03: duas clientes disputam a última unidade; só a 1ª confirmação baixa e a 2ª cliente é avisada com opções parecidas", async ({
    page,
    browser,
    baseURL,
  }) => {
    const lastUnit = { productName: SEED.perola.name, color: "Nude", size: "G" };

    await addPieceToBag(page, lastUnit);
    const first = await sendBagToWhatsApp(page, { name: "Ana Souza" });

    const otherCustomer = await openNewCustomerPage(browser, baseURL!);
    await addPieceToBag(otherCustomer, lastUnit);
    const second = await sendBagToWhatsApp(otherCustomer, {
      name: "Bruna Lima",
      phone: "(81) 98888-7777",
    });
    await otherCustomer.context().close();
    expect(second.orderNumber).toBeGreaterThan(first.orderNumber);

    // Os dois pedidos ficam pendentes sem reservar estoque (RF14)
    expect(await getVariantStock(SEED.perola.id, "G", "Nude")).toBe(1);

    await loginAsOwner(page);
    const firstCard = await openPendingOrderCard(page, first.orderNumber);
    await firstCard
      .getByRole("button", { name: `Confirmar pedido ${panelOrderTag(first.orderNumber)}` })
      .click();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, Confirmar Pedido" }).click();
    await expect(
      page.getByText(`Pedido ${panelOrderTag(first.orderNumber)} confirmado com sucesso`)
    ).toBeVisible();
    expect(await getVariantStock(SEED.perola.id, "G", "Nude")).toBe(0);

    // A 2ª confirmação é barrada com aviso e atalho para o estoque (RF15, RNF09)
    const secondTag = panelOrderTag(second.orderNumber);
    const secondCard = page.getByRole("article").filter({ hasText: secondTag });
    await secondCard.getByRole("button", { name: `Confirmar pedido ${secondTag}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, Confirmar Pedido" }).click();
    const alert = page.getByRole("alert").filter({ hasText: "Estoque insuficiente" });
    await expect(alert).toContainText(`Estoque insuficiente para o pedido ${secondTag}`);
    await expect(page.getByRole("button", { name: "Ajustar Estoque" })).toBeVisible();

    expect(await getVariantStock(SEED.perola.id, "G", "Nude")).toBe(0);
    expect((await getOrderByNumber(second.orderNumber)).status).toBe("PENDING");

    // A 2ª cliente não fica sem resposta: a empresária a avisa pelo WhatsApp com opções parecidas
    await alert.getByRole("button", { name: "Avisar cliente" }).click();
    const notice = page.getByRole("dialog", { name: "Avisar a cliente que a peça esgotou" });
    const noticeMessage = notice.getByTestId("sold-out-message");
    await expect(noticeMessage).toContainText("Olá, Bruna! Aqui é da Menina Mulher Lingerie.");
    await expect(noticeMessage).toContainText(
      `a peça Sutiã Push-Up Pérola (Nude, Tam G) do seu pedido #${second.orderNumber} esgotou`
    );
    await expect(noticeMessage).toContainText(`/produto/${SEED.aurora.id}`);
    await expect(noticeMessage).not.toContainText(`/produto/${SEED.perola.id}`);
    const notifyLink = notice.getByRole("link", { name: "Enviar pelo WhatsApp" });
    const notifyHref = (await notifyLink.getAttribute("href")) ?? "";
    expect(notifyHref).toMatch(/^https:\/\/wa\.me\/5581988887777\?text=/);
    expect(decodeURIComponent(notifyHref.split("?text=")[1])).toContain("esgotou");
    await notice.getByRole("button", { name: "Voltar" }).click();

    // Na vitrine, a variação aparece esgotada (RF05)
    await openProductFromCatalog(page, SEED.perola.name);
    await expect(page.getByRole("button", { name: /^Cor Nude - / })).toBeDisabled();
  });

  test("CT05: a peça esgota enquanto a cliente decide; o envio avisa e leva para um produto parecido", async ({
    page,
  }) => {
    await addPieceToBag(page, { productName: SEED.perola.name, color: "Nude", size: "G" });
    await page.goto("/sacola");
    await expect(page.getByText("Sutiã Push-Up Pérola").first()).toBeVisible();

    // Outra venda leva a última unidade antes de a cliente enviar
    await setVariantStock(SEED.perola.id, "G", "Nude", 0);

    await page.getByRole("button", { name: "Enviar Pedido pelo WhatsApp" }).click();
    const dialog = page.getByRole("dialog", { name: "Enviar pedido pelo WhatsApp" });
    await dialog.getByRole("button", { name: "Enviar pelo WhatsApp" }).click();

    const notice = dialog.getByTestId("bag-sold-out-notice");
    await expect(dialog.getByText("Esta peça acabou de esgotar")).toBeVisible();
    await expect(notice).toContainText(
      "Sutiã Push-Up Pérola (Nude, Tam G) não está mais disponível."
    );
    expect(await getOpenedWhatsAppUrls(page)).toHaveLength(0);
    expect(await countOrders()).toBe(3);

    // A sugestão leva para a página de um produto parecido com estoque (RF05)
    await notice.getByRole("link", { name: new RegExp(SEED.aurora.name) }).click();
    await expect(page).toHaveURL(new RegExp(`/produto/${SEED.aurora.id}$`));
    await expect(page.getByRole("heading", { level: 1, name: SEED.aurora.name })).toBeVisible();
  });

  test("CT04: a vitrine respeita o estoque: variação esgotada não entra na sacola e a quantidade não passa do saldo", async ({
    page,
  }) => {
    await openProductFromCatalog(page, SEED.aurora.name);

    // G · Preto tem estoque 0 (RF05)
    await expect(page.getByRole("button", { name: /^Cor Preto - / })).toBeDisabled();

    // M · Vermelho Rubi tem só 2 unidades: o seletor para no saldo
    await choosePiece(page, { productName: SEED.aurora.name, color: "Vermelho Rubi", size: "M" });
    await expect(page.getByText("2 unidades disponíveis")).toBeVisible();
    const qty = page.getByTestId("detail-selected-qty");
    await qty.fill("5");
    await qty.press("Enter");
    await expect(qty).toHaveValue("2");
    await expect(page.getByRole("button", { name: /Aumentar quantidade/ }).first()).toBeDisabled();

    // Nada foi enviado: nenhum WhatsApp aberto e nenhum pedido novo
    expect(await getOpenedWhatsAppUrls(page)).toHaveLength(0);
    expect(await getVariantStock(SEED.aurora.id, "M", "Vermelho Rubi")).toBe(2);
  });
});
