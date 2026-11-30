import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires guarded QA environment')
test('new product can use a point in another city', async ({ browser }) => {
  test.setTimeout(180000)
  const account = readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g, '\n').split('## Hybrid\n')[1].split('\n## ')[0]
  const username = account.match(/Username: (.+)/)![1].trim(), password = account.match(/Password: (.+)/)![1].trim()
  const context = await browser.newContext({ baseURL: process.env.E2E_BASE_URL, viewport: { width: Number(process.env.SINGLE_POINT_QA_WIDTH ?? 1280), height: 900 } })
  await verifyQaIsolation(context.request)
  expect((await context.request.post('/api/auth/login', { data: { username, password } })).status()).toBe(200)
  const profile = await context.request.patch('/api/profile/me', { data: { location: 'Рівне', settlementCode: 'UA56060470010041018', mapLocation: { mode: 'pin', latitude: 50.6199, longitude: 26.2516, consent: true } } })
  expect(profile.status()).toBe(200)
  const category = ((await (await context.request.get('/api/categories')).json()).categories as { code: string; name: string }[]).find(item => item.code === 'grains')!
  const page = await context.newPage(); page.setDefaultTimeout(60000)
  try {
    await page.goto('/my/products/new')
    const title = `QA інше місто ${Date.now()}`
    await page.getByLabel('Назва товару').fill(title)
    const categories = page.getByRole('combobox', { name: 'Пошук або вибір категорії' }); await categories.fill(category.name)
    await expect(page.getByRole('option', { name: new RegExp(category.name) }).first()).toBeVisible()
    const skip = page.getByRole('button', { name: 'Пропустити вступ' }); if (await skip.isVisible()) { await skip.click(); await categories.fill(category.name) }
    await page.getByRole('option', { name: new RegExp(category.name) }).first().click()
    await page.getByLabel('Кількість').fill('3'); await page.getByLabel('Ціна за одиницю').fill('10')
    const location = page.locator('[data-guide="listing-location"]'), map = location.locator('.profile-point-picker')
    await expect(location.getByRole('status').last()).toContainText('Точку для мапи визначено')
    await location.getByRole('combobox', { name: 'Місце цього оголошення' }).selectOption('pin')
    for (let i=12; i>10; i--) { await map.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(350) }
    const project = (lat: number, lon: number) => { const scale=256*2**10, r=lat*Math.PI/180; return { x:scale*(lon+180)/360, y:scale*(1-Math.asinh(Math.tan(r))/Math.PI)/2 } }
    const from=project(50.6199,26.2516), to=project(50.5206,26.2425), box=(await map.boundingBox())!
    await map.click({ position: { x:box.width/2+to.x-from.x, y:box.height/2+to.y-from.y } })
    const city=location.getByRole('combobox', { name:'Публічний населений пункт' }); await city.fill('Здолбунів'); await location.getByRole('option', { name:/місто, Здолбунів/ }).first().click()
    await expect(location.locator('strong')).toContainText('Здолбунів')
    await location.getByRole('checkbox', { name:/автоматично визначити місто неможливо/ }).check()
    await page.getByRole('checkbox', { name:'Самовивіз', exact:true }).check(); await page.getByRole('checkbox', { name:'Доставка продавцем', exact:true }).check()
    await expect(page.locator('.profile-point-picker')).toHaveCount(1)
    const posted=page.waitForResponse(r=>r.url().endsWith('/api/products') && r.request().method()==='POST')
    await page.getByRole('button', { name:'Опублікувати товар' }).click(); const response=await posted; expect(response.status(),await response.text()).toBe(201)
    const product=(await response.json()).product; expect(product.settlement.name).toBe('Здолбунів'); expect(product.coordinates.latitude).toBeCloseTo(50.5206,2)
    expect(product.deliveryOptions.filter((o:{method:string})=>['SELF_PICKUP','SELLER_DELIVERY'].includes(o.method)).every((o:{useListingPoint?:boolean})=>o.useListingPoint)).toBe(true)
    const results=await context.request.get(`/api/map/markers?latitude=50.5206&longitude=26.2425&radiusKm=5&nearby=true`)
    expect((await results.json()).markers.map((item:{id:string})=>item.id)).toContain(product.id)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name:'Редагувати товар' }).click(); await expect(page.locator('[data-guide="listing-location"] .profile-point-picker')).toHaveCount(1)
    expect((await (await context.request.get(`/api/products/${product.id}`)).json()).product.coordinates).toEqual(product.coordinates)
    await expect(page.locator('[data-guide="listing-location"] strong')).toContainText('Здолбунів')
    const editLocation = page.locator('[data-guide="listing-location"]'), editMap = editLocation.locator('.profile-point-picker')
    for (let i=16; i>8; i--) { await editMap.locator('.leaflet-control-zoom-out').click(); await page.waitForTimeout(200) }
    const project9 = (lat: number, lon: number) => { const scale=256*2**8, r=lat*Math.PI/180; return { x:scale*(lon+180)/360, y:scale*(1-Math.asinh(Math.tan(r))/Math.PI)/2 } }
    const start=project9(product.coordinates.latitude,product.coordinates.longitude), end=project9(50.4166,25.734), editBox=(await editMap.boundingBox())!
    await editMap.click({ position: { x:editBox.width/2+end.x-start.x, y:editBox.height/2+end.y-start.y } })
    const editCity=editLocation.getByRole('combobox', { name:'Публічний населений пункт' }); await editCity.fill('Дубно'); await editLocation.getByRole('option', { name:/місто, Дубно/ }).first().click()
    await expect(editLocation.locator('strong')).toContainText('Дубно')
    await editLocation.getByRole('checkbox', { name:/автоматично визначити місто неможливо/ }).check()
    const update=page.waitForResponse(r=>r.url().endsWith(`/api/products/${product.id}`) && r.request().method()==='PATCH')
    await page.getByRole('button', { name:'Зберегти зміни' }).click(); const saved=await update; expect(saved.status(),await saved.text()).toBe(200)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name:'Редагувати товар' }).click()
    await expect(page.locator('[data-guide="listing-location"] strong')).toContainText('Дубно')
    const changedProfile = await context.request.patch('/api/profile/me', { data: { location: 'Здолбунів', settlementCode: 'UA56060250010051586', mapLocation: { mode: 'pin', latitude: 50.5206, longitude: 26.2425, consent: true } } })
    expect(changedProfile.status()).toBe(200)
    await page.goto(`/products/${product.id}`); await page.getByRole('button', { name:'Редагувати товар' }).click()
    await expect(page.locator('[data-guide="listing-location"] strong')).toContainText('Дубно')

  } finally { await context.close() }
})
