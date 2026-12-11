import fs from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminOrdersSummary } from "../components/admin/AdminOrdersSummary";
import { AdminLayout } from "../components/layout/AdminLayout";
import { StoreLayout } from "../components/layout/StoreLayout";
import { StoreCategoryCarousel } from "../components/store/StoreCategoryCarousel";
import { EmptyState } from "../components/ui/EmptyState";
import { Modal } from "../components/ui/Modal";
import { StoreProvider } from "../contexts/StoreContext";
import { AppRoutes } from "../routes/AppRoutes";
import { ROUTES } from "../routes/routes.config";
import { clearAdminSession, seedDemoAdminSession } from "../services/authApi";
import type { ApiPublicProductDto, CatalogProductItem } from "../services/catalogApi";
import { theme } from "../styles/theme";

/**
 * Calcula a luminância relativa sRGB segundo a fórmula oficial da WCAG 2.1.
 */
function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const linearize = (channel: number) =>
    channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/**
 * Retorna a razão de contraste WCAG 2.1 (de 1 a 21) entre duas cores hex.
 */
function contrastRatio(foregroundHex: string, backgroundHex: string): number {
  const l1 = relativeLuminance(foregroundHex);
  const l2 = relativeLuminance(backgroundHex);
  const [bright, dark] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (bright + 0.05) / (dark + 0.05);
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SAMPLE_PRODUCTS: ApiPublicProductDto[] = [
  {
    id: "p-1",
    name: "Calcinha Renda Conforto",
    price: "39.90",
    featured: true,
    category: {
      id: "cat-1",
      name: "Calcinhas Tradicionais & Semi Fio Duplo",
      slug: "calcinhas-tradicionais-semi-fio-duplo",
    },
    images: [
      { id: "img-1", url: "https://cdn.test/frente.jpg", altText: "Calcinha frente", position: 0 },
      { id: "img-2", url: "https://cdn.test/costas.jpg", altText: "Calcinha costas", position: 1 },
    ],
    variants: [
      { id: "var-1", size: "M", color: "Preto", stock: 4 },
      { id: "var-2", size: "G", color: "Rubi", stock: 2 },
    ],
  },
];

describe("PBI #35 — Auditoria de Acessibilidade (WCAG 2.1 AA / RNF07) e Responsividade Mobile-First (RNF01)", () => {
  beforeEach(() => {
    seedDemoAdminSession();
  });

  afterEach(() => {
    window.localStorage.clear();
    clearAdminSession();
    vi.restoreAllMocks();
    cleanup();
  });

  describe("1. Contraste de cores WCAG 2.1 AA (>= 4,5:1)", () => {
    it("deve garantir razão >= 4,5:1 em todos os pares de texto, superfícies, botões e status de theme.ts", () => {
      const min = theme.accessibility.minContrastRatio;

      const lightSurfaces = [
        theme.colors.brand.surface,
        theme.colors.brand.background,
        theme.colors.brand.surfaceSoft,
      ];

      for (const surface of lightSurfaces) {
        expect(contrastRatio(theme.colors.text.primary, surface)).toBeGreaterThanOrEqual(min);
        expect(contrastRatio(theme.colors.text.heading, surface)).toBeGreaterThanOrEqual(min);
        expect(contrastRatio(theme.colors.text.secondary, surface)).toBeGreaterThanOrEqual(min);
        expect(contrastRatio(theme.colors.brand.primary, surface)).toBeGreaterThanOrEqual(min);
      }

      // Botões primários e escuros com texto branco
      expect(
        contrastRatio(theme.colors.brand.surface, theme.colors.brand.primary)
      ).toBeGreaterThanOrEqual(min);
      expect(
        contrastRatio(theme.colors.brand.surface, theme.colors.brand.plum)
      ).toBeGreaterThanOrEqual(min);

      // Superfície Blush (#F5CCD0): deve usar plum (#520139) ou primaryHover (#B0024B), jamais #D1025A direto
      expect(
        contrastRatio(theme.colors.brand.plum, theme.colors.brand.blush)
      ).toBeGreaterThanOrEqual(min);
      expect(
        contrastRatio(theme.colors.brand.primaryHover, theme.colors.brand.blush)
      ).toBeGreaterThanOrEqual(min);
      expect(contrastRatio(theme.colors.brand.primary, theme.colors.brand.blush)).toBeLessThan(min);

      // Status semânticos (sucesso, aviso, erro)
      expect(
        contrastRatio(theme.colors.status.success, theme.colors.status.successBg)
      ).toBeGreaterThanOrEqual(min);
      expect(
        contrastRatio(theme.colors.status.warning, theme.colors.status.warningBg)
      ).toBeGreaterThanOrEqual(min);
      expect(
        contrastRatio(theme.colors.status.danger, theme.colors.status.dangerBg)
      ).toBeGreaterThanOrEqual(min);
    });
  });

  describe("2. CSS base mobile-first (360px+) e indicador global de foco por teclado", () => {
    it("deve definir min-width: 360px, overflow-x: hidden, .touch-target >= 44px e regra :focus-visible em src/index.css", () => {
      const cssPath = path.resolve(__dirname, "../index.css");
      const css = fs.readFileSync(cssPath, "utf8");

      expect(css).toContain(`min-width: ${theme.accessibility.minViewportWidthPx}px;`);
      expect(css).toContain("overflow-x: hidden;");
      expect(css).toContain("min-height: 44px;");
      expect(css).toContain("min-width: 44px;");
      expect(css).toContain(":focus-visible");
      expect(css).toContain("outline: 2px solid var(--brand-primary);");
    });
  });

  describe("3. Landmarks, Skip Links e áreas de toque nos Layouts (Loja & Admin)", () => {
    it("deve renderizar skip link, main#main-content, buscas acessíveis e alvos de toque >= 44px no StoreLayout", () => {
      render(
        <MemoryRouter initialEntries={[ROUTES.store.home]}>
          <StoreLayout bagCount={2} favoritesCount={1}>
            <div>Conteúdo Teste Loja</div>
          </StoreLayout>
        </MemoryRouter>
      );

      const skipLink = screen.getByRole("link", { name: "Pular para o conteúdo principal" });
      expect(skipLink.getAttribute("href")).toBe("#main-content");

      const main = screen.getByRole("main");
      expect(main.getAttribute("id")).toBe("main-content");
      expect(main.getAttribute("tabindex")).toBe("-1");

      // Rodapé com link de medidas >= 44px
      const sizeGuideFooterLink = screen.getByRole("link", { name: "Guia de Medidas & Tamanhos" });
      expect(sizeGuideFooterLink.className).toContain("min-h-11");
      expect(sizeGuideFooterLink.className).toContain("touch-target");

      // Busca desktop e mobile exibem botão de limpar com >= 44px
      const desktopSearch = screen.getByLabelText("Buscar peças");
      fireEvent.change(desktopSearch, { target: { value: "renda" } });

      const clearDesktop = screen.getByRole("button", { name: "Limpar busca" });
      const clearMobile = screen.getByRole("button", { name: "Limpar busca mobile" });
      expect(clearDesktop.className).toContain("touch-target");
      expect(clearDesktop.className).toContain("min-h-11");
      expect(clearMobile.className).toContain("touch-target");
      expect(clearMobile.className).toContain("min-h-11");
    });

    it("deve renderizar skip link, main#main-content e link ativo com contraste AA no AdminLayout", () => {
      render(
        <MemoryRouter initialEntries={[ROUTES.admin.orders]}>
          <AdminLayout pendingOrdersCount={3}>
            <div>Conteúdo Teste Admin</div>
          </AdminLayout>
        </MemoryRouter>
      );

      const skipLink = screen.getByRole("link", { name: "Pular para o conteúdo principal" });
      expect(skipLink.getAttribute("href")).toBe("#main-content");

      const main = screen.getByRole("main");
      expect(main.getAttribute("id")).toBe("main-content");
      expect(main.getAttribute("tabindex")).toBe("-1");

      const sidebarActiveLink = screen.getByTestId("admin-sidebar-link-orders");
      expect(sidebarActiveLink.className).toContain("touch-target");
      expect(sidebarActiveLink.className).toContain("text-brand-primary-hover");

      const mobileLogout = screen.getByTestId("admin-mobile-logout");
      expect(mobileLogout.className).toContain("min-w-11");
      expect(mobileLogout.className).toContain("min-h-11");
    });
  });

  describe("4. Contraste em superfícies Blush, alvos de toque e rótulos acessíveis nos componentes e telas", () => {
    it("deve usar texto de contraste AA (>= 4,5:1) sobre bg-brand-blush no Modal, EmptyState e StoreCategoryCarousel", () => {
      const sampleProduct: CatalogProductItem = {
        id: "p-cat",
        name: "Sutiã Renda",
        category: "Conjunto lingerie com bojo",
        categorySlug: "conjunto-lingerie-com-bojo",
        subtitle: "Destaque",
        price: 79.9,
        imageAlt: "Sutiã Renda",
        images: [],
        sizes: ["M"],
        colors: ["#520139"],
        colorNames: ["Vinho"],
        featured: false,
        stockStatus: "in_stock",
        variants: [],
      };

      const { container } = render(
        <MemoryRouter>
          <Modal isOpen={true} onClose={vi.fn()} title="Confirmação" icon={<span>OK</span>}>
            <p>Corpo do modal</p>
          </Modal>
          <EmptyState title="Sem itens" description="Nenhum item encontrado" />
          <StoreCategoryCarousel products={[sampleProduct]} />
        </MemoryRouter>
      );

      // Modal e EmptyState não devem usar text-brand-primary sobre bg-brand-blush
      const modalTitle = screen.getByText("Confirmação");
      expect(modalTitle).toBeDefined();
      expect(container.innerHTML).toContain("bg-brand-blush text-brand-primary-hover");
      expect(container.innerHTML).not.toContain('bg-brand-blush text-brand-primary"');
      expect(container.innerHTML).not.toContain("text-brand-primary/70");

      const fallbackBadge = screen.getByTestId("category-fallback-conjunto-lingerie-com-bojo");
      expect(fallbackBadge.className).toContain("text-brand-plum");
    });

    it("deve garantir alvos >= 44px e aria-labels descritivos nos cards do AdminOrdersSummary", () => {
      render(
        <AdminOrdersSummary
          summary={{
            orders: { PENDING: 2, CONFIRMED: 5, CANCELLED: 1, ALL: 8 },
            month: {
              start: "2026-12-01T03:00:00.000Z",
              end: "2027-01-01T03:00:00.000Z",
              confirmedCount: 5,
              confirmedTotal: 450,
            },
            lowStock: { variants: 3, maxUnits: 2 },
          }}
          onShowPending={vi.fn()}
          onShowConfirmed={vi.fn()}
          onShowLowStock={vi.fn()}
        />
      );

      for (const testId of ["summary-pending", "summary-month", "summary-low-stock"]) {
        const btn = screen.getByTestId(testId);
        expect(btn.className).toContain("min-h-11");
        expect(btn.getAttribute("aria-label")).toBeTruthy();
      }
    });

    it("deve garantir chip de filtro no catálogo e bolinhas da galeria do produto com >= 44px de área de toque", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn((input: RequestInfo | URL) => {
          const url = String(input);
          if (url.includes("/api/categories")) {
            return Promise.resolve(
              jsonResponse([
                {
                  id: "cat-1",
                  name: "Calcinhas Tradicionais & Semi Fio Duplo",
                  slug: "calcinhas-tradicionais-semi-fio-duplo",
                },
              ])
            );
          }
          if (url.includes("/api/products/p-1")) {
            return Promise.resolve(jsonResponse(SAMPLE_PRODUCTS[0]));
          }
          if (url.includes("/api/products")) {
            return Promise.resolve(jsonResponse(SAMPLE_PRODUCTS));
          }
          return Promise.resolve(jsonResponse([]));
        })
      );

      render(
        <MemoryRouter initialEntries={["/catalogo"]}>
          <StoreProvider>
            <AppRoutes />
          </StoreProvider>
        </MemoryRouter>
      );

      const pretoColorBtn = await screen.findByRole("button", { name: "Preto" });
      fireEvent.click(pretoColorBtn);

      const chip = await screen.findByTestId("catalog-chip-color");
      expect(chip.className).toContain("touch-target");
      expect(chip.className).toContain("min-h-11");

      cleanup();

      render(
        <MemoryRouter initialEntries={["/produto/p-1"]}>
          <StoreProvider>
            <AppRoutes />
          </StoreProvider>
        </MemoryRouter>
      );

      const dot0 = await screen.findByTestId("gallery-dot-0");
      expect(dot0.className).toContain("touch-target");
      expect(dot0.className).toContain("min-w-11");
      expect(dot0.className).toContain("min-h-11");
      expect(dot0.getAttribute("role")).toBe("tab");

      await waitFor(() => {
        const imgs = screen.getAllByRole("img");
        for (const img of imgs) {
          expect(img.getAttribute("alt")?.trim().length).toBeGreaterThan(0);
        }
      });
    });
  });
});
