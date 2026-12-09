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

  if (!product) return null;

  const handleAdd = (selection: VariantPickerSelection) => {
    addToCart(
      {
        productId: product.id,
        variantId: selection.variantId,
        name: product.name,
        category: product.category,
        color: selection.color,
        colorHex: selection.colorHex,
        size: selection.size,
        unitPrice: product.price,
        imageUrl: selection.imageUrl,
        imageAlt: selection.imageAlt,
      },
      selection.quantity
    );
    showToast({
      variant: "success",
      title: "Adicionado à sacola",
      description: `${selection.quantity}x ${product.name} • ${selection.color} • ${selection.size}`,
      action: { label: "Ver sacola", onClick: () => navigate(ROUTES.store.bag) },
    });
    onClose();
  };

  return (
    // key garante estado novo (cor, tamanho, quantidade) a cada produto aberto
    <VariantPickerModal
      key={product.id}
      product={product}
      onClose={onClose}
      subtitle="ADICIONAR À SACOLA"
      confirmLabel="Adicionar à sacola"
      onConfirm={handleAdd}
      secondaryAction={{
        label: "Ver detalhes",
        onClick: () => {
          onClose();
          navigate(`/produto/${product.id}`);
        },
      }}
    />
  );
}
