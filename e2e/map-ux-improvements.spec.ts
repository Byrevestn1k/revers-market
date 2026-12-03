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
      await layout.getByRole('button',{name:'Сховати фільтри'}).click();await expect(layout.locator('.map-search-controls')).toBeHidden()
      await expect(layout.getByRole('complementary',{name:'Результати пошуку на мапі'})).toBeVisible()
      await layout.getByRole('button',{name:'↙ Згорнути'}).click()
    }
  } finally {await context.close()}
})

test('large seller group is navigable using keyboard and direct pages', async ({browser}) => {
  test.setTimeout(180000)
  const account=credentials(),context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width:Number(process.env.MAP_GROUP_QA_WIDTH ?? 1280),height:900}})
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
    const skip=page.getByRole('button',{name:'Пропустити вступ'}), submit=page.getByRole('region',{name:'Єдиний пошук на мапі'}).getByRole('button',{name:'Знайти',exact:true})
    await expect(submit).toBeEnabled({timeout:60000});if(await skip.isVisible())await skip.click()
    await expect(page.locator('.map-search-hint').filter({hasText:'Зараз застосовано'})).toContainText('Рівне',{timeout:60000})
    const city=page.getByRole('combobox',{name:'Населений пункт'});await city.click();await page.getByRole('option',{name:'Уся Україна'}).click()
    await page.getByRole('searchbox',{name:/Пошук товару/}).fill(name);await submit.click()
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
    await pages.selectOption('1');await page.locator('.map-result-list .map-result').first().click()
    const preview=page.locator('.map-listing-preview');await expect(preview).toBeVisible()
    const firstTitle=await preview.locator('h3').innerText()
    await page.locator('.map-result-list .map-result').nth(1).click();await expect(preview.locator('h3')).not.toHaveText(firstTitle)
    await page.locator('.map-listing-preview').getByRole('button',{name:/Відкрити товар/}).click()
    await expect(page).toHaveURL(/\/products\//);await page.goBack()
    await expect(page.getByRole('searchbox',{name:/Пошук товару/})).toHaveValue(name)
  } finally {if(ids.length) await db.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[ids]);await db.end();await context.close()}
})
