# Project state

**Step 36 (`codex/step-36-geo-privacy`).** Українська географія використовує базову публічну точку профілю та незалежно збережені точки Product, Buy Request, доставки й підписок. Карта показує вибраний орієнтир без випадкових зміщень і `showExactLocation`. Публікація перевіряє населений пункт картки, незалежно від заповнення профілю. Незалежна перевірка Sol завершилася FINAL PASS на d51b6686bf5ea3df00223c7e94e2fdb945b61f42.

**Step 36 — локальне завершення.** Перевірений код інтегровано в локальний `main` fast-forward до `d51b6686bf5ea3df00223c7e94e2fdb945b61f42`. Власник дозволив змінити локальну тестову БД. Звірено `localhost:5432/navpaky` з Docker-контейнером `marketplace-navpaky-postgres-1`; наявну БД збережено й штатним мігратором застосовано 069–074. PostGIS 3.4.3, публічні геополя та наявні індекси перевірено. Окремих GiST-індексів для `public_location` немає; вплив на продуктивність при великих обсягах не перевірено.

На звичайному локальному API пройшли створення користувачів і базової точки, Product та Buy Request у Здолбунові, геопошук і маркери, Seller Offer, Deal, доступ до приватної адреси для учасників і відмова стороннім, а також незалежна географічна підписка. У Chromium на 390 px перевірено маркери й картки Product і Buy Request. Реальний HERE повернув координати Рівного та Здолбунова; вибір Здолбунова зберігся після затриманої відповіді профілю. Тестові записи з цього сценарію залишилися в локальній тестовій БД. Push і deployment не виконувалися.

**Локалізація адмінпанелі:** назви ролей, дозволів і пояснення на сторінці ролей наведені українською; API та RBAC не змінено. Typecheck і Chromium QA на 1280, 1024, 768, 390 і 320 px пройшли; на QA-БД перевірено помилковий UUID і відмову в самопризначенні без створення ролі.

## Step 35 — історичний checkpoint

**Step 35 — post-merge QA:** на ізольованій QA-БД пройшов цільовий HTTP-тест: доступ учасників до фото Seller Offer та історичного snapshot, відмова гостю і сторонньому користувачу, публічні фото Product і Buy Request, мініатюри та `Cache-Control: no-store`. Використано копію коду, звірену з `main`. Історичні EXIF/GPS залишаються ризиком; зовнішні URL фотографій не контролюються локальним файловим захистом.

Історичний стан локального `main`: HEAD `298577c5533e4f5fc4b706ce37035ca1aaa7faa7` — Step 35 інтегровано fast-forward після Sol PASS; переклад сторінки ролей не змінює прав доступу. У локальній БД navpaky застосовано міграції 063–068. Підтвердженому власнику Alex надано один активний super_admin; audit `admin.super_admin_bootstrap` має результат success, інших grant немає. Контрольні кількості до й після: 309 users, 1157 products, 67 requests, 31 deals; відбитки попередніх записів збіглися. Нова резервна копія `.local-backups/admin-activation-20261112-212002-387/navpaky.dump` перевірена повним читанням і SHA-256. Власник підтвердив вхід Alex і роботу основних розділів; звичайний користувач отримав 403 від admin API. Штатний frontend і backend відновлено.

Назви ролей і дозволів перекладено українською в робочому дереві; призначення прав не змінювалося. Typecheck пройшов в ізольованій копії з ідентичним файлом; Chromium QA форми й перекладу пройшла на 1280, 1024, 768, 390 і 320 px без призначення ролей.

На QA-БД пройшли вхід звичайного користувача й тестового Super Admin, API hide/restore, audit, Dashboard і CSV. Товар повернуто до видимого стану. `typecheck` і `build` пройшли після тимчасового підключення восьми відсутніх пакетів із перевіреної інтеграційної копії; їхні версії збігалися з lock-файлом. Після перевірки власні посилання видалено; пакети в локальному main знову відсутні. Chromium Product 390 px: PASS на зібраному frontend через локальний backend з ізольованою QA-БД: вхід, назва, фото й основні дії відобразилися, індикатор зник; горизонтального переповнення немає. Попередня затримка точно не пояснена. Dry-run npm install планує змінити наявні пакети, тому стабільні залежності main не встановлено. Окремого збереження чернетки Buy Request немає.

## LOCKED

Push, deployment, зміни основної БД, призначення Super Admin і зовнішня конфігурація потребують окремого дозволу. Наявні погоджені продуктові рішення збережено нижче.

## UNVERIFIED

PWA physical-device installation і фактична доставка Web Push — UNVERIFIED. Повний огляд усіх адміністративних маршрутів і фактична доставка Web Push — UNVERIFIED. Node 21 не входить до діапазону Vite. Залишаються ризики історичних EXIF/GPS та зовнішніх URL фотографій, геоприватності, MFA, адмінсесій, CDN та PostgreSQL logging.

**PWA PHYSICAL DEVICE QA — UNVERIFIED.** Власник особисто перевірить встановлення, роботу застосунку, дозвіл на сповіщення та реальну доставку Web Push після налаштування HTTPS. Перевірка на емуляторі не є підтвердженням перевірки фізичного пристрою.

## NEXT

За окремим завданням узгодити постійне оновлення локальної адмінпанелі перевіреним перекладом ролей.
## Історичні записи

