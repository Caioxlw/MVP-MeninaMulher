import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useToast } from "../ui";
import { useCart } from "../../contexts/StoreContext";
import { ROUTES } from "../../routes/routes.config";
import type { CatalogProductItem } from "../../services/catalogApi";
import { VariantPickerModal, type VariantPickerSelection } from "./VariantPickerModal";

export interface QuickAddToBagModalProps {
  /** Produto a adicionar; `null` mantém o modal fechado. */
  product: CatalogProductItem | null;
  onClose: () => void;
}

/**
 * Seletor rápido de variação (cor/tamanho) e quantidade ao adicionar pelos cards
 * da vitrine, catálogo, favoritos e produtos relacionados (Task #321 / PBI #318).
 */
export function QuickAddToBagModal({ product, onClose }: QuickAddToBagModalProps) {
  const navigate = useNavigate();
  const { addToCart } = useCart();
  const { showToast } = useToast();

  // Guarda o último produto aberto para a janela animar a saída (Task #323);
  // cada nova abertura ganha um id novo e recomeça cor, tamanho e quantidade do zero
  const [session, setSession] = useState<{ product: CatalogProductItem; id: number } | null>(null);
  const [prevProduct, setPrevProduct] = useState<CatalogProductItem | null>(null);
  if (product !== prevProduct) {
    setPrevProduct(product);
    if (product) setSession((current) => ({ product, id: (current?.id ?? 0) + 1 }));
  }

  if (!session) return null;
  const shown = session.product;

  const handleAdd = (selection: VariantPickerSelection) => {
    addToCart(
      {
        productId: shown.id,
        variantId: selection.variantId,
        name: shown.name,
        category: shown.category,
        color: selection.color,
        colorHex: selection.colorHex,
        size: selection.size,
        unitPrice: shown.price,
        imageUrl: selection.imageUrl,
        imageAlt: selection.imageAlt,
      },
      selection.quantity
    );
    showToast({
      variant: "success",
      title: "Adicionado à sacola",
      description: `${selection.quantity}x ${shown.name} • ${selection.color} • ${selection.size}`,
      action: { label: "Ver sacola", onClick: () => navigate(ROUTES.store.bag) },
    });
    onClose();
  };

  return (
    <VariantPickerModal
      key={session.id}
      isOpen={Boolean(product)}
      product={shown}
      onClose={onClose}
      subtitle="ADICIONAR À SACOLA"
      confirmLabel="Adicionar à sacola"
      onConfirm={handleAdd}
      secondaryAction={{
        label: "Ver detalhes",
        onClick: () => {
          onClose();
          navigate(`/produto/${shown.id}`);
        },
      }}
    />
  );
}
