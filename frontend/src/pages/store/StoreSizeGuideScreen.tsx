import { MessageCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Badge, Button } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";

export function StoreSizeGuideScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();

  const sizeRows = [
    {
      size: "P",
      num: "38 / 40",
      bust: "82 – 87 cm",
      underbust: "68 – 72 cm",
      waist: "64 – 70 cm",
      hip: "88 – 94 cm",
    },
    {
      size: "M",
      num: "42",
      bust: "88 – 93 cm",
      underbust: "73 – 77 cm",
      waist: "71 – 77 cm",
      hip: "95 – 101 cm",
    },
    {
      size: "G",
      num: "44",
      bust: "94 – 99 cm",
      underbust: "78 – 82 cm",
      waist: "78 – 85 cm",
      hip: "102 – 108 cm",
    },
    {
      size: "GG",
      num: "46 / 48",
      bust: "100 – 106 cm",
      underbust: "83 – 88 cm",
      waist: "86 – 94 cm",
      hip: "109 – 116 cm",
    },
  ];

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 md:py-10 space-y-8">
      <section className="bg-gradient-to-br from-brand-soft/60 via-brand-surface to-brand-blush/25 border border-brand-border rounded-2xl p-6 sm:p-8 shadow-xs space-y-4">
        <Badge variant="blush">Caimento Perfeito</Badge>
        <h1 className="font-editorial text-2xl sm:text-3xl md:text-4xl font-bold text-brand-plum">
          {descriptor.title}
        </h1>
        <p className="text-sm sm:text-base text-text-secondary max-w-2xl">
          {descriptor.subtitle} Compare suas medidas em centímetros para escolher seu sutiã,
          calcinha ou conjunto com total segurança.
        </p>

        {/* Tabela de Medidas Responsiva */}
        <div className="overflow-x-auto pt-2">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-brand-border bg-brand-soft text-xs font-bold uppercase tracking-wider text-brand-plum">
                <th className="py-3 px-4 rounded-tl-xl">Tamanho</th>
                <th className="py-3 px-4">Numeração</th>
                <th className="py-3 px-4">Busto</th>
                <th className="py-3 px-4">Tórax (Sub-busto)</th>
                <th className="py-3 px-4">Cintura</th>
                <th className="py-3 px-4 rounded-tr-xl">Quadril</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-border text-xs sm:text-sm">
              {sizeRows.map((row) => (
                <tr key={row.size} className="hover:bg-brand-soft/50">
                  <td className="py-3.5 px-4 font-bold text-brand-primary">{row.size}</td>
                  <td className="py-3.5 px-4 font-semibold text-text-primary">{row.num}</td>
                  <td className="py-3.5 px-4 text-text-secondary">{row.bust}</td>
                  <td className="py-3.5 px-4 text-text-secondary">{row.underbust}</td>
                  <td className="py-3.5 px-4 text-text-secondary">{row.waist}</td>
                  <td className="py-3.5 px-4 text-text-secondary">{row.hip}</td>
                </tr>
              ))}
            </tbody>
          </table>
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

      <div className="flex flex-wrap items-center justify-between gap-4 bg-brand-soft border border-brand-border rounded-2xl p-5">
        <p className="text-xs sm:text-sm text-brand-plum font-medium">
          Ficou entre dois tamanhos? Nossa renda possui elastano macio que se adapta perfeitamente.
        </p>
        <div className="flex items-center gap-2.5">
          <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.store.catalog)}>
            Voltar ao Catálogo
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => window.open("https://wa.me/5511987654321", "_blank")}
          >
            <MessageCircle className="w-4 h-4" />
            Tirar Dúvida no WhatsApp
          </Button>
        </div>
      </div>
    </div>
  );
}
