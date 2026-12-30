import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
const browser = await chromium.launch(
  process.platform === "win32" ? { channel: "chrome" } : {},
);
try {
  await mkdir(".test", { recursive: true });
  const page = await browser.newPage({
    viewport: { width: 1376, height: 1050 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text().slice(0, 250));
  });
  await page.goto(process.argv[2] || "http://127.0.0.1:4318/");
  await page.waitForSelector(".workspace", { timeout: 45000 });
  assert.match(await page.locator("h1").innerText(), /cart/i);
  await page.screenshot({ path: ".test/desktop.png", fullPage: true });
  assert.match(
    await page.locator(".metrics .after").innerText(),
    /394 \/ 397 failed/,
  );
  const chosen = page.locator(".col[aria-pressed=true]");
  assert.equal(await chosen.getAttribute("data-minute"), "0");
  await chosen.press("ArrowRight");
  assert.equal(await chosen.getAttribute("data-minute"), "1");
  await page.getByRole("button", { name: "p95 latency" }).click();
  assert.equal(await page.locator(".latency-line").count(), 1);
  assert.equal(await chosen.getAttribute("data-minute"), "1");
  await page.getByRole("button", { name: "Previous minute" }).click();
  assert.match(await page.locator(".facts").innerText(), /44.01 ms/);
  await page.getByRole("button", { name: "Calls", exact: true }).click();
  await page.getByText("1m", { exact: true }).click();
  await page
    .locator(".metrics .after")
    .getByText("90.3%", { exact: true })
    .waitFor();
  await page.locator(".col").nth(11).click();
  assert.match(await page.locator(".facts").innerText(), /43/);
  await chosen.press("Home");
  assert.match(
    await page.locator(".range").innerText(),
    /Outside analysis window/,
  );
  assert.ok(
    await page.getByRole("button", { name: "Previous minute" }).isDisabled(),
  );
  await page.locator(".col").nth(12).click();
  const second = page.locator(".rank").nth(1);
  const service = (
    await second.locator(".service-name").textContent()
  ).replaceAll(" ", "");
  await second.click();
  assert.equal(
    await page.locator("h1 .service-name").textContent(),
    await second.locator(".service-name").textContent(),
  );
  assert.ok(
    (await page.locator(".score-for").innerText()).startsWith(
      service + "service",
    ),
  );
  assert.equal(
    await page.locator(".breakdown .row code").textContent(),
    await second.locator("code").textContent(),
  );
  await page.locator(".reveal").click();
  assert.match(await page.locator(".source").innerText(), /cartservice/);
  await page.getByRole("button", { name: "Method" }).click();
  await page.keyboard.press("Escape");
  await page.getByRole("dialog").waitFor({ state: "detached" });
  assert.equal(
    await page.evaluate(() =>
      document.activeElement?.getAttribute("aria-label"),
    ),
    "Method",
  );
  await page.locator("select").selectOption("5");
  await page.waitForFunction(() =>
    document.querySelector("h1")?.textContent.includes("currency"),
  );
  const dl = page.waitForEvent("download");
  await page.getByText("Export report").click();
  const file = await dl;
  assert.equal(file.suggestedFilename(), "tracepilot-report.json");
  const report = JSON.parse(await readFile(await file.path(), "utf8"));
  assert.equal(report.incident, 5);
  assert.equal(report.horizon, 1);
  assert.ok(
    report.evidence.length > 0 &&
      report.evidence.every((f) => f.service === "currencyservice"),
  );
  await page.setViewportSize({ width: 390, height: 844 });
  const picker = page.getByRole("button", {
    name: /Service ranking, selected/,
  });
  await picker.click();
  const dialog = page.getByRole("dialog", { name: "Service ranking" });
  await dialog.getByRole("button", { name: "Check ground truth" }).click();
  assert.match(await dialog.locator(".verdict").innerText(), /currencyservice/);
  const other = dialog.locator(".rank").nth(1);
  const otherName = await other.locator(".service-name").textContent();
  await other.click();
  await dialog.waitFor({ state: "detached" });
  assert.equal(await page.locator("h1 .service-name").textContent(), otherName);
  assert.equal(await picker.getAttribute("aria-expanded"), "false");
  for (const width of [390, 320, 768, 820, 1030, 1181, 1331]) {
    await page.setViewportSize({ width, height: 800 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow at " + width,
    );
    if (width > 1000) {
      assert.ok(
        await page
          .locator(".rank .service-name")
          .evaluateAll((names) =>
            names.every((el) => el.scrollWidth <= el.clientWidth + 1),
          ),
        "service label overlaps at " + width,
      );
    }
    if (width === 390)
      await page.screenshot({ path: ".test/mobile.png", fullPage: true });
  }
  await page.locator(".links button").first().click();
  await page.locator(".entry").last().click();
  await page.waitForFunction(() =>
    document.querySelector("h1")?.textContent.includes("cart"),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Replay, SQL window, inspector, ranking, label, export, mobile and history passed",
  );
} finally {
  await browser.close();
}
