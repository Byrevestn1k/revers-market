import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires guarded QA environment')
test('new request uses selected city in all location labels', async ({ browser }) => {
  test.setTimeout(180000)
  const account=readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g,'\n').split('## Hybrid\n')[1].split('\n## ')[0]
  const username=account.match(/Username: (.+)/)![1].trim(), password=account.match(/Password: (.+)/)![1].trim()
  const context=await browser.newContext({ baseURL:process.env.E2E_BASE_URL, viewport:{ width:Number(process.env.SINGLE_POINT_QA_WIDTH ?? 1280), height:900 } })
  await verifyQaIsolation(context.request)
  expect((await context.request.post('/api/auth/login',{data:{username,password}})).status()).toBe(200)
  expect((await context.request.patch('/api/profile/me',{data:{location:'Рівне',settlementCode:'UA56060470010041018',mapLocation:{mode:'pin',latitude:50.6199,longitude:26.2516,consent:true}}})).status()).toBe(200)
  const category=((await (await context.request.get('/api/categories')).json()).categories as {code:string;name:string}[]).find(item=>item.code==='grains')!
  const page=await context.newPage(); page.setDefaultTimeout(60000)
  try {
    await page.goto('/my/requests/new')
    const skip=page.getByRole('button',{name:'Пропустити вступ'}); if(await skip.isVisible()) await skip.click()
    const title=`QA назва запиту ${Date.now()}`; await page.getByLabel('Назва товару').fill(title)
    const categories=page.getByRole('combobox',{name:'Пошук або вибір категорії'}); await categories.fill(category.name)
    await expect(page.getByRole('option',{name:new RegExp(category.name)}).first()).toBeVisible()
    if(await skip.isVisible()){await skip.click();await categories.fill(category.name)}
    await page.getByRole('option',{name:new RegExp(category.name)}).first().click()
    await page.getByLabel('Кількість').fill('3')
    const section=page.locator('[data-guide="listing-location"]'), map=section.locator('.profile-point-picker')
    await expect(section.getByRole('status').last()).toContainText('Точку для мапи визначено')
    await section.getByRole('combobox',{name:'Місце цього оголошення'}).selectOption('pin')
    for(let i=12;i>10;i--) {await map.locator('.leaflet-control-zoom-out').click();await page.waitForTimeout(250)}
    const project=(lat:number,lon:number)=>{const scale=256*2**10,r=lat*Math.PI/180;return{x:scale*(lon+180)/360,y:scale*(1-Math.asinh(Math.tan(r))/Math.PI)/2}}
    const from=project(50.6199,26.2516),to=project(50.5206,26.2425),box=(await map.boundingBox())!
    await map.click({position:{x:box.width/2+to.x-from.x,y:box.height/2+to.y-from.y}})
    const city=section.getByRole('combobox',{name:'Публічний населений пункт'});await city.fill('Здолбунів');await section.getByRole('option',{name:/місто, Здолбунів/}).first().click()
    await expect(section.locator('strong')).toContainText('Здолбунів')
    await section.getByRole('checkbox',{name:/автоматично визначити місто неможливо/}).check()
    await page.getByRole('checkbox',{name:'Доставка продавцем',exact:true}).check()
    await expect(page.locator('.delivery-destination')).toContainText('Здолбунів')
    await expect(page.locator('.profile-point-picker')).toHaveCount(1)
    const response=page.waitForResponse(r=>r.url().endsWith('/api/buy-requests')&&r.request().method()==='POST')
    await page.getByRole('button',{name:'Опублікувати запит'}).click();const saved=await response;expect(saved.status(),await saved.text()).toBe(201)
    const listing=(await saved.json()).buyRequest;expect(listing.settlement.name).toBe('Здолбунів')
    await page.goto('/my/requests');await page.locator('.buy-request-card').filter({hasText:title}).getByRole('button',{name:'Редагувати',exact:true}).click()
    const dialog=page.getByRole('dialog',{name:'Редагувати запит'})
    await expect(dialog.locator('[data-guide="listing-location"] strong')).toContainText('Здолбунів')
    await expect(dialog.locator('.delivery-destination')).toContainText('Здолбунів')
    await dialog.getByLabel('Опис', { exact: true }).fill('Оновлений тестовий опис')
    const updated=page.waitForResponse(r=>r.url().endsWith(`/api/buy-requests/${listing.id}`)&&r.request().method()==='PATCH')
    await dialog.getByRole('button',{name:'Зберегти',exact:true}).click()
    const edit=await updated;expect(edit.status(),await edit.text()).toBe(200)
  } finally {await context.close()}
})
