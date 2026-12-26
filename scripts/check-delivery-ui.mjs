import { chromium } from "playwright-core";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_BIN,
  args: ["--no-sandbox"],
});
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  hasTouch: true,
  isMobile: true,
});
await page.goto("http://localhost:5173");
// Install the documented SDK mock with a real pull flow; no source modifications.
await page.evaluate(async () => {
  const { installMockComma } = await import("/src/comma/mock.ts");
  const { sampleBrief } = await import("/src/lib/brief.ts");
  let saved = null;
  window.__deliveryCalls = [];
  Reflect.deleteProperty(window, "comma");
  installMockComma({
    backend: async (request) => {
      const path = new URL(request.url).pathname;
      window.__deliveryCalls.push(path);
      if (path === "/briefs/identity")
        return Response.json({
          viewer_id: "browser-member",
          delivery: {
            repository: "thorejordan-cpu/comma-app-5vb7qtqp",
            branch: "main",
            path: "daily-briefs/browser-member/latest.json",
            configured: true,
          },
        });
      if (path === "/briefs/pull") {
        saved = {
          ...sampleBrief(),
          summary: "A delivered brief from the daily assistant.",
        };
        return Response.json({ ok: true, date: saved.date });
      }
      return Response.json({ brief: saved });
    },
  });
});
await page
  .getByRole("button", { name: "Refresh brief" })
  .filter({ visible: true })
  .click();
await page.getByText("A delivered brief from the daily assistant.").waitFor();
if (await page.getByText("Fictional preview").count())
  throw Error("Sample was not replaced");
await page.getByRole("button", { name: "Sources", exact: true }).click();
await page.getByRole("button", { name: "Delivery", exact: true }).click();
await page.getByText("daily-briefs/browser-member/latest.json").waitFor();
console.log((await page.getByRole("dialog").innerText()).slice(0, 1600));
await page.screenshot({
  path: "public/screenshots/delivery.jpg",
  type: "jpeg",
  quality: 80,
});
await page.getByRole("button", { name: "Check now" }).click();
await page.getByRole("dialog").waitFor({ state: "hidden" });
console.log(
  "Verified opening, member-specific delivery setup, Check now and sample replacement through the SDK mock:",
  await page.evaluate(() => window.__deliveryCalls),
);
await browser.close();
