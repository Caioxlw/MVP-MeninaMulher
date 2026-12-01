import { Eye, EyeOff, Lock, Mail } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { AdminLayout } from "../../components/layout/AdminLayout";
import { Alert, Button, Input } from "../../components/ui";
import { ROUTES, type RouteDescriptor } from "../../routes/routes.config";
import { isAdminAuthenticated, loginAdmin } from "../../services/authApi";

interface LocationRedirectState {
  from?: string;
}

/**
 * Guardião de rotas privadas do painel administrativo (/painel/* — RF11, RNF05, PBI #99).
 * Bloqueia o acesso às telas internas quando a empresária não está autenticada.
 */
export function ProtectedAdminRoute() {
  const location = useLocation();

  if (!isAdminAuthenticated()) {
    return (
      <Navigate
        to={ROUTES.admin.login}
        state={{ from: location.pathname } satisfies LocationRedirectState}
        replace
      />
    );
  }

  return <AdminLayout />;
}

/**
 * Tela de Login da Empresária (/painel/login — RF11, RNF01, RNF04, RNF05, RNF07, PBI #99).
 */
export function AdminLoginScreen({ descriptor }: { descriptor: RouteDescriptor }) {
  const navigate = useNavigate();
  const location = useLocation();
  const redirectState = (location.state as LocationRedirectState | null) ?? null;
  const destination =
    redirectState?.from && redirectState.from !== ROUTES.admin.login
      ? redirectState.from
      : ROUTES.admin.orders;

  const [email, setEmail] = useState("proprietaria@meninamulher.com.br");
  const [password, setPassword] = useState("MeninaMulher@2026");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);

    try {
      await loginAdmin({ email, password });
      navigate(destination, { replace: true });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Não foi possível autenticar. Verifique suas credenciais."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FCF8F9] text-text-primary flex flex-col justify-center px-4 sm:px-6 lg:px-8 py-10">
      <main className="max-w-md w-full mx-auto">
        <div className="bg-white border border-brand-border rounded-2xl overflow-hidden shadow-xs">
          {/* Detalhe superior em rosa blush */}
          <div className="h-2 bg-[#F5CCD0]" aria-hidden="true" />

          {/* Cabeçalho Editorial da Marca */}
          <div className="px-6 sm:px-8 pt-7 pb-5 border-b border-brand-border/70 text-center space-y-1.5">
            <p className="font-editorial text-2xl font-bold text-[#520139] tracking-tight">
              Menina Mulher
            </p>
            <p className="text-xs text-brand-muted">
              Menina Mulher • Painel de Gestão Exclusiva
            </p>
            <h1 className="font-editorial text-lg font-semibold text-brand-plum pt-1">
              {descriptor.title}
            </h1>
            {descriptor.subtitle && (
              <p className="text-xs text-brand-muted leading-relaxed">
                {descriptor.subtitle}
              </p>
            )}
          </div>

          {/* Formulário de Autenticação */}
          <form onSubmit={handleSubmit} noValidate className="p-6 sm:p-8 space-y-4">
            {redirectState?.from && (
              <Alert variant="warning" title="Autenticação necessária">
                Faça login com sua conta de empresária para acessar{" "}
                <strong>{redirectState.from}</strong>.
              </Alert>
            )}

            {errorMessage && (
              <Alert
                variant="error"
                title="Falha na Autenticação"
                onClose={() => setErrorMessage(null)}
              >
                {errorMessage}
              </Alert>
            )}

            <Input
              label="E-mail da Empresária"
              type="email"
              autoComplete="email"
              placeholder="proprietaria@meninamulher.com.br"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              leftIcon={<Mail className="w-4 h-4" />}
            />

            <div className="space-y-1.5">
              <Input
                label="Senha de Acesso"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder="Digite sua senha"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                rightLabel="Uso exclusivo da loja"
                leftIcon={<Lock className="w-4 h-4" />}
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                  className="min-h-11 px-3 py-1.5 rounded-lg text-xs font-semibold text-brand-plum hover:bg-brand-soft inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  {showPassword ? (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-brand-primary" />
                      Ocultar senha
                    </>
                  ) : (
                    <>
                      <Eye className="w-3.5 h-3.5 text-brand-primary" />
                      Mostrar senha
                    </>
                  )}
                </button>
              </div>
            </div>

            <Button type="submit" variant="primary" fullWidth loading={isLoading}>
              Entrar no Painel
            </Button>
          </form>
        </div>
      </main>
    </div>
  );
}
