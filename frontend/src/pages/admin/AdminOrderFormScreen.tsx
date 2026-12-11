import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { type FormEvent, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Alert, Badge, Button, Input, QuantityStepper } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import {
  type AdminOrder,
  type DiscountType,
  type OrderOrigin,
  OrdersApiError,
  createAdminOrder,
  formatOrderNumber,
  getAdminOrderById,
  updateAdminOrder,
} from "../../services/ordersApi";
import {
  type Product,
  ProductsApiError,
  formatPriceBRL,
  getAdminProducts,
  parsePriceInput,
} from "../../services/productsApi";
import type { AdminOrdersLocationState } from "./AdminOrdersScreen";

interface OrderLine {
  key: string;
  productId: string;
  variantId: string;
  quantity: number;
}

const MAX_NOTES_LENGTH = 280;
const SELECT_CLASS =
  "w-full min-h-11 px-3.5 py-2.5 rounded-xl border border-brand-border bg-brand-surface text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary disabled:opacity-60";

let lineSeq = 0;
function newLine(productId = "", variantId = "", quantity = 1): OrderLine {
  lineSeq += 1;
  return { key: `linha-${lineSeq}`, productId, variantId, quantity };
}

function toCents(value: number): number {
  return Math.round(value * 100);
}

function ChoiceGroup<T extends string>({
  legend,
  name,
  value,
  options,
  onChange,
  helperText,
}: {
  legend: string;
  name: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (next: T) => void;
  helperText?: string;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-xs sm:text-sm font-semibold text-text-primary">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className={`min-h-11 flex items-center justify-center rounded-xl border px-3 text-sm font-semibold cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-brand-primary ${
              value === option.value
                ? "bg-brand-primary text-white border-brand-primary"
                : "bg-brand-surface text-brand-plum border-brand-border hover:bg-brand-soft"
            }`}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
      {helperText && <p className="text-xs text-brand-muted">{helperText}</p>}
    </fieldset>
  );
}

/**
 * Tela de criação e edição de pedidos pelo painel (PBI #362 / Task #366): venda da loja física ou
 * negociação pelo WhatsApp, com peças linha a linha, desconto e observação.
 */
export function AdminOrderFormScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const { id } = useParams<{ id?: string }>();
  const isEditMode = Boolean(id);
  const navigate = useNavigate();
  const location = useLocation();

  const [products, setProducts] = useState<Product[]>([]);
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [lines, setLines] = useState<OrderLine[]>(() => [newLine()]);
  const [origin, setOrigin] = useState<OrderOrigin>("IN_STORE");
  const [status, setStatus] = useState<"CONFIRMED" | "PENDING">("CONFIRMED");
  const [customerName, setCustomerName] = useState("");
  const [notes, setNotes] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType | "">("");
  const [discountInput, setDiscountInput] = useState("");

  const goToLogin = () =>
    navigate(ROUTES.admin.login, { replace: true, state: { from: location.pathname } });

  useEffect(() => {
    let active = true;
    Promise.all([getAdminProducts(), id ? getAdminOrderById(id) : Promise.resolve(null)])
      .then(([productsResult, loadedOrder]) => {
        if (!active) return;
        if (productsResult.demo) {
          setLoadError("Não foi possível carregar as peças do estoque. Tente de novo.");
          return;
        }
        const sorted = productsResult.data
          .filter((product) => product.variants.length > 0)
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
        setProducts(sorted);

        if (loadedOrder) {
          const productByVariant = new Map(
            sorted.flatMap((product) => product.variants.map((v) => [v.id, product.id] as const))
          );
          setOrder(loadedOrder);
          setLines(
            loadedOrder.items.map((item) =>
              newLine(productByVariant.get(item.variantId) ?? "", item.variantId, item.quantity)
            )
          );
          setOrigin(loadedOrder.origin);
          setCustomerName(loadedOrder.customerName ?? "");
          setNotes(loadedOrder.notes ?? "");
          setDiscountType(loadedOrder.discountType ?? "");
          setDiscountInput(
            loadedOrder.discountValue == null
              ? ""
              : String(loadedOrder.discountValue).replace(".", ",")
          );
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (
          (err instanceof OrdersApiError || err instanceof ProductsApiError) &&
          err.code === "UNAUTHORIZED"
        ) {
          navigate(ROUTES.admin.login, { replace: true, state: { from: location.pathname } });
          return;
        }
        setLoadError(err instanceof Error ? err.message : "Não foi possível carregar o pedido.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, navigate, location.pathname]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // Num pedido confirmado, as peças dele já saíram do estoque e podem ser reaproveitadas
  const reserved = useMemo(() => {
    const map = new Map<string, number>();
    if (order?.status === "CONFIRMED") {
      for (const item of order.items) {
        map.set(item.variantId, (map.get(item.variantId) ?? 0) + item.quantity);
      }
    }
    return map;
  }, [order]);

  // Peças que já estavam no pedido mantêm o preço da venda (a API faz o mesmo)
  const originalPrice = useMemo(
    () => new Map((order?.items ?? []).map((item) => [item.variantId, item.unitPrice])),
    [order]
  );

  const availableFor = (variantId: string, stock: number) => stock + (reserved.get(variantId) ?? 0);

  const unitPriceFor = (line: OrderLine): number | null => {
    if (!line.variantId) return null;
    return originalPrice.get(line.variantId) ?? productById.get(line.productId)?.price ?? null;
  };

  const subtotalCents = lines.reduce((sum, line) => {
    const price = unitPriceFor(line);
    return price === null ? sum : sum + toCents(price) * line.quantity;
  }, 0);
  const discountNumber = discountType ? parsePriceInput(discountInput) : 0;
  const discountCents = !discountType
    ? 0
    : Number.isNaN(discountNumber)
      ? 0
      : discountType === "FIXED"
        ? Math.min(toCents(discountNumber), subtotalCents)
        : Math.round((subtotalCents * Math.min(discountNumber, 100)) / 100);
  const totalCents = subtotalCents - discountCents;

  const updateLine = (key: string, patch: Partial<OrderLine>) =>
    setLines((prev) => prev.map((line) => (line.key === key ? { ...line, ...patch } : line)));

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const filled = lines.filter((line) => line.variantId);
    if (filled.length === 0) {
      setFormError("Escolha ao menos uma peça com tamanho e cor.");
      return;
    }
    if (filled.length < lines.length) {
      setFormError("Complete ou remova as linhas sem tamanho e cor escolhidos.");
      return;
    }

    let discountValue: number | null = null;
    if (discountType) {
      if (Number.isNaN(discountNumber) || toCents(discountNumber) / 100 !== discountNumber) {
        setFormError("Informe o desconto em número, com até 2 casas decimais (ex.: 10 ou 15,50).");
        return;
      }
      if (discountType === "PERCENT" && discountNumber > 100) {
        setFormError("O desconto em % vai de 0 a 100.");
        return;
      }
      if (discountType === "FIXED" && toCents(discountNumber) > subtotalCents) {
        setFormError("O desconto em R$ não pode passar do subtotal.");
        return;
      }
      discountValue = discountNumber;
    }

    const payload = {
      items: filled.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
      customerName: customerName.trim() || null,
      notes: notes.trim() || null,
      origin,
      discountType: discountType || null,
      discountValue,
    };

    setIsSubmitting(true);
    try {
      const saved =
        isEditMode && id
          ? await updateAdminOrder(id, payload)
          : await createAdminOrder({ ...payload, status });
      const number = formatOrderNumber(saved.orderNumber);
      const flashMessage = isEditMode
        ? `Pedido ${number} atualizado.`
        : saved.status === "CONFIRMED"
          ? `Pedido ${number} registrado e estoque atualizado.`
          : `Pedido ${number} salvo como pendente.`;
      navigate(ROUTES.admin.orders, {
        state: {
          flashMessage,
          status: saved.status,
        } satisfies AdminOrdersLocationState,
      });
    } catch (err: unknown) {
      if (err instanceof OrdersApiError && err.code === "UNAUTHORIZED") {
        goToLogin();
        return;
      }
      setFormError(err instanceof Error ? err.message : "Não foi possível salvar o pedido.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const backButton = (
    <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.admin.orders)}>
      <ArrowLeft className="w-4 h-4" />
      Voltar aos Pedidos
    </Button>
  );

  const isReadOnly = order?.status === "CANCELLED";

  return (
    <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <section className="bg-white border border-brand-border rounded-2xl p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="blush">
            {isEditMode
              ? `PEDIDO ${order ? formatOrderNumber(order.orderNumber) : ""}`.trim()
              : "NOVA VENDA"}
          </Badge>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#520139]">
            {descriptor.title}
          </h1>
          <p className="text-sm text-text-secondary">{descriptor.subtitle}</p>
        </div>
        {backButton}
      </section>

      {isLoading && <p className="text-sm text-brand-muted">Carregando peças e pedido...</p>}

      {loadError && (
        <Alert variant="error" title="Não foi possível abrir o formulário">
          {loadError}
        </Alert>
      )}

      {isReadOnly && (
        <Alert variant="warning" title="Pedido cancelado">
          Pedidos cancelados ficam só para consulta e não podem ser editados.
        </Alert>
      )}

      {!isLoading && !loadError && !isReadOnly && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          aria-label={isEditMode ? "Editar pedido" : "Novo pedido"}
          className="bg-brand-surface border border-brand-border rounded-2xl p-5 sm:p-6 shadow-xs space-y-6"
        >
          {formError && (
            <Alert
              variant="error"
              title="Não foi possível salvar"
              onClose={() => setFormError(null)}
            >
              {formError}
            </Alert>
          )}

          {order?.status === "CONFIRMED" && (
            <Alert variant="info" title="Pedido confirmado">
              Ao salvar, o estoque é ajustado pela diferença: peças retiradas voltam e peças novas
              saem do saldo.
            </Alert>
          )}

          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-brand-plum">Peças</legend>
            {lines.map((line, index) => {
              const product = productById.get(line.productId);
              const unitPrice = unitPriceFor(line);
              const variant = product?.variants.find((v) => v.id === line.variantId);
              const lineNumber = index + 1;
              return (
                <div
                  key={line.key}
                  data-testid={`order-line-${lineNumber}`}
                  className="rounded-xl border border-brand-border p-3 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      aria-label={`Peça da linha ${lineNumber}`}
                      value={line.productId}
                      onChange={(e) =>
                        updateLine(line.key, { productId: e.target.value, variantId: "" })
                      }
                      className={SELECT_CLASS}
                    >
                      <option value="">Escolha a peça</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.active ? "" : " (Oculto)"}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={`Tamanho e cor da linha ${lineNumber}`}
                      value={line.variantId}
                      disabled={!product}
                      onChange={(e) => updateLine(line.key, { variantId: e.target.value })}
                      className={SELECT_CLASS}
                    >
                      <option value="">Tamanho e cor</option>
                      {product?.variants.map((v) => {
                        const available = availableFor(v.id, v.stock);
                        return (
                          <option
                            key={v.id}
                            value={v.id}
                            disabled={available === 0 && v.id !== line.variantId}
                          >
                            {v.size} · {v.color} — {available} em estoque
                          </option>
                        );
                      })}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <QuantityStepper
                      value={line.quantity}
                      min={1}
                      max={
                        variant ? Math.max(1, availableFor(variant.id, variant.stock)) : undefined
                      }
                      onChange={(next) => updateLine(line.key, { quantity: Math.max(1, next) })}
                      itemLabel={`da linha ${lineNumber}`}
                      disabled={!variant}
                    />
                    <span className="text-sm text-text-secondary">
                      {unitPrice === null
                        ? "—"
                        : `${line.quantity} × ${formatPriceBRL(unitPrice)} = ${formatPriceBRL(
                            (toCents(unitPrice) * line.quantity) / 100
                          )}`}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remover linha ${lineNumber}`}
                      disabled={lines.length === 1}
                      onClick={() => setLines((prev) => prev.filter((l) => l.key !== line.key))}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLines((prev) => [...prev, newLine()])}
            >
              <Plus className="w-4 h-4" />
              Adicionar peça
            </Button>
          </fieldset>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <ChoiceGroup
              legend="Origem"
              name="order-origin"
              value={origin}
              onChange={setOrigin}
              options={[
                { value: "IN_STORE", label: "Loja Física" },
                { value: "WHATSAPP", label: "WhatsApp" },
              ]}
            />
            {!isEditMode && (
              <ChoiceGroup
                legend="Status"
                name="order-status"
                value={status}
                onChange={setStatus}
                options={[
                  { value: "CONFIRMED", label: "Confirmado" },
                  { value: "PENDING", label: "Pendente" },
                ]}
                helperText={
                  status === "CONFIRMED"
                    ? "Confirmado já dá baixa no estoque."
                    : "Pendente só baixa o estoque quando for confirmado."
                }
              />
            )}
          </div>

          <Input
            label="Nome da cliente"
            rightLabel="Opcional"
            placeholder="Ex.: Ana Paula"
            maxLength={120}
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
          />

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="order-notes"
                className="text-xs sm:text-sm font-semibold text-text-primary"
              >
                Observação
              </label>
              <span className="text-xs font-semibold text-brand-primary">Opcional</span>
            </div>
            <textarea
              id="order-notes"
              rows={2}
              maxLength={MAX_NOTES_LENGTH}
              placeholder="Ex.: pagou no Pix, retirar amanhã"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-brand-border bg-brand-soft text-sm text-text-primary placeholder:text-brand-muted focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            <p className="text-xs text-brand-muted">
              {notes.length}/{MAX_NOTES_LENGTH}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <div className="space-y-1.5">
              <label
                htmlFor="order-discount-type"
                className="text-xs sm:text-sm font-semibold text-text-primary"
              >
                Desconto
              </label>
              <select
                id="order-discount-type"
                value={discountType}
                onChange={(e) => setDiscountType(e.target.value as DiscountType | "")}
                className={SELECT_CLASS}
              >
                <option value="">Sem desconto</option>
                <option value="FIXED">Valor em R$</option>
                <option value="PERCENT">Porcentagem (%)</option>
              </select>
            </div>
            {discountType && (
              <Input
                label={discountType === "FIXED" ? "Valor do desconto (R$)" : "Desconto (%)"}
                inputMode="decimal"
                placeholder={discountType === "FIXED" ? "Ex.: 10,00" : "Ex.: 10"}
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
              />
            )}
          </div>

          <dl
            aria-label="Resumo do pedido"
            className="rounded-xl bg-brand-soft border border-brand-border p-4 space-y-1.5 text-sm"
          >
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatPriceBRL(subtotalCents / 100)}</dd>
            </div>
            {discountCents > 0 && (
              <div className="flex justify-between text-status-success">
                <dt>Desconto</dt>
                <dd>− {formatPriceBRL(discountCents / 100)}</dd>
              </div>
            )}
            <div className="flex justify-between text-base font-bold text-brand-plum">
              <dt>Total</dt>
              <dd>{formatPriceBRL(totalCents / 100)}</dd>
            </div>
          </dl>

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <Button variant="secondary" onClick={() => navigate(ROUTES.admin.orders)}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {isEditMode ? "Salvar alterações" : "Registrar pedido"}
            </Button>
          </div>
        </form>
      )}

      {(loadError || isReadOnly) && <div>{backButton}</div>}
    </div>
  );
}
