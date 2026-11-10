// Uses only the isolated preview database and local owner credentials.
const { chromium } = require('playwright');
const { Pool } = require('pg');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/part3test') throw Error('Requires isolated part3test');
const db = new Pool({ connectionString: url });
(async () => {
  let browser, requestId;
  try {
    const users = (await db.query("SELECT id FROM users ORDER BY (username_normalized='alex') DESC LIMIT 2")).rows;
    assert.equal(users.length, 2);
    const category = (await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    requestId = (await db.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at)
      VALUES($1,$2,'QA filter request',10,'kg','UAH','test','2004-02-01T12:00:00Z') RETURNING id`, [users[0].id, category])).rows[0].id;
    await db.query(`INSERT INTO offers(buy_request_id,seller_id,offered_quantity,unit,unit_price,currency,delivery,status,created_at)
      VALUES($1,$2,5,'kg',1,'UAH','test','submitted','2004-02-01T13:00:00Z')`, [requestId, users[1].id]);
    const expected = (await db.query("SELECT count(*)::int AS n FROM buy_requests WHERE category_id=$1 AND created_at >= '2004-02-01' AND created_at < '2004-02-02'", [category])).rows[0].n;
    const password = fs.readFileSync('docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(30000);
    await page.goto('http://127.0.0.1:5178/admin/login');
    await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 }); await page.goto('http://127.0.0.1:5178/admin');
      await page.getByLabel('Від (UTC, включно)').fill('2004-02-01'); await page.getByLabel('До (UTC, не включно)').fill('2004-02-02');
      await page.getByRole('combobox', { name: 'Категорія' }).click(); await page.getByRole('option', { name: 'agriculture/grains', exact: true }).click();
      const pending = page.waitForResponse(r => r.url().includes('/api/admin/dashboard?') && r.url().includes('categoryId='));
      await page.getByRole('button', { name: 'Показати' }).click(); const response = await pending;
      assert.equal(response.status(), 200); const report = await response.json(); assert.equal(report.categoryId, category);
      const metric = report.metrics.find(m => m.id === 'requests'); assert.equal(metric.value, expected);
      const card = page.getByText('Створені запити', { exact: true }).locator('..'); await card.getByText(String(expected), { exact: true }).waitFor();
      await page.getByText(/Реєстрації користувачів у картці та на графіку/).waitFor();
      const csv = page.waitForResponse(r => r.url().includes('/analytics/dashboard.csv?'));
      await page.getByRole('button', { name: 'Експортувати CSV' }).click(); const exported = await csv;
      assert.equal(new URL(exported.url()).searchParams.get('categoryId'), category); assert.match(await exported.text(), /"metric","requests","Створені запити","","1"/);
      assert.equal(await page.getByLabel('Від (UTC, включно)').inputValue(), '2004-02-01');
      for (const [label, endpoint] of [['Порівняння', 'comparison'], ['Підписки', 'subscriptions']]) {
        const next = page.waitForResponse(r => r.url().includes(`/analytics/${endpoint}?`) && r.url().includes('categoryId='));
        await page.getByRole('combobox', { name: 'Розділ' }).click(); await page.getByRole('option', { name: label, exact: true }).click();
        const sectionResponse = await next; assert.equal(sectionResponse.status(), 200); assert.equal((await sectionResponse.json()).categoryId, category);
        assert.equal(await page.getByLabel('Від (UTC, включно)').inputValue(), '2004-02-01');
        const sectionCsv = page.waitForResponse(r => r.url().includes(`/analytics/${endpoint}.csv?`));
        await page.getByRole('button', { name: 'Експортувати CSV' }).click();
        const exportedSection = await sectionCsv; assert.equal(exportedSection.status(), 200); assert.equal(new URL(exportedSection.url()).searchParams.get('categoryId'), category);
      }
      const size = await page.evaluate(() => ({ body: document.documentElement.scrollWidth, viewport: innerWidth })); assert.ok(size.body <= size.viewport);
      console.log(`SQL/API/UI/CSV category dashboard ${width}px`);
    }
  } finally { if (browser) await browser.close(); if (requestId) await db.query('DELETE FROM buy_requests WHERE id=$1', [requestId]); await db.end(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