**Admin main integration — READY FOR SOL INTEGRATION REVIEW:** окрема гілка поєднує `origin/main` `5474b484148df357e74b23760e0c2efbc5107b5b` і Part 4 `39f89261260b41ce3f0a17198522c36b3ac576a1`. Typecheck і build пройшли; три цільові серверні тести доступу та RBAC пройшли. У Chromium на 390/1280 px перевірено реєстрацію, вхід, створення й відкриття чернетки та активного товару, а також публікацію й відкриття запиту; окремого механізму збереження чернетки Buy Request немає. Також перевірено пошук, категорії, карту, обране, підказки Step 32, меню, запрошення та інструкції PWA і реєстрацію Service Worker, Dashboard/фільтр/CSV та адміністративні hide/restore і restrict/unrestrict; діалог обмеження додатково перевірено на 320 px. API health, Super Admin, RBAC та audit перевірено на ізольованій копії; початкові стани тестових записів після модерації відновлені. Резервну копію локальної БД відновлено окремо: міграції 063–068 застосовані, кількості та ідентифікатори users/products/buy_requests/orders збережено, offline bootstrap тестового користувача й audit перевірено. Фізичний PWA/Push та виробничі ризики нижче залишаються неперевіреними. Основну БД не мігрували; дозвіл на merge в main, push і deployment відсутній.

**Діагностика QA:** після перезавантаження QA-контейнер був зупинений; після його запуску Node підключився до копії приблизно за 1,4 с, API вивів `API listening on http://127.0.0.1:3099`, `/health` повернув HTTP 200 і `database.status=ok`. Минулий `npm ci` у sandbox завершився `EPERM` на Windows symlink; наявний junction на залежності Part 4 працює, повторної інсталяції не виконували. Точну причину попередньої загальної повільності не встановлено; послідовний запуск завершився, Vite build тривав 2 хв 14 с і попередив про chunks понад 500 kB. Node v21.1.0 не входить у заявлений діапазон Vite 6.4.3. Цільовий Vitest: 3 passed, 9 skipped; повний backend-набір не запускався.

**PWA PHYSICAL DEVICE QA — UNVERIFIED.** Власник особисто перевірить встановлення, роботу застосунку, дозвіл на сповіщення та реальну доставку Web Push після налаштування HTTPS. Перевірка на емуляторі не підтверджує перевірку на фізичному пристрої.

**Окремі production-ризики:** MFA і коротші адміністративні сесії; конфігурація CDN; PostgreSQL logging; приватність фото Seller Offer та географічна приватність. Їхні наявні обмеження не вважаються усуненими цим злиттям.

**Admin panel:** За повідомленням власника Parts 1–3 отримали незалежний Sol PASS. Part 4 у `codex/admin-panel-part4` додає контекстні дії на сайті та виправлення доступності Sidebar; результати й межі перевірок — [PART4.md](qa/admin-panel/PART4.md). Без push, merge, deployment чи міграцій основної БД.

**Step 26:** готово до фінального незалежного перегляду на `codex/step-26-direct-product-deal`. Пакет і обмеження — у [STEP_26_FINAL_REVIEW.md](STEP_26_FINAL_REVIEW.md). Merge, push і deployment потребують окремого дозволу користувача.

**Step 25:** історичний стан та результати перевірок наведено у [STEP_25_NOTIFICATION_CENTER.md](STEP_25_NOTIFICATION_CENTER.md). Код Step 26 базується на вказаному користувачем commit `1387aa2741ed4c768c1af9f9dddb9b947df20008`.

**Current step:** Step 31 PWA and basic Web Push is ready for independent Sol review on `codex/step-31-pwa-push`, based on `72977ee9f5fc591039b0eb023482fcb5021bed3b`. Implementation and configuration: [STEP_31_PWA_PUSH.md](STEP_31_PWA_PUSH.md); checks and limitations: [QA](qa/step-31/README.md). Independent Sol security review is required. No merge, push, deployment, or main database migration is authorized as part of this step.

**Step 28 category extension:** migrations 061–062 and shared category attributes are implemented. After the Sol review fix, the backend rerun on a clean isolated database passed (308 passed, 1 live test skipped); earlier intermittent geographic test failures and remaining checks are documented in the QA protocol.

**Last updated:** 2026-11-07

Step 24 work is on `codex/step-24-product-sorting-currency`; see [STEP_24_SORTING_CURRENCY.md](STEP_24_SORTING_CURRENCY.md). Browser QA is complete; independent Sol re-review is outstanding. Previous Step 20 work is on `codex/step-20-category-cleanup`. Scope: one canonical beekeeping products category, guarded category-link migrations, paused narrow honey subscription, and taxonomy audit. See [STEP_20_CATEGORY_AUDIT.md](STEP_20_CATEGORY_AUDIT.md) and [STEP_20_CATEGORY_CLEANUP.md](STEP_20_CATEGORY_CLEANUP.md). Merge and push require separate user authorization; pre-existing [mobile map group overlap](BACKLOG_MAP_GROUP_OVERLAP.md) and listed unverified scenarios remain. The final committed state requires independent Sol re-review.

**Purpose:** короткий handoff для нового AI. Це не повне ТЗ, changelog або друга специфікація.

## HOW TO USE THIS FILE

1. Новий AI читає цей файл першим, але не завантажує автоматично всю документацію.
2. Для поточного Step читає тільки `Required context` нижче.
3. Historical ТЗ і historical analysis не входять у default context; відкривати їх можна лише за конкретної потреби.
4. `LOCKED PRODUCT DECISIONS` не переосмислювати без прямого рішення користувача. `OPEN DECISIONS` і `FUTURE` не є дозволом на implementation.
5. Verify CURRENT against code, migrations and automated tests only for claims materially relevant to the CURRENT Step. Do not re-audit unrelated previously verified areas of the project.
6. Після значущого успішного Step мінімально оновити цей файл і відповідний authoritative document.

## SOURCE OF TRUTH

Для фактичної поведінки пріоритет такий: current code + migrations + automated tests → [PRODUCT.md](PRODUCT.md) → current feature docs → QA/testing docs → target/design docs → historical ТЗ. Якщо документ суперечить CURRENT code, production code не змінювати заради старого тексту; зафіксувати conflict у relevant current doc.

## PRODUCT SUMMARY

Marketplace має два паралельні flows:

- **Supply-first:** `Seller Product → discovery/search/map → Buyer → direct communication`.
- **Demand-first:** `Buyer Request → Seller Offer → comparison → Deal → completion → review`.

