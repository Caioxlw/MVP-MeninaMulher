import { Ban, ShoppingBag } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Button, ColorSwatch, Modal, QuantityStepper } from "../ui";
import {
  getProductColorsAvailability,
  getSizesAvailabilityForColor,
} from "../../services/availability";
import type { CatalogProductItem } from "../../services/catalogApi";

export interface VariantPickerSelection {
  variantId: string;
  color: string;
  colorHex: string;
  size: string;
  /** Estoque da variação escolhida. */
  stock: number;
  quantity: number;
  imageUrl?: string;
  imageAlt: string;
}

export interface VariantPickerModalProps {
  product: CatalogProductItem;
  onClose: () => void;
  /** Texto pequeno acima do nome da peça (ex.: "ADICIONAR À SACOLA"). */
  subtitle: string;
  confirmLabel: string;
  confirmIcon?: ReactNode;
  onConfirm: (selection: VariantPickerSelection) => void;
  /** Botão secundário do rodapé (ex.: "Ver detalhes" ou "Cancelar"). */
  secondaryAction: { label: string; onClick: () => void };
  /** Falso durante a saída animada (o componente pai mantém a janela montada). */
  isOpen?: boolean;
  /** Valores iniciais (ex.: a peça que já está na sacola). */
  initialColor?: string;
  initialVariantId?: string;
  initialQuantity?: number;
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const sameText = (a?: string | null, b?: string | null) =>
  (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/**
 * Janela de escolha de cor, tamanho e quantidade de uma peça (Task #321 / PBI #318).
 * Usada pelo seletor rápido dos cards e pela troca de variação na sacola.
 * Para recomeçar do zero ao trocar de peça, use `key={product.id}` no componente.
 */
export function VariantPickerModal({
  product,
  onClose,
  subtitle,
  confirmLabel,
  confirmIcon,
  onConfirm,
  secondaryAction,
  isOpen = true,
  initialColor,
  initialVariantId,
  initialQuantity,
}: VariantPickerModalProps) {
  const colorOptions = useMemo(
    () => getProductColorsAvailability(product.variants),
    [product.variants]
  );

  const availableSizesOf = (colorName: string) =>
    getSizesAvailabilityForColor(product.variants, colorName).filter(
      (s) => s.availability.available
    );

  // Com um único tamanho disponível na cor, ele já vem escolhido (menos toques)
  const autoSizeFor = (colorName: string): string | null => {
    const available = availableSizesOf(colorName);
    return available.length === 1 ? available[0].id : null;
  };

  const [color, setColor] = useState(() => {
    const preferred = colorOptions.find(
      (c) => c.availability.available && sameText(c.color, initialColor)
    );
    return (
      preferred?.color ??
      colorOptions.find((c) => c.availability.available)?.color ??
      colorOptions[0]?.color ??
      ""
    );
  });
  const [sizeId, setSizeId] = useState<string | null>(() => {
    const initialSize = availableSizesOf(color).find((s) => s.id === initialVariantId);
    return initialSize ? initialSize.id : autoSizeFor(color);
  });
  const [qty, setQty] = useState(() => {
    const stock = availableSizesOf(color).find((s) => s.id === sizeId)?.stock;
    const wanted = Math.max(1, Math.floor(initialQuantity ?? 1));
    return typeof stock === "number" ? Math.max(1, Math.min(wanted, stock)) : wanted;
  });

  const sizeOptions = useMemo(
    () => getSizesAvailabilityForColor(product.variants, color),
    [product.variants, color]
  );
  const selectedSize = sizeOptions.find((s) => s.id === sizeId && s.availability.available) ?? null;
  const selectedColor = colorOptions.find((c) => c.color === color);
  const hasAnyStock = colorOptions.some((c) => c.availability.available);

  const colorImageOf = (colorName: string) =>
    product.images.find((img) => sameText(img.color, colorName));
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

  const handleConfirm = () => {
    if (!selectedSize) return;
    onConfirm({
      variantId: selectedSize.id,
      color: selectedSize.color,
      colorHex: selectedColor?.colorHex ?? "#23101B",
      size: selectedSize.size,
      stock: selectedSize.stock,
      quantity: qty,
      imageUrl,
      imageAlt,
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      subtitle={subtitle}
      title={product.name}
      footer={
        <>
          <Button variant="secondary" onClick={secondaryAction.onClick}>
            {secondaryAction.label}
          </Button>
          <Button
            variant={selectedSize ? "primary" : "secondary"}
            disabled={!selectedSize}
            leftIcon={
              hasAnyStock ? (
                (confirmIcon ?? <ShoppingBag className="w-4 h-4" />)
              ) : (
                <Ban className="w-4 h-4" />
              )
            }
            onClick={handleConfirm}
          >
            {hasAnyStock ? confirmLabel : "Indisponível"}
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
                  className={`m-press min-h-11 rounded-xl border inline-flex items-center gap-2 ${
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
                  className={`m-press min-w-12 min-h-11 px-4 rounded-xl border inline-flex items-center justify-center text-sm font-semibold ${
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
            Escolha um tamanho para continuar.
          </p>
        )}
        {!hasAnyStock && (
          <p className="text-xs text-status-danger">Esta peça está esgotada no momento.</p>
        )}
      </div>
    </Modal>
  );
}
