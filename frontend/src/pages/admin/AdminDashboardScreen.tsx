import type { RouteDescriptor } from "../../routes/routes.config";

/**
 * Tela inicial do Painel Administrativo (/painel — PBI #290).
 * Casca inicial criada na Task #293; KPIs e listas detalhadas serão implementados na Task #294.
 */
export function AdminDashboardScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  return (
    <section className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-6 space-y-6">
      <header className="space-y-1">
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-brand-plum">
          {descriptor.title}
        </h1>
        {descriptor.subtitle && <p className="text-sm text-brand-muted">{descriptor.subtitle}</p>}
      </header>
    </section>
  );
}