Product — повноцінна частина продукту, не legacy. Деталі сутностей і flows: [PRODUCT.md](PRODUCT.md). Поточні gaps і ризики: [MVP_INVENTORY.md](MVP_INVENTORY.md).

## CURRENT TECH STACK

React 19 + Vite + TypeScript frontend; Express + TypeScript backend; PostgreSQL/PostGIS; Leaflet map; Vitest unit/integration tests; Playwright browser E2E; Docker Compose для локальної PostGIS. Деталі запуску: [SETUP.md](SETUP.md).

## LOCKED PRODUCT DECISIONS

- Supply-first Product flow і demand-first Request/Offer/Deal flow існують паралельно.
- Product є current product concept, не legacy.
- Partial fulfillment і multiple Sellers для одного Request — intended product behavior.
- Offer може бути standalone або посилатися на Product; Offer terms не змінюють базовий Product автоматично.
- Private location не треба розкривати для discovery або майбутнього matching; застосовується public/approximate location model.

## CURRENT IMPLEMENTATION SNAPSHOT

- Один hybrid account може купувати й продавати; профіль, location/privacy, Products, Requests, Offers, Deals, chats, reviews і in-app notifications реалізовані.
- Product flow зараз завершується direct chat. Request flow створює Deal зі snapshot умов і quantity reservation.
- Current rating scale: **1–12**. Підтверджено code, migration і automated tests.
- Partial/multiple Seller accounting має locks, constraints та automated coverage. Деталі: [MVP_INVENTORY.md](MVP_INVENTORY.md).
- Notifications мають structured recipient contexts `buying | selling`, а legacy/unclassified rows — `context = NULL`. Центр «Купівля» / «Продаж» / «Усі» має exact aggregate unread counters для всієї історії незалежно від latest-100 newest-first list, individual read, context-specific read-all і structured canonical destinations. Notification unread незалежний від message unread. Contract: [NOTIFICATIONS.md](NOTIFICATIONS.md).
- Основні існуючі list/detail destinations мають canonical path URLs; Product, Buy Request і Conversation відновлюються з direct link/refresh. Breadcrumbs знаходяться в main content, а legacy `?view=...` links нормалізуються. Step 1 пройшов independent Reviewer PASS; manual Browser QA `map marker → entity` лишається UNVERIFIED.
- Step 3 independent Reviewer PASS. Manual Browser legacy `NULL → Усі` та message unread ↔ notification unread — UNVERIFIED. Final execution results Playwright E2E №3 і mutation-error scenario — UNVERIFIED.
- Step 4 implementation: chat roles use the shared `buying | selling` API contract; list ordering is deterministic newest-first; chats have local date separators and persisted-message/read indicators. Saved and Trash are personal participant state, while archived unread messages stay out of the sidebar total. Notification read state remains independent. Delivered receipts, terminal write-policy changes and a definitive Deal context for reused Offer chats remain out of scope.

## ACTIVITY ORGANISATION REQUIREMENT

STEP 5 UX organizes a user's work in two contexts: **Купую** shows own Buy Requests with related Offers/Deals/actions; **Продаю** shows own Products, own Offers and related Deals/actions. Canonical pages remain separate and group records by lifecycle. Independent final re-review passed; Step 5 is integrated into main.

| Entity | Actual backend status | Business meaning | Possible user-facing group |
| --- | --- | --- | --- |
| Product | `draft`, `active`, `paused`, `sold`, `expired` | Prepared, discoverable, paused, sold out, expired | Inactive; active; completed; inactive/expired |
| Buy Request | `open`, `partially_selected`, `partially_completed`, `partially_fulfilled`, `completed`, `fulfilled`, `cancelled`, `expired` | Looking, partially reserved/received, completed, cancelled, expired | Active/action; completed; cancelled; inactive/expired |
| Offer | `draft`, `submitted`, `accepted`, `partially_accepted`, `rejected`, `withdrawn`, `expired` | Prepared, awaiting Buyer, selected fully/partly, rejected, withdrawn, expired | Active/action; completed selection; cancelled; inactive/expired |
| Deal v2 | `selected`, `in_progress`, `buyer_marked_completed`, `seller_marked_completed`, `completed`, `failed`, `cancelled`, `rejected`, `disputed` | Seller confirmation, fulfilment, other participant confirmation, final result or dispute | Needs action; active; completed; cancelled; dispute/action |
| Deal legacy compatibility | `draft`, `active`, `offer_received`, `accepted`, `expired` | Historical order states still accepted by backend compatibility code | Map only when historical data is present |

These are UX groups, not a new backend state model. STEP 5 added counters, filters, sorting, role-aware action cues and loading/empty/error states with responsive behavior; see [PRODUCT.md](PRODUCT.md) for the implemented mapping.

## OPEN DECISIONS

- Чи потрібен майбутній `Product → Deal` lifecycle, або Product лишається lead/direct-chat flow.
- Policy для conversation після completed/cancelled/rejected Deal.
- Expiry policy для Product, Request та Offer.
- Verification gate перед Offer/Deal.
- Step 8 subscriptions include category/geography, optional quantity/unit and price/currency, and optional suburbs measured from verified city boundaries shared with existing search. Step 14 adds structured pickup, seller delivery, postal delivery and flexibility with method-specific territory. AI and route/corridor remain future scope.
- Route/corridor matching — `FUTURE`; не створювати engine, schema чи migrations без окремого Step.

## KNOWN RELEVANT ISSUES

- Product direct chat не створює Deal, completion чи review.
- Offer conversation може повторно використовуватися для послідовних Deals, що робить історичний context менш однозначним.
- STEP 5 організував власні товари, запити, пропозиції та угоди за станами; два зауваження першої незалежної перевірки виправлено й підтверджено повторною перевіркою.

## ROADMAP

