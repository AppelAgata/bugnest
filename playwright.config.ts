import { defineConfig, devices } from "@playwright/test";

const isCI = !!process.env.CI;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: "http://localhost:5173",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run db:migrate -w @bugnest/api && npm run start -w @bugnest/api",
      url: "http://127.0.0.1:3000/api/health",
      reuseExistingServer: !isCI,
      env: { DATABASE_URL: "file:./e2e.db", PORT: "3000" },
    },
    {
      command: "npm run dev -w @bugnest/web",
      url: "http://localhost:5173",
      reuseExistingServer: !isCI,
    },
  ],
});
