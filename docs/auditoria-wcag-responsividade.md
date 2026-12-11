# Auditoria e Homologação — Acessibilidade (WCAG 2.1 AA) e Responsividade Mobile-First

Registro técnico da verificação e dos ajustes realizados no **PBI #35** (`[Validação] Revisar e homologar critérios de acessibilidade (WCAG) e responsividade mobile-first`, Épico `#9`), validando os requisitos não funcionais **RNF01** e **RNF07** definidos em `docs/documento-de-projeto.md`.

---

## 1. Critérios Avaliados

| Requisito | Critério                                 | Meta                                                                                                                                                                                         |
| :-------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **RNF01** | Responsividade mobile-first              | Layout íntegro a partir de `360px` sem rolagem horizontal (`overflow-x: hidden`), com adaptação para desktop (`>= 1024px`).                                                                  |
| **RNF07** | Contraste mínimo WCAG 2.1 AA             | Razão mínima de **4,5:1** para texto normal, ícones informativos e badges de estado.                                                                                                         |
| **RNF07** | Áreas de toque (Touch Targets)           | Controles interativos (botões, links de ação, seletores e campos) com mínimo de **44×44 px** (`min-w-11 min-h-11` / `.touch-target`).                                                        |
| **RNF07** | Navegação por teclado e leitores de tela | Indicador visível de `:focus-visible`, _skip link_ para `#main-content`, `<main id="main-content" tabIndex={-1}>`, atributos `alt` em imagens e `aria-label` em controles sem texto visível. |

---

## 2. Auditoria de Contraste (Tokens `theme.ts` / `index.css`)

Os pares de cores definidos em `frontend/src/styles/theme.ts` foram verificados pela fórmula oficial de luminância relativa sRGB da WCAG 2.1 na suíte automatizada `frontend/src/__tests__/AccessibilityAndMobile.test.tsx`:

| Primeiro Plano               | Fundo                        | Razão Medida | Situação                  |
| :--------------------------- | :--------------------------- | :----------- | :------------------------ |
| Texto principal (`#23101B`)  | Superfície clara (`#FFFFFF`) | **18,08:1**  | Aprovado (AA / AAA)       |
| Títulos (`#520139`)          | Superfície clara (`#FFFFFF`) | **14,77:1**  | Aprovado (AA / AAA)       |
| Texto secundário (`#6F4F64`) | Superfície clara (`#FFFFFF`) | **7,05:1**   | Aprovado (AA / AAA)       |
| Branco (`#FFFFFF`)           | Magenta primário (`#D1025A`) | **5,43:1**   | Aprovado (AA)             |
| Magenta primário (`#D1025A`) | Rosa suave (`#F9F1F3`)       | **4,89:1**   | Aprovado (AA)             |
| Magenta escuro (`#B0024B`)   | Blush (`#F5CCD0`)            | **4,88:1**   | Aprovado (AA)             |
| Vinho (`#520139`)            | Blush (`#F5CCD0`)            | **10,15:1**  | Aprovado (AA / AAA)       |
| Sucesso (`#15803D`)          | Fundo sucesso (`#DCFCE7`)    | **4,57:1**   | Aprovado (AA)             |
| Aviso (`#B45309`)            | Fundo aviso (`#FEF3C7`)      | **4,51:1**   | Aprovado (AA)             |
| Perigo (`#B91C1C`)           | Fundo perigo (`#FEE2E2`)     | **5,30:1**   | Aprovado (AA)             |
| Magenta primário (`#D1025A`) | Blush (`#F5CCD0`)            | **3,73:1**   | **Reprovado — corrigido** |

### Correções de contraste aplicadas

- Substituído `text-brand-primary` (`#D1025A`) sobre `bg-brand-blush` (`#F5CCD0`) por `text-brand-primary-hover` (`#B0024B`, **4,88:1**) em `Modal.tsx`, `EmptyState.tsx`, `StoreLayout.tsx` (emblema `MM` do menu gaveta), `AdminLayout.tsx` (item ativo da barra lateral), `AdminOrdersSummary.tsx` (ícone de destaque), `StoreFavoritesScreen.tsx` e `StoreProductDetailScreen.tsx`.
- Substituído `text-brand-primary/70` sobre `bg-brand-blush/40` por `text-brand-plum` (`#520139`) no fallback de iniciais do carrossel de categorias em `StoreCategoryCarousel.tsx`.

---

## 3. Correções de Teclado, Landmarks e Áreas de Toque

- **Foco visível global (`frontend/src/index.css`)**: adicionada regra `:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible` com `outline: 2px solid var(--brand-primary); outline-offset: 2px;`, preservando também anéis `focus-within:ring-2` nos formulários de busca desktop e mobile em `StoreLayout.tsx`.
- **Skip links e landmark principal (`StoreLayout.tsx` e `AdminLayout.tsx`)**: incluído o atalho de teclado `"Pular para o conteúdo principal"` apontando para `#main-content` e `<main id="main-content" tabIndex={-1}>`.
- **Áreas de toque >= 44×44 px (`RNF07`)**:
  - Botões de limpar busca no cabeçalho desktop e na barra mobile (`StoreLayout.tsx`): ajustados para `touch-target min-w-11 min-h-11`.
  - Link `Guia de Medidas & Tamanhos` no rodapé da loja (`StoreLayout.tsx`): ajustado de `min-h-[32px]` para `min-h-11 touch-target`.
  - Etiquetas removíveis de filtro ativo no catálogo mobile (`StoreCatalogScreen.tsx`): ajustadas de `min-h-[36px]` para `touch-target min-h-11`.
  - Indicadores de navegação da galeria de produto (`StoreProductDetailScreen.tsx`): botões `gallery-dot-*` elevados para `touch-target min-w-11 min-h-11` mantendo o marcador visual interno de `8px`.
  - Link-botão `"Ir para a Sacola →"` na tela de favoritos (`StoreFavoritesScreen.tsx`): ajustado para `touch-target min-h-11`.
  - Cards de resumo filtráveis no painel (`AdminOrdersSummary.tsx`): adicionada altura mínima `min-h-11`.
  - Seletor de cor por imagem no cadastro administrativo de produtos (`AdminProductFormScreen.tsx`): ajustado de `min-h-8` para `min-h-11`.
- **Responsividade mobile-first (`RNF01`)**: mantido bloqueio estrutural de overflow horizontal (`min-width: 360px; overflow-x: hidden;` em `html, body, #root` e wrappers dos layouts) e acomodação em telas estreitas sem quebra de layout.

---

## 4. Evidências de Execução

| Verificação                                                              | Comando                           | Resultado                                                                                    |
| :----------------------------------------------------------------------- | :-------------------------------- | :------------------------------------------------------------------------------------------- |
| Suíte de testes automatizados (inclui `AccessibilityAndMobile.test.tsx`) | `npm --prefix frontend test`      | **37 arquivos / 343 testes aprovados** (7 testes na suíte dedicada de WCAG e responsividade) |
| Análise estática (`oxlint`)                                              | `npm --prefix frontend run lint`  | **0 erros** (94 arquivos verificados)                                                        |
| Tipagem e build de produção (`tsc -b && vite build`)                     | `npm --prefix frontend run build` | **Aprovado**                                                                                 |