| Status | Area | Note |
| --- | --- | --- |
| `DONE` | Step 0: state and documentation contracts | Independent review passed. |
| `DONE` | Canonical URLs / deep links / breadcrumbs | Independent Reviewer PASS; manual Browser QA `map marker → entity` remains UNVERIFIED. |
| `DONE` | Messages unread/sidebar UX | Independent Reviewer PASS. |
| `DONE` | STEP 3 — Notification Center & Existing Event Integration | Independent Reviewer PASS. |
| `DONE` | STEP 4 — Messages/Chats UX completion | Independent final re-review PASS; incorporated into main. |
| `DONE` | Activity organisation | Independent final re-review PASS; integrated into main. |
| `DONE` | STEP 8 — Seller demand subscription corrections | Independent final re-review PASS. Exact decimal conversions; country/region/city union; optional verified-boundary suburbs; both receipt defaults and preferred-delivery compatibility. Owned CRUD, immediate selling alerts and dedup retained. |
| `DONE` | STEP 11 — Mobile UX corrections | Independent review PASS. Favorites for Products, Buy Requests and Profiles, responsive cards, map marker/cluster behavior and single-result markers were verified with the real local API and database. A direct single marker centers at maximum zoom and opens its object; multi-object clusters open their list in one click. Physical-device keyboard language switching remains a separate P1 `UNRESOLVED`. |
| `DONE` | STEP 12 — Buy Request UX parity | Creation/editing, up to 8 uploaded photos, cards, category fallback and detail gallery implemented. Independent re-review PASS; integrated into `main`. |
| `DONE` | STEP 13 — Seller Offer redesign | Three creation paths, owned photo snapshots, editable terms, comparison and Deal snapshot. Final independent REVIEW PASS after photo-retention, lock-order and legacy-photo corrections; integrated into `main`. See [STEP_13_REVIEW.md](STEP_13_REVIEW.md). |
| `DONE` | STEP 14 — Delivery matching | Independent final REVIEW PASS after geographic and radius-validation corrections. Product, Buy Request, Seller Offer, Demand Subscription, matching and Notifications were checked against real PostgreSQL. See [STEP_14_REVIEW.md](STEP_14_REVIEW.md). |
| `DONE` | STEP 15 — Smart Search | Independent final re-review PASS after indexed candidate selection, exact COUNT, stable pagination and public search rate limit. Broad 10 000-row searches remain in the performance backlog; see [STEP_15_SEARCH.md](STEP_15_SEARCH.md). |
| `DONE` | STEP 16 — Category recommendation and validation | Independent final re-review №4 PASS after correction `badd55b`. Product and Buy Request keep recommendations and warnings without semantic HTTP 422; technical validation, duplicates, reports and historical appeals remain. See [STEP_16_CATEGORY_CONTROL.md](STEP_16_CATEGORY_CONTROL.md). |
| `DONE` | STEP 17 — Mobile UX, forms, USD and Buy Request seller modes | Independent REVIEW PASS. Real PostgreSQL concurrency, focused Deal regressions and Chromium E2E passed. Physical Android and on-screen keyboard remain UNVERIFIED. See [STEP_17_REVIEW.md](STEP_17_REVIEW.md). |
| `DONE` | STEP 18 — Smart geo clustering and map discovery | Independent final re-review PASS after high-zoom country search and viewport-boundary corrections. The full backend suite passed before review; targeted PostgreSQL, Chromium, typecheck and build passed after corrections. See [STEP_18_GEO_CLUSTERING.md](STEP_18_GEO_CLUSTERING.md). |
| `DONE` | STEP 6 — Google, Facebook, Telegram authentication | Independent review passed and implementation merged to `main`. Full suite: 128/129; only environment-dependent map integration fails. Real provider app QA remains UNVERIFIED. |
| `DONE` | STEP 7 — Reviews / Відгуки | Independent final review PASS; merged to `main`. Deal-based completed-request reviews audited; real-DB integration and live-browser E2E passed. |
| `FUTURE` | Advanced subscription filters, route/corridor matching | No implementation approval. |

## CURRENT STEP

**STEP 18 DONE — independent final REVIEW PASS.** Server aggregation reuses the current Product/Buy Request search predicates and the verified settlement-code directory; 320–1440 px Chromium E2E passed for region → district → marker. Initial review found a high-zoom nationwide search payload and a viewport-boundary count mismatch; both were corrected in `a1b9eaf` and passed focused browser/PostgreSQL regressions. The reviewer independently verified both corrections and reported no remaining findings. Step 17 map regressions and the pre-correction full backend suite (248 passed, 1 skipped) passed. A 10,000-record isolated QA benchmark returned two groups in 594 bytes at national scale. A common-word text query on that fixture was slow (12.4 s), and a dense city still returns thousands of detailed markers, so performance is not claimed for all searches. See [STEP_18_GEO_CLUSTERING.md](STEP_18_GEO_CLUSTERING.md). The next Step has not been selected.

**STEP 17 DONE — independent REVIEW PASS.** Mobile «Знайти», marker/card selection, map clearing, scrolling arrows and swipe, report explanation, category navigation, delivery rows and avatar field sizing passed focused Chromium checks. USD is preserved through Product, Buy Request, Seller Offer and Deal without conversion. Migration 052 defaults only new Requests to `single_seller`; the historical 20 kg QA Request remains `multiple_sellers` with two completed Deals and snapshots. Real concurrent API requests confirmed one-seller exclusion and quantity limits; focused Deal regressions and typecheck passed. Physical Android Chrome, a real on-screen keyboard and file chooser remain UNVERIFIED. See [STEP_17_REVIEW.md](STEP_17_REVIEW.md).

**STEP 16 DONE — independent final re-review №4 PASS.** Correction `badd55b` keeps semantic assessment as recommendation or warning and removes semantic HTTP 422 from Product and Buy Request creation, editing and publication. The author keeps the selected valid category; unknown items remain `uncertain`. Technical field/category checks, ownership, business rules and duplicate limits remain. Reports and historical migration-051 decisions/appeals remain available. The reviewer independently published eight phrases as both listing types, verified technical rejections and unchanged records, and passed 16/16 focused PostgreSQL tests plus root typecheck. An independent Chromium E2E passed at 390 and 1440 px for accessory Product, Buy Request, warning, continued publication, manual category choice and report. Correct listings can still receive false warnings, but publication succeeds. The prior independent Seller Offer E2E was not rerun because its code was unchanged. Full evidence and remaining limits: [STEP_16_CATEGORY_CONTROL.md](STEP_16_CATEGORY_CONTROL.md).

