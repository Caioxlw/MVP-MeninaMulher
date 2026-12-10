import { defineConfig, devices } from "@playwright/test";
import { E2E_API_PORT, E2E_WEB_PORT, resolveE2eDatabaseUrl } from "./support/env";

const databaseUrl = resolveE2eDatabaseUrl();

// Os workers herdam este ambiente: o reset e as consultas dos testes usam o banco do E2E
process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = "test";

/**
 * Testes funcionais ponta a ponta (PBI #34): navegador real, frontend (Vite),
 * API Express e PostgreSQL, sem mocks. Os cenários rodam em sequência porque
 * dividem o mesmo banco, que volta ao seed antes de cada um.
 */
export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: `http://localhost:${E2E_WEB_PORT}`,
    locale: "pt-BR",
    timezoneId: "America/Recife",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    // Mobile-first: o mesmo roteiro no celular e no computador
    { name: "celular", use: { ...devices["Pixel 7"] } },
    { name: "computador", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: [
    {
      command: "npx tsx support/start-api.ts",
      url: `http://localhost:${E2E_API_PORT}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      env: {
        DATABASE_URL: databaseUrl,
        NODE_ENV: "test",
        E2E_API_PORT: String(E2E_API_PORT),
      },
    },
    {
      command: `npm --prefix ../frontend run dev -- --port ${E2E_WEB_PORT} --strictPort`,
      url: `http://localhost:${E2E_WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        VITE_API_PROXY_TARGET: `http://localhost:${E2E_API_PORT}`,
      },
    },
  ],
});
