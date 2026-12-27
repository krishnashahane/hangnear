import { expect } from "@playwright/test";
import sharp from "sharp";
import { join, sql, test, visitor } from "./help";

const poster = () => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="100%" height="100%" fill="#fff"/><g font-family="Helvetica, Arial, DejaVu Sans, sans-serif" text-anchor="middle" fill="#111"><text x="540" y="260" font-size="110" font-weight="bold">SUNDAY SKETCH</text><text x="540" y="400" font-size="110" font-weight="bold">WALK</text><text x="540" y="640" font-size="52">20 February ${new Date().getUTCFullYear() + 1}</text><text x="540" y="730" font-size="52">7:30 AM - 10 AM</text><text x="540" y="900" font-size="44">Venue: Tilak Smarak Mandir, Tilak Road, Pune</text><text x="540" y="1000" font-size="44">Entry Rs. 200</text></g></svg>`)).jpeg().toBuffer();

test("a poster fills in the form, and nothing is posted by itself", async ({ browser }) => {
  const { page, problems } = await visitor(browser), me = await join(page);
  await page.goto("/post");
  await page.getByLabel("Fill in from a poster").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: await poster() });
  await expect(page.getByLabel("Title")).toHaveValue("Sunday Sketch Walk", { timeout: 40_000 });
  await expect(page.getByLabel("Starts")).toHaveValue(`${new Date().getUTCFullYear() + 1}-02-20T07:30`);
  await expect(page.getByLabel("Ends")).toHaveValue(`${new Date().getUTCFullYear() + 1}-02-20T10:00`);
  await expect(page.getByLabel("Venue name")).toHaveValue("Tilak Smarak Mandir");
  await expect(page.getByLabel("Address", { exact: true })).toHaveValue("Tilak Road, Pune");
  await page.getByRole("button", { name: "Community" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByAltText("Your event photo")).toBeVisible();
  await expect(page.getByLabel("Price in INR")).toHaveValue("200");
  expect(await sql("select 1 from events where owner_id = $1", [me.id])).toHaveLength(0);
  expect(problems).toEqual([]);
});

test("lines set far apart are all read", async ({ page }) => {
  await join(page);
  const year = new Date().getUTCFullYear() + 1;
  const art = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350"><rect width="100%" height="100%" fill="#fff"/><g font-family="Helvetica, Arial, DejaVu Sans, sans-serif" text-anchor="middle"><text x="540" y="300" font-size="110" font-weight="bold">OPEN MIC</text><text x="540" y="640" font-size="52">20 February ${year}</text><text x="540" y="730" font-size="52">7:30 AM - 10 AM</text></g></svg>`;
  await page.goto("/post");
  await page.getByLabel("Fill in from a poster").setInputFiles({ name: "poster.jpg", mimeType: "image/jpeg", buffer: await sharp(Buffer.from(art)).jpeg().toBuffer() });
  await expect(page.getByLabel("Starts")).toHaveValue(`${year}-02-20T07:30`, { timeout: 40_000 });
  await expect(page.getByLabel("Ends")).toHaveValue(`${year}-02-20T10:00`);
  await expect(page.getByLabel("Title")).toHaveValue("Open Mic");
});

test("the poster reader is only for members, from this site, with real pictures", async ({ browser }) => {
  const inn = await visitor(browser), out = await visitor(browser);
  await join(inn.page);
  const send = async (v: typeof inn, data: Buffer, origin = "http://localhost:3000") => (await v.context.request.post("http://localhost:3000/api/poster", { data, headers: { origin, "content-type": "image/jpeg" } })).status();
  expect(await send(out, await poster())).toBe(401);
  expect(await send(inn, await poster(), "https://elsewhere.test")).toBe(403);
  expect(await send(inn, Buffer.from("<svg onload='x'/>"))).toBe(422);
  // A complete drawing full of readable words is refused too, because it's never opened.
  expect(await send(inn, Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="900" height="400"><rect width="100%" height="100%" fill="#fff"/><text x="60" y="200" font-size="90">OPEN MIC</text></svg>'))).toBe(422);
  expect(await send(inn, Buffer.alloc(5 * 1024 * 1024, 1))).toBe(413);
});
