const { chromium } = require('playwright');
const { Pool } = require('pg');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/part3test') throw Error('Requires isolated part3test');
const pool = new Pool({ connectionString: url });
(async () => {
  let browser, product;
  try {
    const owner = (await pool.query("SELECT id FROM users WHERE username_normalized <> 'alex' LIMIT 1")).rows[0].id;
    const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'QA admin links product',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [owner,category])).rows[0].id;
    const password = fs.readFileSync('C:/Users/PC/.codex/worktrees/admin-analytics-part3/marketplace-navpaky/docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(30000); const base = 'http://127.0.0.1:5178';
    await page.goto(base + '/admin/login'); await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    for (const [name, path] of [['Відкрити в адмінпанелі', `/admin/products/${product}/show`], ['Пов’язані скарги', '/admin/moderation'], ['Історія адміністративних дій', '/admin/audit']]) {
      await page.goto(`${base}/products/${product}`); await page.getByText('Адміністрування', { exact: true }).waitFor();
      const skip = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible().catch(() => false)) await skip.click();
      await page.getByText('Адміністрування', { exact: true }).click(); await page.getByRole('link', { name, exact: true }).click();
      await page.waitForURL(u => u.pathname === path);
      if (path.endsWith('/moderation') || path.endsWith('/audit')) { const filter = JSON.parse(new URL(page.url()).searchParams.get('filter')); assert.equal(filter.targetId ?? filter.entityId, product); }
      console.log(`Opened ${path.split('/')[2]} admin link`);
    }
  } finally { if (browser) await browser.close(); if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]); await pool.end(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
