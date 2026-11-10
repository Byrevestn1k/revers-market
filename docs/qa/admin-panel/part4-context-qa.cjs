// End-to-end checks against the isolated preview DB; all records are synthetic.
const { chromium } = require('playwright');
const { Pool } = require('pg');
const { randomBytes, randomInt, randomUUID } = require('node:crypto');
const bcrypt = require('bcryptjs');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/part3test') throw Error('Requires isolated part3test');
const pool = new Pool({ connectionString: url });
const base = 'http://127.0.0.1:5178';
(async () => {
  const ids = []; let browser, product, buyRequest, moderator;
  try {
    const suffix = randomBytes(5).toString('hex'), password = randomBytes(12).toString('hex');
    for (const role of ['target', 'moderator']) {
      const name = `qa4_${role}_${suffix}`;
      const row = await pool.query(`INSERT INTO users(username,username_normalized,nickname,country_code,phone,password_hash)
        VALUES($1,$1,$1,'UA',$2,$3) RETURNING id`, [name, `+38088${String(randomInt(1000000, 9999999))}`, await bcrypt.hash(password, 10)]);
      ids.push(row.rows[0].id); if (role === 'moderator') moderator = row.rows[0].id;
    }
    await pool.query("INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,'moderator')", [moderator]);
    const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    product = (await pool.query(`INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status)
      VALUES($1,$2,'QA contextual product',10,'kg',1,'UAH','pickup','test','active') RETURNING id`, [ids[0], category])).rows[0].id;
    buyRequest = (await pool.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area)
      VALUES($1,$2,'QA contextual request',10,'kg','UAH','test') RETURNING id`, [ids[0], category])).rows[0].id;
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const guest = await browser.newPage(); await guest.goto(`${base}/products/${product}`); await guest.waitForTimeout(1200);
    assert.equal(await guest.getByText('Адміністрування', { exact: true }).count(), 0); await guest.close();
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } }); page.setDefaultTimeout(30000);
    page.on('response', response => { if (response.url().includes('/api/admin/session') && response.status() !== 200) console.log(`admin session HTTP ${response.status()}`); });
    const ownerFile = 'C:/Users/PC/.codex/worktrees/admin-analytics-part3/marketplace-navpaky/docs/TEST_ACCOUNTS.local.md';
    const ownerPassword = fs.readFileSync(ownerFile, 'utf8').match(/^Password: (.+)$/m)[1].trim();
    await page.goto(`${base}/admin/login`); await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(ownerPassword);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    const dismissIntro = async target => { const skip = target.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible().catch(() => false)) await skip.click(); };
    const act = async (label, restriction = false) => {
      await page.getByRole('button', { name: label, exact: true }).click();
      const dialog = page.locator('dialog[open]'); await dialog.getByLabel('Причина рішення').selectOption('policy_violation');
      if (restriction) { const d = new Date(Date.now() + 3600000); const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); await dialog.getByLabel('Обмежити до (не більше 30 днів)').fill(local); }
      await dialog.getByRole('button', { name: 'Перевірити рішення' }).click();
      const response = page.waitForResponse(r => r.url().includes('/actions') && r.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Підтвердити', exact: true }).click(); assert.equal((await response).status(), 200);
      await page.getByText('Рішення збережено в журналі.').waitFor();
    };
    for (const [path, id] of [['products', product], ['buy-requests', buyRequest]]) {
      await page.goto(`${base}/${path}/${id}`); await page.getByText('Адміністрування', { exact: true }).waitFor(); await dismissIntro(page); await page.getByText('Адміністрування', { exact: true }).click();
      assert.ok(await page.getByRole('button', { name: path === 'products' ? 'Запропонувати угоду' : 'Запропонувати товар', exact: true }).isEnabled());
      if (path === 'products') { await page.getByRole('button', { name: 'Додати в обране' }).first().click(); await page.getByRole('button', { name: 'Прибрати з обраного' }).first().click(); }
      await act('Приховати');
      const anonymous = await browser.newContext(); assert.equal((await anonymous.request.get(`${base}/${path}/${id}`)).status(), 404); assert.equal((await anonymous.request.get(`${base}/api/${path}/${id}`)).status(), 404); await anonymous.close();
      const shell = await page.request.get(`${base}/${path}/${id}`); assert.equal(shell.status(), 200); assert.ok(!(await shell.text()).includes('QA contextual'));
      await page.reload(); await page.getByText('Адміністрування', { exact: true }).click(); await act('Відновити');
      await page.getByRole('heading', { name: path === 'products' ? 'QA contextual product' : 'QA contextual request', exact: true }).waitFor();
    }
    // The server receives the first request, while the browser loses its response.
    // Retrying must reuse the request key and must not write a second decision.
    await page.goto(`${base}/products/${product}`); await page.getByText('Адміністрування', { exact: true }).click();
    await page.getByRole('button', { name: 'Приховати', exact: true }).click();
    const retryDialog = page.locator('dialog[open]'); await retryDialog.getByLabel('Причина рішення').selectOption('policy_violation'); await retryDialog.getByRole('button', { name: 'Перевірити рішення' }).click();
    const routePattern = `**/api/admin/products/${product}/actions`;
    await page.route(routePattern, async route => { await route.fetch(); await route.abort('failed'); }, { times: 1 });
    await retryDialog.getByRole('button', { name: 'Підтвердити', exact: true }).click(); await retryDialog.getByRole('alert').waitFor();
    await retryDialog.getByRole('button', { name: 'Перевірити рішення' }).click();
    const retryResponse = page.waitForResponse(r => r.url().includes('/actions') && r.request().method() === 'POST');
    await retryDialog.getByRole('button', { name: 'Підтвердити', exact: true }).click(); assert.equal((await retryResponse).status(), 200);
    await page.getByText('Рішення збережено в журналі.').waitFor(); await act('Відновити');
    await page.goto(`${base}/products/${product}`); await page.getByText('Адміністрування', { exact: true }).click();
    await page.getByRole('button', { name: 'Приховати', exact: true }).click();
    let conflictDialog = page.locator('dialog[open]'); await conflictDialog.getByLabel('Причина рішення').selectOption('policy_violation'); await conflictDialog.getByRole('button', { name: 'Перевірити рішення' }).click();
    const current = await (await page.request.get(`${base}/api/admin/products/${product}`)).json();
    const concurrent = await page.request.post(`${base}/api/admin/products/${product}/actions`, { headers: { Origin: base, 'X-Admin-Action': '1' }, data: { action: 'hide', reason: 'policy_violation', version: current.data.version, requestKey: randomUUID() } }); assert.equal(concurrent.status(), 200);
    const conflict = page.waitForResponse(r => r.url().includes('/actions') && r.request().method() === 'POST');
    await conflictDialog.getByRole('button', { name: 'Підтвердити', exact: true }).click(); assert.equal((await conflict).status(), 409);
    await page.getByText('Дані змінилися. Перевірте актуальний стан перед повторною дією.').first().waitFor();
    await page.getByText('Товар не знайдено або він недоступний.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Запропонувати угоду', exact: true }).count(), 0);
    await act('Відновити');
    await page.goto(`${base}/profiles/qa4_target_${suffix}`); await page.getByText('Адміністрування', { exact: true }).click();
    await act('Тимчасово заблокувати', true); await act('Розблокувати');
    const checks = await pool.query(`SELECT (SELECT status FROM products WHERE id=$1) AS product_status,
      (SELECT moderation_hidden FROM products WHERE id=$1) AS product_hidden,
      (SELECT status FROM buy_requests WHERE id=$2) AS request_status,
      (SELECT moderation_hidden FROM buy_requests WHERE id=$2) AS request_hidden,
      (SELECT restricted_until FROM users WHERE id=$3) AS restricted`, [product, buyRequest, ids[0]]);
    assert.deepEqual(checks.rows[0], { product_status: 'active', product_hidden: false, request_status: 'open', request_hidden: false, restricted: null });
    const ownerId = (await pool.query("SELECT id FROM users WHERE username_normalized='alex'")).rows[0].id;
    const audit = await pool.query("SELECT action,actor_id,metadata->>'reason' AS reason,metadata->>'result' AS result FROM audit_logs WHERE entity_id=ANY($1::uuid[]) AND action LIKE 'admin.%'", [[product, buyRequest, ids[0]]]);
    assert.equal(audit.rows.length, 10);
    for (const action of ['admin.products.hide','admin.products.restore','admin.requests.hide','admin.requests.restore','admin.users.restrict','admin.users.unrestrict']) {
      const entry = audit.rows.find(row => row.action === action); assert.ok(entry, action); assert.equal(entry.actor_id, ownerId); assert.equal(entry.result, 'success'); assert.ok(entry.reason);
    }
    // Keep the responsive sweep outside the existing 90-requests/minute API window.
    await page.waitForTimeout(61000);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of [`/products/${product}`, `/buy-requests/${buyRequest}`, `/profiles/qa4_target_${suffix}`]) {
        await page.goto(`${base}${path}`); await page.getByText('Адміністрування', { exact: true }).click();
        const button = page.getByRole('button', { name: path.startsWith('/profiles/') ? 'Тимчасово заблокувати' : 'Приховати', exact: true });
        await button.waitFor(); await button.click(); const modal = page.locator('dialog[open]'); await modal.waitFor();
        const bounds = await modal.boundingBox(); assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width, `dialog overflow ${path} ${width}`);
        await page.keyboard.press('Escape'); await modal.waitFor({ state: 'hidden' });
        const dimensions = await page.evaluate(() => ({ width: innerWidth, scroll: document.documentElement.scrollWidth })); assert.ok(dimensions.scroll <= dimensions.width, `overflow ${path} ${width}`);
      }
    }
    const ordinary = await browser.newPage(); await ordinary.goto(`${base}/admin/login`);
    await ordinary.locator('input[name="username"]').fill(`qa4_target_${suffix}`); await ordinary.locator('input[name="password"]').fill(password); await ordinary.locator('button[type="submit"]').click();
    await ordinary.waitForTimeout(1200); assert.equal((await ordinary.request.get(`${base}/api/admin/users`)).status(), 403); await ordinary.goto(`${base}/products/${product}`); await ordinary.waitForTimeout(800);
    assert.equal(await ordinary.getByText('Адміністрування', { exact: true }).count(), 0); await ordinary.close();
    const mod = await browser.newPage(); await mod.goto(`${base}/admin/login`); await mod.locator('input[name="username"]').fill(`qa4_moderator_${suffix}`); await mod.locator('input[name="password"]').fill(password); await mod.locator('button[type="submit"]').click(); await mod.waitForURL(u => !u.pathname.includes('login'));
    await mod.goto(`${base}/profiles/qa4_target_${suffix}`); await mod.getByText('Адміністрування', { exact: true }).waitFor(); await dismissIntro(mod); await mod.getByText('Адміністрування', { exact: true }).click();
    assert.equal(await mod.getByRole('button', { name: 'Тимчасово заблокувати' }).count(), 0);
    await mod.goto(`${base}/products/${product}`); await mod.getByText('Адміністрування', { exact: true }).waitFor(); await dismissIntro(mod); await mod.getByText('Адміністрування', { exact: true }).click(); await mod.getByRole('button', { name: 'Приховати', exact: true }).waitFor();
    await pool.query("UPDATE admin_user_roles SET revoked_at=now() WHERE user_id=$1 AND role_id='moderator'", [moderator]);
    await mod.getByRole('button', { name: 'Приховати', exact: true }).click(); const dialog = mod.locator('dialog[open]');
    await dialog.getByLabel('Причина рішення').selectOption('policy_violation'); await dialog.getByRole('button', { name: 'Перевірити рішення' }).click();
    const denied = mod.waitForResponse(r => r.url().includes('/actions') && r.request().method() === 'POST'); await dialog.getByRole('button', { name: 'Підтвердити', exact: true }).click();
    assert.equal((await denied).status(), 403); await mod.getByText('Адміністративний доступ змінився або сесія завершилася.').waitFor();
    console.log('owner actions, conflict and audit; guest and ordinary; moderator restriction denial and revocation; product/request/profile 320/390/1280; favorite toggled');
  } finally {
    if (browser) await browser.close();
    await pool.query("DELETE FROM audit_logs WHERE entity_id=ANY($1::uuid[]) OR actor_id=ANY($1::uuid[])", [[...ids, ...[product, buyRequest].filter(Boolean)]]);
    if (buyRequest) await pool.query('DELETE FROM buy_requests WHERE id=$1', [buyRequest]);
    if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]);
    if (ids.length) await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
    await pool.end();
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
