import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'
test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires guarded isolated QA')
test('subscription UI uses public request point for geographic matching', async ({ browser }) => {
  test.setTimeout(300000)
  const text=readFileSync(process.env.STEP36_QA_ACCOUNTS!,'utf8').replace(/\r\n/g,'\n')
  const account=(name:string)=>{const block=text.split(`## ${name}\n`)[1].split('\n## ')[0]; return {username:block.match(/Username:\s*(.+)/)![1].trim(),password:block.match(/Password:\s*(.+)/)![1].trim(),email:block.match(/Email:\s*(.+)/)![1].trim()}}
  const sellerAccount=account('Seller A'), buyerAccount=account('Hybrid')
  const seller=await browser.newContext({baseURL:process.env.E2E_BASE_URL}), buyer=await browser.newContext({baseURL:process.env.E2E_BASE_URL})
  await verifyQaIsolation(seller.request); await verifyQaIsolation(buyer.request)
  const signIn=async (context:typeof seller, credentials:ReturnType<typeof account>, phone:string)=>{const login=await context.request.post('/api/auth/login',{data:credentials}); if(login.status()!==200){const created=await context.request.post('/api/auth/register',{data:{...credentials,passwordConfirmation:credentials.password,countryCode:'UA',phone}});expect(created.status()).toBe(201)}}
  await signIn(seller,sellerAccount,'+380671112233'); await signIn(buyer,buyerAccount,'+380501234567')
  const rivne={latitude:50.6199,longitude:26.2516}, code='UA56060470010041018'
  for(const context of [seller,buyer]) expect((await context.request.patch('/api/profile/me',{data:{location:'Рівне',settlementCode:code,mapLocation:{mode:'pin',...rivne,consent:true}}})).status()).toBe(200)
  const category=((await (await seller.request.get('/api/categories')).json()).categories as {code:string;name:string}[]).find(c=>c.code==='grains')!
  const sellerPage=await seller.newPage(), buyerPage=await buyer.newPage(); sellerPage.setDefaultTimeout(60000);buyerPage.setDefaultTimeout(60000)
  const db=new Client({connectionString:process.env.DATABASE_URL}); await db.connect()
  let subscriptionId=''
  try {
    await sellerPage.goto('/settings/demand-subscriptions'); const skip=sellerPage.getByRole('button',{name:'Пропустити вступ'}); await expect(sellerPage.getByRole('button',{name:'Додати підписку'})).toBeVisible(); if(await skip.isVisible()) await skip.click()
    await sellerPage.getByRole('button',{name:'Додати підписку'}).click()
    const form=sellerPage.getByRole('form',{name:'Нова підписка'}), selector=form.getByRole('combobox',{name:'Пошук або вибір категорії'})
    await selector.fill(category.name); await form.getByRole('option',{name:new RegExp(category.name)}).first().click()
    const territory=form.getByRole('combobox',{name:'Країна, область або населений пункт'}); await territory.fill('Рівненська область'); await form.getByRole('option',{name:/Рівненська область/}).first().click()
    await form.getByRole('checkbox',{name:'Шукати в радіусі від вибраної точки'}).check(); await form.getByLabel('Радіус, км').fill('5')
    await form.getByRole('checkbox',{name:'Поштова доставка',exact:true}).check(); await form.getByRole('checkbox',{name:'Нова пошта',exact:true}).check()
    const saved=sellerPage.waitForResponse(r=>r.url().endsWith('/api/demand-subscriptions')&&r.request().method()==='POST'); await form.getByRole('button',{name:'Зберегти підписку'}).click(); const response=await saved; expect(response.status(),await response.text()).toBe(201); subscriptionId=(await response.json()).subscription.id
    const create=async (far:boolean)=>{
      await buyerPage.goto('/my/requests/new'); const title=`QA підписка ${far?'далеко':'поруч'} ${Date.now()}`; const skipIntro=buyerPage.getByRole('button',{name:'Пропустити вступ'}); if(await skipIntro.isVisible())await skipIntro.click()
      await buyerPage.getByLabel('Назва товару').fill(title); const categoryInput=buyerPage.getByRole('combobox',{name:'Пошук або вибір категорії'});await categoryInput.fill(category.name);await expect(buyerPage.getByRole('option',{name:new RegExp(category.name)}).first()).toBeVisible();if(await skipIntro.isVisible()){await skipIntro.click();await categoryInput.fill(category.name)};await buyerPage.getByRole('option',{name:new RegExp(category.name)}).first().click();await buyerPage.getByLabel('Кількість').fill('3')
      const location=buyerPage.locator('[data-guide="listing-location"]');await expect(location.getByRole('status').last()).toContainText('Точку для мапи визначено')
      if(far){const map=location.locator('.profile-point-picker');await location.getByRole('combobox',{name:'Місце цього оголошення'}).selectOption('pin');for(let i=12;i>10;i--){await map.locator('.leaflet-control-zoom-out').click();await buyerPage.waitForTimeout(350)};const project=(lat:number,lon:number)=>{const scale=256*2**10,r=lat*Math.PI/180;return{x:scale*(lon+180)/360,y:scale*(1-Math.asinh(Math.tan(r))/Math.PI)/2}};const from=project(rivne.latitude,rivne.longitude),to=project(50.5206,26.2425),box=(await map.boundingBox())!;await map.click({position:{x:box.width/2+to.x-from.x,y:box.height/2+to.y-from.y}});await location.getByRole('combobox',{name:'Публічний населений пункт'}).fill('Здолбунів');await location.getByRole('option',{name:/місто, Здолбунів/}).first().click();await location.getByRole('checkbox',{name:/автоматично визначити місто неможливо/}).check()}
      await buyerPage.getByRole('checkbox',{name:'Поштова доставка',exact:true}).check();await buyerPage.getByRole('checkbox',{name:'Нова пошта',exact:true}).check();const posted=buyerPage.waitForResponse(r=>r.url().endsWith('/api/buy-requests')&&r.request().method()==='POST');await buyerPage.getByRole('button',{name:'Опублікувати запит'}).click();const result=await posted;expect(result.status(),await result.text()).toBe(201);return {id:(await result.json()).buyRequest.id,title}
    }
    const near=await create(false), far=await create(true)
    await db.query('UPDATE buy_requests SET latitude=0,longitude=0 WHERE id=$1',[near.id])
    const matchResponse=await seller.request.get(`/api/demand-subscriptions/${subscriptionId}/matches`); expect(matchResponse.status()).toBe(200)
    const result=await matchResponse.json(); const ids=result.markers.map((m:{id:string})=>m.id)
    expect(ids).toContain(near.id); expect(ids).not.toContain(far.id); expect(JSON.stringify(result)).not.toContain('\"latitude\":0')
    await sellerPage.goto('/settings/demand-subscriptions')
    const mapMatches = sellerPage.waitForResponse(r => r.url().includes(`/api/demand-subscriptions/${subscriptionId}/matches`))
    await sellerPage.locator(`a[href*=\"${subscriptionId}\"]`).click()
    expect((await mapMatches).status()).toBe(200)
    await expect(sellerPage.locator('.map-summary')).toContainText(near.title, { timeout: 60000 })
    await expect(sellerPage.locator('.map-summary')).not.toContainText(far.title)
    await sellerPage.goto('/notifications'); const selling=sellerPage.getByRole('tab',{name:/^Продаж/}); if(await selling.isVisible()) await selling.click()
    await expect(sellerPage.locator('.notification-row').filter({hasText:near.title})).toBeVisible({timeout:60000})
    await expect(sellerPage.locator('.notification-row').filter({hasText:far.title})).toHaveCount(0)

  } finally { if(subscriptionId) await seller.request.delete(`/api/demand-subscriptions/${subscriptionId}`); await db.end();await seller.close();await buyer.close() }
})
