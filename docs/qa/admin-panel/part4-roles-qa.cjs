const { chromium } = require('playwright');
const { Pool } = require('pg');
const { randomBytes, randomInt } = require('node:crypto');
const bcrypt = require('bcryptjs');
const assert = require('node:assert/strict');
const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/part3test') throw Error('Requires isolated part3test');
const pool = new Pool({ connectionString: url });
(async () => {
  const ids = []; let browser, product;
  try {
    const suffix = randomBytes(5).toString('hex'), password = randomBytes(12).toString('hex');
    const roles = ['target', 'admin', 'support_agent', 'analyst'];
    for (const role of roles) {
      const name = `qa4role_${role}_${suffix}`;
      const row = await pool.query("INSERT INTO users(username,username_normalized,nickname,country_code,phone,password_hash) VALUES($1,$1,$1,'UA',$2,$3) RETURNING id", [name, `+38088${randomInt(1000000, 9999999)}`, await bcrypt.hash(password,10)]);
      ids.push(row.rows[0].id); if (role !== 'target') await pool.query('INSERT INTO admin_user_roles(user_id,role_id) VALUES($1,$2)', [row.rows[0].id,role]);
    }
    const category = (await pool.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    product = (await pool.query("INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status) VALUES($1,$2,'QA roles product',1,'kg',1,'UAH','pickup','test','active') RETURNING id", [ids[0],category])).rows[0].id;
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const base = 'http://127.0.0.1:5178';
    for (const role of roles.slice(1)) {
      const page = await browser.newPage(); page.setDefaultTimeout(75000);
      page.on('response', response => { if (response.url().endsWith('/api/admin/session') && response.status() !== 200) console.log(`${role} admin session HTTP ${response.status()}`); });
      await page.goto(base + '/admin/login'); await page.locator('input[name="username"]').fill(`qa4role_${role}_${suffix}`); await page.locator('input[name="password"]').fill(password);
      await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
      const session = page.waitForResponse(r => r.url().endsWith('/api/admin/session') && r.status() === 200);
      await page.goto(`${base}/profiles/qa4role_target_${suffix}`); await session;
      if (role === 'analyst') { await page.waitForTimeout(1000); assert.equal(await page.getByText('Адміністрування', { exact: true }).count(), 0); }
      else {
        await page.getByText('Адміністрування', { exact: true }).waitFor(); const skip = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible().catch(() => false)) await skip.click();
        const detail = page.waitForResponse(r => r.url().includes(`/api/admin/users/${ids[0]}`));
        await page.getByText('Адміністрування', { exact: true }).click(); assert.equal((await detail).status(), 200);
        if (role === 'admin') await page.getByRole('button', { name: 'Тимчасово заблокувати', exact: true }).waitFor();
        else assert.equal(await page.getByRole('button', { name: 'Тимчасово заблокувати', exact: true }).count(), 0);
      }
      await page.goto(`${base}/products/${product}`);
      if (role === 'admin') { await page.getByText('Адміністрування', { exact: true }).click(); await page.getByRole('button', { name: 'Приховати', exact: true }).waitFor(); }
      else { await page.waitForTimeout(1000); assert.equal(await page.getByText('Адміністрування', { exact: true }).count(), 0); }
      await page.close(); console.log(`${role} contextual permissions`);
    }
  } finally { if (browser) await browser.close(); if (product) await pool.query('DELETE FROM products WHERE id=$1', [product]); if (ids.length) await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]); await pool.end(); }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
