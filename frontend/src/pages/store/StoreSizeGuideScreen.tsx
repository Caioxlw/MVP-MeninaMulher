import { MessageCircle, RefreshCw, Ruler } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge, Button } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";

interface MeasurementRow {
  size: string;
  primary: string;
  secondary: string;
}

const BRA_TOP_ROWS: MeasurementRow[] = [
  { size: "P - 40", primary: "82 a 86 cm", secondary: "69 a 72 cm" },
  { size: "M - 42", primary: "87 a 91 cm", secondary: "73 a 77 cm" },
  { size: "G - 44", primary: "92 a 96 cm", secondary: "78 a 82 cm" },
  { size: "GG - 46", primary: "97 a 101 cm", secondary: "83 a 87 cm" },
  { size: "XG - 48", primary: "102 a 105 cm", secondary: "88 a 91 cm" },
];

const PANTY_ROWS: MeasurementRow[] = [
  { size: "P - 40", primary: "62 a 69 cm", secondary: "83 a 92 cm" },
  { size: "M - 42", primary: "70 a 77 cm", secondary: "93 a 100 cm" },
  { size: "G - 44", primary: "78 a 85 cm", secondary: "101 a 108 cm" },
  { size: "GG - 46", primary: "86 a 93 cm", secondary: "109 a 116 cm" },
  { size: "XG - 48", primary: "94 a 101 cm", secondary: "117 a 124 cm" },
];

const STORE_SIZE_GRID = [
  { label: "P 38", plusSize: false },
  { label: "M 42", plusSize: false },
  { label: "G 44", plusSize: false },
  { label: "GG 46", plusSize: false },
  { label: "G1 48", plusSize: true },
  { label: "G2 50", plusSize: true },
  { label: "G3 52", plusSize: true },
];

interface MeasurementTableProps {
  title: string;
  ariaLabel: string;
  primaryHeader: string;
  secondaryHeader: string;
  rows: MeasurementRow[];
}