**STEP 15 DONE — independent final REVIEW PASS after `cb78a80`.** Migrations 047–049 and shared search code handle multiword, prefix, controlled morphology and typo matches across existing Product and Buy Request fields. The correction adds indexed candidates, stored word forms, separate match/rank functions, exact COUNT without reranking, stable pages and a local search rate limit. No new characteristics, brand or model input fields were added. Independent focused PostgreSQL tests passed 4/4, typecheck passed, and narrow Chromium QA passed at 1440/390 px. On the existing 1 130 active Products, `велосипед` took 230 ms median HTTP; on 10 000 same-category QA Products, selective `Trek` took 314/433 ms and broad queries about 1.2–1.8 s on typical measured runs. Broad searches and a process-local rate limit remain documented production risks. The next step awaits user direction. See [STEP_15_SEARCH.md](STEP_15_SEARCH.md).

**STEP 14 DONE — independent REVIEW PASS at `b5d1ad8`.** Migration 046 adds nullable structured delivery options without guessing old territories. Product, Request, Offer and Step 8 subscriptions support method-specific geography; matching distinguishes EXACT_MATCH, POSSIBLE_AGREEMENT, NO_MATCH and UNKNOWN. Coordinates must agree with the claimed settlement, and new radius values start at 1 km. Historical zero-radius matches with missing or unverified points remain UNKNOWN and do not trigger automatic Notifications; confirmed postal regions can match without coordinates. Deal snapshots retain agreed terms. Final focused real-PostgreSQL tests passed 70/70 in eight files; typecheck passed. Direct API checks confirmed HTTP 400 for 0/0.5/0.99 km, HTTP 201 for 1/1.5 km and unchanged database state after a rejected edit. Chromium at 390 px confirmed the UI minimum and no horizontal overflow. Earlier independent Step 14 Browser E2E passed 1/1 at 1440/390 px for unchanged subscription and notification flows. The full backend suite and full Browser E2E were not rerun after the last correction; physical-device keyboard switching remains UNVERIFIED. Details: [STEP_14_REVIEW.md](STEP_14_REVIEW.md); behavior contract: [STEP_14_IMPLEMENTATION.md](STEP_14_IMPLEMENTATION.md).

**STEP 13 DONE.** Migration 045 and three Seller Offer creation paths, owned photos, editing, comparison and Deal snapshots passed final independent review. Correction `1945b3e` fixes advisory/Product lock order, copies surviving photos of legacy Offers when selected, and prevents explicitly removed legacy photos from reappearing. See [STEP_13_REVIEW.md](STEP_13_REVIEW.md). Physical mobile keyboard switching remains UNVERIFIED.

**STEP 12 DONE.** Independent re-review passed after correction `4d81bb7`: the API rejects changes to `fulfillmentMode` after an Offer (including a withdrawn Offer) or Deal, permits unrelated edits when the mode is unchanged, preserves records and agreed terms after HTTP 409, and serializes Offer creation with request editing through a row lock. The focused real-DB regression test and typecheck passed. Earlier Step 12 Chromium creation/editing/Offer/Deal QA passed at 1440/1280/1024/768/390/320 px; the backend suite had passed 209 tests (1 skipped). Live Step 8 subscription Browser E2E and opening a Request from a single map marker or cluster remain UNVERIFIED; focused subscription DB tests and map logic tests passed, so these are non-blocking follow-up QA. See [STEP_12_REVIEW.md](STEP_12_REVIEW.md). The physical-device keyboard language-switch issue remains separate.

**STEP 11 DONE.** Independent review passed against the real local frontend, API and database. The correction commits are `8426278` and `419df04`. Product, Buy Request and Profile favorites were added, opened from Favorites, then removed successfully. On desktop, a single filtered map result renders as an individual marker; selecting it centers the map at zoom 19 and opens the correct object. A real five-object cluster opened its object list in one click; the targeted map test covers exact same-coordinate results. `npm run typecheck` passes; `backend/` is identical to `main`, so the previously reported favorites integration type errors do not reproduce and are not Step 11 regressions. The physical-device keyboard language-switch issue remains a separate P1 `UNRESOLVED`; no PASS is claimed for it.

Earlier exact decimal conversion, country/region/city union, repeated territory input, unlimited unit/currency, both receipt defaults, SELF_PICKUP/SELLER_DELIVERY and preferred-delivery compatibility are retained. Main migrations 040–043 remain applied; this correction needs no new migration. Tests use an isolated PostgreSQL/PostGIS database. Implementer validation: 203/203 backend tests in 29 files, real provider suburbs test, 2/2 real authenticated browser flows without API stubs, typecheck/build and diff checks passed. Independent final re-review: notification backend 4/4, notification UI 6/6, focused subscription notification checks 2/2, authenticated Offer rejection E2E 1/1 and provider/token tests 26/26 passed. The known `iat = now + 61` boundary failure was confirmed as timing-dependent test instability, not a production regression. Both notification details and real matches map were checked at 1440/1024/768/390/320. Full evidence and remaining provider/HERE street/house risks are in DEMAND_SUBSCRIPTIONS.md. Step 7 remains DONE. Step 9 has not been started.

## REQUIRED CONTEXT

For Step 18: this file; [STEP_18_GEO_CLUSTERING.md](STEP_18_GEO_CLUSTERING.md); [PRODUCT.md](PRODUCT.md); [UX_RULES.md](UX_RULES.md); [map-discovery.md](map-discovery.md); [STEP_15_SEARCH.md](STEP_15_SEARCH.md); [STEP_17_IMPLEMENTATION.md](STEP_17_IMPLEMENTATION.md); the map API, settlement directory, delivery filters and focused tests. Do not load unrelated historical documents by default.

