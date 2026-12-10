import { execSync } from "child_process";
import { createRequire } from "module";
import path from "path";
import { BACKEND_DIR, E2E_API_PORT, E2E_DATABASE_NAME, resolveE2eDatabaseUrl } from "./env";

// Usa o Prisma Client instalado no backend (o E2E não tem cópia própria)
const backendRequire = createRequire(path.join(BACKEND_DIR, "package.json"));
const { PrismaClient } = backendRequire("@prisma/client") as typeof import("@prisma/client");

/** Cria o banco do E2E se ainda não existir e aplica as migrations. */
async function prepareDatabase(databaseUrl: string): Promise<void> {
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({ datasources: { db: { url: adminUrl.toString() } } });
  try {
    const existing = await admin.$queryRaw<Array<{ exists: number }>>`
      SELECT 1 AS exists FROM pg_database WHERE datname = ${E2E_DATABASE_NAME}
    `;
    if (existing.length === 0) {
      await admin.$executeRawUnsafe(`CREATE DATABASE "${E2E_DATABASE_NAME}";`);
    }
  } finally {
    await admin.$disconnect();
  }

  execSync("npx prisma migrate deploy", {
    cwd: BACKEND_DIR,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });
}

/**
 * Sobe a API real do backend para o E2E. Com `NODE_ENV=test` o `server.ts` não chama
 * `listen` sozinho (e os limites de requisição ficam altos), então o `listen` é feito aqui.
 */
async function main(): Promise<void> {
  const databaseUrl = resolveE2eDatabaseUrl();
  process.env.DATABASE_URL = databaseUrl;
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET ??= "e2e_jwt_secret_menina_mulher";

  await prepareDatabase(databaseUrl);

  const { app } = await import("../../backend/src/server");
  app.listen(E2E_API_PORT, () => {
    console.log(`[e2e] API em http://localhost:${E2E_API_PORT} (banco ${E2E_DATABASE_NAME})`);
  });
}

main().catch((error) => {
  console.error("[e2e] Falha ao subir a API:", error);
  process.exit(1);
});
