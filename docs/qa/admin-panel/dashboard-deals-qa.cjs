// Authenticated smoke test against the isolated local preview; credentials stay local.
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
      await page.getByText('Завершені угоди зі створених', { exact: true }).waitFor();
      await page.getByText('Скасовані угоди зі створених', { exact: true }).waitFor();
      const size = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth }));
      assert.ok(size.body <= size.viewport, `Horizontal overflow at ${width}: ${size.body}`);
      console.log(`Dashboard metrics visible at ${width}px`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
