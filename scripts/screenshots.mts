// Takes the screenshots in the README from the seeded app.
// Usage: npm run db:seed, start the app with DEMO_ENABLED=true, then
// npm run screenshots. Set APP_URL if the app is not on port 3000.
import { chromium } from "@playwright/test";

const base = process.env.APP_URL ?? "http://localhost:3000";
const out = "docs/screenshots";

const browser = await chromium.launch();
try {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  const shot = async (name: string, fullPage = false) => {
    await page.waitForLoadState("networkidle");
    // Hide the Next.js dev badge.
    await page.addStyleTag({ content: "nextjs-portal { display: none }" });
    await page.screenshot({ path: `${out}/${name}.png`, fullPage });
    console.log(`Saved ${out}/${name}.png`);
  };

  await page.goto(base);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Try the demo" }).click();
  await page.waitForURL("**/dashboard/groups");
  await page.getByRole("link", { name: /Demo board.*members/ }).click();
  await page.waitForURL(/\/dashboard\/groups\/\d+/);
  const group = page.url().replace(/\/(issues.*)?$/, "");

  await page.goto(`${group}/issues`);
  await shot("list");

  await page.goto(`${group}/issues?view=board`);
  await shot("board");

  // next-themes keeps the choice under the key "theme".
  await page.evaluate(() => localStorage.setItem("theme", "dark"));
  await page.reload();
  await shot("board-dark");
  await page.evaluate(() => localStorage.setItem("theme", "light"));

  // The list shows one page, so find the issue with a search.
  await page.goto(`${group}/issues?q=Safari`);
  await page
    .getByRole("link", { name: "Login button does nothing on Safari" })
    .click();
  await page.waitForURL(/\/issues\/\d+/);
  await shot("issue", true);
} finally {
  await browser.close();
}