## AI WORKFLOW

`ChatGPT → Step → Codex Implementer → validation → risk-based independent review → PASS → PROJECT_STATE update → next Step`

- **Low:** implementer self-check; reviewer optional.
- **Medium:** implementer plus targeted validation; short independent review appropriate to scope.
- **High:** Deal lifecycle, permissions, migrations, notification business logic, matching, privacy/security, stock/reservation and transactional invariants require an independent Reviewer.
- **Very high:** large cross-cutting, security or data changes require a strong implementer and independent strong review.

Implementer and Reviewer assess work independently. A Reviewer does not assume the implementer PASS is correct and need not be a more expensive model. For every new Step ChatGPT records `Implementer: <model> — risk` and, when needed, `Reviewer: <model> — risk`; model choice depends on scope, risk, architecture, debugging and business/security impact, not a universal ranking. Available choices include GPT-5.6 Luna, Terra and Sol, GPT-6 variants and Astra; select them per Step rather than automatically choosing the most expensive option.

## DOCUMENT ROUTING

| Need | Authoritative home |
| --- | --- |
| Handoff, current Step, locked/open decisions, route to docs | This file |
| Product concepts and current domain flows | [PRODUCT.md](PRODUCT.md) |
| UI and responsive rules | [UX_RULES.md](UX_RULES.md) |
| Notifications, unread, destinations and subscriptions contract | [NOTIFICATIONS.md](NOTIFICATIONS.md) |
| Current MVP gaps and priorities | [MVP_INVENTORY.md](MVP_INVENTORY.md) |
| Test/E2E commands and evidence boundaries | [QA_REPORT.md](QA_REPORT.md) |
| Map/location behavior | [map-discovery.md](map-discovery.md), [location-search.md](location-search.md) |
| Working-tree and commit rules | [GIT_COMMIT_RULES.md](GIT_COMMIT_RULES.md) |

## AFTER EACH SUCCESSFUL STEP

1. Update only the relevant CURRENT summary, roadmap entry and authoritative feature doc.
2. Record validation and any remaining risk; do not create a changelog copy.
3. Mark the Step `READY FOR REVIEW` until the required independent review passes.
4. After Reviewer PASS, mark it `DONE` and set the next candidate without starting it automatically.

Step 8 follow-up: one repeated territory input reuses SettlementPicker, multiple region/country arrays in migration 043, suburbs capped at 20 km. Owned existing match count and /discover subscription-filtered map/list reuse notification matcher and public map projection. Legacy public place labels now resolve only through an exact unambiguous Ukrainian directory match, fixing existing Mlyniv Requests without rewriting records. Current final validation is recorded in DEMAND_SUBSCRIPTIONS.md, including the real authenticated browser flow and Rivne 10 km boundary/privacy checks; buyer-to-seller/product subscriptions remain a separate task under the user’s conditional scope. Independent final re-review passed; Step 9 has not been started.

## Step 21
Step 21: READY FOR INDEPENDENT REVIEW; виправлення Seller Offer перевірено, потрібен незалежний огляд нового HEAD. Деталі: STEP_21_PHOTO_GALLERY.md.

## Step 22 — підготовлено до незалежного огляду

Спрощення статусів розпочато в гілці `codex/step-22-simplified-statuses`. Основні перевірки виконано; обмеження та неперевірені сценарії наведені в [STEP_22_SIMPLIFIED_STATUSES.md](STEP_22_SIMPLIFIED_STATUSES.md).

## Step 23 — підготовлено до незалежного огляду

Поштові оператори та їхню сумісність впроваджено у залежній гілці `codex/step-23-postal-operators`. Повторні браузерні регресії Step 16 і Step 17 пройшли; статус — **READY FOR INDEPENDENT REVIEW**. Деталі та межі перевірок: [STEP_23_POSTAL_OPERATORS.md](STEP_23_POSTAL_OPERATORS.md).

## Step 32 — підготовлено до незалежного огляду

Вступ, контекстна допомога і статичні FAQ реалізовані в `codex/step-32-onboarding-help`; платний AI не підключено. Після Sol REVIEW FAIL виправлено захист незбережених форм і запуск підказок гостю після авторизації. Статус — **READY FOR SOL RE-REVIEW**; перевірки та їхні межі наведено в [STEP_32_ONBOARDING_HELP.md](STEP_32_ONBOARDING_HELP.md).

## Step 32 — UX refinement

У гілці `codex/step-32-ux-refinement` вдосконалено навчання і вибір дії для нового товару. Деталі, результати перевірок і питання щодо статусів: [STEP_32_UX_REFINEMENT.md](STEP_32_UX_REFINEMENT.md). Очікується незалежний огляд Sol.
# Footer, content management and feedback — work in progress

## Final CMS P3 fix

The CMS unsaved-change check now includes the draft's effective date and required-acceptance flag, alongside title, content and SEO. Migration `085_information_draft_effective_date.sql` stores the chosen calendar date separately from a published effective timestamp; the existing acceptance flag is stored on the unpublished revision. Publication still uses its existing explicit effective date and acceptance parameters. Chromium on an isolated database verified each field separately, both together, restoring initial values, save/reopen/reload, discard, native reload warning, and title/text/SEO regressions. CMS backend tests: 15 passed; typecheck and production build passed. See [browser results](qa/cms-final-p3/results.json) and [warning screenshot](qa/cms-final-p3/both-warning.png). The working database was not migrated; no actual legal draft was published.

## Targeted fixes after SOL final re-review

R01–R05 have targeted fixes, browser coverage and isolated database tests. The test report, migration 084 evidence, screenshots and remaining physical-device limitations are in [FOOTER_TARGETED_REREVIEW_FIXES.md](FOOTER_TARGETED_REREVIEW_FIXES.md). The branch awaits targeted independent SOL re-review; it has not been integrated into main.

