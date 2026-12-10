import { Check, Copy, MessageCircle, PackageX } from "lucide-react";
import { useEffect, useState } from "react";
import { Alert, Badge, Button, Modal } from "../ui";
import { fetchPublicProducts, type CatalogProductItem } from "../../services/catalogApi";
import { buildCustomerWhatsAppLink, buildSoldOutMessage } from "../../services/customerContact";
import { formatOrderNumber, type AdminOrder } from "../../services/ordersApi";
import { findSoldOutItems, suggestAlternatives } from "../../services/relatedProducts";

export interface SoldOutNoticeModalProps {
  isOpen: boolean;
  order: AdminOrder;
  onClose: () => void;
}

type CatalogState =
  { status: "loading" } | { status: "ready"; products: CatalogProductItem[] } | { status: "error" };

/**
 * Quando a confirmação falha por falta de estoque, a cliente não fica sabendo sozinha:
 * esta janela monta a mensagem avisando que a peça esgotou, com links para produtos
 * parecidos na loja, e abre o WhatsApp dela (ou deixa copiar, se não houver telefone).
 * Monte com `key` por pedido para recomeçar a cada abertura.
 */
export function SoldOutNoticeModal({ isOpen, order, onClose }: SoldOutNoticeModalProps) {
  const [catalog, setCatalog] = useState<CatalogState>({ status: "loading" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    fetchPublicProducts()
      .then((products) => {
        if (active) setCatalog({ status: "ready", products });
      })
      .catch(() => {
        if (active) setCatalog({ status: "error" });
      });
    return () => {
      active = false;
    };
  }, []);

  const orderTag = formatOrderNumber(order.orderNumber);
  const products = catalog.status === "ready" ? catalog.products : [];
  const soldOut = catalog.status === "ready" ? findSoldOutItems(order.items, products) : [];
  const soldOutPieces = soldOut.map((item) => {
    const orderItem = order.items.find((candidate) => candidate.variantId === item.variantId);
    return orderItem
      ? `${orderItem.productName} (${orderItem.color}, Tam ${orderItem.size})`
      : (item.product?.name ?? "Peça do pedido");
  });
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const suggestions = suggestAlternatives(soldOut, products, 3).map((product) => ({
    name: product.name,
    price: product.price,
    url: `${origin}/produto/${product.id}`,
  }));
  const message =
    soldOut.length > 0
      ? buildSoldOutMessage({
          customerName: order.customerName,
          orderNumber: order.orderNumber,
          soldOutPieces,
          suggestions,
          catalogUrl: `${origin}/catalogo`,
        })
      : "";
  const whatsappUrl =
    message && order.customerPhone ? buildCustomerWhatsAppLink(order.customerPhone, message) : null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
    } catch {
      // Sem permissão de área de transferência: o texto segue visível para copiar à mão
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      subtitle={`ESTOQUE INSUFICIENTE • PEDIDO ${orderTag}`}
      title="Avisar a cliente que a peça esgotou"
      description="A cliente não fica sabendo sozinha. Envie esta mensagem com opções parecidas que ainda estão disponíveis."
      icon={<PackageX className="w-5 h-5" />}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Voltar
          </Button>
          {message && (
            <Button
              variant={whatsappUrl ? "outline" : "primary"}
              leftIcon={copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              onClick={() => void handleCopy()}
            >
              {copied ? "Mensagem copiada!" : "Copiar mensagem"}
            </Button>
          )}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="m-btn touch-target inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl border border-brand-primary bg-brand-primary text-white text-sm font-semibold no-underline hover:opacity-90"
            >
              <MessageCircle className="w-4 h-4" />
              Enviar pelo WhatsApp
            </a>
          )}
        </>
      }
    >
      {catalog.status === "loading" && (
        <p role="status" className="text-sm text-text-secondary">
          Conferindo o estoque e buscando opções parecidas...
        </p>
      )}

      {catalog.status === "error" && (
        <Alert variant="error" title="Não foi possível carregar o catálogo">
          Verifique a conexão e abra esta janela de novo.
        </Alert>
      )}

      {catalog.status === "ready" && soldOut.length === 0 && (
        <Alert variant="info" title="O estoque já cobre este pedido">
          As peças voltaram ao estoque. Tente confirmar o pedido de novo.
        </Alert>
      )}

      {message && (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <p className="text-xs font-bold text-brand-plum">Peças sem estoque</p>
            <ul className="flex flex-wrap gap-1.5">
              {soldOutPieces.map((piece) => (
                <li key={piece}>
                  <Badge variant="outOfStock">{piece}</Badge>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-status-success-bg/50 border border-status-success/25 rounded-xl p-3 space-y-1.5">
            <p className="text-xs font-bold text-status-success">Mensagem para a cliente</p>
            <pre
              data-testid="sold-out-message"
              className="max-h-56 overflow-y-auto text-xs text-text-primary whitespace-pre-wrap font-sans leading-relaxed"
            >
              {message}
            </pre>
          </div>

          {!order.customerPhone && (
            <p className="text-xs text-text-secondary">
              O pedido não tem telefone: copie a mensagem e responda na conversa em que a cliente
              mandou o pedido.
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
