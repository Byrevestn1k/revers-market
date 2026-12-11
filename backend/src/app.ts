import { listProductSubscriptions, getProductSubscription, saveProductSubscription, deleteProductSubscription, productSubscriptionMatches } from './product-subscriptions.js'
import { adminRouter } from './admin/router.js'
import { informationPublicRouter } from './information-public.js'
import { feedbackRouter } from './feedback.js'
import { exchangeRates } from './exchange-rates.js'
import cors from 'cors'
import express from 'express'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { constants, existsSync, readFileSync } from 'node:fs'
import { getShareAvatar, getSharePayload, injectShareMetadata, type ShareType } from './share.js'
import sharp from 'sharp'
import { PhotoValidationError } from './photo-storage.js'
import { checkDatabase, pool } from './db/client.js'
import { confirmEmail, login, logout, optionalAuth, readOnlyAuth, register, resendVerification, requireAuth, requestSessionHash } from './auth.js'
import { pushConfig, savePushSubscription, deletePushSubscription, pushSubscriptionStatus, pushBindingStatus } from './web-push-service.js'
import { confirmEmailCode, sendEmailCode } from './email-verification.js'
import { requestPasswordReset, resetPassword, verifyPasswordResetCode } from './password-reset.js'
import { changePassword } from './password-change.js'
import { getPrivateProfile, getPublicProfile, updatePrivacy, updateProfile } from './profiles.js'
import { createProduct, deleteProduct, getProduct, listCategories, listPopularCategories, listProducts, updateProduct } from './products.js'
import { acceptOffer, createBuyRequest, createOffer, getBuyRequest, listBuyRequests, listMyOffers, listOffers, rejectOffer, updateBuyRequest, updateOffer, withdrawOffer } from './buy-requests.js'
import { createMessage, getOrder, getOrderConversation, getOrderDeliveryAddress, getOrCreateListingConversation, getOrCreateOfferConversation, getOrCreateProfileConversation, listMessages, listOrders, openDispute, resolveDispute, markConversationRead, updateOrderStatus, confirmDeal, failDeal, markDealCompleted } from './order-service.js'
import { getConversationContext, changeNegotiation } from './negotiation-service.js'
import { getDirectProposals, changeDirectProposal } from './direct-product-service.js'
import { getOrderContact } from './order-service.js'
import { recordOfferView } from './buy-requests.js'
import { blockUser, createReport, createReview, deleteConversationForParticipant, getBlockStatus, listConversations, listModerationReports, listNotifications, listReports, listReviews, markNotificationsRead, unblockUser, updateConversationArchived, updateConversationPinned, updateReportModeration } from './community-service.js'
import { adaptiveRadius, clampRadius, MapService, type MapFilterState } from './map-service.js'
import { cityBoundary } from './city-boundaries.js'
import { getSettlement, listSettlementRegions, listSettlementsInRegion, searchSettlements, settlementCodesInRegion } from './settlements.js'
import { confirmPhoneVerification, requestPhoneChange } from './phone-verification.js'
import { externalAuthRouter } from './external-auth.js'
import type { exchangeProfile } from './external-auth-providers.js'
import { deleteDemandSubscription, getDemandSubscriptionMatches, getDemandSubscription, listDemandSubscriptions, saveDemandSubscription } from './demand-subscriptions.js'
import { listFavorites, removeFavorite, setFavorite } from './favorites.js'
import { createSearchRateLimiter } from './search-rate-limit.js'
import { assessCategory, createCategoryRecommendationRateLimit } from './category-recommendation.js'
import { attributeDefinitions } from './category-attributes.js'
import { createCategoryAppeal, listCategoryAppeals, updateCategoryAppeal } from './category-appeals.js'
import { getAdminAccess, loadAdminAccess, mutationProtection, requirePermission } from './admin/access.js'
import { canReadListingPhoto } from './listing-photo-access.js'
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { basename, dirname, posix, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const mapService = new MapService()
const thumbnailCache = new Map<string, { data: Buffer; expiresAt: number }>()
const thumbnailPending = new Map<string, Promise<Buffer>>()
const thumbnailCacheLimit = 100
const thumbnailConcurrencyLimit = 8
const thumbnailPendingLimit = 64
let thumbnailsActive = 0
const thumbnailWaiters: (() => void)[] = []
const defaultUploadsRoot = fileURLToPath(new URL('../uploads', import.meta.url))
const uploadPath = /^\/(products|buy-requests|offers)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/([0-9a-z-]+))?\/(\d+)\.(jpg|png|webp|gif)$/

async function hasPlainEntries(root: string, parts: string[]): Promise<boolean> {
    let parent = dirname(root)
    for (const [index, name] of [basename(root), ...parts].entries()) {
        const entry = (await readdir(parent, { withFileTypes: true })).find(item => item.name === name)
        const isFile = index === parts.length
        if (!entry || entry.isSymbolicLink() || (isFile ? !entry.isFile() : !entry.isDirectory())) return false
        parent = resolve(parent, name)
    }
    return true
}

