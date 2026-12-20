import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "chrome" } : {},
);
try {
  await mkdir(".test", { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1376, height: 1050 },
  });
  page.on("pageerror", console.error);
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 250));
  });
  await page.goto(process.argv[2] || "http://127.0.0.1:4318/");
  await page.waitForSelector(".workspace", { timeout: 45000 });
  assert.match(await page.locator("h1").innerText(), /cart/i);
  await page.screenshot({ path: ".test/desktop.png", fullPage: true });
  await page.getByText("1m", { exact: true }).click();
  await page.getByText("90.3%", { exact: true }).waitFor();
  await page.locator(".col").nth(11).click();
  assert.match(await page.locator(".facts").innerText(), /43/);
  await page.locator(".rank").nth(1).click();
  await page.locator(".reveal").click();
  assert.match(await page.locator(".source").innerText(), /cartservice/);
  await page.getByRole("button", { name: "Method" }).click();
  await page.keyboard.press("Escape");
  await page.locator("select").selectOption("5");
  await page.waitForFunction(() =>
    document.querySelector("h1")?.textContent.includes("currency"),
  );
  const dl = page.waitForEvent("download");
  await page.getByText("Export report").click();
  assert.equal((await dl).suggestedFilename(), "tracepilot-report.json");
  for (const width of [390, 320, 768, 820, 1030]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow at " + width,
    );
    if (width === 390)
      await page.screenshot({ path: ".test/mobile.png", fullPage: true });
  }
  await page.locator(".links button").first().click();
  await page.locator(".entry").last().click();
  await page.waitForFunction(() =>
    document.querySelector("h1")?.textContent.includes("cart"),
  );
  console.log(
    "Replay, SQL window, inspector, ranking, label, export, mobile and history passed",
  );
} finally {
  await browser.close();
}
