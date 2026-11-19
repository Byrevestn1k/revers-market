import { createHash, randomBytes } from 'node:crypto'
import { unlinkSync, writeFileSync } from 'node:fs'
import { isAbsolute, relative, resolve } from 'node:path'
import bcrypt from 'bcryptjs'
import { validateRegistration } from '../src/validation.js'
import { verifyPublicLocation } from '../src/public-location.js'

// Local replacement is staged first; existing data is removed only in one guarded transaction.
const url = new URL(process.env.DATABASE_URL ?? '')
const qa = process.argv.includes('--qa')
const local = process.argv.includes('--local')
const expected = qa && !local ? ['55448', '/navpaky_qa'] : local && !qa ? ['5432', '/navpaky'] : []
if (!['localhost', '127.0.0.1'].includes(url.hostname) || url.port !== expected[0] || url.pathname !== expected[1] || process.env.NODE_ENV === 'production') throw Error('Refusing unknown database or mode')
const credentialsPath = process.env.TEST_SELLER_CREDENTIALS_PATH
if (!credentialsPath || !isAbsolute(credentialsPath)) throw Error('Set an absolute TEST_SELLER_CREDENTIALS_PATH outside Git')
const fromRepo = relative(resolve('.'), resolve(credentialsPath))
if (fromRepo === '' || (!fromRepo.startsWith('..') && !isAbsolute(fromRepo))) throw Error('Credentials must be stored outside this repository')
const { pool } = await import('../src/db/client.js')
const { createProduct } = await import('../src/products.js')
const places = {
  rivne: ['Рівне','UA56060470010041018',50.6199,26.2516], klevan: ['Клевань','UA56060290010049434',50.744,25.977],
  zdolbuniv: ['Здолбунів','UA56060250010051586',50.5206,26.2425], ostroh: ['Острог','UA56060450010014169',50.3294,26.5144],
  dubno: ['Дубно','UA56040110010080334',50.4169,25.7343], mlyniv: ['Млинів','UA56040190010053186',50.5097,25.6176], tarakaniv: ['Тараканів','UA56040350010061558',50.3797088553,25.7089530971],
  sarny: ['Сарни','UA56080170010061049',51.3379,26.6019], dubrovytsia: ['Дубровиця','UA56080070010011646',51.5744,26.5662],
  kostopil: ['Костопіль','UA56060350010063070',50.8826,26.4519], berezne: ['Березне','UA56060030010049126',50.9983,26.7495],
  varash: ['Вараш','UA56020030010034121',51.3446,25.8498], zarichne: ['Зарічне','UA56020070010036081',51.811,26.128],
  radyvyliv: ['Радивилів','UA56040290010062068',50.129,25.255], demydivka: ['Демидівка','UA56040090010036483',50.4285969,25.3299118],
  hoshcha: ['Гоща','UA56060170010032159',50.599,26.676], korets: ['Корець','UA56060310010035947',50.617,27.16],
  rokytne: ['Рокитне','UA56080150010051265',51.277,27.211], volodymyrets: ['Володимирець','UA56020050010068590',51.421,26.144],
} as const
// Eighteen points were verified by the application's geographic provider in QA;
// Tarakaniv uses the village council's published location:
// https://aikom.iea.gov.ua/authority/view?authorityId=5419
// A changed point must be independently checked before changing this fingerprint.
const verifiedPlacesHash = 'c8f131a3b1c7b2a6900b474df9a86d546b4b31bfc3331c38c8f8e21e38c680cb'
if (createHash('sha256').update(JSON.stringify(Object.values(places))).digest('hex') !== verifiedPlacesHash) throw Error('Test locations changed; verify them before seeding')
type Place = keyof typeof places
type Item = [title: string, category: string, unit: string, place: Place]
const sellerItems: Item[][] = [
 [['Картопля фермерська','potatoes','kg','rivne'],['Яблука місцеві','apples','kg','rivne'],['Морква врожаю','carrots','kg','klevan'],['Картопля добірна','potatoes','kg','klevan']],
 [['Молоко коров’яче','milk','litre','zdolbuniv'],['Сир кисломолочний','cheese','kg','zdolbuniv'],['Яйця курячі','eggs','piece','ostroh'],['Молоко фермерське','milk','litre','ostroh']],
 [['Пшениця фуражна','wheat','ton','dubno'],['Картопля гуртом','potatoes','ton','dubno'],['Насіння пшениці','wheat','kg','mlyniv'],['Картопля урожайна','potatoes','kg','tarakaniv']],
 [['Мед квітковий','apiculture','kg','sarny'],['Віск бджолиний','apiculture','kg','sarny'],['Прополіс пасічний','apiculture','kg','dubrovytsia'],['Мед гречаний','apiculture','kg','dubrovytsia']],
 [['Картопля домашня','potatoes','kg','kostopil'],['Морква фермерська','carrots','kg','kostopil'],['Яблука садові','apples','kg','berezne'],['Мед різнотрав’я','apiculture','kg','berezne']],
 [['Огірки фермерські','cucumber','kg','varash'],['Помідори стиглі','tomato','kg','varash'],['Картопля свіжа','potatoes','kg','zarichne'],['Молоко фермерське','milk','litre','zarichne']],
 [['Послуги садівника навесні','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece','radyvyliv'],['Обрізка плодових дерев','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece','radyvyliv'],['Догляд за садом','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece','demydivka'],['Посадка саджанців','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece','demydivka']],
 [['Саджанці яблуні','seedlings','piece','hoshcha'],['Саджанці груші','seedlings','piece','hoshcha'],['Насіння помідорів','seedlings','box','korets'],['Помідори сезонні','tomato','kg','korets']],
 [['Мед липовий','apiculture','kg','rokytne'],['Віск пасічний','apiculture','kg','rokytne'],['Яйця домашні','eggs','piece','volodymyrets'],['Мед квітковий','apiculture','kg','volodymyrets']],
 [],
 [['Короп охолоджений вирощений','aquaculture','kg','rivne'],['Форель охолоджена фермерська','aquaculture','kg','rivne'],['Риба свіжа короп','aquaculture','kg','zdolbuniv'],['Товстолобик охолоджений','aquaculture','kg','zdolbuniv']],
 [['Риба короп вирощений','fish_farming','kg','dubno'],['Раки вирощені живі','crayfish','kg','dubno'],['Риба форель охолоджена','aquaculture','kg','mlyniv'],['Раки фермерські живі','crayfish','kg','mlyniv']],
 [['Раки живі вирощені','crayfish','kg','sarny'],['Короп живий фермерський','fish_farming','kg','sarny'],['Риба охолоджена придбана','aquaculture','kg','varash'],['Раки живі аквакультура','crayfish','kg','varash']],
]
const bulk: [string,string,string][] = [['Картопля','potatoes','kg'],['Морква','carrots','kg'],['Яблука','apples','kg'],['Помідори','tomato','kg'],['Огірки','cucumber','kg'],['Цибуля','onion','kg'],['Пшениця','wheat','kg'],['Мед квітковий','apiculture','kg'],['Мед гречаний','apiculture','kg'],['Мед липовий','apiculture','kg'],['Віск бджолиний','apiculture','kg'],['Прополіс','apiculture','kg'],['Молоко коров’яче','milk','litre'],['Сир фермерський','cheese','kg'],['Яйця курячі','eggs','piece'],['Саджанці яблуні','seedlings','piece'],['Саджанці груші','seedlings','piece'],['Короп фермерський','fish_farming','kg'],['Раки вирощені','crayfish','kg'],['Ягоди сезонні','berries','kg'],['Догляд за садом','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece'],['Обрізка дерев','market-business-services--pobutovi-posluhy--posluhy-sadivnyka-dohlyad-za-terytoriyeyu','piece']]
sellerItems[9] = bulk.flatMap(([title,category,unit]) => ['малий обсяг','середній обсяг','великий обсяг','роздріб','гурт'].map((variant, i) => [`${title} — ${variant} ${i+1}`,category,unit,'rivne'] as Item))
const created: string[] = []
let credentialsCreated = false
let committed = false
try {
  const owner = await pool.query("SELECT id, username FROM users WHERE username_normalized='alex'")
  const users = await pool.query('SELECT id, username_normalized FROM users ORDER BY username_normalized')
  const oldSellers = users.rows.filter(row => /^tetset(?:[1-9]|10)$/.test(row.username_normalized))
  if (local && (owner.rowCount !== 1 || owner.rows[0].id !== '34604272-a985-4f88-81ac-359213b8ebb2' || users.rowCount !== 11 || oldSellers.length !== 10)) throw Error('Unexpected local users; refusing replacement')
  if (qa && users.rowCount !== 0) throw Error('QA DB must have no users')
  if (local) {
    const related = await pool.query('SELECT (SELECT count(*) FROM buy_requests)::int requests,(SELECT count(*) FROM offers)::int offers,(SELECT count(*) FROM orders)::int deals')
    if (Object.values(related.rows[0]).some(value => value !== 0)) throw Error('Requests, offers or deals exist; refusing replacement')
  }
  const oldIds = oldSellers.map(row => row.id)
  const ownerSnapshot = local ? JSON.stringify((await pool.query(`SELECT to_jsonb(u) - 'last_seen_at' - 'updated_at' account, (SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.role_id),'[]'::jsonb) FROM admin_user_roles r WHERE r.user_id=u.id) roles FROM users u WHERE id=$1`, [owner.rows[0].id])).rows) : ''
  const codes=[...new Set(sellerItems.flat().map(item=>item[1]))]
  const categories=await pool.query('SELECT id,code FROM categories WHERE is_active AND code=ANY($1)',[codes]); if(categories.rowCount!==codes.length) throw Error('Missing active categories')
  const byCode=new Map(categories.rows.map(row=>[row.code,row.id]))
  for (const [city,settlementCode,latitude,longitude] of Object.values(places)) {
    // Respect the public geocoder's request rate; no writes happen until all checks pass.
    await new Promise(resolve => setTimeout(resolve, 1200))
    const confirmation=await verifyPublicLocation({ latitude,longitude,settlementCode,confirmCity:true })
    // Step 36 accepts confirmation when the provider is unavailable. The fixed
    // points above were independently checked, and the fingerprint protects them.
    if (confirmation !== 'polygon' && confirmation !== 'reverse' && confirmation !== 'owner') throw Error(`Location verification failed: ${city}: ${confirmation}`)
  }
  const password='Tt9'+randomBytes(18).toString('hex'); const passwordHash=await bcrypt.hash(password,12)
  writeFileSync(credentialsPath, `Логіни: tetset1–tetset13\nПароль: ${password}\n`, {encoding:'utf8',flag:'wx'})
  credentialsCreated = true
  const runId = randomBytes(6).toString('hex')
  for(let i=0;i<13;i++) {
    const username=local ? `stage_${runId}_${i+1}` : `tetset${i+1}`, email=`stage_${runId}_${i+1}@example.invalid`, phone=`+38050${String(7000000+i).padStart(7,'0')}`
    const errors=validateRegistration({username,email,countryCode:'UA',phone,password,passwordConfirmation:password}); if(errors.length) throw Error(errors.join(', '))
    const result=await pool.query('INSERT INTO users(username,username_normalized,email,email_normalized,country_code,phone,password_hash,nickname) VALUES($1,$1,$2,$2,$3,$4,$5,$6) RETURNING id',[username,email,'UA',phone,passwordHash,`тетсет${i+1}`])
    const id=result.rows[0].id; created.push(id)
    for (let j=0;j<sellerItems[i].length;j++) {
      const [title,category,unit,placeKey]=sellerItems[i][j]; const [geoZone,settlementCode,latitude,longitude]=places[placeKey]
      const product={categoryId:byCode.get(category),title,description:`Тестове оголошення: ${title}. Товар вирощено або придбано для продажу; умови та обсяг уточнюються. Варіант ${j+1}.`,quantity:i===2?100+j*50:1+j%20,unit,price:25+i*23+j*7,currency:'UAH',deliveryMode:j%2?'seller_delivery':'pickup',geoZone,settlementCode,publicLocation:{latitude,longitude,settlementCode,confirmCity:true},status:'active'}
      const response=await createProduct({id,username,countryCode:'UA',phone,email,emailVerified:false},product)
      if(response.status!==201) throw Error(`${username} ${title}: ${JSON.stringify(response.body)}`)
    }
    await pool.query('UPDATE users SET listings_count=(SELECT count(*) FROM products WHERE owner_id=$1 AND status=\'active\') WHERE id=$1',[id])
    console.log(username,sellerItems[i].length)
  }
  if (local) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query('LOCK TABLE users, products, buy_requests, offers, orders IN ACCESS EXCLUSIVE MODE')
      const remainingUsers = await client.query('SELECT id FROM users WHERE id <> $1 AND NOT (id=ANY($2::uuid[])) AND NOT (id=ANY($3::uuid[]))', [owner.rows[0].id, oldIds, created])
      const related = await client.query('SELECT (SELECT count(*) FROM buy_requests)::int requests,(SELECT count(*) FROM offers)::int offers,(SELECT count(*) FROM orders)::int deals')
      if (remainingUsers.rowCount || Object.values(related.rows[0]).some(value => value !== 0)) throw Error('Local data changed during staging; refusing replacement')
      await client.query('DELETE FROM products WHERE owner_id=$1 OR owner_id=ANY($2::uuid[])', [owner.rows[0].id, oldIds])
      await client.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [oldIds])
      for (let i=0;i<created.length;i++) await client.query('UPDATE users SET username=$1,username_normalized=$1 WHERE id=$2', [`tetset${i+1}`,created[i]])
      const afterOwner = JSON.stringify((await client.query(`SELECT to_jsonb(u) - 'last_seen_at' - 'updated_at' account, (SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.role_id),'[]'::jsonb) FROM admin_user_roles r WHERE r.user_id=u.id) roles FROM users u WHERE id=$1`, [owner.rows[0].id])).rows)
      const counts = await client.query(`SELECT (SELECT count(*) FROM users)::int users,(SELECT count(*) FROM products)::int products,(SELECT count(*) FROM products WHERE status='active')::int active`)
      if (afterOwner !== ownerSnapshot || counts.rows[0].users !== 14 || counts.rows[0].products !== 158 || counts.rows[0].active !== 158) throw Error('Owner or final counts changed unexpectedly')
      await client.query('COMMIT')
      committed = true
    } catch (error) { await client.query('ROLLBACK'); throw error } finally { client.release() }
  } else committed = true
  console.log(`Created ${created.length} sellers and ${sellerItems.flat().length} products`)
} catch(error) {
  if(!committed && created.length) { await pool.query('DELETE FROM audit_logs WHERE actor_id=ANY($1::uuid[])',[created]); await pool.query('DELETE FROM products WHERE owner_id=ANY($1::uuid[])',[created]); await pool.query('DELETE FROM users WHERE id=ANY($1::uuid[])',[created]) }
  if (!committed && credentialsCreated) unlinkSync(credentialsPath)
  throw error
} finally { await pool.end() }