async function safeUploadFile(path: string, uploadsRoot: string): Promise<Buffer | null> {
    const match = uploadPath.exec(path)
    if (!match) return null
    const configuredRoot = resolve(uploadsRoot)
    const parts = [match[1], match[2], ...(match[3] ? [match[3]] : []), `${match[4]}.${match[5]}`]
    if (!await hasPlainEntries(configuredRoot, parts)) return null
    const rootBefore = await lstat(configuredRoot, { bigint: true })
    if (!rootBefore.isDirectory() || rootBefore.isSymbolicLink() || rootBefore.ino === 0n) return null
    const root = await realpath(configuredRoot)
    if (root !== configuredRoot) return null
    const paths = parts.map((_, index) => resolve(root, ...parts.slice(0, index + 1)))
    const before = await Promise.all(paths.map(path => lstat(path, { bigint: true })))
    if (before.some((entry, i) => entry.isSymbolicLink() || entry.ino === 0n || (i < before.length - 1 ? !entry.isDirectory() : !entry.isFile() || entry.nlink !== 1n))) return null
    const expected = paths[paths.length - 1]
    if (await realpath(expected) !== expected) return null
    const handle = await open(expected, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
        const initial = await handle.stat({ bigint: true }), last = before[before.length - 1]
        if (!initial.isFile() || initial.nlink !== 1n || initial.dev !== last.dev || initial.ino !== last.ino) return null
        const bytes = await handle.readFile()
        const after = await handle.stat({ bigint: true })
        if (after.dev !== initial.dev || after.ino !== initial.ino || after.nlink !== 1n || after.size !== initial.size || after.mtimeNs !== initial.mtimeNs || after.ctimeNs !== initial.ctimeNs) return null
        const current = await Promise.all(paths.map(path => lstat(path, { bigint: true })))
        const rootAfter = await lstat(configuredRoot, { bigint: true })
        if (rootAfter.isSymbolicLink() || rootAfter.dev !== rootBefore.dev || rootAfter.ino !== rootBefore.ino || await realpath(configuredRoot) !== root || current.some((entry, i) => entry.isSymbolicLink() || entry.dev !== before[i].dev || entry.ino !== before[i].ino) || await realpath(expected) !== expected || !await hasPlainEntries(configuredRoot, parts)) return null
        return bytes
    } finally { await handle.close() }
}

const renderThumbnail = async (file: Buffer): Promise<Buffer> => {
    if (thumbnailsActive < thumbnailConcurrencyLimit) thumbnailsActive++
    else await new Promise<void>(resolve => thumbnailWaiters.push(resolve))
    try {
        return await sharp(file, { failOn: 'warning' }).rotate().resize(320, 320, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 75 }).toBuffer()
    } finally {
        const next = thumbnailWaiters.shift()
        if (next) next()
        else thumbnailsActive--
    }
}

function sendPhoto(request: express.Request, response: express.Response, bytes: Buffer, mime: string) {
    const etag = `"${createHash('sha256').update(bytes).digest('hex')}"`
    response.type(mime).set({ ETag: etag, 'Accept-Ranges': 'bytes' })
    if (request.fresh) { response.status(304).end(); return }
    const header = request.get('Range'), ifRange = request.get('If-Range')
    const range = header && (!ifRange || ifRange === etag) ? /^bytes=(\d*)-(\d*)$/.exec(header) : null
    if (range && (range[1] || range[2])) {
        const length = bytes.length
        const start = range[1] ? Number(range[1]) : Math.max(0, length - Number(range[2]))
        const end = range[1] ? (range[2] ? Math.min(Number(range[2]), length - 1) : length - 1) : length - 1
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= length || start > end || (!range[1] && Number(range[2]) === 0)) {
            response.status(416).set('Content-Range', `bytes */${length}`).end(); return
        }
        response.status(206).set('Content-Range', `bytes ${start}-${end}/${length}`).send(bytes.subarray(start, end + 1)); return
    }
    response.send(bytes)
}

type HandlerResult = { status: number; body?: unknown }
type RequestHandler = (request: express.Request, response: express.Response) => Promise<HandlerResult>

const withResult = (handler: RequestHandler) =>
    async (request: express.Request, response: express.Response, next: express.NextFunction) => {
        try {
            const result = await handler(request, response)
            if (result.status === 204) response.status(204).send()
            else response.status(result.status).json(result.body)
        } catch (error) { next(error) }
    }

