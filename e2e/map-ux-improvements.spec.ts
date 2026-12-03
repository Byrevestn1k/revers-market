import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires isolated QA database')
const credentials = () => {
  const account=readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g,'\n').split('## Hybrid\n')[1].split('\n## ')[0]
  return { username:account.match(/Username: (.+)/)![1].trim(), password:account.match(/Password: (.+)/)![1].trim() }
}
test('mobile expanded map keeps search and results accessible', async ({browser}) => {
  test.setTimeout(180000)
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL})
  await verifyQaIsolation(context.request);expect((await context.request.post('/api/auth/login',{data:credentials()})).status()).toBe(200)
  const page=await context.newPage()
  try {
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:850});await page.goto('/discover')
      const skip=page.getByRole('button',{name:'Пропустити вступ'}); if(await skip.isVisible())await skip.click()
      const expand=page.getByRole('button',{name:'⛶ Розгорнути'});await expect(expand).toBeVisible();if(await skip.isVisible())await skip.click();await expand.click()
      const layout=page.locator('.map-layout-expanded'), toggle=layout.getByRole('button',{name:'Пошук і фільтри'})
      await expect(toggle).toBeVisible();await expect(layout.locator('.map-search-controls')).toBeHidden()
      const map=layout.locator('.map-canvas');const box=await map.boundingBox();expect(box && box.height).toBeGreaterThan(340)
      const toggleBox=(await toggle.boundingBox())!;expect(toggleBox.y+toggleBox.height).toBeLessThanOrEqual(box!.y+1)
      await layout.getByRole('button',{name:'Zoom in'}).click();await layout.getByRole('button',{name:'Zoom out'}).click()
      await page.mouse.move(box!.x+box!.width/2,box!.y+box!.height/2);await page.mouse.down();await page.mouse.move(box!.x+box!.width/2+25,box!.y+box!.height/2+15,{steps:4});await page.mouse.up()
      await toggle.click();await expect(layout.getByRole('group',{name:'Режим пошуку'})).toBeVisible()
      await layout.getByRole('button',{name:'Поруч із точкою'}).click();await expect(layout.getByRole('button',{name:'Знайти поруч'})).toBeVisible()
      await expect(layout.getByRole('combobox',{name:'Населений пункт'})).toHaveCount(0)
      await layout.getByRole('button',{name:'Місто або область'}).click();await expect(layout.getByRole('combobox',{name:'Населений пункт'})).toBeVisible()
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true)
      await layout.getByRole('button',{name:'Закрити параметри'}).click();await expect(layout.locator('.map-search-controls')).toBeHidden()
      await expect(layout.getByRole('complementary',{name:'Результати пошуку на мапі'})).toBeVisible()
      await layout.getByRole('button',{name:'↙ Згорнути'}).click()
    }
  } finally {await context.close()}
})

