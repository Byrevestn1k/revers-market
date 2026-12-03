import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Client } from 'pg'
import { verifyQaIsolation } from './qa-isolation'

test.skip(!process.env.STEP36_QA_ACCOUNTS || !process.env.DATABASE_URL || !process.env.STEP36_QA_SYSTEM_ID || !process.env.STEP36_QA_NONCE, 'Requires isolated QA database')
for (const legacy of process.env.MAP_PWA_LEGACY === '1' ? [true] : [false, true]) test(`initial map retains every listing (${legacy ? 'saved PWA state' : 'fresh state'})`, async ({ browser }, testInfo) => {
  test.setTimeout(180000)
  const account=readFileSync(process.env.STEP36_QA_ACCOUNTS!, 'utf8').replace(/\r\n/g,'\n').split('## Hybrid\n')[1].split('\n## ')[0]
  const username=account.match(/Username: (.+)/)![1].trim()
  const width=Number(process.env.MAP_DISTRIBUTION_WIDTH ?? 1280)
  const context=await browser.newContext({baseURL:process.env.E2E_BASE_URL,viewport:{width,height:900},isMobile:width <= 390,hasTouch:width <= 390})
  await verifyQaIsolation(context.request)
  const db=new Client({connectionString:process.env.DATABASE_URL});await db.connect();const ids:string[]=[]
  try {
    const owner=(await db.query('SELECT id FROM users WHERE username_normalized=$1',[username.toLowerCase()])).rows[0].id
    const category=(await db.query("SELECT id FROM categories WHERE code='grains'")).rows[0].id
    const name=`QA distribution ${Date.now()}`
    const places=[
      {city:'Рівне',code:'UA56060470010041018',lat:50.6199,lon:26.2516,count:138},
      {city:'Здолбунів',code:'UA56060250010051586',lat:50.5206,lon:26.2425,count:2},
      {city:'Корець',code:'UA56060310010035947',lat:50.6166,lon:27.16,count:2},
      {city:'Клевань',code:'UA56060290010049434',lat:50.742,lon:25.977,count:2},
      {city:'Дубно',code:'UA56040110010080334',lat:50.4166,lon:25.734,count:3},
      {city:'Вараш',code:'UA56020030010034121',lat:51.3445,lon:25.8495,count:3},
      {city:'Сарни',code:'UA56080170010061049',lat:51.3379,lon:26.6019,count:3},
      {city:'Дубровиця',code:'UA56080070010011646',lat:51.5727,lon:26.5652,count:3},
      {city:'Млинів',code:'UA56040190010053186',lat:50.507,lon:25.617,count:2},
    ]
    for(const p of places){const rows=await db.query("INSERT INTO products(owner_id,category_id,title,description,quantity,unit,price,currency,delivery_mode,geo_zone,status,public_location,public_settlement_code,public_settlement_name,public_settlement_confirmation) SELECT $1,$2,$3||' '||$4||' '||n,'QA',1,'kg',10,'UAH','pickup',$4,'active',ST_SetSRID(ST_MakePoint($5,$6),4326)::geography,$7,$4,'owner' FROM generate_series(1,$8) n RETURNING id",[owner,category,name,p.city,p.lon,p.lat,p.code,p.count]);ids.push(...rows.rows.map(row=>row.id))}
    expect(ids).toHaveLength(158)
    const query=new URLSearchParams({latitude:'50.62',longitude:'26.25',radiusKm:'2',nationwide:'true',showProducts:'true',showBuyRequests:'false',q:name,searchIn:'all'})
    const districtResponse=await context.request.get('/api/map/markers?'+query+'&geoLevel=district');expect(districtResponse.ok()).toBe(true)
    const districts=(await districtResponse.json()).groups as {id:string;count:number}[]
    const groupedIds:string[]=[]
    for(const district of districts){const response=await context.request.get('/api/map/markers?'+query+'&geoGroupId='+encodeURIComponent(district.id));expect(response.ok()).toBe(true);const items=(await response.json()).markers as {id:string}[];expect(items).toHaveLength(district.count);groupedIds.push(...items.map(item=>item.id))}
    expect(groupedIds).toHaveLength(158);expect(new Set(groupedIds).size).toBe(158);expect(new Set(groupedIds)).toEqual(new Set(ids))
    const page=await context.newPage();page.setDefaultTimeout(60000)
    if(legacy) await page.addInitScript(() => {
      if(sessionStorage.getItem('qa-pwa-seeded'))return
      sessionStorage.setItem('qa-pwa-seeded','yes')
      sessionStorage.setItem('discoverMapState',JSON.stringify({center:{latitude:50.66,longitude:26.24},zoom:7,radius:2,nearbyRadius:5,geoZone:'',region:'',geoSettlement:null,localCategoryId:'',deliveryMethod:'',showProducts:true,showBuyRequests:true,mapQuery:'',mapSearch:'',searchIn:'all',searchScope:'country',resultPage:1}))
    })
    const levels:string[]=[]
    await page.route('**/api/map/markers?**',route=>{const url=new URL(route.request().url());url.searchParams.set('q',name);levels.push(url.searchParams.get('geoLevel') ?? 'points');return route.continue({url:url.toString()})})
    await page.goto('/discover');const skip=page.getByRole('button',{name:'Пропустити вступ'});if(await skip.isVisible())await skip.click()
    await expect(page.locator('.map-canvas')).toBeVisible({timeout:60000});await expect(page.locator('.map-summary')).toHaveAttribute('aria-busy','false',{timeout:60000});if(await skip.isVisible())await skip.click();await page.locator('.map-layout').screenshot({path:testInfo.outputPath('initial.png')})
    await page.waitForTimeout(3500)
    await expect(page.locator('.map-summary')).toHaveAttribute('aria-busy','false',{timeout:60000});if(await skip.isVisible())await skip.click()
    const snapshot=async()=>page.evaluate(()=>({state:JSON.parse(sessionStorage.getItem('discoverMapState')??'{}'),groups:[...document.querySelectorAll('.map-geo-wrap[role="button"],.map-adaptive-wrap[role="button"]')].map(el=>({label:el.getAttribute('aria-label'),count:Number(el.querySelector('strong')?.textContent||1)}))}))
    const before=await snapshot();await page.locator('.map-layout').screenshot({path:testInfo.outputPath('settled.png')});await page.waitForTimeout(3500);const after=await snapshot()
    console.log('MAP_LEVELS',JSON.stringify(levels));console.log('MAP_SNAPSHOT',JSON.stringify(after))
    expect(after.state.zoom).toBe(before.state.zoom);expect(after.state.center).toEqual(before.state.center);expect(after.groups).toEqual(before.groups)
    expect(after.groups.length).toBeGreaterThan(1)
    expect(after.groups.reduce((sum:number,item:{count:number})=>sum+item.count,0)).toBe(158)
    if(width <= 390){const boxes=await page.locator('.map-geo-wrap[role="button"]').evaluateAll(elements=>elements.map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}}));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++)expect(boxes[i].left < boxes[j].right && boxes[i].right > boxes[j].left && boxes[i].top < boxes[j].bottom && boxes[i].bottom > boxes[j].top).toBe(false)}
    if(width <= 390){const mapBox=await page.locator('.map-canvas').boundingBox(),expandBox=await page.locator('.map-expand-button').boundingBox();expect(expandBox!.y+expandBox!.height).toBeLessThanOrEqual(mapBox!.y+1)}
    const map=page.locator('.map-canvas');await map.scrollIntoViewIfNeeded()
    const region=page.locator('.map-geo-wrap[role="button"]').filter({hasText:'Рівненська область'})
    for(let i=0;i<3 && !await region.isVisible();i++){await map.getByRole('button',{name:'Zoom out'}).click();await page.waitForTimeout(500)}
    await expect(region).toBeVisible({timeout:60000});await region.press('Enter')
    await expect.poll(async()=>{const snap=await snapshot();return snap.groups.length>1 ? snap.groups.reduce((sum:number,item:{count:number})=>sum+item.count,0) : 0},{timeout:60000}).toBe(158)
    const district=page.locator('.map-geo-wrap[role="button"]').filter({hasText:'Рівненський район'});await district.press('Enter')
    await expect(page.locator('.map-result-count')).toContainText('144 із 144',{timeout:60000})
    if(width <= 390) {
      await expect.poll(async()=>page.locator('.map-adaptive-wrap[role="button"]').count(),{timeout:15000}).toBeGreaterThan(1)
      await page.waitForTimeout(3000)
      const districtSnapshot=await snapshot()
      expect(await page.locator('.map-adaptive-wrap[role="button"]').count()).toBeGreaterThan(1)
      expect(districtSnapshot.groups.reduce((sum:number,item:{count:number})=>sum+item.count,0)).toBeGreaterThanOrEqual(144)
    }
    await expect(page.locator('.map-result-list .map-result').first()).toBeVisible()
    await page.reload();if(legacy){await page.evaluate(()=>navigator.serviceWorker.ready);await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true)};await expect(page.locator('.map-summary')).toHaveAttribute('aria-busy','false',{timeout:60000});if(await skip.isVisible())await skip.click()
    const restored=await snapshot();await map.scrollIntoViewIfNeeded();const box=(await map.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+40,box.y+box.height/2+20,{steps:5});await page.mouse.up()
    await expect.poll(async()=>JSON.stringify((await snapshot()).state.center),{timeout:10000}).not.toBe(JSON.stringify(restored.state.center))
    const moved=await snapshot();await page.waitForTimeout(3500);expect((await snapshot()).state.center).toEqual(moved.state.center)
    {
      const second=await context.newPage();let started=false,release!:()=>void;const hold=new Promise<void>(resolve=>{release=resolve})
      await second.route('**/api/map/markers?**',async route=>{const url=new URL(route.request().url());url.searchParams.set('q',name);if(!started){started=true;await hold}try{await route.continue({url:url.toString()})}catch{/* A user action can cancel the obsolete request. */}})
      try {
        await second.goto('/discover',{waitUntil:'domcontentloaded'});const secondMap=second.locator('.map-canvas');await expect(secondMap).toBeVisible({timeout:60000});await expect.poll(()=>started,{timeout:60000}).toBe(true)
        const welcome=second.getByRole('button',{name:'Пропустити вступ'});if(await welcome.isVisible())await welcome.click()
        await secondMap.scrollIntoViewIfNeeded();const rect=(await secondMap.boundingBox())!,old=await second.evaluate(()=>JSON.parse(sessionStorage.getItem('discoverMapState')??'{}').center)
        await second.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await second.mouse.down();await second.mouse.move(rect.x+rect.width/2+60,rect.y+rect.height/2+20,{steps:5});await second.mouse.up()
        await expect.poll(async()=>JSON.stringify(await second.evaluate(()=>JSON.parse(sessionStorage.getItem('discoverMapState')??'{}').center))).not.toBe(JSON.stringify(old))
        const chosen=await second.evaluate(()=>JSON.parse(sessionStorage.getItem('discoverMapState')??'{}').center);release();await second.waitForTimeout(4000)
        expect(await second.evaluate(()=>JSON.parse(sessionStorage.getItem('discoverMapState')??'{}').center)).toEqual(chosen)
      } finally {release();await second.close()}
    }

  } finally {if(ids.length)await db.query('DELETE FROM products WHERE id=ANY($1::uuid[])',[ids]);await db.end();await context.close()}
})