## SOL review fixes — acceptance incomplete

SOL-01 and SOL-02 have code changes and focused API tests. Migration 083 was exercised on an isolated populated copy, and the 32 reported failures reproduced identically on main and the branch. Browser automation timed out twice, so the required browser, attachment privacy and PWA acceptance is not complete. See [FOOTER_SOL_FIXES.md](FOOTER_SOL_FIXES.md) and [FOOTER_SOL_FAILURES.md](FOOTER_SOL_FAILURES.md). Do not mark ready for SOL re-review until the remaining required checks are completed.

## Final integration and owner test preparation

- Migration `082_feedback_footer.sql` adds a protected `feedback` system action to the existing configured footer without replacing administrator settings. Its label, order and block are editable, while its destination and visibility remain protected. The CMS API and browser were checked for renaming, reordering, moving, saving and protection from hiding.
- Fixed mandatory legal acceptance blocking existing obligations: existing order completion, disputes, reviews and messages in existing conversations remain available. Withdrawal/rejection of existing offers and object reports remain available too. The isolated legal workflow test exercised registration/login, an existing offer and deal, communication, completion and mutual reviews before acceptance, plus new listings, requests and offers after acceptance. A separate CMS integration test covered a newly required revision and repeat acceptance. All published legal examples used for QA were explicitly synthetic; owner legal drafts were not published.
- On a fresh isolated copy of the working database, migrations 078–082 applied successfully and comparison found no missing or changed existing rows in 38 public tables. A separate empty database was migrated for owner testing; the working database was not migrated or changed.
- Focused checks: CMS, footer and content 15/15 tests; feedback 4/4; legal-obligations workflow 1/1; additional CMS/footer integration 8/8. Typecheck and production build passed. Browser checks over test HTTPS covered guest and signed-in screenshot uploads, admin/owner access to the screenshot, guest denial after logout, consented/omitted diagnostics, status and reply, footer controls, help and the browser's PWA installation guidance. Horizontal overflow checks on the informational page, feedback form, My Requests and footer editor covered 320, 390, 768, 1024, 1280 and 1440 CSS px; browser tests do not replace a physical-device check.
- An isolated test service is available only on the existing tailnet HTTPS mechanism; credentials are in the ignored local `docs/TEST_ACCOUNTS.local.md`. It contains only synthetic accounts and a non-binding training document; SMTP is deliberately unconfigured. The service depends on the running local process, Docker and Tailscale and is not a permanent deployment.
- Final browser CMS replay created a synthetic page, edited content and SEO, previewed and saved a draft, published two editions and restored the first as a new published edition.
- Fixed missing production SPA routes for direct opening and refresh, including the login and map routes. Still unverified: real SMTP delivery, actual PWA installation and push on a physical device, browser screenshot access by a different signed-in ordinary user (the isolated API test verified that denial), and a complete final browser replay of every CMS/business workflow. PWA service-worker source excludes private API responses from caching, but a full installed-device cache inspection was not performed. The two known legacy coordinate test failures remain outside scope. Do not mark READY FOR OWNER TESTING until required outstanding checks are resolved or explicitly accepted by the owner.

## User feedback — implementation and validation

- Migration `081_feedback.sql` adds requests, private database-stored screenshots, reply history, and `feedback.read`/`feedback.manage` permissions for the existing super-admin, admin and support roles. The migration was applied to an isolated copy of the current PostgreSQL database, together with pending migrations 078–080; the working database was not migrated.
- `/feedback` accepts guest and signed-in submissions in five categories, with an email, up to three validated PNG/JPEG/WebP screenshots (2 MB each), and opt-in bug diagnostics. Images are decoded and re-encoded without metadata; private attachment endpoints enforce owner or administrator access and use `no-store`. Technical routes are reduced to a short allowlist. A per-address rate limit applies to submissions.
- `/my/feedback` displays the signed-in user's own requests, screenshots and replies. The administrator section supports filtering, status changes, reply history and audit entries; replies notify signed-in users. Guest reply delivery uses the existing SMTP configuration and records sent, not configured or failed rather than reporting false success. Request storage does not depend on SMTP.
- Focused isolated PostgreSQL tests passed 4/4 for all categories, diagnostics, image validation/metadata, own and foreign access, admin rights, filters, status, replies, notification, audit, rate limit, absent SMTP and pagination with over 100 requests. `npm run typecheck` and `npm run build` passed; Vite warned about large output chunks. Browser QA covered guest and signed-in submissions, a reply in My Requests, administration search/status/reply, absent SMTP, and persistence after restarting the isolated application. Form and admin pages had no horizontal overflow at 320, 390 and 1280 CSS pixels; the guest mobile menu and map were visually checked at 390 px. The screenshot upload was checked through the API, not the browser; physical-device PWA installation and delivery through a configured real SMTP server remain unverified.
- The two previously identified coordinate expectation failures in `products.integration.test.ts` remain outside this task. The full backend suite was not rerun. Final integration across all CMS, legal and feedback flows remains outstanding; do not mark READY FOR OWNER TESTING.
- Both request lists support page navigation in groups of 100; switching to page 2 was also checked in the browser for each list. The feedback link is a protected system action: administrators can rename, reorder and move it between footer blocks, but cannot hide or delete it.