test('large seller group is navigable using keyboard and direct pages', async ({browser}) => {
  test.setTimeout(180000)
  const width=Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)
  const account=credentials(),context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width,height:900},isMobile:width<=760,hasTouch:width<=760})
  await verifyQaIsolation(context.request);expect((await context.request.post('/api/auth/login',{data:account})).status()).toBe(200)
  const code='UA56060470010041018',point={latitude:50.6199,longitude:26.2516}
  expect((await context.request.patch('/api/profile/me',{data:{location:'Рівне',settlementCode:code,mapLocation:{mode:'pin',...point,consent:true}}})).status()).toBe(200)
  const db=new Client({connectionString:process.env.DATABASE_URL});await db.connect();let ids:string[]=[]
  try {
    const user=(await db.query('SELECT id FROM users WHERE username_normalized=$1',[account.username.toLowerCase()])).rows[0].id
    const category=(await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
    const name=`QA group ${Date.now()}`
    const inserted=await db.query("INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) SELECT $1,$2,$3 || ' ' || n,'QA',1,'kg',10,'UAH','pickup','Рівне','active',ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,$4,'Рівне','owner' FROM generate_series(1,105) n RETURNING id",[user,category,name,code]);ids=inserted.rows.map(row=>row.id)
    const other=await db.query("INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) SELECT $1,$2,$3 || ' інша область ' || n,'QA',1,'kg',10,'UAH','pickup','Луцьк','active',ST_SetSRID(ST_MakePoint(25.325,50.747),4326)::geography,'UA07080170010083384','Луцьк','owner' FROM generate_series(1,2) n RETURNING id",[user,category,name]);ids.push(...other.rows.map(row=>row.id))
    const activeCount=(await (await context.request.get('/api/profile/me')).json()).profile.statistics.listingsCount
    const page=await context.newPage();page.setDefaultTimeout(60000);await page.goto('/discover')
    const skip=page.getByRole('button',{name:'Пропустити вступ'}), submit=page.locator('.map-search-controls .map-search-row button[type="submit"]')
    if(Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)<=760) { const params=page.getByRole('button',{name:'Параметри',exact:true});await expect(params).toBeVisible({timeout:60000});if(await skip.isVisible())await skip.click();await params.click() }
    await expect(submit).toBeEnabled({timeout:60000});if(await skip.isVisible())await skip.click()
    await expect(page.locator('.map-search-hint').filter({hasText:'Зараз застосовано'})).toContainText('Рівне',{timeout:60000})
    const city=page.getByRole('combobox',{name:'Населений пункт'});await city.click();await page.getByRole('option',{name:'Уся Україна'}).click()
    await page.getByRole('searchbox',{name:/Пошук товару/}).fill(name)
    if(Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)<=760) await page.getByRole('button',{name:'Застосувати',exact:true}).click(); else await submit.click()
    await expect(page.locator('.map-result-count')).toContainText('107 результатів', {timeout:60000})

    const seller=page.locator('.map-adaptive-wrap[role="button"]').and(page.getByRole('button',{name:/105 товарів/})).first()
    const territory=page.locator('.map-geo-wrap[role="button"]').filter({hasText:'105'}).first()
    await expect(territory.or(seller).first()).toBeVisible({timeout:60000})
    if(await territory.isVisible()){await territory.focus();await page.keyboard.press('Enter')}
    else {await seller.focus();await page.keyboard.press('Space')}
    await expect(page.locator('.map-result-count')).toContainText('У вибраній групі: 105 із 105')
    const notice=page.getByRole('region',{name:'Велика група оголошень'});await expect(notice).toContainText('У цього продавця 105 оголошень')
    await expect(notice.getByRole('button',{name:'Профіль продавця'})).toBeVisible()
    await notice.getByRole('button',{name:'Переглянути товари'}).click()
    await expect(page.locator('.market-section-title span')).toHaveText(/107 оголошень у всіх територіальних групах|105 товарів/)
    await expect(page.locator('.map-seller-profile')).toContainText(account.username)
    await expect(page.locator('.map-seller-profile')).toContainText(`${activeCount} оголошень`)
    const pages=page.getByRole('combobox',{name:'Сторінка оголошень'});await expect(pages).toBeVisible()
    const titles:string[]=[]
    for(let n=1;n<=6;n++){await pages.selectOption(String(n));const current=await page.locator('.map-result-list .map-result strong').allTextContents();titles.push(...current)}
    expect(titles).toHaveLength(105);expect(new Set(titles).size).toBe(105)
    expect(new Set(titles)).toEqual(new Set(Array.from({length:105},(_,i)=>`${name} ${i+1}`)))
    await pages.selectOption('1')
    if(Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)<=760) {
      const list=page.locator('.map-result-list');await list.scrollIntoViewIfNeeded();const rect=(await list.boundingBox())!
      const cdp=await context.newCDPSession(page)
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x+rect.width*.8,y:rect.y+40}]})
      for(let step=1;step<=5;step++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+rect.width*(.8-.12*step),y:rect.y+40}]})
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
      await expect.poll(()=>list.evaluate(element=>element.scrollLeft)).toBeGreaterThan(0)
      await page.getByRole('button',{name:'Наступні результати'}).click()
      await expect.poll(()=>page.locator('.map-result-list').evaluate(element=>element.scrollLeft)).toBeGreaterThan(0)
      await page.locator('.map-result-list .map-result').nth(2).click()
    } else await page.locator('.map-result-list .map-result').first().click()
    if(Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)>760) {
      const preview=page.locator('.map-listing-preview');await expect(preview).toBeVisible()
      const firstTitle=await preview.locator('h3').innerText()
      await page.locator('.map-result-list .map-result').nth(1).click();await expect(preview.locator('h3')).not.toHaveText(firstTitle)
      await page.locator('.map-listing-preview').getByRole('button',{name:/Відкрити товар/}).click()
    }
    await expect(page).toHaveURL(/\/products\//);await page.goBack()
    if(Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280)<=760) {
      await expect(page.getByPlaceholder('Що шукаєте?')).toHaveValue(name)
      await expect(page.locator('.map-result-count')).toContainText('105 із 105',{timeout:60000})
      await expect.poll(()=>page.locator('.map-result-list').evaluate(element=>element.scrollLeft),{timeout:30000}).toBeGreaterThan(0)
    }
    else await expect(page.getByRole('searchbox',{name:/Пошук товару/})).toHaveValue(name)
  } finally {if(ids.length) await db.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[ids]);await db.end();await context.close()}
})

test('large group with several authors explains the list without selecting a seller', async ({browser}) => {
  test.setTimeout(120000)
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width:390,height:900},isMobile:true,hasTouch:true})
  await verifyQaIsolation(context.request)
  const db=new Client({connectionString:process.env.DATABASE_URL});await db.connect();let ids:string[]=[]
  try {
    const owners=(await db.query('SELECT id FROM users ORDER BY id LIMIT 2')).rows;expect(owners).toHaveLength(2)
    const category=(await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
    const name=`QA multi group ${Date.now()}`
    const inserted=await db.query("INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) SELECT CASE WHEN n%2=0 THEN $1::uuid ELSE $2::uuid END,$3,$4||' '||n,'QA',1,'kg',10,'UAH','pickup','Рівне','active',ST_SetSRID(ST_MakePoint(26.2516,50.6199),4326)::geography,'UA56060470010041018','Рівне','owner' FROM generate_series(1,102) n RETURNING id",[owners[0].id,owners[1].id,category,name]);ids=inserted.rows.map(row=>row.id)
    const page=await context.newPage()
    await page.route('**/api/map/markers?**',route=>{const url=new URL(route.request().url());url.searchParams.set('q',name);return route.continue({url:url.toString()})})
    await page.goto('/discover');const skip=page.getByRole('button',{name:'Пропустити вступ'});if(await skip.isVisible())await skip.click()
    const group=page.locator('.map-geo-wrap[role="button"]').first();await expect(group).toBeVisible({timeout:60000});if(await skip.isVisible())await skip.click();await group.press('Enter')
    const notice=page.getByRole('region',{name:'Велика група оголошень'});await expect(notice).toContainText('У цій групі 102 оголошень',{timeout:60000})
    await expect(notice.getByRole('button',{name:'Профіль продавця'})).toHaveCount(0)
    await expect(notice.getByRole('button',{name:'Переглянути результати'})).toBeVisible()
    await expect(page.locator('.map-result-count')).toContainText('102 із 102')
  } finally {if(ids.length)await db.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[ids]);await db.end();await context.close()}
})
