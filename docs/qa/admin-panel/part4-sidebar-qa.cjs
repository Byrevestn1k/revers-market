const { chromium } = require('playwright');
const fs = require('node:fs');
const assert = require('node:assert/strict');
(async () => {
  const password = fs.readFileSync('C:/Users/PC/.codex/worktrees/admin-analytics-part3/marketplace-navpaky/docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:5178/admin/login'); await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    const rootAvailable = async () => page.waitForFunction(() => document.getElementById('root')?.getAttribute('aria-hidden') !== 'true');
    await page.setViewportSize({ width: 390, height: 900 });
    if (await page.locator('.MuiDrawer-modal').count()) await page.keyboard.press('Escape');
    await rootAvailable();
    const toggle = page.getByRole('button', { name: /відкрити меню|закрити меню/i }); await toggle.focus(); await page.keyboard.press('Enter');
    await page.locator('.MuiDrawer-modal').waitFor({ state: 'visible' }); await page.keyboard.press('Escape'); await rootAvailable();
    assert.equal(await toggle.evaluate(el => document.activeElement === el), true, 'focus returns to menu button');
    await toggle.click(); await page.locator('.MuiDrawer-modal').waitFor({ state: 'visible' });
    await page.setViewportSize({ width: 1280, height: 900 }); await rootAvailable();
    await page.setViewportSize({ width: 390, height: 900 });
    if (await page.locator('.MuiDrawer-modal').count()) await page.keyboard.press('Escape');
    await rootAvailable();
    console.log('Sidebar resize both directions; Escape and focus restoration');
  } finally { await browser.close(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
