// Targeted Chromium check: contextual admin controls remain usable while help is open.
const { chromium } = require('playwright');
const { Pool } = require('pg');
const fs = require('fs');
const assert = require('node:assert/strict');

const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/navpaky_admin_integration_20261110') throw new Error('Requires isolated integration QA database');
const accounts = fs.readFileSync('../docs/TEST_ACCOUNTS.local.md', 'utf8');
const account = accounts.split('## Seller B')[1].split('\n## ')[0];
const username = account.match(/^Username:\s*(.+)$/m)[1].trim();
const password = account.match(/^Password:\s*(.+)$/m)[1].trim();
const db = new Pool({ connectionString: url });
const base = 'http://127.0.0.1:5193';

(async () => {
  let browser;
  try {
    const product = (await db.query("SELECT p.id FROM products p JOIN users u ON u.id=p.owner_id WHERE u.username_normalized='qa_buyer_a' AND p.status='active' AND NOT p.moderation_hidden LIMIT 1")).rows[0];
    const request = (await db.query("SELECT r.id FROM buy_requests r JOIN users u ON u.id=r.buyer_id WHERE u.username_normalized='qa_buyer_a' AND r.status='open' AND NOT r.moderation_hidden LIMIT 1")).rows[0];
    assert(product && request, 'QA listings not available');
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    page.on('dialog', dialog => dialog.accept());
    await page.addInitScript(() => { localStorage.setItem('deshchotreba-onboarding-v1', 'done'); localStorage.setItem('pwa-install-dismissed', '1'); });
    await page.goto(`${base}/admin/login`, { waitUntil: 'domcontentloaded' });
    await page.locator('input[name=username]').fill(username);
    await page.locator('input[name=password]').fill(password);
    const login = page.waitForResponse(response => response.url().includes('/api/auth/login') && response.request().method() === 'POST');
    await page.locator('button[type=submit]').click();
    assert.equal((await login).status(), 200);
    await page.getByText('ДещоТреба · Адміністрування', { exact: true }).first().waitFor();
    console.log('QA admin login PASS');

    for (const width of process.env.QA_SHORT_ONLY === '1' ? [320] : process.env.QA_GUIDE_ONLY === '1' ? [320, 390] : [320, 390, 1280]) {
      await page.setViewportSize({ width, height: process.env.QA_SHORT_ONLY === '1' ? 568 : 900 });
      if (process.env.QA_GUIDE_ONLY !== '1') for (const [path, action] of [[`/products/${product.id}`, 'Приховати'], [`/buy-requests/${request.id}`, 'Приховати'], ['/profiles/qa_buyer_a', 'Тимчасово заблокувати']]) {
        console.log(`Checking ${path.split('/')[1]} ${width}`);
        await page.goto(base + path, { waitUntil: 'domcontentloaded' });
        const admin = page.locator('.context-admin-tools summary');
        await admin.waitFor();
        await page.getByRole('button', { name: 'Центр допомоги' }).first().click();
        const help = page.locator('aside[aria-label="Центр допомоги"]');
        await help.waitFor();
        await admin.click();
        assert.equal(await page.locator('.context-admin-tools details').getAttribute('open'), '');
        await page.getByRole('button', { name: action, exact: true }).click();
        const dialog = page.locator('dialog[open]');
        await dialog.getByLabel('Причина рішення').selectOption('policy_violation');
        await dialog.getByRole('button', { name: 'Скасувати' }).click();
        await help.getByLabel('Пошук у запитаннях').fill('доставка');
        assert.equal(await help.getByLabel('Пошук у запитаннях').inputValue(), 'доставка');
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${path} ${width}: overflow`);
        await help.getByLabel('Закрити допомогу').click();
        console.log(`${path.split('/')[1]} ${width}: help, admin menu, dialog, help search PASS`);
      }
      if (width < 768) {
        await page.goto(`${base}/my/products/new`, { waitUntil: 'domcontentloaded' });
        const title = page.locator('form.listing-form input[name=title]');
        await title.fill('QA перевірка підказок');
        await page.getByRole('button', { name: 'Центр допомоги' }).first().click();
        await page.getByRole('button', { name: 'Допомога на цій сторінці' }).click();
        const guide = page.getByLabel('Покрокові підказки');
        await guide.waitFor();
        assert((await page.locator('[data-guide=listing-basics]').getAttribute('class')).includes('help-target'));
        await guide.getByRole('button', { name: 'Далі', exact: true }).click();
        await guide.getByRole('button', { name: 'Назад', exact: true }).click();
        assert.equal(await title.inputValue(), 'QA перевірка підказок');
        await guide.getByRole('button', { name: 'Завершити навчання' }).click();
        await page.getByLabel('Закрити допомогу').click();
        assert(await page.locator('.mobile-nav').isVisible());
        await page.locator('.mobile-nav').getByRole('button', { name: 'Кабінет' }).click();
        await page.locator('.cabinet-view').waitFor();
        console.log(`guided help and mobile navigation ${width} PASS`);
      }
    }
    await Promise.race([context.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
  } catch (error) {
    console.error(error.stack);
    process.exitCode = 1;
  } finally {
    if (browser) await Promise.race([browser.close(), new Promise(resolve => setTimeout(resolve, 5000))]);
    await db.end();
  }
})().catch(error => { console.error(error.stack); process.exitCode = 1; });
