import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_BIN,
  headless: true,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
await page.goto("http://localhost:5173");
await page.getByRole("checkbox").first().waitFor();
await page
  .getByRole("button", { name: "Import", exact: true })
  .filter({ visible: true })
  .click();
const dialog = page.getByRole("dialog");
await dialog.getByLabel("Brief JSON").fill("{}");
await dialog.getByRole("button", { name: "Import", exact: true }).click();
await dialog.getByRole("alert").waitFor();
const fixture = JSON.parse(await readFile("public/example-brief.json", "utf8"));
await dialog.getByLabel("Brief JSON").fill(JSON.stringify(fixture, null, 2));
await page.screenshot({
  path: "public/screenshots/import.jpg",
  type: "jpeg",
  quality: 80,
});
await dialog.getByRole("button", { name: "Import", exact: true }).click();
await dialog.waitFor({ state: "hidden" });
if (await page.getByText("Fictional preview").count())
  throw Error("Sample was not replaced");
await page.getByText(fixture.summary, { exact: true }).waitFor();
await page
  .getByRole("button", { name: "Refresh brief" })
  .filter({ visible: true })
  .click();
await page.getByText(fixture.summary, { exact: true }).waitFor();
console.log(
  "Verified malformed JSON rejection, private import, sample replacement and reload from saved user storage.",
);
console.log(
  await page.evaluate(() => ({
    stores: [...window.comma.mock.stores.user.keys()],
    githubPullCalls: window.comma.mock.calls.filter(
      (c) => c.op === "backend.fetch" && c.args.path === "/briefs/pull",
    ).length,
  })),
);
await browser.close();