function MeasurementTable({
  title,
  ariaLabel,
  primaryHeader,
  secondaryHeader,
  rows,
}: MeasurementTableProps) {
  return (
    <div className="bg-brand-surface border border-brand-border rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-editorial text-lg sm:text-xl font-bold text-brand-plum">{title}</h2>
        <Badge variant="neutral">cm</Badge>
      </div>
      <div className="overflow-x-auto">
        <table aria-label={ariaLabel} className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-brand-border bg-brand-soft text-xs font-bold uppercase tracking-wider text-brand-plum">
              <th className="py-3 px-3 sm:px-4 rounded-tl-xl">Tamanho</th>
              <th className="py-3 px-3 sm:px-4">{primaryHeader}</th>
              <th className="py-3 px-3 sm:px-4 rounded-tr-xl">{secondaryHeader}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-border text-xs sm:text-sm">
            {rows.map((row) => (
              <tr key={row.size} className="hover:bg-brand-soft/50">
                <td className="py-3 px-3 sm:px-4 font-bold text-brand-primary whitespace-nowrap">
                  {row.size}
                </td>
                <td className="py-3 px-3 sm:px-4 text-text-secondary whitespace-nowrap">
                  {row.primary}
                </td>
                <td className="py-3 px-3 sm:px-4 text-text-secondary whitespace-nowrap">
                  {row.secondary}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Guia oficial de medidas, grade da loja e política de troca da Menina Mulher (PBI #28).
 */
export function StoreSizeGuideScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-8">
      <section className="bg-gradient-to-br from-brand-soft/60 via-brand-surface to-brand-blush/25 border border-brand-border rounded-2xl p-5 sm:p-8 shadow-xs space-y-6">
        <div className="space-y-3">
          <Badge variant="blush" icon={<Ruler className="w-3.5 h-3.5" />}>
            Caimento Perfeito
          </Badge>
          <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum">
            {descriptor.title}
          </h1>
          <p className="text-sm sm:text-base text-text-secondary max-w-2xl">
            {descriptor.subtitle} Compare suas medidas em centímetros para escolher seu sutiã, top,
            calcinha ou conjunto com total segurança.
          </p>
        </div>

        {/* Tabelas Oficiais de Medidas (Sutiã/Top e Calcinha) */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <MeasurementTable
            title="Sutiã / Top"
            ariaLabel="Tabela de medidas Sutiã/Top"
            primaryHeader="Busto"
            secondaryHeader="Tórax"
            rows={BRA_TOP_ROWS}
          />
          <MeasurementTable
            title="Calcinha"
            ariaLabel="Tabela de medidas Calcinha"
            primaryHeader="Cintura"
            secondaryHeader="Quadril"
            rows={PANTY_ROWS}
          />
        </div>

        {/* Grade trabalhada na loja + nota Plus Size */}
        <div className="bg-brand-surface/90 border border-brand-border rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-editorial text-base sm:text-lg font-bold text-brand-plum">
              Grade Trabalhada na Loja
            </h2>
            <Badge variant="brand">Plus Size: G1 a G3</Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            {STORE_SIZE_GRID.map((item) => (
              <span
                key={item.label}
                className={`inline-flex items-center px-3 py-1.5 rounded-xl text-xs sm:text-sm font-semibold border ${
                  item.plusSize
                    ? "bg-brand-blush/45 text-brand-plum border-brand-primary/30"
                    : "bg-brand-soft text-brand-plum border-brand-border"
                }`}
              >
                {item.label}
              </span>
            ))}
          </div>
          <p className="text-xs text-text-secondary leading-relaxed">
            Trabalhamos com grade do P ao GG e linha <strong>Plus Size (G1 a G3)</strong>, sujeita à
            disponibilidade de cada modelo no catálogo.
          </p>
        </div>
      </section>

      {/* Como tirar suas medidas (3 cards) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-brand-surface border border-brand-border rounded-2xl p-5 space-y-2 shadow-xs">
          <Badge variant="brand">Passo 1</Badge>
          <h2 className="font-editorial text-lg font-bold text-brand-plum">Busto & Tórax</h2>
          <p className="text-xs text-text-secondary leading-relaxed">
            Passe a fita métrica na parte mais saliente dos seios sem apertar. Em seguida, meça logo
            abaixo do busto (contorno do tórax).
          </p>
        </div>
        <div className="bg-brand-surface border border-brand-border rounded-2xl p-5 space-y-2 shadow-xs">
          <Badge variant="brand">Passo 2</Badge>
          <h2 className="font-editorial text-lg font-bold text-brand-plum">Cintura Natural</h2>
          <p className="text-xs text-text-secondary leading-relaxed">
            Meça a circunferência na parte mais fina do abdômen, aproximadamente dois dedos acima do
            umbigo.
          </p>
        </div>
        <div className="bg-brand-surface border border-brand-border rounded-2xl p-5 space-y-2 shadow-xs">
          <Badge variant="brand">Passo 3</Badge>
          <h2 className="font-editorial text-lg font-bold text-brand-plum">Quadril</h2>
          <p className="text-xs text-text-secondary leading-relaxed">
            Contorne a fita na região mais larga dos glúteos para garantir que a renda da calcinha
            abrace sem marcar.
          </p>
        </div>
      </section>

      {/* Política de troca e atendimento via WhatsApp */}
      <section className="flex flex-wrap items-center justify-between gap-4 bg-brand-soft border border-brand-border rounded-2xl p-5">
        <div className="space-y-1 max-w-xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-brand-primary">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Política de Troca</span>
          </div>
          <p className="text-sm sm:text-base text-brand-plum font-semibold">
            Trocamos com a etiqueta em até 7 dias.
          </p>
          <p className="text-xs text-text-secondary">
            Ficou entre dois tamanhos? Fale com a nossa equipe pelo WhatsApp para receber ajuda na
            escolha ideal.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.store.catalog)}>
            Voltar ao Catálogo
          </Button>
          <a
            href="https://wa.me/5581993720496"
            target="_blank"
            rel="noopener noreferrer"
            className="touch-target inline-flex items-center justify-center gap-2 font-semibold border transition-all duration-200 active:scale-[0.99] bg-brand-primary text-white border-transparent hover:bg-brand-primary-hover shadow-xs min-h-[44px] px-3.5 py-2 text-xs rounded-xl"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Tirar Dúvida no WhatsApp</span>
          </a>
        </div>
      </section>
    </div>
  );
}
