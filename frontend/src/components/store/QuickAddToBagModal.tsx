import { Ban, ShoppingBag } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, ColorSwatch, Modal, QuantityStepper, useToast } from "../ui";
import { useCart } from "../../contexts/StoreContext";
import { ROUTES } from "../../routes/routes.config";
import {
  getProductColorsAvailability,
  getSizesAvailabilityForColor,
} from "../../services/availability";
import type { CatalogProductItem } from "../../services/catalogApi";

export interface QuickAddToBagModalProps {
  /** Produto a adicionar; `null` mantém o modal fechado. */
  product: CatalogProductItem | null;
  onClose: () => void;
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/**
 * Seletor rápido de variação (cor/tamanho) e quantidade ao adicionar pelos cards
 * da vitrine, catálogo, favoritos e produtos relacionados (Task #321 / PBI #318).
 */
export function QuickAddToBagModal({ product, onClose }: QuickAddToBagModalProps) {
  if (!product) return null;
  // key garante estado novo (cor, tamanho, quantidade) a cada produto aberto
  return <QuickAddContent key={product.id} product={product} onClose={onClose} />;
}

function QuickAddContent({
  product,
  onClose,
}: {
  product: CatalogProductItem;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { showToast } = useToast();

  const colorOptions = useMemo(
    () => getProductColorsAvailability(product.variants),
    [product.variants]
  );
  const initialColor =
    colorOptions.find((c) => c.availability.available)?.color ?? colorOptions[0]?.color ?? "";

  // Com um único tamanho disponível na cor, ele já vem escolhido (menos toques)
  const autoSizeFor = (colorName: string): string | null => {
    const available = getSizesAvailabilityForColor(product.variants, colorName).filter(
      (s) => s.availability.available
    );
    return available.length === 1 ? available[0].id : null;
  };

  const [color, setColor] = useState(initialColor);
  const [sizeId, setSizeId] = useState<string | null>(() => autoSizeFor(initialColor));
  const [qty, setQty] = useState(1);

  const sizeOptions = useMemo(
    () => getSizesAvailabilityForColor(product.variants, color),
    [product.variants, color]
  );
  const selectedSize = sizeOptions.find((s) => s.id === sizeId && s.availability.available) ?? null;
  const selectedColor = colorOptions.find((c) => c.color === color);
  const hasAnyStock = colorOptions.some((c) => c.availability.available);

  const colorImageOf = (colorName: string) =>
    product.images.find(
      (img) => img.color?.trim().toLowerCase() === colorName.trim().toLowerCase()
    );
  const activeImage = colorImageOf(color);
  const imageUrl = activeImage?.url ?? product.imageUrl;
  const imageAlt = activeImage?.altText || product.imageAlt || product.name;

  const handleSelectColor = (nextColor: string) => {
    setColor(nextColor);
    setSizeId(autoSizeFor(nextColor));
    setQty(1);
  };

  const handleSelectSize = (id: string, stock: number) => {
    setSizeId(id);
    setQty((current) => Math.min(Math.max(1, current), stock));
  };

  const handleAdd = () => {
    if (!selectedSize) return;
    addToCart(
      {
        productId: product.id,
        variantId: selectedSize.id,
        name: product.name,
        category: product.category,
        color: selectedSize.color,
        colorHex: selectedColor?.colorHex ?? "#23101B",
        size: selectedSize.size,
        unitPrice: product.price,
        imageUrl,
        imageAlt,
      },
      qty
    );
    showToast({
      variant: "success",
      title: "Adicionado à sacola",
      description: `${qty}x ${product.name} • ${selectedSize.color} • ${selectedSize.size}`,
      action: { label: "Ver sacola", onClick: () => navigate(ROUTES.store.bag) },
    });
    onClose();
  };

  const openProductPage = () => {
    onClose();
    navigate(`/produto/${product.id}`);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      subtitle="ADICIONAR À SACOLA"
      title={product.name}
      footer={
        <>
          <Button variant="secondary" onClick={openProductPage}>
            Ver detalhes
          </Button>
          <Button
            variant={selectedSize ? "primary" : "secondary"}
            disabled={!selectedSize}
            leftIcon={
              hasAnyStock ? <ShoppingBag className="w-4 h-4" /> : <Ban className="w-4 h-4" />
            }
            onClick={handleAdd}
          >
            {hasAnyStock ? "Adicionar à sacola" : "Indisponível"}
          </Button>
        </>
      }
    >
      <div
        data-testid="quick-add-modal"
        className="space-y-4 max-h-[60vh] overflow-y-auto -mx-1 px-1"
      >
        <div className="flex items-center gap-3">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={imageAlt}
              className="w-16 h-20 object-cover rounded-xl bg-brand-soft border border-brand-border shrink-0"
            />
          ) : (
            <div className="w-16 h-20 rounded-xl bg-brand-soft border border-brand-border flex items-center justify-center font-editorial font-bold text-brand-plum shrink-0">
              MM
            </div>
          )}
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-brand-muted">
              {product.category}
            </p>
            <p className="font-editorial text-xl font-bold text-brand-plum">
              {formatBRL(product.price)}
            </p>
          </div>
        </div>

        {/* Cor: miniatura quando a cor tem foto, swatch quando não tem */}
        <div className="space-y-2">
          <p className="text-sm text-brand-muted">
            Cor: <strong className="font-semibold text-text-primary">{color || "—"}</strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {colorOptions.map((c) => {
              const isOut = !c.availability.available;
              const isSelected = c.color === color && !isOut;
              const image = colorImageOf(c.color);
              return (
                <button
                  key={c.color}
                  type="button"
                  disabled={isOut}
                  aria-pressed={isSelected}
                  aria-label={`Cor ${c.color} - ${c.availability.label}`}
                  onClick={() => handleSelectColor(c.color)}
                  className={`min-h-11 rounded-xl border inline-flex items-center gap-2 transition-colors ${
                    image ? "p-1 pr-2.5" : "px-3 py-1.5"
                  } ${
                    isOut
                      ? "bg-brand-soft border-dashed border-brand-border text-brand-muted opacity-55 cursor-not-allowed line-through"
                      : isSelected
                        ? "bg-brand-surface border-2 border-brand-primary text-brand-plum cursor-pointer"
                        : "bg-brand-surface border-brand-border text-text-primary hover:border-brand-primary/60 cursor-pointer"
                  }`}
                >
                  {image ? (
                    <img
                      src={image.url}
                      alt=""
                      className="w-9 h-9 rounded-lg object-cover bg-brand-soft"
                    />
                  ) : (
                    <ColorSwatch colorName={c.color} colorHex={c.colorHex} size="sm" />
                  )}
                  <span className="text-xs font-semibold">{c.color}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tamanho */}
        <div className="space-y-2">
          <p className="text-sm text-brand-muted">
            Tamanho:{" "}
            <strong className="font-semibold text-text-primary">
              {selectedSize ? selectedSize.size : "escolha um tamanho"}
            </strong>
          </p>
          <div className="flex flex-wrap gap-2">
            {sizeOptions.map((s) => {
              const isOut = !s.availability.available;
              const isSelected = s.id === sizeId && !isOut;
              return (
                <button
                  key={s.id}
                  type="button"
                  data-testid={`quick-size-option-${s.size}`}
                  disabled={isOut}
                  aria-pressed={isSelected}
                  aria-label={`Tamanho ${s.size} - ${s.availability.label}${
                    s.availability.available ? ` (${s.stock} un.)` : ""
                  }`}
                  onClick={() => handleSelectSize(s.id, s.stock)}
                  className={`min-w-12 min-h-11 px-4 rounded-xl border inline-flex items-center justify-center text-sm font-semibold transition-colors ${
                    isOut
                      ? "bg-transparent border-dashed border-brand-border text-brand-muted opacity-45 line-through cursor-not-allowed"
                      : isSelected
                        ? "bg-brand-plum text-white border-brand-plum cursor-pointer"
                        : "bg-brand-surface text-text-primary border-brand-border hover:border-brand-plum/60 cursor-pointer"
                  }`}
                >
                  {s.size}
                </button>
              );
            })}
          </div>
          {selectedSize && (
            <p data-testid="quick-add-stock" className="text-xs text-brand-muted">
              {selectedSize.stock}{" "}
              {selectedSize.stock === 1 ? "unidade disponível" : "unidades disponíveis"}
            </p>
          )}
        </div>

        {/* Quantidade */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-brand-muted">Quantidade</span>
          <QuantityStepper
            value={qty}
            min={1}
            max={selectedSize?.stock}
            disabled={!selectedSize}
            itemLabel={product.name}
            onChange={setQty}
          />
        </div>

        {hasAnyStock && !selectedSize && (
          <p data-testid="quick-add-hint" className="text-xs text-status-warning">
            Escolha um tamanho para adicionar à sacola.
          </p>
        )}
        {!hasAnyStock && (
          <p className="text-xs text-status-danger">Esta peça está esgotada no momento.</p>
        )}
      </div>
    </Modal>
  );
}
