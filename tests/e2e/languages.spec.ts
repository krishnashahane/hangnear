import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import { faults, join, post, test, visitor } from "./help";

test("the whole app changes language, fits, and remembers the choice", async ({ browser }) => {
  const { page, context, problems } = await visitor(browser);
  await join(page);
  const e = await post(page, "Picnic by the lake");
  await page.goto("/account");
  await page.getByLabel("Language").selectOption("hi");
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await expect(page.getByText("दो-चरण साइन इन: बंद")).toBeVisible();
  for (const [lang, word] of [["hi", "कैलेंडर"], ["mr", "कॅलेंडर"], ["es", "Calendario"]] as const) {
    await page.goto("/account");
    await page.locator(".lang select").selectOption(lang);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator(".lang select")).toBeEnabled(); // finished changing
    for (const path of ["/calendar", "/explore", "/search", "/post", "/friends", "/notices", "/trip", "/world", "/account", `/e/${e.id}`]) {
      await page.goto(path);
      await expect(page.locator("nav.tabs")).toContainText(word);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${lang} ${path} is too wide`).toBeLessThanOrEqual(0);
    }
    await expect(page.getByRole("heading", { name: "Picnic by the lake" })).toBeVisible(); // people's own words stay theirs
    const axe = await new AxeBuilder({ page }).exclude(".maplibregl-map").analyze();
    expect(axe.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => v.id)).toEqual([]);
  }
  await context.clearCookies({ name: /session/ });
  await page.goto("/signin");
  await expect(page.getByRole("heading", { name: "Hola de nuevo" })).toBeVisible();
  await page.goto("/");
  await page.locator(".lang select").selectOption("en");
  await expect(page.getByRole("heading", { name: "The world is out there. Go see it." })).toBeVisible();
  expect(await faults(problems)).toEqual([]);
});

test("a new visitor gets the language their browser asks for", async ({ browser }) => {
  const context = await browser.newContext({ locale: "mr-IN" }), page = await context.newPage();
  await page.goto("/signup");
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await expect(page.getByRole("heading", { name: "hangnear मध्ये सामील व्हा" })).toBeVisible();
  await context.close();
});
