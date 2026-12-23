import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;
const API_URL = "http://127.0.0.1:3000";
const WEB_URL = "http://localhost:5173";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "api", testDir: "e2e/api", use: { baseURL: API_URL } },
    { name: "ui", testDir: "e2e/ui", use: { ...devices["Desktop Chrome"], baseURL: WEB_URL } },
  ],
  webServer: [
    {
      // Fresh database for every run: delete it, then apply all migrations.
      command: "node -e \"require('fs').rmSync('apps/api/e2e.db',{force:true})\" && npm run db:migrate -w @bugnest/api && npm run start -w @bugnest/api",
      url: `${API_URL}/api/health`,
      reuseExistingServer: !isCI,
      env: { DATABASE_URL: "file:./e2e.db", PORT: "3000", AI_PROVIDER: "fake", AI_TIMEOUT_MS: "2000" },
    },
    {
      command: "npm run dev -w @bugnest/web",
      url: WEB_URL,
      reuseExistingServer: !isCI,
    },
  ],
});
