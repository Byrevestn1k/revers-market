const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const password = fs.readFileSync('C:/Users/PC/.codex/worktrees/admin-analytics-part3/marketplace-navpaky/docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 900 } }); page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:5178/admin/login'); await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 }); await page.goto('http://127.0.0.1:5178/discover');
      const skip = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible().catch(() => false)) await skip.click();
      const map = page.locator('.market-map .map-canvas'); await map.waitFor();
      await page.waitForTimeout(2500);
      const info = await map.evaluate(el => ({ initialized: el.classList.contains('leaflet-container'), controls: el.querySelectorAll('.leaflet-control-zoom-in').length, display: getComputedStyle(el).display, visibility: getComputedStyle(el).visibility, width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }));
      console.log(JSON.stringify({ width, ...info }));
      if (!info.initialized || !info.controls || info.display === 'none' || info.visibility === 'hidden' || !info.width || !info.height) throw Error(`Map unavailable at ${width}`);
      if (await skip.isVisible().catch(() => false)) await skip.click();
      await page.locator('.market-map .leaflet-control-zoom-in').click();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
