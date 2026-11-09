// Real browser and API, synthetic fixtures only. Requires the isolated local test DB.
const { chromium } = require('playwright');
const { Pool } = require('pg');
const { randomBytes } = require('crypto');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const assert = require('assert/strict');
const url = process.env.ADMIN_QA_DATABASE_URL;
if (!url || new URL(url).hostname !== '127.0.0.1' || new URL(url).port !== '55433' || new URL(url).pathname !== '/part3test') throw Error('Requires isolated part3test');
const db = new Pool({ connectionString: url });
const base = 'http://127.0.0.1:5178';
const password = fs.readFileSync('docs/TEST_ACCOUNTS.local.md', 'utf8').match(/^Password: (.+)$/m)[1].trim();
(async () => {
  const suffix = randomBytes(4).toString('hex');
  const ids = []; let browser, product, requestId, report;
  const passed = [];
  try {
    const category = (await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id;
    const before = Number((await db.query('SELECT count(*) FROM users')).rows[0].count);
    for (let i = 0; i < 26; i++) {
      const name = `qa_${suffix}_${String(i).padStart(2,'0')}`;
      const row = await db.query(`INSERT INTO users(username,username_normalized,nickname,country_code,phone,password_hash,created_at)
        VALUES($1,$1,$2,'UA',$3,'disabled','2000-01-01T12:00:00Z'::timestamptz + ($4::int * interval '1 day')) RETURNING id`, [name, i === 0 ? `qa_nickname_${suffix}` : null, `+38088${String(i).padStart(7,'0')}`, i]);
      ids.push(row.rows[0].id);
    }
    product = (await db.query(`INSERT INTO products(owner_id,category_id,title,quantity,unit,price,currency,delivery_mode,geo_zone,status,created_at)
      VALUES($1,$2,$3,10,'kg',1,'UAH','pickup','test','active','2000-01-05') RETURNING id`, [ids[1], category, `QA ${suffix} product`])).rows[0].id;
    requestId = (await db.query(`INSERT INTO buy_requests(buyer_id,category_id,title,requested_quantity,unit,currency,geo_area,created_at)
      VALUES($1,$2,$3,10,'kg','UAH','test','2000-01-06') RETURNING id`, [ids[2], category, `QA ${suffix} request`])).rows[0].id;
    report = (await db.query("INSERT INTO reports(reporter_id,target_type,target_id,reason,details) VALUES($1,'product',$2,'Неправильна категорія','fixture private') RETURNING id", [ids[3],product])).rows[0].id;
    await db.query("INSERT INTO demand_subscriptions(user_id,category_id,country_code,active,created_at) VALUES($1,$2,'UA',true,'2000-01-07')", [ids[4],category]);
    browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(20000);
    await page.goto(base+'/admin/login');
    await page.locator('input[name="username"]').fill('alex'); await page.locator('input[name="password"]').fill(password);
    await page.locator('button[type="submit"]').click(); await page.waitForURL(u => !u.pathname.includes('login'));
    const api = async path => { const response = await page.request.get(base+path); assert.equal(response.status(),200,path); return response.json(); };
    const list = await api('/api/admin/users?page=1&perPage=100&sort=createdAt&order=ASC');
    assert.equal(list.total,before+26); assert.equal(list.data.length,before+26);
    const search = await api('/api/admin/users?q='+encodeURIComponent(`qa_nickname_${suffix}`)); assert.equal(search.total,1); assert.equal(search.data[0].id,ids[0]);
    const detail = await api('/api/admin/users/'+ids[0]); assert.deepEqual(detail.data.counts,{products:0,requests:0,offers:0,deals:0,reports:0});
    passed.push('DB/API totals; nickname search; old empty profile');
    const period='from=2000-01-01&to=2000-02-01';
    const dashboard = await api('/api/admin/dashboard?'+period), metrics=Object.fromEntries(dashboard.metrics.map(m=>[m.id,m.value]));
    assert.equal(metrics.users,26); assert.equal(metrics.products,1); assert.equal(metrics.requests,1); assert.equal(metrics.unansweredRequests,1); assert.equal(metrics.requestsWithDeal,0);
    const categoryReport=await api('/api/admin/analytics/categories?'+period); assert.equal(categoryReport.categories.reduce((sum,row)=>sum+row.requests,0),1);
    const subscriptions=await api('/api/admin/analytics/subscriptions?'+period); assert.equal(subscriptions.created,1); assert.equal(subscriptions.currentlyActive,1);
    const comparison=await api('/api/admin/analytics/comparison?'+period); assert.equal(comparison.metrics.find(m=>m.id==='users').current,26);
    for (const path of ['dashboard','categories','comparison','subscriptions']) { const csv=await page.request.get(base+'/api/admin/analytics/'+path+'.csv?'+period); assert.equal(csv.status(),200); assert.match(csv.headers()['content-type'],/text\/csv/); }
    const roles=await api('/api/admin/session'); assert.ok(roles.roles.includes('super_admin')); assert.ok(roles.permissions.includes('roles.manage'));
    const regularPassword='Aa9'+randomBytes(18).toString('hex');
    await db.query('UPDATE users SET password_hash=$2 WHERE id=$1',[ids[5],await bcrypt.hash(regularPassword,10)]);
    const ordinary=await browser.newContext();
    const regularLogin=await ordinary.request.post(base+'/api/auth/login',{data:{username:`qa_${suffix}_05`,password:regularPassword}}); assert.equal(regularLogin.status(),200);
    assert.equal((await ordinary.request.get(base+'/api/admin/users')).status(),403); await ordinary.close();
    await page.goto(base+'/admin/roles'); await page.getByRole('textbox',{name:'UUID користувача'}).fill(roles.user.id);
    await page.getByRole('button',{name:'Перевірити доступ'}).click(); await page.getByText('Super Admin · Без строку',{exact:true}).waitFor();
    passed.push('real ordinary-user denial and owner role grants in UI');
    passed.push('dashboard, funnel, categories, subscriptions, period comparison and CSV from fixtures');
    await page.goto(base+'/admin/users');
    await page.getByText(`Усього зареєстрованих користувачів: ${before+26}`,{exact:true}).waitFor();
    const buttons=page.locator('.MuiTablePagination-actions button'); await buttons.last().click();
    await page.getByText(/11–20 із 28/).waitFor();
    const sortResponse=page.waitForResponse(r=>r.url().includes('/api/admin/users?') && new URL(r.url()).searchParams.get('sort')==='username');
    await page.getByRole('columnheader',{name:'Логін'}).getByRole('button').click(); const sortedResponse=await sortResponse; assert.equal(sortedResponse.status(),200);
    const sorted=(await sortedResponse.json()).data.map(row=>row.username); assert.ok(sorted.every((name,index)=>index===0 || sorted[index-1] <= name));
    passed.push('UI total, pagination and username sort');
    const uiSearch=page.getByRole('textbox',{name:'Пошук за ID або назвою'});
    await uiSearch.fill(`qa_nickname_${suffix}`); await page.getByText(`qa_${suffix}_00`,{exact:true}).first().waitFor();
    await page.getByText('Знайдено за поточними умовами: 1',{exact:true}).waitFor();
    await uiSearch.fill('no_such_fixture_7c0f'); await page.getByText('Користувачів за цими умовами не знайдено.',{exact:true}).waitFor();
    passed.push('nickname search, filter explanation and empty state');
    for (const width of [390,768,1280]) {
      await page.setViewportSize({width,height:900}); await page.goto(base+'/admin/users');
      const input=page.getByRole('textbox',{name:'Пошук за ID або назвою'}); await input.waitFor();
      await input.fill(`qa_${suffix}_00`); await page.getByText(`qa_${suffix}_00`,{exact:true}).first().waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      await page.reload(); await page.getByText(`qa_${suffix}_00`,{exact:true}).first().waitFor();
      passed.push(`users search/reload ${width}`);
    }
    await page.goto(base+'/admin/users/'+ids[0]+'/show');
    await page.getByRole('button',{name:'Тимчасово заблокувати',exact:true}).click();
    await page.getByRole('combobox',{name:'Причина рішення'}).click(); await page.getByRole('option',{name:'Порушення правил',exact:true}).click();
    const future = new Date(Date.now()+3600000); const local = new Date(future.getTime()-future.getTimezoneOffset()*60000).toISOString().slice(0,16);
    await page.locator('input[type="datetime-local"]').fill(local); await page.getByRole('button',{name:'Перевірити рішення'}).click();
    let response=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().method()==='POST'); await page.getByRole('button',{name:'Підтвердити',exact:true}).click(); assert.equal((await response).status(),200);
    await page.getByText('Рішення збережено в журналі',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Розблокувати',exact:true}).click(); await page.getByRole('combobox',{name:'Причина рішення'}).click(); await page.getByRole('option',{name:'Виправлення помилкового рішення',exact:true}).click();
    await page.getByRole('button',{name:'Перевірити рішення'}).click(); response=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().method()==='POST'); await page.getByRole('button',{name:'Підтвердити',exact:true}).click(); assert.equal((await response).status(),200);
    passed.push('user restrict/unrestrict through UI');
    await page.goto(base+`/admin/moderation/${report}/show`);
    for(const [action,reason] of [['Взяти на розгляд','Перевірку завершено'],['Відхилити скаргу','Недостатньо доказів']]) {
      await page.getByRole('button',{name:action,exact:true}).click(); await page.getByRole('combobox',{name:'Причина рішення'}).click(); await page.getByRole('option',{name:reason,exact:true}).click(); await page.getByRole('button',{name:'Перевірити рішення'}).click();
      response=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().method()==='POST'); await page.getByRole('button',{name:'Підтвердити',exact:true}).click(); assert.equal((await response).status(),200); await page.getByText('Рішення збережено в журналі',{exact:true}).waitFor();
    }
    const moderation=await api('/api/admin/moderation/'+report); assert.equal(moderation.data.status,'dismissed'); assert.ok(moderation.data.history.length>=2);
    passed.push('moderation review, decision and history through UI');
    for (const [resource,id] of [['products',product],['requests',requestId]]) {
      await page.goto(base+`/admin/${resource}/${id}/show`);
      for (const [action,reason] of [['Приховати','Порушення правил'],['Відновити','Виправлення помилкового рішення']]) {
        await page.getByRole('button',{name:action,exact:true}).click(); await page.getByRole('combobox',{name:'Причина рішення'}).click(); await page.getByRole('option',{name:reason,exact:true}).click(); await page.getByRole('button',{name:'Перевірити рішення'}).click();
        response=page.waitForResponse(r=>r.url().endsWith('/actions')&&r.request().method()==='POST'); await page.getByRole('button',{name:'Підтвердити',exact:true}).click(); assert.equal((await response).status(),200); await page.getByText('Рішення збережено в журналі',{exact:true}).waitFor();
      }
      passed.push(`${resource} hide/restore through UI`);
    }
    const states=await db.query('SELECT (SELECT status FROM products WHERE id=$1) AS product_status,(SELECT status FROM buy_requests WHERE id=$2) AS request_status',[product,requestId]);
    assert.equal(states.rows[0].product_status,'active'); assert.equal(states.rows[0].request_status,'open');
    const audit=await db.query("SELECT action,actor_id,metadata->>'reason' AS reason,metadata->>'result' AS result FROM audit_logs WHERE entity_id=ANY($1::uuid[]) AND action LIKE 'admin.%'",[[ids[0],product,requestId,report]]);
    for (const action of ['admin.users.restrict','admin.users.unrestrict','admin.products.hide','admin.products.restore','admin.requests.hide','admin.requests.restore','admin.moderation.under_review','admin.moderation.dismissed']) {
      const entry=audit.rows.find(row=>row.action===action); assert.ok(entry,action); assert.equal(entry.actor_id,roles.user.id); assert.equal(entry.result,'success'); assert.ok(entry.reason);
    }
    passed.push('business statuses and audit');
    console.log(JSON.stringify({before,after:before+26,passed}));
  } finally {
    if(browser) await browser.close();
    if (report) await db.query('DELETE FROM reports WHERE id=$1',[report]);
    if (product || requestId || ids.length) await db.query("DELETE FROM audit_logs WHERE entity_id=ANY($1::uuid[]) AND action LIKE 'admin.%'",[[...ids,...[product,requestId,report].filter(Boolean)]]);
    if(requestId) await db.query('DELETE FROM buy_requests WHERE id=$1',[requestId]);
    if(product) await db.query('DELETE FROM products WHERE id=$1',[product]);
    if(ids.length) await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[ids]);
    await db.end();
  }
})().catch(error=>{ console.error(error.stack); process.exitCode=1; });
