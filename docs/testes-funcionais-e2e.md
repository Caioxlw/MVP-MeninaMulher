# Testes Funcionais Ponta a Ponta: Compra até a Baixa de Estoque

Roteiro e resultados do **PBI #34** (EPIC #9, Validação e entrega). O objetivo é provar que o fluxo principal do MVP funciona de ponta a ponta, do jeito que a cliente e a empresária usam: escolher a peça na vitrine, enviar o pedido pelo WhatsApp, a empresária confirmar no painel e o estoque baixar sozinho.

---

## 1. Como os testes funcionam

Os testes ficam na pasta [`e2e/`](../e2e) e usam o [Playwright](https://playwright.dev) com um navegador de verdade (Chromium). **Não há mocks**: sobem juntos o frontend (Vite), a API Express e um PostgreSQL.

| Peça           | Como roda no E2E                                                                                                 |
| :------------- | :--------------------------------------------------------------------------------------------------------------- |
| Banco de dados | Banco exclusivo `mvp_menina_mulher_e2e_test`, criado se não existir, com as migrations aplicadas                 |
| Dados          | Antes de **cada** cenário o banco é limpo e recriado a partir do seed (`backend/prisma/seed.ts`)                 |
| API            | `backend/src/server.ts` real, na porta `3101`                                                                    |
| Loja e painel  | Servidor do Vite na porta `5174`, repassando `/api` para a API do E2E                                            |
| WhatsApp       | O `window.open` é substituído por um registro: o teste lê o link `wa.me` e a mensagem, sem sair do site          |
| Internet       | Bloqueada durante o teste; as fotos externas do seed caem no visual de reserva da loja                           |
| Telas          | Todos os cenários rodam duas vezes: **celular** (Pixel 7, 412 px) e **computador** (1280 px), por causa do RNF01 |

As portas próprias deixam rodar o E2E com o `npm run dev` aberto. O nome do banco termina em `_test` para passar pela trava de segurança do backend, que só permite limpar bancos de teste.

### Como rodar

Pré-requisito: PostgreSQL na porta `5432`, com a mesma conexão usada nos testes do backend (`backend/.env.test`). Para usar outra conexão, defina `E2E_DATABASE_URL`; o nome do banco é sempre trocado por `mvp_menina_mulher_e2e_test`.

```bash
npm run install:all        # instala também a pasta e2e
npm run test:e2e:install   # baixa o Chromium (uma vez por máquina)
npm run test:e2e           # roda os cenários no celular e no computador
```

Outras opções, dentro de `e2e/`: `npm run test:headed` (abre o navegador para acompanhar), `npm run test:ui` (modo interativo) e `npm run report` (relatório HTML da última execução).

No GitHub Actions, o job **E2E Tests (Playwright + PostgreSQL)** do workflow `tests.yml` roda em todo PR que mexe no backend, no frontend ou no E2E. Se falhar, o relatório com captura de tela e _trace_ de cada passo fica disponível como artefato `playwright-report`.

---

## 2. Dados de partida (seed)

| Produto               | Variação          | Estoque inicial | Usado em   |
| :-------------------- | :---------------- | --------------: | :--------- |
| Conjunto Renda Aurora | P · Vermelho Rubi |               8 | CT01       |
| Conjunto Renda Aurora | M · Vermelho Rubi |               2 | CT04       |
| Conjunto Renda Aurora | G · Preto         |               0 | CT04       |
| Sutiã Push-Up Pérola  | M · Branco        |               6 | CT02       |
| Sutiã Push-Up Pérola  | G · Nude          |               1 | CT03, CT05 |

O seed também cria a conta da empresária (`joana@meninamulher.com`) e os pedidos de exemplo #1, #2 e #3; os pedidos dos testes começam no #4.

---

## 3. Casos de teste

### CT01: Compra completa com baixa de estoque

**Requisitos:** RF02, RF04, RF05, RF06, RF07, RF08, RF09, RF11, RF13, RF14, RF15, RNF03, RNF04, RNF06, RNF09 · **Histórias:** US01, US03, US05, US06, US08, US12

| #   | Passo                                                                                            | Resultado esperado                                                                                                                            |
| :-- | :----------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cliente abre o catálogo, toca no card do Conjunto Renda Aurora e escolhe Vermelho Rubi, P, 2 un. | Página do produto abre; a peça entra na sacola com aviso de confirmação                                                                       |
| 2   | Abre a sacola                                                                                    | Subtotal de 2 peças e total de R$ 179,80                                                                                                      |
| 3   | Toca em "Enviar Pedido pelo WhatsApp", informa nome e telefone e confirma                        | A loja abre o `wa.me` com a mensagem pronta: saudação com o nome, número do pedido, "2x Conjunto Renda Aurora (Vermelho Rubi, Tam P)" e total |
| 4   | Conferir o banco                                                                                 | Pedido **pendente**, com nome, telefone só com dígitos e total de R$ 179,80; o estoque **continua 8**                                         |
| 5   | Empresária entra no painel e abre os pedidos pendentes                                           | O pedido aparece com nome, telefone formatado e a peça                                                                                        |
| 6   | Toca em "Confirmar Pedido" e depois em "Sim, Confirmar Pedido"                                   | A janela mostra "-2 un. do estoque"; aparece "Pedido confirmado com sucesso"                                                                  |
| 7   | Conferir o estoque no banco, na tela de Estoque do painel e na vitrine                           | Estoque **6** nos três lugares; o pedido fica **confirmado**                                                                                  |

### CT02: Cancelamento não mexe no estoque

**Requisitos:** RF14, RF15, RNF06 · **Histórias:** US06, US12

| #   | Passo                                                                                       | Resultado esperado                                                        |
| :-- | :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------ |
| 1   | Cliente coloca 3 Sutiã Push-Up Pérola (Branco, M) na sacola e envia **sem** nome e telefone | Mensagem com a saudação padrão; pedido salvo **sem** dado pessoal         |
| 2   | Empresária abre o pedido no painel                                                          | O card mostra "Nome não informado"                                        |
| 3   | Cancela em 2 cliques                                                                        | Aparece "Pedido cancelado"; status **cancelado** e estoque **continua 6** |

### CT03: Disputa pela última unidade e aviso à cliente

**Requisitos:** RF05, RF14, RF15, RNF09 · **Histórias:** US06, US10, US12

| #   | Passo                                                                                                      | Resultado esperado                                                                                                                                                                                                                               |
| :-- | :--------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Duas clientes, em navegadores separados, pedem a última unidade (Nude, G); a 2ª (Bruna) informa o telefone | Dois pedidos pendentes; o estoque **continua 1**, porque o pedido pendente não reserva peça                                                                                                                                                      |
| 2   | Empresária confirma o 1º pedido                                                                            | Confirmado; estoque **0**                                                                                                                                                                                                                        |
| 3   | Tenta confirmar o 2º pedido                                                                                | Alerta "Estoque insuficiente para o pedido" com os botões "Avisar cliente" e "Ajustar Estoque"; o pedido continua **pendente**                                                                                                                   |
| 4   | Toca em "Avisar cliente"                                                                                   | Abre a mensagem para a Bruna: a peça Sutiã Push-Up Pérola (Nude, Tam G) do pedido esgotou, com links para produtos parecidos com estoque (sem a peça esgotada); o botão "Enviar pelo WhatsApp" abre o `wa.me` do telefone dela com essa mensagem |
| 5   | Conferir o estoque e a vitrine                                                                             | Estoque **0**, nunca negativo; na vitrine, a cor Nude aparece esgotada e não pode ser escolhida                                                                                                                                                  |

Sem telefone no pedido, a janela não mostra o link do WhatsApp e orienta copiar a mensagem para a conversa em que a cliente mandou o pedido (coberto nos testes de tela do frontend).

### CT05: A peça esgota enquanto a cliente decide

**Requisitos:** RF05, RF06, RF14 · **Histórias:** US03, US06

| #   | Passo                                                                       | Resultado esperado                                                                                                                       |
| :-- | :-------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Cliente coloca a última unidade (Pérola, Nude, G) na sacola e abre a sacola | A peça aparece na sacola                                                                                                                 |
| 2   | Outra venda leva a última unidade (estoque vai para 0)                      | —                                                                                                                                        |
| 3   | Cliente toca em "Enviar Pedido pelo WhatsApp" e confirma                    | A janela avisa "Esta peça acabou de esgotar", diz qual peça e mostra opções parecidas; nenhum WhatsApp é aberto e nenhum pedido é criado |
| 4   | Toca numa das opções sugeridas                                              | Vai para a página do produto parecido (Conjunto Renda Aurora)                                                                            |

### CT04: A vitrine respeita o estoque

**Requisitos:** RF04, RF05, RF06 · **Histórias:** US03, US10

| #   | Passo                                               | Resultado esperado                                                                 |
| :-- | :-------------------------------------------------- | :--------------------------------------------------------------------------------- |
| 1   | Abrir o Conjunto Renda Aurora                       | A cor Preto (estoque 0) aparece desativada                                         |
| 2   | Escolher Vermelho Rubi, M e digitar 5 na quantidade | Mostra "2 unidades disponíveis"; a quantidade volta para 2 e o "+" fica desativado |
| 3   | Conferir o envio e o estoque                        | Nenhum WhatsApp aberto, nenhum pedido novo; estoque continua 2                     |

---

## 4. Resultado da execução

**Data:** 09/12/2026 · **Ambiente:** Windows 11, Node.js 22.18, PostgreSQL 18 (serviço local), Playwright 1.65 com Chromium · **Branch:** `test/34-testes-ponta-a-ponta-compra`

| Caso | Celular   | Computador |
| :--- | :-------- | :--------- |
| CT01 | ✅ Passou | ✅ Passou  |
| CT02 | ✅ Passou | ✅ Passou  |
| CT03 | ✅ Passou | ✅ Passou  |
| CT04 | ✅ Passou | ✅ Passou  |
| CT05 | ✅ Passou | ✅ Passou  |

- **10 de 10** execuções passaram, em cerca de 43 segundos.
- Para checar se os testes são estáveis, a suíte rodou mais duas vezes seguidas (`--repeat-each=2`): **20 de 20** passaram, sem nenhuma falha intermitente.

### Defeito encontrado e corrigido

Na revisão do CT03 com o professor, apareceu um problema: quando duas clientes pedem a última unidade, a 2ª confirmação é barrada corretamente, mas **a cliente não recebia nenhuma resposta**. Só a empresária via o alerta de estoque insuficiente.

Como a loja não tem cadastro de clientes, o único canal com ela é o WhatsApp. A correção atua nos dois momentos em que a peça pode esgotar:

1. **Depois do envio (o caso do CT03):** no alerta de estoque insuficiente, o painel ganhou o botão **"Avisar cliente"**. Ele monta a mensagem dizendo qual peça esgotou, com links para até 3 produtos parecidos que ainda têm estoque (primeiro os da mesma categoria). Com telefone no pedido, abre o WhatsApp da cliente com a mensagem pronta; sem telefone, a empresária copia e responde na conversa do pedido.
2. **Antes do envio (CT05):** se a peça esgotar enquanto a cliente decide, a janela de envio da sacola avisa quais peças acabaram e mostra opções parecidas, cada uma com link para a página do produto.

Durante a escrita, dois ajustes foram feitos **no próprio teste**, não no sistema:

1. O passo de login precisava esperar o painel abrir antes de navegar, senão a navegação cancelava o login.
2. A comparação da mensagem do WhatsApp precisava tratar o espaço inquebrável que o `Intl` usa em "R$ 179,80".

### Fora do escopo deste roteiro

- Cadastro de produtos e ajuste manual de estoque pelo painel: já cobertos pelos testes de integração do backend e de tela do frontend, e validados com dados reais no PBI #27.
- Abertura do aplicativo do WhatsApp em si: o teste confere o link `wa.me` e a mensagem, mas não sai do navegador.
- Acessibilidade e responsividade em detalhe: PBI #35.
- Homologação presencial com a empresária: PBI #36.