- The legal draft texts, legal page component and styling were selectively brought from `origin/codex/legal-footer-compliance`; unrelated map, geolocation, privacy and authentication changes were not carried over.
- `/legal` and `/legal/:document` keep their existing entry routes. Published CMS pages appear publicly; unpublished changes are available only through the protected administration API. Unpublished legal routes remain marked `noindex, nofollow` and display only an unpublished notice.
- Legal draft text is excluded from the public frontend bundle and stored in protected CMS drafts. The previously public non-legal information pages are retained as public editions.
- Migrations `078_information_pages.sql`, `079_information_drafts.sql` and `080_publish_existing_information.sql` add page revisions, explicit legal acceptances, footer settings and administrative permissions; existing legal texts are seeded as drafts, with no backdated acceptances. Migrations were exercised only on isolated test databases, not applied to the existing project database.
- Admin pages expose structured editing, preview, drafts, revision history, publication and footer configuration. Server validation accepts a fixed structured document format and safe URLs, not executable HTML. Published editions are immutable; restoring one creates a new draft. Required legal/footer links and help/install system actions cannot be hidden or removed through the footer API.
- The application prompts signed-in users for a specifically required current legal revision; new listings and offers require acceptance, while messages in existing conversations and actions needed to complete, dispute or review existing orders remain available. This behavior does not record optional consents.
- The feedback stage is described above. In an isolated copy of the database, a temporary administrator created, edited, previewed and published a test page, changed SEO, restored an earlier edition as a draft, and changed and reloaded footer settings. Mandatory links were protected in the UI. An ordinary user could not enter the administration pages. Only an explicitly synthetic legal document was published and accepted in this test; owner legal drafts were not published.
- Migrations 078–080 were applied to an isolated copy of the existing database. A comparison of all 38 pre-existing public tables confirmed that existing rows were retained (new administration permission rows were expected). The working database was not migrated.
- The legal acceptance notice no longer covers the interface: browser testing confirmed sign-in, opening a listing, logout and acceptance of the synthetic document. The CMS/footer editor was adjusted for narrow screens; footer settings had no horizontal overflow at 320, 390, 768, 1024, 1280 and 1440 CSS pixels. These checks do not establish a pass for every marketplace workflow or PWA installation.
- On identical isolated copies of the current main database, both main and this branch failed the same two `products.integration.test.ts` comparisons. The old test expectations include exact coordinates and an older delivery geography; current main returns the privacy-preserving public point. Do not revert current privacy behavior to satisfy those expectations. A complete branch test run was interrupted after other failures; a subsequent full main run was stopped after more than eight minutes without a complete report. The remaining failures have not all been compared or attributed, and the full suite is not a pass.
- Focused CMS integration tests passed 4/4 against an isolated database; they now create a synthetic legal document rather than publish an owner's draft. They also verify authenticated profile and listing reads before acceptance. `npm run typecheck` and `npm run build` passed (Vite warned about large chunks). Browser checks did not cover all offer/deal scenarios, PWA installation or a physical mobile device; those remain unverified. The stage is not READY FOR OWNER TESTING until the mandatory checks are completed.
- Operator details, legal content and publication require the owner's later confirmation.
- Environment checkpoint: the npm registry responds; `npm cache verify` failed with `EMFILE` and Node 21 is outside Vite's declared engine range. A local dependency-copy attempt followed workspace links and overwrote tracked files; those files were restored from the checkpoint before rerunning the legal-route tests. Do not use `robocopy /E` on workspace `node_modules` junctions.

## Footer package — local main integration, 2026-12-14

- The owner reported **SOL FINAL P3 RE-REVIEW PASS** for `5bf21299dd24bb07abd2e838a5374375f50b4a78`. The package was fast-forwarded locally from `2f63d570ff81ee29e122d628f687b18ad563bcf1`; local backup branch: `backup/main-before-footer-20261214`. Footer, information CMS, legal revision management and feedback are included.
- Working PostgreSQL `navpaky`: migrations 078–085 applied with the project migration runner; a second run reported up to date. A custom-format database backup and PostgreSQL globals are at `C:\Users\PC\Documents\D\db-backups\footer-main-integration-20261214`. The archive was restored successfully in a network-isolated PostGIS container. After migration, counts and complete row hashes of 14 key business tables matched the migrated restored copy; no unvalidated foreign keys or published revisions requiring legal acceptance were found. No QA records or legal documents were imported.
- Typecheck and production build passed (Vite reported large chunks); `git diff --check` passed before this documentation update. Browser smoke on the candidate covered the map and existing listing groups, feedback form, published about page, footer, help and PWA installation panel. The feedback form also loaded through the existing Tailscale HTTPS address on the main application. No feedback was submitted to the working database.
- Authenticated smoke remains incomplete: the four existing local QA accounts returned HTTP 401 against the working database; no valid administrative QA credentials were available. Admin CMS/footer controls, My Feedback and authenticated workflows were not verified in this environment. A product was opened successfully through main HTTPS; the working database contains no buy requests, so opening a request could not be verified. These checks were subsequently completed against an isolated restored copy as described below; authenticated access to the actual working database remains unverified. Physical-device PWA installation remains unverified.
- The 32 previously documented baseline test failures are preserved in [FOOTER_SOL_FAILURES.md](FOOTER_SOL_FAILURES.md); the broad test suite was not rerun. Legal texts and operator details still require owner approval.

## Footer package — authenticated smoke, 2026-12-14

- The four prior local QA logins returned 401 because none of those usernames or email addresses exist in the working `navpaky` database. The backend database target was confirmed as local PostgreSQL port 5432. Existing accounts and roles were not changed; no QA accounts were created in the working database.
- Against isolated restored copies of the migrated database, targeted integration checks passed: information CMS and footer 4/4, feedback 8/8, legal obligations including registration and login 1/1. A separate live HTTP smoke used newly registered isolated users and the existing offline admin bootstrap: registration, login/logout, admin session, CMS and footer APIs, feedback submission and admin reply, personal feedback, notification, legal acceptance status, and creation and direct opening of an isolated buy request passed. No unexpectedly required legal document was active on the clean copy.
- A browser session on the isolated application confirmed the administrator dashboard, information pages, footer settings and feedback with its test reply. The working database still has no verified local QA credentials; authenticated access to that actual database was not exercised. Physical-phone PWA installation remains unverified.
- The sole change between the SOL-approved package and this integration documentation is `docs/PROJECT_STATE.md`. The earlier database backup, migrations, smoke results and preserved baseline test failure report remain as documented above. No actual legal draft was published.
