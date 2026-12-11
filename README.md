# Menina Mulher: Catálogo Online e Pedidos via WhatsApp 🌸

Projeto acadêmico de **Engenharia de Software do IFPE** desenvolvido para resolver um problema real da loja **Menina Mulher Lingerie** (Belo Jardim/PE), modernizando a experiência de compra das clientes e a gestão de catálogo, pedidos e estoque da empresária.

Aplicação full-stack construída com **React 19 (Vite + Tailwind CSS v4)**, **Express.js**, **TypeScript** e **PostgreSQL 18** gerenciado via **Prisma ORM**, com esteira completa de **CI/CD no GitHub Actions** e deploy automatizado na **Oracle Cloud Infrastructure (OCI)** via **Docker Compose** e **Caddy 2 (HTTPS automático)** em [meninamulher.me](https://meninamulher.me).

---

## 📌 Contexto e Problema

O problema central estava na experiência de venda: a **Menina Mulher** não contava com um canal visual, simples e automatizado para apresentar as peças e organizar os pedidos antes do atendimento no WhatsApp.

| Aspecto                     | Cenário Anterior                                                                                                                                                                    |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Qual era o problema?**    | A venda dependia de conversa e conferência manual por mensagem. Faltavam um catálogo com fotos e um pedido já organizado, limitando a experiência da cliente e a agilidade da loja. |
| **Onde acontecia?**         | No atendimento de vendas da loja, principalmente pelo WhatsApp e no contato com clientes pelo celular.                                                                              |
| **Quem era afetado?**       | A empresária, que montava e conferia os pedidos manualmente, e as clientes, que tinham uma jornada de compra pouco interativa.                                                      |
| **Como era resolvido?**     | Os pedidos eram tratados por conversa e o estoque controlado em planilhas separadas (ferramentas gratuitas testadas anteriormente apresentaram limitações).                         |
| **Consequências superadas** | Atendimento lento e repetitivo, risco de erro ao anotar tamanho, cor e quantidade, compra menos atrativa e falta de sincronização entre vitrine e estoque.                          |

---

## 👥 Usuários e Público-Alvo

| Perfil                 | Quem é                                                 | Necessidades atendidas                                                                                                                                                                         |
| ---------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Usuário principal**  | Clientes da loja (compram principalmente pelo celular) | Ver as peças com fotos, preço, tamanhos e cores; favoritar peças; montar a sacola com poucos toques; saber o valor total antes de enviar; abrir o WhatsApp com o pedido já formatado.          |
| **Usuário secundário** | Empresária, dona da loja                               | Manter produtos, fotos, paleta de cores, preços e variações sem conhecimento técnico; receber pedidos padronizados no WhatsApp; confirmar ou cancelar pedidos com baixa automática no estoque. |

---

## 💡 Solução e Funcionalidades Implementadas

A solução entrega uma vitrine online _mobile-first_ integrada a um painel administrativo protegido por autenticação JWT:

1. **Página inicial e catálogo online** com busca, destaques, navegação por categorias oficiais e galeria de fotos por peça.
2. **Paleta de cores e controle de estoque por variação (tamanho + cor)**, exibindo disponibilidade em tempo real (_disponível_, _últimas unidades_ ou _esgotado_) e bloqueando opções sem saldo.
3. **Lista de favoritos e sacola de compras** persistidas no navegador (`localStorage`), com ajuste de quantidade, validação de saldo e cálculo automático do total.
4. **Registro prévio de pedido (`POST /api/orders`) e checkout via WhatsApp (`wa.me`)** com número sequencial do pedido (`#1001+`), itens, quantidades, observações e total pré-preenchidos.
5. **Painel administrativo da empresária (`/painel/*`)**:
   - Login seguro com hash `scrypt` e sessão JWT.
   - Cadastro, edição, destaque e ocultação/reativação de produtos.
   - Upload de fotos (`JPG`, `PNG`, `WEBP` até 10 MB), definição de capa e ordenação de galeria.
   - Cadastro de cores na paleta da loja (sólida, bicolor ou estampa) e gestão rápida de estoque por grade.
   - Listagem de pedidos por status (`Pendente`, `Confirmado`, `Cancelado`) e origem (`Loja Física`, `WhatsApp`) com **baixa automática e atômica de estoque** na confirmação.
   - Registro de vendas da loja física e negociações pelo painel (confirmadas na hora ou pendentes), com desconto em R$ ou %, observação, edição com ajuste de estoque pela diferença, cancelamento com estorno e "Copiar resumo" para a cliente.
6. **Guia de medidas e tamanhos** dedicado para busto/tórax e cintura/quadril.

### Fora do Escopo do MVP

- Pagamento online (o fechamento financeiro permanece no atendimento via WhatsApp).
- Login e cadastro de clientes (privacidade por design — `RNF06`).
- Relatórios financeiros avançados, gestão de fornecedores, cupons de desconto e avaliações de produtos.

---

## 🛠️ Stack Tecnológica

- **Front-end**: React 19, Vite 8, TypeScript, Tailwind CSS v4, React Router v7 e Lucide Icons.
- **Back-end**: Node.js 22, Express.js, TypeScript, Multer e `express-rate-limit`.
- **Banco de Dados**: PostgreSQL 18 com Prisma ORM.
- **Autenticação e Segurança**: Hash de senha com `crypto.scrypt` em tempo constante, JWT (`Authorization: Bearer`), CORS restrito por origem e headers de segurança no proxy.
- **Qualidade e Testes**: Vitest, Testing Library (Frontend), Supertest (Backend), Playwright (E2E ponta a ponta), Oxlint, Prettier e Husky + `lint-staged`.
- **Infraestrutura e CI/CD**: Docker multi-stage, Nginx, Caddy 2 (TLS/HTTPS automático), GitHub Actions (Lint, Build, Testes, SAST e Deploy Contínuo na OCI).

---

## 🏛️ Estrutura do Projeto

```text
MVP-MeninaMulher/
├── .agents/
│   └── skills/                # Skills de automação (git-branch, pbi-manager, tdd, design-taste-frontend)
├── .github/
│   ├── ISSUE_TEMPLATE/        # Templates padronizados de Epic, PBI, Task e Bug
│   ├── workflows/             # Pipelines de CI/CD (build, tests, static_analysis, security e deploy OCI)
│   ├── dependabot.yml         # Monitoramento semanal de dependências
│   └── pull_request_template.md
├── .husky/                    # Git hooks (formatação automática pre-commit com lint-staged)
├── docs/
│   ├── documento-de-projeto.md # Escopo, requisitos (RF/RNF), personas e User Stories
│   ├── mer-banco-de-dados.md  # Diagrama Entidade-Relacionamento (MER) e regras do banco
│   └── testes-funcionais-e2e.md # Roteiro e resultados dos testes ponta a ponta (PBI #34)
├── backend/                   # API REST em camadas (Controllers -> Services -> Repositories)
│   ├── prisma/
│   │   ├── schema.prisma      # Modelos PostgreSQL (User, Category, ColorOption, Product, Order...)
│   │   └── seed.ts            # Seed idempotente (admin, categorias, cores, catálogo e pedidos)
│   ├── src/
│   │   ├── __tests__/         # Testes unitários e de integração (Vitest + Supertest)
│   │   ├── controllers/       # Camada HTTP (entrada, saída e tratamento de erros)
│   │   ├── lib/               # Singleton PrismaClient, JWT/scrypt e upload Multer
│   │   ├── middlewares/       # Autenticação administrativa (requireAdminAuth)
│   │   ├── repositories/      # Acesso a dados isolando o PrismaClient e transações
│   │   ├── routes/            # Rotas públicas e administrativas da API
│   │   ├── services/          # Regras de negócio, validações e logs de auditoria
│   │   └── server.ts          # Configuração Express, rate-limit, /uploads e health check
│   └── Dockerfile             # Build multi-stage de produção do Backend
├── frontend/                  # SPA Mobile-First em React + TypeScript + Tailwind CSS v4
│   ├── src/
│   │   ├── __tests__/         # Testes de telas, fluxos e unidades (Vitest + Testing Library)
│   │   ├── components/        # Layouts (loja/painel) e componentes visuais reutilizáveis
│   │   ├── config/            # Dados institucionais e categorias oficiais (storeConfig.ts)
│   │   ├── contexts/          # Estado global da sacola e favoritos (StoreContext.tsx)
│   │   ├── pages/
│   │   │   ├── store/         # Vitrine pública (Início, Catálogo, Produto, Sacola, Favoritos, Guia)
│   │   │   └── admin/         # Painel da empresária (Login, Pedidos, Produtos, Formulário, Estoque)
│   │   ├── routes/            # Mapa central de rotas e proteção de rotas administrativas
│   │   └── services/          # Clientes HTTP da API, disponibilidade e mensagem do WhatsApp
│   ├── Dockerfile             # Build multi-stage com Nginx para produção
│   └── nginx.conf             # Servidor estático SPA e proxy interno
├── e2e/                       # Testes ponta a ponta com Playwright (catálogo → WhatsApp → baixa de estoque)
│   ├── support/               # Sobe a API de teste, reseta o banco no seed e passos reutilizáveis
│   └── tests/                 # Cenários CT01–CT05 (celular e computador)
├── Caddyfile                  # Reverse proxy HTTPS/TLS (/api, /uploads e frontend) em produção
├── docker-compose.yml         # Orquestração (PostgreSQL 18 + Backend + Frontend + Caddy)
├── package.json               # Workspaces e scripts unificados na raiz
├── CONTRIBUTING.md            # Guia de contribuição e fluxo hierárquico de branches
└── README.md                  # Documentação principal do projeto
```

---

## 🧭 Mapa de Rotas do Frontend

### Vitrine Pública

| Rota               | Tela                       | Descrição                                                            |
| ------------------ | -------------------------- | -------------------------------------------------------------------- |
| `/`                | `StoreHomeScreen`          | Página inicial da boutique com destaques, categorias e apresentação  |
| `/catalogo`        | `StoreCatalogScreen`       | Catálogo completo com busca e filtros por categoria                  |
| `/categoria/:slug` | `StoreCatalogScreen`       | Listagem filtrada por coleção/categoria específica                   |
| `/produto/:id`     | `StoreProductDetailScreen` | Galeria de fotos, seleção de cor/tamanho, disponibilidade e sacola   |
| `/sacola`          | `StoreBagScreen`           | Revisão de itens, nome opcional, observações e envio para o WhatsApp |
| `/favoritos`       | `StoreFavoritesScreen`     | Lista de peças salvas pela cliente no dispositivo                    |
| `/guia-medidas`    | `StoreSizeGuideScreen`     | Tabelas de medidas para sutiãs/tops, calcinhas e grade plus size     |

### Painel da Empresária (`ADMIN`)

| Rota                          | Tela                     | Descrição                                                                                                           |
| ----------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `/painel/login`               | `AdminLoginScreen`       | Autenticação exclusiva da empresária                                                                                |
| `/painel/pedidos`             | `AdminOrdersScreen`      | Gestão de pedidos por status e origem, confirmação com baixa de estoque, cancelamento com estorno e cópia do resumo |
| `/painel/pedidos/novo`        | `AdminOrderFormScreen`   | Registro de venda da loja física ou do WhatsApp, com desconto e observação                                          |
| `/painel/pedidos/:id/editar`  | `AdminOrderFormScreen`   | Edição de pedido pendente ou confirmado (o estoque acompanha a diferença)                                           |
| `/painel/produtos`            | `AdminProductsScreen`    | Listagem completa do catálogo (ativos e ocultos), busca e visibilidade                                              |
| `/painel/produtos/novo`       | `AdminProductFormScreen` | Cadastro de peça, fotos, categoria, preço e grade inicial                                                           |
| `/painel/produtos/:id/editar` | `AdminProductFormScreen` | Edição de dados cadastrais, galeria de imagens e variações                                                          |
| `/painel/estoque`             | `AdminStockScreen`       | Ajuste rápido de quantidades em estoque por tamanho e cor                                                           |

---

## 🚀 Como Executar Localmente

### 1. Pré-requisitos

- **Node.js**: v20+ (recomendado **v22 LTS**)
- **PostgreSQL 18**: instância local na porta `5432` **ou** container Docker (`docker compose up -d postgres`)

### 2. Instalar Dependências

Na raiz do repositório:

```bash
npm run install:all
```

### 3. Configurar Variáveis de Ambiente

Crie o arquivo `backend/.env` a partir de [`backend/.env.example`](./backend/.env.example):

```env
PORT=3001
JWT_SECRET="troque-este-segredo-jwt-em-producao"
DATABASE_URL="postgresql://postgres:SUA_SENHA@localhost:5432/mvp_menina_mulher?schema=public"
```

Opcionalmente, para customizar o número de destino do checkout do WhatsApp no ambiente local sem alterar arquivos versionados, crie `frontend/.env.local`:

```env
VITE_STORE_WHATSAPP_NUMBER=5581999295127
```

> ⚠️ **Nota sobre o WhatsApp no Checkout:** Quando `VITE_STORE_WHATSAPP_NUMBER` não está definida, o checkout utiliza o número de teste configurado em `DEFAULT_STORE_WHATSAPP_NUMBER` (`5581999295127`) para evitar disparos acidentais durante testes. Em produção/homologação final, defina `VITE_STORE_WHATSAPP_NUMBER` com o número oficial de atendimento da loja (`5581993720496`).

### 4. Preparar o Banco de Dados (Migrations + Seed)

```bash
npm run db:migrate
npm run db:seed
```

O comando `npm run db:seed` popula categorias oficiais, paleta inicial de cores, peças de exemplo e a conta administrativa padrão para desenvolvimento:

- **E-mail**: `joana@meninamulher.com`
- **Senha**: `MeninaMulher@2026`

### 5. Iniciar o Ambiente de Desenvolvimento

```bash
npm run dev
```

- **Frontend (Loja)**: `http://localhost:5173`
- **Painel da Empresária**: `http://localhost:5173/painel/login`
- **Backend API**: `http://localhost:3001`
- **Health Check**: `http://localhost:3001/api/health`

---

## 📜 Scripts Disponíveis na Raiz

| Comando                    | Descrição                                                                |
| -------------------------- | ------------------------------------------------------------------------ |
| `npm run install:all`      | Instala dependências da raiz, do `backend`, do `frontend` e do `e2e`     |
| `npm run dev`              | Inicia backend (`:3001`) e frontend (`:5173`) simultaneamente            |
| `npm run dev:backend`      | Inicia apenas o servidor Express em modo watch (`tsx watch`)             |
| `npm run dev:frontend`     | Inicia apenas o servidor de desenvolvimento Vite                         |
| `npm run build`            | Compila o TypeScript do backend e gera o bundle de produção do frontend  |
| `npm test`                 | Executa todas as suítes de testes automatizados (`backend` + `frontend`) |
| `npm run test:backend`     | Executa apenas os testes unitários e de integração do backend            |
| `npm run test:frontend`    | Executa apenas os testes de componentes e fluxos do frontend             |
| `npm run test:coverage`    | Executa os testes do backend com relatório de cobertura (`v8`)           |
| `npm run test:e2e`         | Executa os testes ponta a ponta (Playwright) com API e PostgreSQL reais  |
| `npm run test:e2e:install` | Baixa o Chromium usado pelo Playwright (uma vez por máquina)             |
| `npm run lint`             | Executa análise estática com `oxlint` no backend e no frontend           |
| `npm run format`           | Formata automaticamente os arquivos do projeto com Prettier              |
| `npm run format:check`     | Verifica a formatação dos arquivos no padrão do Prettier                 |
| `npm run db:migrate`       | Cria/aplica migrações Prisma em desenvolvimento (`prisma migrate dev`)   |
| `npm run db:deploy`        | Aplica migrações pendentes em CI/Produção (`prisma migrate deploy`)      |
| `npm run db:generate`      | Regenera o Prisma Client tipado (`prisma generate`)                      |
| `npm run db:seed`          | Popula o banco com dados iniciais idempotentes (`prisma/seed.ts`)        |
| `npm run db:studio`        | Abre a interface visual do Prisma Studio                                 |

---

## 🐳 Execução com Docker Compose (Produção / OCI)

A stack completa de produção orquestra **PostgreSQL 18**, **Backend Express**, **Frontend Nginx** e **Caddy 2** (portas `80` e `443`, com redirecionamento `www` $\rightarrow$ domínio canônico e persistência de banco, certificados e uploads em volumes Docker):

```bash
docker compose up -d --build
```

Em pushes na branch `main`, o workflow [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) executa o _Safety Gate_ completo (lint, formatação, migrações em PostgreSQL 18, testes automatizados e build) antes de atualizar os containers via SSH na VM da **Oracle Cloud Infrastructure** e validar `/api/health`.

---

## 🔌 Endpoints da API

### Infraestrutura e Diagnóstico

- `GET /api/info` — Metadados e versão da API (Público).
- `GET /api/health` — Integridade da aplicação e latência de conexão com o PostgreSQL (Público).

### Autenticação (`PBI #3`)

- `POST /api/auth/login` — Autentica a empresária (`email`, `password`) com verificação `scrypt` em tempo constante e retorna `{ token, user: { id, name, email, role } }` sem expor `passwordHash` (Público — `RF11`, `RNF05`).
- `GET /api/auth/me` — Valida `Authorization: Bearer <token>`, confirma conta ativa no banco e retorna os dados da administradora (`ADMIN` — `RF11`).

### Categorias, Paleta de Cores e Produtos (`PBI #16` e `Task #262`)

- `GET /api/categories` — Lista todas as categorias (`id`, `name`, `slug`) ordenadas por nome (Público — `RF03`, `US02`).
- `GET /api/colors` — Lista as cores da paleta fechada (`SOLID`, `BICOLOR`, `PATTERN`), com busca opcional `?search=` (Público — `RF04`, `RF13`).
- `POST /api/admin/colors` — Cadastra nova cor na paleta validando hexadecimais (`#RRGGBB`) ou imagem/URL de estampa e unicidade por slug com `409 Conflict` (`ADMIN` — `RF11`, `RF13`).
- `GET /api/products` — Lista apenas produtos ativos (`active: true`), suportando `?featured=true`, `?categoryId=` e `?category=<slug>` (Público — `RF01–RF03`).
- `GET /api/products/:id` — Retorna detalhes de um produto ativo ou `404 Not Found` se inexistente/oculto (Público — `RF02`, `RF04`).
- `GET /api/admin/products` — Lista todos os produtos (ativos e ocultos) para gestão no painel (`ADMIN` — `RF11`, `RF12`).
- `GET /api/admin/products/:id` — Retorna qualquer produto (ativo ou oculto) para edição (`ADMIN` — `RF11`, `RF12`).
- `POST /api/products` — Cadastra novo produto validando `name`, `price >= 0` e `categoryId` (`ADMIN` — `RF11`, `RF12`, `RNF09`).
- `PATCH /api/products/:id` — Atualiza dados cadastrais, destaque (`featured`) e visibilidade (`active: true | false`) (`ADMIN` — `RF11`, `RF12`, `US11`).
- `DELETE /api/products/:id` — Exclui fisicamente um produto sem vendas vinculadas ou retorna `409 Conflict` orientando ocultá-lo caso possua `OrderItem` (`ADMIN` — `RF12`, `RNF09`).

### Upload e Galeria de Fotos (`PBI #13` e `PBI #17`)

- `POST /api/upload` — Upload avulso de imagem (`JPG`, `PNG`, `WEBP` até **10 MB**) servido em `/uploads/<filename>` (`ADMIN` — `RF11`, `RF12`).
- `GET /api/products/:productId/images` — Lista a galeria de fotos ordenada por `position ASC` (Público — `RF02`, `RF04`).
- `POST /api/products/:productId/images` — Vincula foto ao produto via multipart (`image`) ou JSON (`{ url, altText?, position?, isPrimary? }`) (`ADMIN` — `RF12`, `RNF02`, `RNF07`).
- `PATCH /api/products/:productId/images/:imageId` — Atualiza `altText` e/ou `position` (incluindo definição de capa em `position: 0`) (`ADMIN` — `RF12`, `US11`).
- `DELETE /api/products/:productId/images/:imageId` — Remove foto e renormaliza as posições restantes (`0, 1, 2...`) (`ADMIN` — `RF12`, `US11`).

### Variações, Estoque e Disponibilidade (`PBI #18`, `PBI #19` e `PBI #21`)

- `GET /api/products/:productId/variants` — Lista variações (`id`, `size`, `color`, `stock`) com campos dinâmicos de disponibilidade (Público — `RF02`, `RF04`).
- `POST /api/products/:productId/variants` — Cria variação única ou lote atômico (`{ variants: [...] }`), normalizando `size` em `UPPERCASE` e bloqueando duplicidades com `409 Conflict` (`ADMIN` — `RF12`, `RNF09`).
- `PATCH /api/products/:productId/variants/:variantId` — Atualiza `size`, `color` e/ou `stock >= 0`, emitindo log estruturado `STOCK_ADJUSTMENT` sempre que o saldo muda (`ADMIN` — `RF13`, `RNF09`).
- `DELETE /api/products/:productId/variants/:variantId` — Remove variação sem histórico de pedidos ou retorna `409 Conflict` orientando zerar o estoque (`ADMIN` — `RF12`, `RNF09`).
- `POST /api/products/:productId/variants/:variantId/validate-cart` — Valida se há estoque disponível para a `quantity` desejada na sacola, retornando `200 OK` ou `409 Conflict` (Público — `RF05`).

| Regra de Estoque  | `availabilityStatus` | `availabilityLabel`  | `available` |
| :---------------- | :------------------- | :------------------- | :---------- |
| `stock === 0`     | `"OUT_OF_STOCK"`     | `"esgotado"`         | `false`     |
| `1 <= stock <= 3` | `"LOW_STOCK"`        | `"últimas unidades"` | `true`      |
| `stock > 3`       | `"AVAILABLE"`        | `"disponível"`       | `true`      |

### Pedidos Públicos e Administrativos (`POST /api/orders`, `PBI #31`, `PBI #33` e `PBI #98`)

- `POST /api/orders` — Registra pedido `PENDING` antes do redirecionamento ao WhatsApp (Público, _rate-limited_). Recebe `{ items: [{ variantId, quantity }], customerName?, customerPhone? }` (nome até 120 caracteres; telefone com 10 a 13 dígitos, guardado só com dígitos), agrega itens repetidos, calcula preços exclusivamente no servidor e valida peça ativa e saldo disponível (`201 Created`, `400`, `404` ou `422`).
- `GET /api/admin/orders` — Lista pedidos ordenados por `createdAt desc` com filtros `?status=PENDING|CONFIRMED|CANCELLED` e `?origin=WHATSAPP|IN_STORE` e paginação `?page=1&limit=20` (`ADMIN` — `RF14`, `RNF06`).
- `GET /api/admin/orders/:id` — Consulta os detalhes e itens de um pedido específico (`ADMIN` — `RF14`). Todo pedido traz `origin`, `notes`, `discountType`, `discountValue` e `discountAmount` (desconto em R$ já abatido de `totalAmount`).
- `POST /api/admin/orders` — Registra pedido pelo painel (`PBI #362`). Recebe `{ items: [{ variantId, quantity }], status?, origin?, customerName?, customerPhone?, notes?, discountType?, discountValue? }`: `status` `CONFIRMED` (padrão, com baixa atômica do estoque) ou `PENDING`; `origin` `IN_STORE` (padrão) ou `WHATSAPP`; `notes` até 280 caracteres; desconto `FIXED` (R$, até o subtotal) ou `PERCENT` (0 a 100). Aceita produto oculto com saldo. Responde `201`, `400`, `404`, `422` (saldo insuficiente) ou `409 INSUFFICIENT_STOCK` (saldo consumido por outra venda no mesmo instante) (`ADMIN` — `RF13`, `RF14`, `RNF09`).
- `PUT /api/admin/orders/:id` — Edita pedido `PENDING` ou `CONFIRMED` com o mesmo corpo (sem `status`); campos ausentes ficam como estão e os itens são regravados. Peças que já estavam no pedido mantêm o `unitPrice` original. Em `CONFIRMED`, ajusta o estoque pela diferença por variação na mesma transação. Pedido `CANCELLED` responde `409 STATUS_CHANGED` (`ADMIN` — `RF13`, `RNF09`).
- `PATCH /api/admin/orders/:id/confirm` — Confirma um pedido `PENDING` (`PENDING -> CONFIRMED`), debitando o estoque de todas as variações em transação atômica (`$transaction`) e emitindo log `ORDER_STATUS_CHANGE`. Em conflito, retorna `409 Conflict` estruturado `{ error, code }` com `code: "INSUFFICIENT_STOCK" | "STATUS_CHANGED"` (`ADMIN` — `RF15`, `RNF09`).
- `PATCH /api/admin/orders/:id/cancel` — Cancela um pedido `PENDING` sem alterar o estoque ou um `CONFIRMED` devolvendo todas as peças ao estoque na mesma transação (`PBI #362`); pedido já cancelado retorna `409 Conflict` (`code: "STATUS_CHANGED"`) (`ADMIN` — `RF15`, `RNF09`).
- `PATCH /api/admin/orders/:id/customer` — Preenche ou corrige o nome e o telefone opcionais da cliente em qualquer status; `null` apaga o campo (`ADMIN` — `RNF06`, `Task #321`).

---

## 🤝 Como Contribuir e Documentação Complementar

- **Fluxo Git e Padrão de Branches**: consulte [CONTRIBUTING.md](./CONTRIBUTING.md) para a convenção `<tipo>/<numero>-<slug-kebab-case>` e hierarquia **Epic $\rightarrow$ PBI $\rightarrow$ Task**.
- **Requisitos e Histórias de Usuário**: acesse o [Documento de Projeto](./docs/documento-de-projeto.md) (`RF01–RF15`, `RNF01–RNF09` e `US01–US12`).
- **Modelagem de Dados**: consulte o [Diagrama Entidade-Relacionamento (MER)](./docs/mer-banco-de-dados.md).
- **Testes Funcionais Ponta a Ponta**: veja o [roteiro e os resultados do E2E](./docs/testes-funcionais-e2e.md) (`PBI #34`).
