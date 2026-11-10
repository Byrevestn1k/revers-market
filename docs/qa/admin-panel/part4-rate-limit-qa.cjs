// Verify the real API's rate limit and the contextual session retry in the isolated preview.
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
    product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'QA rate limit product',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [owner,category])).rows[0].id;
    const password = fs.readFileSync('C:/Users/PC/.codex/worktrees/admin-analytics-part3/marketplace-navpaky/docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage(); page.setDefaultTimeout(30000);
    const base = 'http://127.0.0.1:5178';
    await page.goto(base + '/admin/login'); await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    let limited = false;
    for (let n = 0; n < 110 && !limited; n++) { const response = await page.request.get(base + '/api/admin/session'); limited = response.status() === 429; }
    assert.ok(limited, 'real server limit was reached');
    const first = page.waitForResponse(r => r.url().endsWith('/api/admin/session') && r.status() === 429);
    await page.goto(`${base}/products/${product}`); await first;
    await page.getByText('Адміністрування', { exact: true }).waitFor({ timeout: 80000 });
    console.log('Real HTTP 429: contextual access check retried after Retry-After');
  } finally { if (browser) await browser.close(); if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]); await pool.end(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
