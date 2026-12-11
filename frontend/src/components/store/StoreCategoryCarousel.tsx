import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { OFFICIAL_STORE_CATEGORIES } from "../../config/storeConfig";
import { ROUTES } from "../../routes/routes.config";
import {
  fetchPublicCategories,
  matchesCatalogCategoryFilter,
  type CatalogProductItem,
} from "../../services/catalogApi";

interface StoreCategoryCarouselProps {
  products: CatalogProductItem[];
  activeCategorySlug?: string;
}

const SHORT_CATEGORY_LABELS: Record<string, string> = {
  "conjunto-lingerie-com-bojo": "Com Bojo",
  "conjunto-lingerie-sem-bojo": "Sem Bojo",
  "baby-doll": "Baby Doll",
  "conjuntos-ousados": "Ousados",
  "calcinhas-tradicionais-semi-fio-duplo": "Calcinhas",
  "conjunto-plus-46-48-50-e-52": "Conjunto Plus",
  "baby-doll-plus": "Baby Doll Plus",
  "conjuntos-ousados-plus": "Ousados Plus",
  "sex-shop": "Sex Shop",
};

interface CategoryThumbnail {
  slug: string;
  name: string;
  shortName: string;
  imageUrl: string | null;
  imageAlt: string;
}

/** Iniciais das duas primeiras palavras do nome curto: "Conjunto Plus" vira "CP". */
function getCategoryInitials(shortName: string): string {
  return shortName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join("");
}

function pickRandomCategoryThumbnails(
  products: CatalogProductItem[],
  categories: ReadonlyArray<{ name: string; slug: string }>
): CategoryThumbnail[] {
  const mapped = categories.map((category) => {
    const candidates = products.filter(
      (product) =>
        Boolean(product.imageUrl?.trim()) &&
        (matchesCatalogCategoryFilter(product, category.name) ||
          matchesCatalogCategoryFilter(product, category.slug))
    );

    const hasAnyProduct = products.some(
      (product) =>
        matchesCatalogCategoryFilter(product, category.name) ||
        matchesCatalogCategoryFilter(product, category.slug)
    );

    const chosen =
      candidates.length > 0 ? candidates[Math.floor(Math.random() * candidates.length)] : null;

    return {
      hasAnyProduct,
      item: {
        slug: category.slug,
        name: category.name,
        shortName: SHORT_CATEGORY_LABELS[category.slug] ?? category.name,
        imageUrl: chosen?.imageUrl ?? null,
        imageAlt: chosen?.imageAlt || category.name,
      },
    };
  });

  const nonEmpty = mapped.filter((entry) => entry.hasAnyProduct).map((entry) => entry.item);
  return nonEmpty.length > 0 ? nonEmpty : mapped.map((entry) => entry.item);
}

export function StoreCategoryCarousel({
  products,
  activeCategorySlug,
}: StoreCategoryCarouselProps) {
  const [failedSlugs, setFailedSlugs] = useState<Record<string, boolean>>({});
  const [dbCategories, setDbCategories] = useState<ReadonlyArray<{
    name: string;
    slug: string;
  }> | null>(null);

  useEffect(() => {
    if (import.meta.env.MODE === "test") return;
    let active = true;
    fetchPublicCategories()
      .then((list) => {
        if (!active || list.length === 0) return;
        setDbCategories(list);
      })
      .catch(() => {
        // mantém fallback para OFFICIAL_STORE_CATEGORIES se a API estiver indisponível
      });
    return () => {
      active = false;
    };
  }, []);

  const items = useMemo(
    () => pickRandomCategoryThumbnails(products, dbCategories ?? OFFICIAL_STORE_CATEGORIES),
    [products, dbCategories]
  );

  return (
    <section aria-label="Categorias em carrossel" className="w-full">
      {/* Margens automáticas na primeira e na última bolinha centralizam o carrossel quando
          cabe na tela (PC); quando passa da largura, viram zero e a rolagem começa do início */}
      <div
        data-testid="category-carousel"
        className="flex items-start gap-2.5 sm:gap-3.5 overflow-x-auto pb-1 snap-x snap-mandatory no-scrollbar [&>*:first-child]:ml-auto [&>*:last-child]:mr-auto"
      >
        {items.map((item) => {
          const isActive = activeCategorySlug === item.slug;
          const showImage = Boolean(item.imageUrl) && !failedSlugs[item.slug];

          return (
            // Tocar de novo na categoria marcada desmarca e volta a mostrar todas as peças (Task #349)
            <Link
              key={item.slug}
              to={isActive ? ROUTES.store.catalog : `/categoria/${item.slug}`}
              aria-label={isActive ? `${item.name}: toque para ver todas as peças` : item.name}
              title={isActive ? "Ver todas as peças" : item.name}
              aria-current={isActive ? "page" : undefined}
              className="m-lift group snap-start shrink-0 w-[72px] sm:w-[84px] min-h-[44px] py-0.5 flex flex-col items-center text-center gap-1.5 no-underline"
            >
              <span
                className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden flex items-center justify-center bg-brand-soft border transition-colors duration-150 ${
                  isActive
                    ? "border-brand-primary ring-2 ring-brand-primary/25"
                    : "border-brand-border group-hover:border-brand-primary/60"
                }`}
              >
                {showImage ? (
                  <img
                    src={item.imageUrl!}
                    alt={item.imageAlt}
                    loading="lazy"
                    onError={() => setFailedSlugs((prev) => ({ ...prev, [item.slug]: true }))}
                    className="m-zoom-img w-full h-full object-cover"
                  />
                ) : (
                  // Sem foto de peça, as iniciais da categoria no lugar do ícone genérico (Task #351)
                  <span
                    data-testid={`category-fallback-${item.slug}`}
                    aria-hidden="true"
                    className="w-full h-full flex items-center justify-center bg-brand-blush/40 font-editorial text-base sm:text-lg font-bold text-brand-primary/70"
                  >
                    {getCategoryInitials(item.shortName)}
                  </span>
                )}
              </span>
              <span
                className={`text-[11px] leading-tight line-clamp-2 transition-colors ${
                  isActive
                    ? "font-bold text-brand-primary"
                    : "font-medium text-text-secondary group-hover:text-brand-plum"
                }`}
              >
                {item.shortName}
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