export const createApp = (options: { providerExchange?: typeof exchangeProfile; uploadsRoot?: string } = {}) => {
    const app = express()
    const uploadsRoot = options.uploadsRoot ?? defaultUploadsRoot
    const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173'
    const allowedFrontendUrls = [...new Set([frontendUrl, 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:5174', 'http://127.0.0.1:5174'])]

    app.use(cors({ origin: allowedFrontendUrls, credentials: true }))
    app.use(['/api/buy-requests', '/api/products'], express.json({ limit: '56mb' }))
    app.use('/api/feedback', express.json({ limit: '9mb' }))
    app.use(express.json({ limit: '8mb' }))
    app.get('/api/photo-thumbnail', readOnlyAuth, async (request, response) => {
        const path = typeof request.query.path === 'string' ? request.query.path : ''
        const match = uploadPath.exec(path.slice('/uploads'.length))
        if (!match) { response.status(404).end(); return }
        try {
            response.set('Cache-Control', 'no-store')
            if (!await canReadListingPhoto(path, request.authUser?.id)) { response.status(404).end(); return }
            const file = await safeUploadFile(path.slice('/uploads'.length), uploadsRoot)
            if (!file) { response.status(404).end(); return }
            const cacheKey = `${uploadsRoot}:${path}:${createHash('sha256').update(file).digest('hex')}`
            const cached = thumbnailCache.get(cacheKey)
            if (cached && cached.expiresAt > Date.now()) {
                if (!await canReadListingPhoto(path, request.authUser?.id)) { response.status(404).end(); return }
                sendPhoto(request, response, cached.data, 'image/webp'); return
            }
            let pending = thumbnailPending.get(cacheKey)
            if (!pending) {
                if (thumbnailPending.size >= thumbnailPendingLimit) { response.status(503).set('Retry-After', '1').end(); return }
                pending = renderThumbnail(file)
                thumbnailPending.set(cacheKey, pending)
            }
            let thumbnail: Buffer
            try { thumbnail = await pending } finally { if (thumbnailPending.get(cacheKey) === pending) thumbnailPending.delete(cacheKey) }
            // Visibility may change while a thumbnail is being rendered.
            if (!await canReadListingPhoto(path, request.authUser?.id)) { response.status(404).end(); return }
            if (thumbnailCache.size >= thumbnailCacheLimit) thumbnailCache.delete(thumbnailCache.keys().next().value!)
            thumbnailCache.set(cacheKey, { data: thumbnail, expiresAt: Date.now() + 3600_000 })
            sendPhoto(request, response, thumbnail, 'image/webp')
        } catch { response.status(404).end() }
    })
    // Express does not mount /uploads when its separator is percent-encoded;
    // reject those aliases before the general frontend static middleware.
    app.use((request, response, next) => {
        try {
            const normalized = posix.normalize(decodeURIComponent(request.path).replace(/\\/g, '/'))
            if (/^\/uploads(?:\/|$)/i.test(normalized) && !/^\/uploads(?:\/|$)/i.test(request.path)) {
                response.status(404).set('Cache-Control', 'no-store').end(); return
            }
            next()
        } catch { response.status(404).set('Cache-Control', 'no-store').end() }
    })
    app.use('/uploads', (request, response, next) => {
        // No unrecognised path reaches static or the later frontend fallback.
        const match = uploadPath.exec(request.path)
        if (!match || !['GET', 'HEAD'].includes(request.method)) { response.status(404).set('Cache-Control', 'no-store').end(); return }
        return readOnlyAuth(request, response, next)
    }, async (request, response) => {
        try {
            const match = uploadPath.exec(request.path)!
            response.set('Cache-Control', 'no-store')
            if (!await canReadListingPhoto(`/uploads${request.path}`, request.authUser?.id)) { response.status(404).end(); return }
            const bytes = await safeUploadFile(request.path, uploadsRoot)
            if (!bytes || !await canReadListingPhoto(`/uploads${request.path}`, request.authUser?.id)) { response.status(404).end(); return }
            const ext = match[5] === 'jpg' ? 'jpeg' : match[5]
            sendPhoto(request, response, bytes, `image/${ext}`)
        } catch { if (!response.headersSent) response.status(404).set('Cache-Control', 'no-store').end() }
    })
    app.get('/api/share-avatar/:username', async (request, response, next) => {
        try {
            const bytes = await getShareAvatar(String(request.params.username), request)
            if (!bytes) { response.sendStatus(404); return }
            const metadata = await sharp(bytes, { limitInputPixels: 40_000_000 }).metadata().catch(() => null)
            if (!metadata?.format || !['png', 'jpeg', 'webp', 'gif'].includes(metadata.format)) { response.sendStatus(404); return }
            response.set('Cache-Control', 'no-store').type(`image/${metadata.format}`).send(bytes)
        } catch (error) { next(error) }
    })
    app.get('/api/share/:type/:id', async (request, response, next) => {
        try {
            const type = String(request.params.type) as ShareType
            if (!['product', 'buy_request', 'profile', 'review'].includes(type)) { response.sendStatus(404); return }
            const payload = await getSharePayload(type, String(request.params.id), request, typeof request.query.review === 'string' ? request.query.review : undefined)
            if (!payload) { response.sendStatus(404); return }
            response.set('Cache-Control', 'no-store').json(payload)
        } catch (error) { next(error) }
    })
    const frontendRoot = fileURLToPath(new URL('../../frontend/', import.meta.url))
    const builtRoot = join(frontendRoot, 'dist')
    app.get(['/products/:id', '/buy-requests/:id', '/profiles/:id'], optionalAuth, async (request, response, next) => {
        try {
            const type: ShareType = request.path.startsWith('/products/') ? 'product' : request.path.startsWith('/buy-requests/') ? 'buy_request' : request.query.review ? 'review' : 'profile'
            const payload = await getSharePayload(type, String(request.params.id), request, typeof request.query.review === 'string' ? request.query.review : undefined)
            let ownerAccess = false
            let adminAccess = false
            const id = String(request.params.id)
            if (!payload && request.authUser && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
                if (type === 'product') { const result = await getProduct(id, request.authUser); ownerAccess = 'product' in result.body && result.body.product?.owner.id === request.authUser.id }
                if (type === 'buy_request') { const result = await getBuyRequest(id, request.authUser); ownerAccess = 'buyRequest' in result.body && result.body.buyRequest?.buyer?.id === request.authUser.id }
                if (!ownerAccess && (type === 'product' || type === 'buy_request')) {
                    const access = await getAdminAccess(request.authUser.id)
                    const permission = type === 'product' ? 'products.read' : 'requests.read'
                    if (access.permissions.includes('admin.access') && access.permissions.includes(permission)) {
                        const table = type === 'product' ? 'products' : 'buy_requests'
                        const found = await pool.query(`SELECT 1 FROM ${table} WHERE id=$1 AND moderation_hidden`, [id])
                        adminAccess = Boolean(found.rowCount)
                    }
                }
            }
            if (!payload && !ownerAccess && !adminAccess) { response.status(404).set('Cache-Control', 'no-store').type('html').send('<!doctype html><html lang="uk"><meta charset="utf-8"><title>Сторінка недоступна — ДещоТреба</title><p>Сторінка недоступна або більше не публічна.</p><a href="/">На головну</a></html>'); return }
            const isBuilt = import.meta.url.includes('/dist/') && existsSync(join(builtRoot, 'index.html'))
            const index = isBuilt ? join(builtRoot, 'index.html') : join(frontendRoot, 'index.html')
            let html = readFileSync(index, 'utf8')
            if (!isBuilt) html = html.replace('<head>', `<head><script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type; window.__vite_plugin_react_preamble_installed__ = true;</script><script type="module" src="/@vite/client"></script>`)
            response.status(200).set('Cache-Control', 'no-store').type('html').send(payload ? injectShareMetadata(html, payload) : html)
        } catch (error) { next(error) }
    })
    if (existsSync(builtRoot)) app.use(express.static(builtRoot))
    // The Web Push destinations are SPA routes. Public share routes above keep
    // their own server-rendered OG metadata and authorization handling.
    app.get(['/admin', '/admin/*', '/auth/login', '/auth/register', '/dashboard', '/discover', '/products', '/map', '/my/products', '/my/products/new', '/my/products/:id/edit', '/my/requests', '/my/requests/new', '/requests', '/orders', '/messages', '/messages/:id', '/settings/profile', '/settings/demand-subscriptions', '/settings/product-subscriptions', '/favorites', '/cabinet', '/my/feedback', '/feedback', '/notifications', '/legal', '/legal/:document'], async (_request, response, next) => {
        try {
            let seo: { title: string; description: string } | null = null
            const legalPath = /^\/legal(?:\/|$)/.test(_request.path)
            const slug = String(_request.params.document ?? '')
            if (legalPath && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
                try {
                    const result = await pool.query(`SELECT coalesce(nullif(r.seo_title,''),r.title) AS title,r.seo_description AS description
                      FROM information_pages p JOIN LATERAL (SELECT title,seo_title,seo_description FROM information_page_revisions WHERE page_id=p.id AND published_at IS NOT NULL AND effective_at<=now() ORDER BY effective_at DESC,number DESC LIMIT 1) r ON true
                      WHERE p.slug=$1 AND p.archived_at IS NULL`, [slug])
                    seo = result.rows[0] ?? null
                } catch { /* Existing draft pages stay available before the CMS migration. */ }
            }
            if (legalPath && !seo && slug !== 'updates') response.set('X-Robots-Tag', 'noindex, nofollow')
            const isBuilt = import.meta.url.includes('/dist/') && existsSync(join(builtRoot, 'index.html'))
            const index = isBuilt ? join(builtRoot, 'index.html') : join(frontendRoot, 'index.html')
            let html = readFileSync(index, 'utf8')
            if (seo) {
                const escape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!))
                html = html.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(seo.title)} — ДещоТреба</title>`)
                html = html.replace(/<meta name="description" content="[^"]*"\s*\/>/, () => `<meta name="description" content="${escape(seo.description)}" />`)
            }
            if (!isBuilt) html = html.replace('<head>', `<head><script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$ = () => {}; window.$RefreshSig$ = () => type => type; window.__vite_plugin_react_preamble_installed__ = true;</script><script type="module" src="/@vite/client"></script>`)
            response.set('Cache-Control', 'no-store').type('html').send(html)
        } catch (error) { next(error) }
    })
    app.use('/api/admin', adminRouter())
    app.use('/api/information', informationPublicRouter())
    app.use('/api/feedback', feedbackRouter())
    app.use('/api/auth/external', externalAuthRouter(options.providerExchange))
    app.get(['/api/products', '/api/buy-requests', '/api/map/markers'], createSearchRateLimiter())

    app.get('/api/exchange-rates', withResult(async () => {
        const rates = await exchangeRates.get()
        return rates ? { status: 200, body: { rates } } : { status: 503, body: { error: 'RATES_UNAVAILABLE', message: 'Перерахунок тимчасово недоступний' } }
    }))

    app.get('/health', withResult(async () => {
        const database = await checkDatabase()
        const status = database.status === 'ok' ? 'ok' : 'degraded'
        return { status: status === 'ok' ? 200 : 503, body: { status, service: 'backend', database, timestamp: new Date().toISOString() } }
    }))

    app.post('/api/auth/register', withResult((request, response) => register(request.body ?? {}, response)))

    app.post('/api/auth/login', createSearchRateLimiter({ all: true, max: 10, errorCode: 'LOGIN_RATE_LIMIT', message: 'Забагато спроб входу. Спробуйте через хвилину.' }), withResult((request, response) => login(String(request.body?.username ?? ''), String(request.body?.password ?? ''), response)))
    app.post('/api/auth/password-reset/request', withResult((request) => requestPasswordReset(String(request.body?.method ?? ''), String(request.body?.contact ?? ''), String(request.body?.countryCode ?? ''))))
    app.post('/api/auth/password-reset/verify', withResult((request) => verifyPasswordResetCode(String(request.body?.method ?? ''), String(request.body?.contact ?? ''), String(request.body?.code ?? ''), String(request.body?.countryCode ?? ''))))
    app.post('/api/auth/password-reset/confirm', withResult((request) => resetPassword(String(request.body?.resetGrant ?? ''), String(request.body?.password ?? ''), String(request.body?.confirmation ?? ''))))
    app.post('/api/profile/me/password', requireAuth, withResult((request) => changePassword(request.authUser!.id, String(request.body?.currentPassword ?? ''), String(request.body?.newPassword ?? ''), String(request.body?.confirmation ?? ''))))

    app.post('/api/auth/resend-verification', requireAuth, withResult((request) => resendVerification(request.authUser!)))

    app.post(['/api/auth/confirm-email', '/api/auth/verify-email'], withResult((request) => confirmEmail(String(request.body?.token ?? ''))))
    app.post('/api/profile/me/email-verification', requireAuth, withResult(async (request) => ({ status: 200, body: await sendEmailCode(request.authUser!.id, String(request.body?.email ?? request.authUser!.email ?? '')) })))
    app.post('/api/profile/me/email-verification/confirm', requireAuth, withResult(async (request) => ({ status: (await confirmEmailCode(request.authUser!.id, String(request.body?.code ?? ''))).ok ? 200 : 400, body: { ok: true } })))

    app.post('/api/auth/logout', withResult((request, response) => logout(request, response)))

    app.get('/api/auth/me', optionalAuth, (request, response) => {
        if (!request.authUser) { response.status(401).json({ error: 'AUTH_REQUIRED', message: 'Потрібно увійти в обліковий запис' }); return }
        response.set('Cache-Control', 'no-store').json({ user: request.authUser, sessionId: request.authSessionId })
    })

    // Push UI and service-worker requests may finish after another tab changes
    // account; never clear the browser's newer cookie on an old 401 response.
    app.use('/api/push', readOnlyAuth, (request, response, next) => {
        response.set('Cache-Control', 'no-store')
        if (!request.authUser) { response.status(401).json({ error: 'AUTH_REQUIRED' }); return }
        next()
    })
    app.get('/api/push/session', (request, response) => response.json({ userId: request.authUser!.id, sessionId: request.authSessionId }))
    app.get('/api/push/config', (_request, response) => { const config = pushConfig(); response.set('Cache-Control', 'no-store').json({ enabled: Boolean(config), publicKey: config?.publicKey ?? null }) })
    app.post('/api/push/status', withResult((request, response) => {
        response.set('Cache-Control', 'no-store')
        if (request.body?.expectedUserId !== request.authUser!.id || request.body?.expectedSessionId !== request.authSessionId) return Promise.resolve({ status: 409, body: { error: 'PUSH_ACCOUNT_CHANGED' } })
        return pushSubscriptionStatus(request.authUser!.id, requestSessionHash(request)!, request.body?.endpoint)
    }))
    app.post('/api/push/binding', withResult((request, response) => { response.set('Cache-Control', 'no-store'); return pushBindingStatus(request.authUser!.id, requestSessionHash(request)!, request.body?.binding) }))
    app.post('/api/push/subscriptions', withResult(request => {
        // The expected identity records whose consent the UI obtained; the
        // authenticated session remains the sole source of authority.
        if (request.body?.expectedUserId !== request.authUser!.id || request.body?.expectedSessionId !== request.authSessionId) return Promise.resolve({ status: 409, body: { error: 'PUSH_ACCOUNT_CHANGED' } })
        return savePushSubscription(request.authUser!.id, requestSessionHash(request)!, request.body?.subscription)
    }))
    app.delete('/api/push/subscriptions', withResult(request => {
        if (request.body?.expectedUserId !== request.authUser!.id || request.body?.expectedSessionId !== request.authSessionId) return Promise.resolve({ status: 409, body: { error: 'PUSH_ACCOUNT_CHANGED' } })
        return deletePushSubscription(request.authUser!.id, requestSessionHash(request)!, request.body ?? {})
    }))

    app.get('/api/profiles/:username', withResult((request) => getPublicProfile(String(request.params.username), request)))

    app.get('/api/profiles/:username/reviews', withResult((request) => listReviews(String(request.params.username))))

    app.get('/api/profile/me', requireAuth, withResult((request) => getPrivateProfile(request.authUser!)))

    app.patch('/api/profile/me', requireAuth, withResult((request) => updateProfile(request.authUser!, request.body ?? {})))

    app.patch('/api/profile/me/privacy', requireAuth, withResult((request) => updatePrivacy(request.authUser!, request.body ?? {})))
    app.post('/api/profile/me/phone-verification', requireAuth, withResult((request) => requestPhoneChange(request.authUser!.id, String(request.body?.countryCode ?? ''), String(request.body?.phone ?? ''))))
    app.post('/api/profile/me/phone-verification/confirm', requireAuth, withResult(async (request) => {
        const result = await confirmPhoneVerification(request.authUser!.id, String(request.body?.code ?? ''))
        return result.ok ? { status: 200, body: { ok: true } } : { status: 400, body: { error: 'INVALID_PHONE_CODE', message: 'Неправильний або застарілий код підтвердження' } }
    }))

    app.get('/api/categories', withResult(() => listCategories()))
    app.get('/api/categories/popular', withResult(() => listPopularCategories()))
    app.get('/api/categories/:id/attributes', withResult(async (request) => {
        const id = String(request.params.id)
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return { status: 400, body: { error: 'VALIDATION_ERROR' } }
        return { status: 200, body: { attributes: await attributeDefinitions(id) } }
    }))
    app.post('/api/categories/recommend', requireAuth, createCategoryRecommendationRateLimit(), withResult(async (request) => {
        const { title, description, categoryId, unit, attributeHints } = request.body ?? {}
        if (typeof title !== 'string' || title.length > 160 || typeof description !== 'undefined' && (typeof description !== 'string' || description.length > 5000) || typeof categoryId !== 'undefined' && typeof categoryId !== 'string') return { status: 400, body: { error: 'VALIDATION_ERROR' } }
        if (attributeHints !== undefined && (!Array.isArray(attributeHints) || attributeHints.length > 30 || attributeHints.some((item: unknown) => typeof item !== 'string' || item.length > 200))) return { status: 400, body: { error: 'VALIDATION_ERROR' } }
        return { status: 200, body: await assessCategory({ title, description, categoryId, unit, attributeHints }) }
    }))
    app.post('/api/category-appeals', requireAuth, withResult((request) => createCategoryAppeal(request.authUser!, request.body ?? {})))
    app.get('/api/moderation/category-appeals', requireAuth, loadAdminAccess, requirePermission('moderation.read'), withResult(() => listCategoryAppeals()))
    app.patch('/api/moderation/category-appeals/:id', requireAuth, loadAdminAccess, requirePermission('moderation.decide'), mutationProtection, async (request, response) => {
        try {
            const result = await updateCategoryAppeal(request.authUser!, String(request.params.id), request.body ?? {})
            response.status(result.status).json(result.body)
        } catch {
            const reference = randomUUID()
            console.error('[category-appeals]', { code: 'CATEGORY_APPEAL_UPDATE_FAILED', reference })
            response.status(500).json({ error: 'INTERNAL_ERROR', reference })
        }
    })
    app.use('/api/moderation/category-appeals', (_error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
        const reference = randomUUID()
        console.error('[category-appeals]', { code: 'CATEGORY_APPEAL_REQUEST_FAILED', reference })
        response.status(500).json({ error: 'INTERNAL_ERROR', reference })
    })

    app.get('/api/settlements', (request, response) => {
        if (request.query.mode === 'regions') { response.json(listSettlementRegions()); return }
        const region = typeof request.query.region === 'string' ? request.query.region.trim() : ''
        if (region) {
            const offset = Math.max(0, Number.parseInt(String(request.query.offset ?? '0'), 10) || 0)
            const limit = Math.max(1, Math.min(200, Number.parseInt(String(request.query.limit ?? '100'), 10) || 100))
            response.json(listSettlementsInRegion(region, offset, limit)); return
        }
        const query = typeof request.query.q === 'string' ? request.query.q.trim() : ''
        if (query.length > 160) { response.status(400).json({ error: 'INVALID_SETTLEMENT_QUERY' }); return }
        response.json(searchSettlements(query))
    })
    app.get('/api/settlements/:code', (request, response) => {
        const settlement = getSettlement(request.params.code)
        response.status(settlement ? 200 : 404).json({ settlement })
    })

    app.get('/api/map/markers', withResult(async (request) => {
        const deliveryMethod = request.query.deliveryMethod
        if (deliveryMethod !== undefined && (typeof deliveryMethod !== 'string' || !['SELF_PICKUP', 'SELLER_DELIVERY', 'POSTAL_DELIVERY', 'FLEXIBLE'].includes(deliveryMethod))) return { status: 400, body: { error: 'INVALID_DELIVERY_METHOD' } }
        const latitude = Number(request.query.latitude)
        const longitude = Number(request.query.longitude)
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            return { status: 400, body: { error: 'INVALID_MAP_CENTER' } }
        }
        const cityName = typeof request.query.cityName === 'string' ? request.query.cityName.trim() : undefined
        const settlement = getSettlement(request.query.settlementCode)
        const geoSettlement = getSettlement(request.query.geoSettlementCode)
        const region = typeof request.query.region === 'string' ? request.query.region.trim() : undefined
        if (request.query.geoSettlementCode !== undefined && !geoSettlement) return { status: 400, body: { error: 'INVALID_SETTLEMENT' } }
        if (request.query.settlementCode !== undefined && !settlement) return { status: 400, body: { error: 'INVALID_SETTLEMENT' } }
        if (request.query.region !== undefined && (!region || !settlementCodesInRegion(region).length)) return { status: 400, body: { error: 'INVALID_REGION' } }
        if (settlement && (!cityName || cityName !== settlement.name)) return { status: 400, body: { error: 'INVALID_SEARCH_CITY' } }
        const nationwide = request.query.nationwide === 'true'
        const geoGroupId = request.query.geoGroupId
        if (geoGroupId !== undefined && (!nationwide || typeof geoGroupId !== 'string' || geoGroupId.length > 300 || !/^(region:|district:|unknown:)/.test(geoGroupId))) return { status: 400, body: { error: 'INVALID_GEO_GROUP' } }
        const nearby = request.query.nearby === 'true'
        if (nearby && (nationwide || cityName || request.query.cityOutsideKm !== undefined)) return { status: 400, body: { error: 'CONFLICTING_SEARCH_SCOPE' } }
        const cityOutsideKm = request.query.cityOutsideKm === undefined ? undefined : clampRadius(request.query.cityOutsideKm as string | undefined)
        const boundary = cityName && cityOutsideKm !== undefined ? await cityBoundary(cityName, { latitude, longitude }, settlement) : null
        const radiusKm = nearby ? clampRadius(request.query.radiusKm as string | undefined) : cityName ? cityOutsideKm !== undefined ? boundary ? Math.min(200, boundary.maxDistanceKm + cityOutsideKm!) : Math.min(100, 5 + cityOutsideKm) : clampRadius(request.query.radiusKm as string | undefined) : adaptiveRadius(request.query.radiusKm as string | undefined, request.query.zoom as string | undefined)
        if (request.query.cityName !== undefined && (!cityName || cityName.length > 120)) return { status: 400, body: { error: 'INVALID_SEARCH_CITY' } }
        if (nationwide && cityName) return { status: 400, body: { error: 'CONFLICTING_SEARCH_SCOPE' } }
        const hasViewport = ['south', 'north', 'west', 'east'].some((key) => request.query[key] !== undefined)
        const viewport = hasViewport ? { south: Number(request.query.south), north: Number(request.query.north), west: Number(request.query.west), east: Number(request.query.east) } : undefined
        if (viewport && (!Object.values(viewport).every(Number.isFinite) || viewport.south < -90 || viewport.north > 90 || viewport.south >= viewport.north || viewport.west < -180 || viewport.west > 180 || viewport.east < -180 || viewport.east > 180)) return { status: 400, body: { error: 'INVALID_MAP_VIEWPORT' } }
        const showProducts = request.query.showProducts !== 'false'
        const showBuyRequests = request.query.showBuyRequests !== 'false'
        const geoLevel = request.query.geoLevel
        if (geoLevel !== undefined && geoLevel !== 'region' && geoLevel !== 'district') return { status: 400, body: { error: 'INVALID_GEO_LEVEL' } }
        const filters: Partial<MapFilterState> = {
            nationwide,
            exactDistance: nearby,
            includeOwnerListings: !nearby && request.query.includeOwnerListings === 'true' && request.query.searchIn === 'owner',
            cityName,
            settlementCode: settlement?.code,
            geoSettlementCode: geoSettlement?.code,
            region,
            geoGroupId: geoGroupId as string | undefined,
            cityBoundary: boundary ?? undefined,
            cityOutsideKm,
            categoryId: typeof request.query.categoryId === 'string' ? request.query.categoryId : undefined,
            deliveryMethod: deliveryMethod as import('./delivery-compatibility.js').DeliveryMethod | undefined,
            q: typeof request.query.q === 'string' ? request.query.q : undefined,
            searchIn: request.query.searchIn === 'title' || request.query.searchIn === 'owner' ? request.query.searchIn : 'all',
            viewport,
            geoZone: typeof request.query.geoZone === 'string' ? request.query.geoZone : undefined,
            radiusKm,
            showProducts,
            showBuyRequests,
        }
        if (geoLevel && !nearby && nationwide && !cityName) {
            const groups = await mapService.findGeoGroups({ latitude, longitude }, filters, geoLevel)
            if (groups.length === 1 && groups[0].count === 1) {
                const markers = await mapService.findMarkers({ latitude, longitude }, filters)
                return { status: 200, body: { markers, groups: [], total: markers.length, filters: { radiusKm, showProducts, showBuyRequests } } }
            }
            return { status: 200, body: { markers: [], groups, total: groups.reduce((sum, group) => sum + group.count, 0), filters: { radiusKm, showProducts, showBuyRequests } } }
        }
        const markers = await mapService.findMarkers({ latitude, longitude }, filters)
        return { status: 200, body: { markers, filters: { radiusKm, showProducts, showBuyRequests } } }
    }))

    app.post('/api/products/sorted', createSearchRateLimiter({ all: true }), withResult((request) => listProducts({ ids: request.body?.ids, page: request.body?.page, limit: request.body?.limit, sort: request.body?.sort, rateId: request.body?.rateId })))

    app.get('/api/products', withResult((request) => listProducts(request.query, request.authUser)))

    app.get('/api/favorites', requireAuth, withResult((request) => listFavorites(request.authUser!)))
    app.put('/api/favorites', requireAuth, withResult((request) => setFavorite(request.authUser!, request.body ?? {})))
    app.delete('/api/favorites/:type/:id', requireAuth, withResult((request) => removeFavorite(request.authUser!, String(request.params.type), String(request.params.id))))

    app.get('/api/products/mine', requireAuth, withResult((request) => listProducts({ ...request.query, mine: 'true' }, request.authUser)))

    app.get('/api/products/:id', optionalAuth, withResult((request) => getProduct(String(request.params.id), request.authUser)))

    app.post('/api/products', requireAuth, withResult((request) => createProduct(request.authUser!, request.body ?? {})))

    app.patch('/api/products/:id', requireAuth, withResult((request) => updateProduct(request.authUser!, String(request.params.id), request.body ?? {})))

    app.delete('/api/products/:id', requireAuth, withResult((request) => deleteProduct(request.authUser!, String(request.params.id))))

    app.get('/api/buy-requests', optionalAuth, withResult((request) => listBuyRequests(request.query, request.authUser)))

    app.get('/api/buy-requests/:id', optionalAuth, withResult((request) => getBuyRequest(String(request.params.id), request.authUser)))

    app.post('/api/buy-requests', requireAuth, withResult((request) => createBuyRequest(request.authUser!, request.body ?? {})))

    app.patch('/api/buy-requests/:id', requireAuth, withResult((request) => updateBuyRequest(request.authUser!, String(request.params.id), request.body ?? {})))

    app.get('/api/buy-requests/:id/offers', requireAuth, withResult((request) => listOffers(request.authUser!, String(request.params.id))))

    app.post('/api/buy-requests/:id/offers', requireAuth, withResult((request) => createOffer(request.authUser!, String(request.params.id), request.body ?? {})))

    app.post('/api/offers/:id/accept', requireAuth, withResult((request) => acceptOffer(request.authUser!, String(request.params.id), request.body ?? {})))
    app.post('/api/offers/:id/view', requireAuth, withResult((request) => recordOfferView(request.authUser!, String(request.params.id))))

    app.post('/api/offers/:id/conversation', requireAuth, withResult((request) => getOrCreateOfferConversation(request.authUser!, String(request.params.id))))
    app.post('/api/products/:id/conversation', requireAuth, withResult((request) => getOrCreateListingConversation(request.authUser!, 'product', String(request.params.id))))
    app.post('/api/buy-requests/:id/conversation', requireAuth, withResult((request) => getOrCreateListingConversation(request.authUser!, 'buy-request', String(request.params.id))))
    app.post('/api/users/:id/conversation', requireAuth, withResult((request) => getOrCreateProfileConversation(request.authUser!, String(request.params.id))))

    app.patch('/api/offers/:id', requireAuth, withResult((request) => updateOffer(request.authUser!, String(request.params.id), request.body ?? {})))

    app.delete('/api/offers/:id', requireAuth, withResult((request) => withdrawOffer(request.authUser!, String(request.params.id))))

    app.post('/api/offers/:id/reject', requireAuth, withResult((request) => rejectOffer(request.authUser!, String(request.params.id))))

    app.get('/api/offers/mine', requireAuth, withResult((request) => listMyOffers(request.authUser!, Number(request.query.page ?? 1))))

    app.get('/api/orders', requireAuth, withResult((request) => listOrders(request.authUser!)))

    app.get('/api/orders/:id', requireAuth, withResult((request) => getOrder(request.authUser!, String(request.params.id))))

    app.get('/api/orders/:id/delivery-address', requireAuth, withResult((request) => getOrderDeliveryAddress(request.authUser!, String(request.params.id))))
    app.get('/api/orders/:id/contact', requireAuth, withResult((request) => getOrderContact(request.authUser!, String(request.params.id))))

    app.patch('/api/orders/:id/status', requireAuth, withResult((request) => updateOrderStatus(request.authUser!, String(request.params.id), request.body?.status, request.body?.reason)))

    app.post('/api/orders/:id/seller-confirm', requireAuth, withResult((request) => confirmDeal(request.authUser!, String(request.params.id))))

    app.post('/api/orders/:id/complete', requireAuth, withResult((request) => markDealCompleted(request.authUser!, String(request.params.id), request.body ?? {})))

    app.post('/api/orders/:id/fail', requireAuth, withResult((request) => failDeal(request.authUser!, String(request.params.id), request.body?.reason, request.body?.comment)))

    app.post('/api/orders/:id/dispute', requireAuth, withResult((request) => openDispute(request.authUser!, String(request.params.id), request.body?.reason)))

    app.post('/api/orders/:id/dispute/resolve', requireAuth, withResult((request) => resolveDispute(request.authUser!, String(request.params.id), request.body?.outcome, request.body?.resolution)))

    app.get('/api/orders/:id/conversation', requireAuth, withResult((request) => getOrderConversation(request.authUser!, String(request.params.id))))

    app.get('/api/conversations/:id/messages', requireAuth, withResult((request) => listMessages(request.authUser!, String(request.params.id))))
    app.get('/api/conversations/:id/context', requireAuth, withResult((request) => getConversationContext(request.authUser!, String(request.params.id))))
    app.post('/api/conversations/:id/negotiations', requireAuth, withResult((request) => changeNegotiation(request.authUser!, String(request.params.id), request.body ?? {})))
    app.get('/api/conversations/:id/direct-proposals', requireAuth, withResult((request) => getDirectProposals(request.authUser!, String(request.params.id))))
    app.post('/api/conversations/:id/direct-proposals', requireAuth, withResult((request) => changeDirectProposal(request.authUser!, String(request.params.id), request.body ?? {})))

    app.post('/api/conversations/:id/messages', requireAuth, withResult((request) => createMessage(request.authUser!, String(request.params.id), request.body?.body, request.body?.requestKey)))

    app.patch('/api/conversations/:id/read', requireAuth, withResult((request) => markConversationRead(request.authUser!, String(request.params.id))))

    app.patch('/api/conversations/:id/pinned', requireAuth, withResult((request) => updateConversationPinned(request.authUser!, String(request.params.id), request.body?.pinned)))
    app.patch('/api/conversations/:id/archived', requireAuth, withResult((request) => updateConversationArchived(request.authUser!, String(request.params.id), request.body?.archived)))
    app.delete('/api/conversations/:id/personal', requireAuth, withResult((request) => deleteConversationForParticipant(request.authUser!, String(request.params.id))))

    app.get('/api/conversations', requireAuth, withResult((request) => listConversations(request.authUser!)))

    app.get('/api/notifications', requireAuth, withResult((request) => listNotifications(request.authUser!, request.query)))

    app.get('/api/product-subscriptions', requireAuth, withResult(request => listProductSubscriptions(request.authUser!)))
    app.post('/api/product-subscriptions', requireAuth, withResult(request => saveProductSubscription(request.authUser!, request.body ?? {})))
    app.get('/api/product-subscriptions/:id/matches', requireAuth, withResult(request => productSubscriptionMatches(request.authUser!, String(request.params.id))))
    app.get('/api/product-subscriptions/:id', requireAuth, withResult(request => getProductSubscription(request.authUser!, String(request.params.id))))
    app.patch('/api/product-subscriptions/:id', requireAuth, withResult(request => saveProductSubscription(request.authUser!, request.body ?? {}, String(request.params.id))))
    app.delete('/api/product-subscriptions/:id', requireAuth, withResult(request => deleteProductSubscription(request.authUser!, String(request.params.id))))

    app.get('/api/demand-subscriptions', requireAuth, withResult((request) => listDemandSubscriptions(request.authUser!)))
    app.post('/api/demand-subscriptions', requireAuth, withResult((request) => saveDemandSubscription(request.authUser!, request.body ?? {})))
    app.get('/api/demand-subscriptions/:id/matches', requireAuth, withResult((request) => getDemandSubscriptionMatches(request.authUser!, String(request.params.id))))
    app.get('/api/demand-subscriptions/:id', requireAuth, withResult((request) => getDemandSubscription(request.authUser!, String(request.params.id))))
    app.patch('/api/demand-subscriptions/:id', requireAuth, withResult((request) => saveDemandSubscription(request.authUser!, request.body ?? {}, String(request.params.id))))
    app.delete('/api/demand-subscriptions/:id', requireAuth, withResult((request) => deleteDemandSubscription(request.authUser!, String(request.params.id))))

    app.patch('/api/notifications/read', requireAuth, withResult((request) => markNotificationsRead(request.authUser!, request.body?.notificationId, request.body?.context)))

    app.post('/api/orders/:id/reviews', requireAuth, withResult((request) => createReview(request.authUser!, String(request.params.id), request.body ?? {})))

    app.post('/api/reports', requireAuth, withResult((request) => createReport(request.authUser!, request.body ?? {})))

    app.get('/api/reports/mine', requireAuth, withResult((request) => listReports(request.authUser!)))

    app.get('/api/moderation/reports', requireAuth, withResult((request) => listModerationReports(request.authUser!)))

    app.patch('/api/moderation/reports/:id', requireAuth, withResult((request) => updateReportModeration(request.authUser!, String(request.params.id), request.body?.status, request.body?.note)))

    app.post('/api/users/:id/block', requireAuth, withResult((request) => blockUser(request.authUser!, String(request.params.id))))

    app.delete('/api/users/:id/block', requireAuth, withResult((request) => unblockUser(request.authUser!, String(request.params.id))))
    app.get('/api/users/:id/block', requireAuth, withResult((request) => getBlockStatus(request.authUser!, String(request.params.id))))

    app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
        if (error instanceof PhotoValidationError) { response.status(400).json({ error: 'VALIDATION_ERROR', message: error.message, fields: ['photos'] }); return }
        console.error('[app] unhandled error:', error)
        response.status(500).json({ error: 'INTERNAL_ERROR', message: 'Внутрішня помилка сервера' })
    })

    return app
}
