import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires isolated QA database')
test('map preserves filters, supports keyboard markers and disambiguates Dubno', async ({ browser }) => {
  test.setTimeout(180000)
  const account=readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g,'\n').split('## Hybrid\n')[1].split('\n## ')[0]
  const username=account.match(/Username: (.+)/)![1].trim(), password=account.match(/Password: (.+)/)![1].trim()
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width:Number(process.env.MAP_QA_WIDTH ?? 1280),height:900}})
  await verifyQaIsolation(context.request)
  expect((await context.request.post('/api/auth/login',{data:{username,password}})).status()).toBe(200)
  const code='UA56060470010041018',point={latitude:50.6199,longitude:26.2516}
  expect((await context.request.patch('/api/profile/me',{data:{location:'Рівне',settlementCode:code,mapLocation:{mode:'pin',...point,consent:true}}})).status()).toBe(200)
  const before=(await (await context.request.get('/api/profile/me')).json()).profile.statistics.listingsCount
  const category=((await (await context.request.get('/api/categories')).json()).categories as {code:string;id:string}[]).find(item=>item.code==='grains')!
  const title=`QA карта ${Date.now()}`
  const posted=await context.request.post('/api/products',{data:{categoryId:category.id,title,quantity:3,unit:'kg',price:10,currency:'UAH',deliveryMode:'pickup',deliveryOptions:[{method:'SELF_PICKUP'}],geoZone:'Рівне',status:'active',publicLocation:{...point,settlementCode:code,confirmCity:true}}})
  expect(posted.status(),await posted.text()).toBe(201)
  expect((await (await context.request.get('/api/profile/me')).json()).profile.statistics.listingsCount).toBe(before+1)
  const page=await context.newPage()
  await page.route('https://geocode.search.hereapi.com/v1/geocode**', route => { const rivne=new URL(route.request().url()).searchParams.get('q')?.startsWith('Рівне,'); return route.fulfill({json:{items:[{id:rivne?'qa-rivne':'qa-dubno',resultType:'locality',address:{city:rivne?'Рівне':'Дубно',county:'Рівненська область',state:'Рівненська область',countryCode:'UKR'},position:rivne?{lat:50.6199,lng:26.2516}:{lat:50.4166,lng:25.734}}]}}) })
  await page.goto('/discover'); const skip=page.getByRole('button',{name:'Пропустити вступ'});if(await skip.isVisible()) await skip.click()
  const search=page.getByRole('searchbox',{name:/Пошук товару/})
  const submit=page.getByRole('region',{name:'Єдиний пошук на мапі'}).getByRole('button',{name:'Знайти',exact:true})
  await expect(submit).toBeEnabled({timeout:60000}); if(await skip.isVisible()) await skip.click(); await search.fill(title); await submit.click()
  const marker=page.locator('.map-adaptive-wrap[role="button"]').and(page.getByRole('button',{name:new RegExp(title)})).first();await expect(marker).toBeVisible({timeout:60000})
  await marker.focus();await page.keyboard.press('Space');await expect(page.locator('.map-listing-preview')).toBeVisible()
  await page.locator('.map-listing-preview').getByRole('button',{name:/Відкрити товар/}).click()
  await expect(page).toHaveURL(/\/products\//)
  await page.goBack();await expect(search).toHaveValue(title)
  const restoredMarker=page.locator('.map-adaptive-wrap[role="button"]').and(page.getByRole('button',{name:new RegExp(title)})).first();await expect(restoredMarker).toBeVisible();await restoredMarker.focus();await page.keyboard.press('Enter');await expect(page.locator('.map-listing-preview')).toBeVisible()
  const selectedCity=page.getByRole('combobox',{name:'Населений пункт'});await selectedCity.fill('Рівне');await page.getByRole('option',{name:/місто, Рівне,/}).first().click();await expect(selectedCity).toHaveValue(/Рівне/)
  const delivery=page.getByLabel('Спосіб отримання');await delivery.selectOption('SELF_PICKUP')
  const radius=page.getByRole('spinbutton',{name:'Кілометри за межі міста'});await radius.fill('7')
  const requests=page.getByRole('checkbox',{name:'Запити покупців'});await requests.uncheck()
  const resultStatus=page.locator('.map-search-hint').filter({hasText:'Знайдено оголошень:'});await expect(resultStatus).toBeVisible({timeout:60000})
  const count=(await resultStatus.innerText()).match(/Знайдено оголошень: (\d+)/)?.[1];expect(count).toBeDefined()
  await page.reload();await expect(delivery).toHaveValue('SELF_PICKUP');await expect(requests).not.toBeChecked();await expect(radius).toHaveValue('7');await expect(resultStatus).toContainText(`Знайдено оголошень: ${count}`,{timeout:60000})
  await page.getByRole('button',{name:'Скинути фільтри'}).click();await expect(delivery).toHaveValue('');await expect(requests).toBeChecked();await expect(radius).toHaveValue('2');await expect(page.getByRole('checkbox',{name:'Продавці',exact:true})).toBeChecked()
  const city=page.getByRole('combobox',{name:'Населений пункт'});await city.fill('Дубно');await page.getByRole('option',{name:/місто, Дубно,/}).first().click();await expect(city).toHaveValue(/Дубно/)
  await page.reload();await expect(city).toHaveValue(/Дубно/)
  const requestTitle=`QA запит клавіатура ${Date.now()}`
  const createdRequest=await context.request.post('/api/buy-requests',{data:{categoryId:category.id,title:requestTitle,description:'',quantity:1,unit:'kg',currency:'UAH',geoArea:'Дубно',deliveryOptions:[{method:'SELF_PICKUP',radiusKm:5}],publicLocation:{latitude:50.4166,longitude:25.734,settlementCode:'UA56040110010080334',confirmCity:true}}})
  expect(createdRequest.status(),await createdRequest.text()).toBe(201)
  await search.fill(requestTitle);await submit.click()
  const buyerMarker=page.locator('.map-adaptive-wrap[role="button"]').and(page.getByRole('button',{name:new RegExp(requestTitle)})).first()
  await expect(buyerMarker).toBeVisible({timeout:60000});await buyerMarker.focus();await page.keyboard.press('Enter')
  const preview=page.locator('.map-listing-preview');await expect(preview).toContainText('Запит покупця');await expect(preview).toContainText('Покупець:')
  const buyerAgain=page.locator('.map-adaptive-wrap[role="button"]').and(page.getByRole('button',{name:new RegExp(requestTitle)})).first();await expect(buyerAgain).toBeVisible();await buyerAgain.focus();await page.keyboard.press('Space');await expect(preview).toContainText('Запит покупця')
  await city.click();await page.getByRole('option',{name:/Рівненська область/}).first().click();await page.getByRole('button',{name:'Вся область'}).click()
  await expect(page.locator('.map-search-hint').filter({hasText:'Пошук у всій області'})).toContainText('Рівненська область')
  const categoryInput=page.getByRole('combobox',{name:'Пошук або вибір категорії'});await categoryInput.fill('Зернові');await page.getByRole('option',{name:/Зернові/}).first().click()
  await page.reload();await expect(categoryInput).toHaveValue(/Зернові/);await expect(page.locator('.map-search-hint').filter({hasText:'Пошук у всій області'})).toContainText('Рівненська область')
  await page.goto('/map');const alternateDelivery=page.getByLabel('Спосіб отримання');await alternateDelivery.selectOption('POSTAL_DELIVERY')
  await page.reload();await expect(alternateDelivery).toHaveValue('POSTAL_DELIVERY')
  await context.close()
})
