import fs from "fs";
import path from "path";

/** Pasta do backend, de onde vêm o Prisma, as migrations e o seed. */
export const BACKEND_DIR = path.resolve(__dirname, "../../backend");

/** Portas próprias do E2E, para não brigar com o `npm run dev` (3001 e 5173). */
export const E2E_API_PORT = Number(process.env.E2E_API_PORT ?? 3101);
export const E2E_WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5174);

/**
 * Banco exclusivo do E2E. Termina em `_test` para passar pela trava de segurança
 * do backend (`assertTestDatabaseUrl`), que só deixa limpar bancos de teste.
 */
export const E2E_DATABASE_NAME = "mvp_menina_mulher_e2e_test";

function readDatabaseUrlFromBackendEnvTest(): string | undefined {
  const envTestPath = path.join(BACKEND_DIR, ".env.test");
  if (!fs.existsSync(envTestPath)) return undefined;
  const match = fs.readFileSync(envTestPath, "utf8").match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m);
  return match?.[1];
}

/**
 * Monta a URL do banco do E2E a partir de `E2E_DATABASE_URL`, `DATABASE_URL` ou do
 * `backend/.env.test`, sempre trocando o nome do banco por `mvp_menina_mulher_e2e_test`.
 * Assim o E2E nunca apaga o banco de desenvolvimento nem o dos testes do backend.
 */
export function resolveE2eDatabaseUrl(): string {
  const baseUrl =
    process.env.E2E_DATABASE_URL ?? process.env.DATABASE_URL ?? readDatabaseUrlFromBackendEnvTest();
  if (!baseUrl) {
    throw new Error(
      "Defina E2E_DATABASE_URL (ou DATABASE_URL) com a conexão do PostgreSQL para rodar o E2E."
    );
  }
  const url = new URL(baseUrl);
  url.pathname = `/${E2E_DATABASE_NAME}`;
  return url.toString();
}
