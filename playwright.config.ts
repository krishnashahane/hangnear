import { defineConfig, devices } from "@playwright/test";

const gl = { launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } };
const desk = { viewport: { width: 1440, height: 900 } };
const all = /journey|guest|down|plans|open|crawl|world|together|friends|poster|tickets|later|mail|languages|search/;
/** Expects a production build. Start the test database and the app first, or let CI do it (see README). */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 4,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: "line",
  use: { baseURL: "http://localhost:3000", actionTimeout: 15_000, trace: "retain-on-failure", /* never where the test events are, so anything shown only to people abroad is tested */ timezoneId: "America/New_York" },
  projects: [
    { name: "chrome-phone", testMatch: all, use: { ...devices["Pixel 7"], ...gl } },
    { name: "chrome-pc", use: { ...devices["Desktop Chrome"], ...desk, ...gl } },
    { name: "safari-phone", testMatch: all, use: devices["iPhone 15"] },
    { name: "safari-pc", testMatch: all, use: { ...devices["Desktop Safari"], ...desk } },
  ],
});
