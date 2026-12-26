import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

/** These tests pause the whole app and sign everyone out, so they run one at a time, after the others. */
export default defineConfig({
  ...base,
  testDir: "tests/alone",
  workers: 1,
  fullyParallel: false,
  projects: ["chrome", "safari"].map((name) => ({ ...base.projects!.find((p) => p.name === `${name}-pc`)!, name, testMatch: /security/ })),
});
