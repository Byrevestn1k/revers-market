// Real owner login and isolated preview, no private test credentials in source.
const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const password = fs.readFileSync('docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:5178/admin/login');
    await page.locator('input[name="username"]').fill('alex');
    await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(url => !url.pathname.includes('login'));
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('http://127.0.0.1:5178/admin');
      await page.getByRole('combobox', { name: 'Розділ' }).click();
      await page.getByRole('option', { name: 'Категорії', exact: true }).click();
      const from = page.getByLabel('Від (UTC, включно)');
      await from.fill('2002-02-01');
      await page.getByLabel('До (UTC, не включно)').fill('2002-02-02');
      await page.getByRole('combobox', { name: 'Категорія' }).click();
      await page.getByRole('option', { name: 'agriculture/grains', exact: true }).click();
      const pending = page.waitForResponse(response => response.url().includes('/api/admin/analytics/categories?') && response.url().includes('categoryId='));
      await page.getByRole('button', { name: 'Показати' }).click();
      const response = await pending;
      assert.equal(response.status(), 200);
      const report = await response.json();
      assert.ok(report.categoryId);
      assert.equal(await from.inputValue(), '2002-02-01');
      const csv = page.waitForResponse(response => response.url().includes('/analytics/categories.csv?'));
      await page.getByRole('button', { name: 'Експортувати CSV' }).click();
      const exported = await csv;
      assert.equal(new URL(exported.url()).searchParams.get('categoryId'), report.categoryId);
      assert.equal(exported.status(), 200);
      const size = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
      assert.ok(size.body <= size.viewport, `Horizontal overflow at ${width}`);
      console.log(`Category filter and CSV at ${width}px`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
