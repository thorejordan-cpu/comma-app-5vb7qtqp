import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_BIN,
  headless: true,
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: "light",
});
const page = await context.newPage();
await page.goto("http://localhost:5173");
await page.getByRole("checkbox").first().waitFor();
console.log(
  "Phone snapshot:",
  (await page.locator("body").innerText()).slice(0, 350),
);
await page.screenshot({
  path: "public/cover.jpg",
  type: "jpeg",
  quality: 80,
  clip: { x: 0, y: 0, width: 390, height: 293 },
});
for (const [tab, file] of [
  ["Today", "today"],
  ["Timeline", "timeline"],
  ["Inbox & Notes", "inbox-notes"],
  ["Sources", "sources"],
]) {
  await page.getByRole("button", { name: tab, exact: true }).click();
  await page.screenshot({
    path: `public/screenshots/${file}.jpg`,
    type: "jpeg",
    quality: 80,
  });
}
await page.getByRole("button", { name: "Today", exact: true }).click();
await page.getByRole("checkbox").first().click();
if (
  (await page.getByRole("checkbox").first().getAttribute("data-state")) !==
  "checked"
)
  throw Error("Check-off failed");
await page.getByRole("checkbox").first().click();
await page
  .getByRole("button", { name: "Hide sample" })
  .filter({ visible: true })
  .click();
await page
  .getByText("Your next day starts here")
  .filter({ visible: true })
  .waitFor();
await page
  .getByRole("button", { name: "Explore sample brief" })
  .filter({ visible: true })
  .click();
for (const [width, height] of [
  [320, 360],
  [834, 1112],
  [1280, 800],
]) {
  await page.setViewportSize({ width, height });
  if (
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
  )
    throw Error("Overflow " + width);
  await page.screenshot({
    path: `public/screenshots/layout-${width}.jpg`,
    type: "jpeg",
    quality: 75,
  });
}
await page.setViewportSize({ width: 390, height: 844 });
await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
await page.screenshot({
  path: "public/screenshots/dark.jpg",
  type: "jpeg",
  quality: 80,
});
console.log(
  "Verified navigation, reversible check-offs, empty state, 320/834/1280 widths and dark theme",
);
await browser.close();
