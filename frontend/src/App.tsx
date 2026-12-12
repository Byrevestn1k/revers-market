// @ts-nocheck
import { ConvertedPrice, CurrencySelector, useRateSet, releaseRateSet } from './product-currency'
import { FormEvent, isValidElement, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import PasswordInput from './PasswordInput'
import PhoneInput from './PhoneInput'
import PasswordReset from './PasswordReset'
import ResendCodeButton from './ResendCodeButton'
import ProfileLocationFields from './ProfileLocationFields'
import type { ProfileMapLocation } from './ProfileLocationFields'
import PublicHome from './PublicHome'
import SearchLocationControls, { useSearchLocation } from './SearchLocationControls'
import LoadingIndicator from './LoadingIndicator'
import SettlementSearchInput from './SettlementSearchInput'
import SettlementPicker from './SettlementPicker'
import MapListingPreview from './MapListingPreview'
import { markerKey, selectionMarkers, selectionForMarker, type MapSelection } from './map-selection'
import { resolveSettlement, type Settlement } from './settlement-model'
import Card, { ListingPicture } from './ProductCard'
import BuyRequestCard from './BuyRequestCard'
import ShareButton from './ShareButton'
import ContextAdminTools from './ContextAdminTools'
import PhotoPicker from './PhotoPicker'
import { photoThumbnailUrl } from './photo-thumbnail'
import RequestGallery from './RequestGallery'
import FavoriteButton, { type FavoriteTargetType } from './FavoriteButton'
import UiIcon from './UiIcon'
import FavoriteProfileCard from './FavoriteProfileCard'
import { favoriteKey, favoriteKeys as favoriteKeysFrom, uniqueFavorites, withFavorite } from './favorite-state'
import { mapFocusPlan } from './map-interactions'
import { ListingBasics, QuantityFields, CurrencyField, FieldError } from './ListingFields'
import CategoryAttributes, { AttributeSummary } from './CategoryAttributes'
import ListingLocationFields from './ListingLocationFields'
import DeliveryOptionsFields, { deliveryOptionsLabel, type DeliveryMethod, type DeliveryOption } from './DeliveryOptionsFields'
import { DirectProposalForm, type DirectContext } from './DirectProposal'
import { addressFields, emptyAddress, listingDeliveryPlace, validCoordinates } from './address-model'
import type { AddressValue } from './address-model'
import { unitLabel, DELIVERY_LABELS, requestBudget, listingPrice } from './listing-options'
import CategoryPicker, { CategoryImage } from './CategoryPicker'
import { CategoryCatalogProvider, useCategoryCatalog } from './category-catalog'
import { canonicalCategoryId, categoryTrail } from './categories'
import type { Category } from './categories'
import { groupMapSellers } from './map-sellers'
import type { SellerProductPoint } from './map-sellers'
import './map-sellers.css'
import { avatarInitials, buildMapNodes, geoLevelForViewport, inViewport, mapStage } from './map-clusters'
import { mapMarkerElement, mapMarkerLabel } from './map-marker-icons'
import type { MapViewport } from './map-clusters'
import type { HomeCity, HomeMapProps } from './PublicHome'
import './sidebar-profile.css'
import DemandSubscriptions from './DemandSubscriptions'
import { countryName, criteriaDraft, receiptLabel, receiptLabels, type ReceiptMethod, type SubscriptionCriteria } from './subscription-criteria'
import SubscriptionCriteriaFields from './SubscriptionCriteriaFields'
import { COUNTRIES } from './countries'
import { RequestOffers, OfferDetails, OfferImage, DealChat, ChatActions, closeChatActionMenus, OrderResultDialog, OrderContact, OrderDeliveryAddress, ParticipantActions, ConfirmationDialog, DealDialog, TextEntryDialog, dealStatusText, failureReasons } from './DealInteraction'
import { MessagesContext, MessageUnreadBadge } from './messages-state'
import type { Conversation } from './messages-state'
import { conversationIdForPath, legacyDestination, mobileTabForPath, productEditIdForPath, productEditPath, viewForPath, viewRoutes, type AppView } from './navigation'
import { listingState, listingStateLabel, activityGroup, activityGroups, activityItems, canEditSellerOffer, canWithdrawSellerOffer, isActiveRequest, type ActivityGroup, type ActivityKind } from './activity'
import { ExternalAuthOptions, ExternalSignup, LoginMethods, externalAuthMessage, safeClientReturn } from './external-auth-ui'
import { buildOfferUpdatePayload } from './offer-update'
import { saveOfferDraft } from './offer-draft'
import { PushSettings, disconnectPush, reconcilePushOwner } from './push-notifications'
import { PwaInstallMenu } from './pwa-install'
import { HelpAuthContext, HelpButton } from './help-center'
import { clearUnsavedListing, confirmListingNavigation, hasUnsavedListing, restoreUnsavedListing } from './unsaved-listing'

export type User = { id: string; username: string; countryCode: string; phone: string; email: string | null; emailVerified: boolean }
export type Product = { settlementConfirmation?: string | null; deliveryGeoZone?: string; deliverySettlement?: Settlement | null; publicAddress?: string; addressVisibility?: 'private' | 'public'; mapLocationMode?: 'profile' | 'pin' | 'address' | 'approximate'; id: string; title: string; description: string; photos: { url: string; alt: string }[]; quantity: number; availableQuantity?: number; unit: string; price: { amount: number; currency: string }; deliveryMode: string; deliveryOptions?: DeliveryOption[] | null; geoZone: string; settlement?: Settlement | null; address?: string | null; coordinates?: MapPoint | null; status: string; createdAt?: string; updatedAt?: string; owner: { id: string; username?: string }; category: { id: string; name: string } }
type View = AppView
type MapPoint = { latitude: number; longitude: number }
type MapMarker = SellerProductPoint & { approximate: boolean }
type MapGeoGroup = { id: string; level: 'region' | 'district' | 'unknown'; name: string; latitude: number; longitude: number; bounds: { south: number; north: number; west: number; east: number }; count: number; productCount: number; buyRequestCount: number }
type MapReturnState = { initialRegionZoom?: number | null; searchCity?: HomeCity | null; nearbyPoint?: MapPoint | null; nearbyAddress?: string; selection?: MapSelection | null; center: MapPoint; zoom: number; radius: number; nearbyRadius: number; geoZone: string; region: string; geoSettlement: Settlement | null; localCategoryId: string; deliveryMethod?: DeliveryMethod | ''; showProducts: boolean; showBuyRequests: boolean; mapQuery: string; mapSearch: string; searchIn: 'title' | 'all' | 'owner'; searchScope: 'city' | 'nearby' | 'area' | 'country'; resultPage: number }
const mapHistoryIdentity = (item: MapReturnState, deduplicate = false) => JSON.stringify([item.mapSearch.trim().toLocaleLowerCase('uk-UA'), item.searchScope, !deduplicate || item.searchScope === 'city' ? item.searchCity?.settlement?.code : null, !deduplicate || item.searchScope === 'city' ? item.searchCity?.name : null, !deduplicate || item.searchScope === 'nearby' ? item.nearbyPoint?.latitude : null, !deduplicate || item.searchScope === 'nearby' ? item.nearbyPoint?.longitude : null, !deduplicate || item.searchScope === 'city' || item.searchScope === 'area' ? item.radius : null, deduplicate ? null : item.nearbyRadius, item.region, item.geoZone, item.geoSettlement?.code, item.localCategoryId, item.deliveryMethod, item.showProducts, item.showBuyRequests, item.searchIn])
const readMapHistory = (key: string): MapReturnState[] => { try { const saved = JSON.parse(localStorage.getItem(key) || '[]'); if (!Array.isArray(saved)) return []; const seen = new Set<string>(); return saved.filter((item: MapReturnState) => { if (!item || typeof item.mapSearch !== 'string' || !item.center) return false; const identity = mapHistoryIdentity(item, true); if (seen.has(identity)) return false; seen.add(identity); return true }).slice(0, 30) } catch { return [] } }
type BuyRequest = { settlementConfirmation?: string | null; deliveryCountryCode?: string | null; deliveryGeoArea?: string; deliverySettlement?: Settlement | null; id: string; title: string; description: string; photos: { url: string; alt: string }[]; countryCode?: string | null; receiptMethod?: ReceiptMethod | null; deliveryOptions?: DeliveryOption[] | null; addressVisibility?: 'private' | 'public'; mapLocationMode?: 'profile' | 'pin' | 'address' | 'approximate'; geoArea: string; settlement?: Settlement | null; category: { id: string; name: string; imageIndex?: number | null }; quantity: number; fulfilledQuantity: number; selectedQuantity: number; completedQuantity: number; remainingQuantity: number; fulfillmentMode: 'single_seller' | 'multiple_sellers'; unit: string; status: string; offerCount?: number; createdAt?: string; updatedAt?: string; coordinates: MapPoint | null; buyer?: { id: string; username: string }; price: { min: number | null; max: number | null; currency: string }; delivery: { required: boolean; preferred: string | null; address?: string | null }; deadline: string | null }
type ApiError = Error & { fields?: string[]; status?: number; decisionId?: string }
const API = import.meta.env.VITE_API_URL ?? ''
const FALLBACK = 'https://images.unsplash.com/photo-1500595046743-cd271d694d30?auto=format&fit=crop&w=900&q=80'
const STATUS: Record<string, string> = { draft: 'Чернетка', active: 'Активний', paused: 'Призупинений', sold: 'Проданий', expired: 'Завершений' }
const PRODUCT_STATUSES = ['draft', 'active', 'paused', 'sold', 'expired'] as const
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const imageUrl = (url: string) => url.startsWith('/') ? `${API}${url}` : url

async function request(path: string, options?: RequestInit) {
    let response: Response
    try { response = await fetch(`${API}${path}`, { ...options, credentials: 'include', headers: { 'Content-Type': 'application/json', ...options?.headers } }) }
    catch { throw new Error('Не вдалося підключитися до сервера. Перевірте, чи запущений backend.') }
    const body = response.status === 204 ? null : await response.json()
    if (!response.ok) { const error = new Error(body?.message ?? 'Не вдалося виконати запит') as ApiError; error.fields = body?.fields ?? []; error.status = response.status; error.decisionId = body?.decisionId; throw error }
    return body
}
async function loadActivityPages<T>(path: string, key: 'products' | 'buyRequests' | 'offers'): Promise<T[]> {
    const items: T[] = []
    let page = 1
    let pages = 1
    do {
        const separator = path.includes('?') ? '&' : '?'
        const result = await request(`${path}${separator}page=${page}`)
        items.push(...result[key])
        pages = result.pagination?.pages ?? 1
        page += 1
    } while (page <= pages)
    return items
}
const formatPrice = listingPrice
const conversationPath = (id: string) => `/messages/${encodeURIComponent(id)}`
const openConversationRoute = (id: string) => {
    window.history.pushState({}, '', conversationPath(id))
    window.dispatchEvent(new PopStateEvent('popstate'))
    window.scrollTo(0, 0)
}
const pathWithIntent = (intent: 'message' | 'offer') => {
    const url = new URL(window.location.href)
    url.searchParams.set('intent', intent)
    return url.pathname + url.search
}
const removeIntent = () => {
    const url = new URL(window.location.href)
    url.searchParams.delete('intent')
    window.history.replaceState(window.history.state, '', url)
}

function Auth({ onLogin, initialRegister = false }: { onLogin: (user: User, sessionId: string) => void; initialRegister?: boolean }) {
    const confirmingExternal = new URLSearchParams(window.location.search).has('confirmExternal')
    const [registered, setRegistered] = useState<{ user: User; sessionId: string; sent: boolean } | null>(null)
    const [register, setRegister] = useState(initialRegister && !confirmingExternal)
    const [error, setError] = useState('')
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
    const [busy, setBusy] = useState(false)
    const [resetMode, setResetMode] = useState(() => new URLSearchParams(window.location.search).has('reset-password'))
    const [resetSent, setResetSent] = useState(false)
    const [resetCode, setResetCode] = useState('')
    const [countryCode, setCountryCode] = useState('UA')
    const [phone, setPhone] = useState('')
    const [pendingProvider, setPendingProvider] = useState<'google' | 'facebook' | 'telegram' | null | undefined>(undefined)
    useEffect(() => { if (confirmingExternal) { void request('/api/auth/external/pending').then(data => setPendingProvider(data.provider)).catch(() => setError('Час підтвердження минув. Почніть підключення ще раз.')) } }, [confirmingExternal])
    const callbackMessage = externalAuthMessage(new URLSearchParams(window.location.search).get('externalAuth'))
    const returnPath = safeClientReturn(new URLSearchParams(window.location.search).get('return'), window.location.pathname.startsWith('/auth/') ? '/dashboard' : window.location.pathname + window.location.search)
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); setBusy(true); setError(''); setFieldErrors({})
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        if (register && !/^[A-Za-z0-9_.-]{3,32}$/.test(data.username.trim())) { setFieldErrors({ username: 'Логін: 3–32 символи, лише латиниця, цифри, _, ., -' }); setBusy(false); return }
        if (register) { data.countryCode = countryCode; data.phone = phone }
        try { const result = await request(`/api/auth/${register ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(data) }); if (register) setRegistered({ user: result.user, sessionId: result.sessionId, sent: result.emailVerificationSent }); else onLogin(result.user, result.sessionId) }
        catch (caught) {
            const apiError = caught as ApiError
            setError(apiError.message)
            const nextErrors: Record<string, string> = {}
            for (const field of apiError.fields ?? []) {
                const message = String(field)
                if (message.toLowerCase().includes('користувача') || message.toLowerCase().includes('логін')) nextErrors.username = message
                else if (message.includes('пошту')) nextErrors.email = message
                else if (message.includes('код країни')) nextErrors.countryCode = message
                else if (message.includes('номер телефону')) nextErrors.phone = message
                else if (message.includes('Паролі')) nextErrors.passwordConfirmation = message
                else if (message.includes('Пароль')) nextErrors.password = message
            }
            setFieldErrors(nextErrors)
        } finally { setBusy(false) }
    }
    const fieldError = (field: string) => fieldErrors[field] ? <span className="field-error">{fieldErrors[field]}</span> : null
    if (resetMode) return <PasswordReset onBack={() => setResetMode(false)} />
    if (registered) return <main className="auth-page"><section className="auth-card verification-popup" role="dialog" aria-modal="true" aria-labelledby="verify-title"><h2 id="verify-title">Підтвердіть пошту</h2><p>Ваша електронна пошта: <strong>{registered.user.email}</strong></p><p>{registered.sent ? 'Ми надіслали лист із посиланням. Перевірте вхідні та папку «Спам».' : 'Лист ще не доставлено. Повторіть надсилання у профілі.'}</p><button autoFocus className="primary-button" onClick={() => onLogin(registered.user, registered.sessionId)}>Перейти до кабінету</button></section></main>
    return <main className="auth-page"><div className="auth-story"><div className="brand"><img className="brand-logo" src="/brand/logo-full.png" alt="ДещоТреба" /></div><span className="eyebrow">Потрібне поруч</span><h1>Знайдіть поруч усе,<br /><em>що потрібно.</em></h1><p>Товари й послуги поруч. Шукайте, пропонуйте та домовляйтеся.</p></div><section className="auth-card"><span className="eyebrow">Ласкаво просимо</span><h2>{confirmingExternal ? 'Увійдіть в існуючий акаунт' : register ? 'Створіть акаунт' : 'З поверненням'}</h2><p>{confirmingExternal ? 'Використайте спосіб входу, уже підключений до вашого профілю.' : register ? 'Знаходьте потрібне та пропонуйте своє.' : 'Увійдіть, щоб керувати товарами.'}</p>{!confirmingExternal && <div className="auth-tabs"><button type="button" className={!register ? 'selected' : ''} onClick={() => { setRegister(false); setError(''); setFieldErrors({}) }}>Увійти</button><button type="button" className={register ? 'selected' : ''} onClick={() => { setRegister(true); setError(''); setFieldErrors({}) }}>Реєстрація</button></div>}{callbackMessage && <p className="form-error" role="alert">{callbackMessage}</p>}{(!confirmingExternal || pendingProvider !== undefined) && <ExternalAuthOptions returnPath={returnPath} originPage={confirmingExternal ? 'confirm' : register ? 'register' : 'login'} excludeProvider={pendingProvider} />}<form onSubmit={submit}><label className={fieldErrors.username ? 'field-invalid' : ''}>{register ? 'Логін' : 'Логін, електронна пошта'}<input name="username" autoComplete="username" required minLength={register ? 3 : 1} maxLength={register ? 32 : 254} />{register && <small>3–32 символи: латиниця, цифри, _, ., -</small>}{fieldError('username')}</label>{register && <label>Електронна пошта<input name="email" type="email" autoComplete="email" required maxLength={254} />{fieldError('email')}</label>}{register && <PhoneInput countryCode={countryCode} phone={phone} onCountryCode={(code) => { setCountryCode(code); setFieldErrors((current) => ({ ...current, countryCode: '' })) }} onPhone={(value) => { setPhone(value); setFieldErrors((current) => ({ ...current, phone: '' })) }} error={fieldErrors.phone ?? fieldErrors.countryCode} />}<label className={fieldErrors.password ? 'field-invalid' : ''}>Пароль<PasswordInput name="password" autoComplete={register ? 'new-password' : 'current-password'} required />{fieldError('password')}</label>{!register && <button type="button" className="text-button" onClick={() => setResetMode(true)}>Не пам’ятаю пароль</button>}{register && <label className={fieldErrors.passwordConfirmation ? 'field-invalid' : ''}>Підтвердження пароля<PasswordInput name="passwordConfirmation" autoComplete="new-password" required />{fieldError('passwordConfirmation')}</label>}{error && <p className="form-error" role="alert">{error}</p>}<button className="primary-button" disabled={busy}>{busy ? 'Зачекайте...' : register ? 'Створити акаунт' : 'Увійти в акаунт'} <span>→</span></button></form></section></main>
}

function Empty({ text, action, onAction }: { text: string; action?: string; onAction?: () => void }) { return <div className="empty-state"><span>✦</span><h3>{text}</h3>{action && <button className="primary-button compact" onClick={onAction}>{action}</button>}</div> }
function ActivityTabs<T extends { id: string; status: string }>({ kind, items, active, onChange, viewerId = '' }: { kind: ActivityKind; items: T[]; active: ActivityGroup; onChange: (group: ActivityGroup) => void; viewerId?: string }) {
    return <nav className="activity-tabs" aria-label="Стан активності">{activityGroups[kind].map(group => <button type="button" key={group.id} className={active === group.id ? 'active' : ''} aria-current={active === group.id ? 'true' : undefined} onClick={() => onChange(group.id)}>{group.label} <small>{activityItems(kind, items, group.id, viewerId).length}</small></button>)}</nav>
}
function Pagination({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) { return pages > 1 ? <div className="pagination"><button disabled={page === 1} onClick={() => onPage(page - 1)}>←</button><span>{page} / {pages}</span><button disabled={page === pages} onClick={() => onPage(page + 1)}>→</button></div> : null }
const viewBreadcrumb: Partial<Record<View, string>> = { find: 'Знайти', messages: 'Мої повідомлення', create: 'Додати оголошення', mine: 'Мої оголошення', market: 'Відгуки на запити', orders: 'Мої угоди', notifications: 'Сповіщення', request: 'Подати запит', requests: 'Мої запити', profile: 'Мій профіль', subscriptions: 'Підписки на запити', productSubscriptions: 'Підписки на товари', products: 'Каталог', map: 'Мапа' }
function ViewBreadcrumbs({ view }: { view: View }) { const label = viewBreadcrumb[view]; const conversationId = conversationIdForPath(window.location.pathname); return label ? <nav className="breadcrumbs view-breadcrumbs" aria-label="Навігаційний шлях"><a href="/dashboard">Головна</a>{conversationId && <span><i>›</i><a href="/messages">Мої повідомлення</a></span>}<span><i>›</i><b aria-current="page">{conversationId ? 'Розмова' : label}</b></span></nav> : null }

function MapView({ categories, openProduct, openRequest, openProfile, notify, city, userId, locationReady = true, sharedCategoryId, onCategoryChange, onResultsChange, favoriteKeys = new Set<string>(), onFavorite }: { categories: Category[]; openProduct: (product: Product) => void; openRequest: (id: string, mapState?: MapReturnState) => void; openProfile: (username: string) => void; notify: (message: string) => void; city?: HomeCity; favoriteKeys?: Set<string>; onFavorite?: (targetType: FavoriteTargetType, targetId: string) => Promise<void> | void } & Partial<HomeMapProps>) {
    const restored = useRef<MapReturnState | null>((() => {
        const historyState = (window.history.state as { mapReturn?: MapReturnState } | null)?.mapReturn
        if (!['/discover', '/map'].includes(window.location.pathname) || (new URLSearchParams(window.location.search).has('demandSubscription') || new URLSearchParams(window.location.search).has('productSubscription'))) return historyState ?? null
        try { return JSON.parse(sessionStorage.getItem('discoverMapState') ?? 'null') as MapReturnState | null ?? historyState ?? null } catch { return historyState ?? null }
    })()).current
    const subscriptionId = new URLSearchParams(window.location.search).get('demandSubscription') || new URLSearchParams(window.location.search).get('productSubscription')
    const productSubscription = new URLSearchParams(window.location.search).has('productSubscription')
    const historyRefocus = useRef((() => { try { return sessionStorage.getItem('mapHistoryRefocus') === '1' } catch { return false } })()).current
    useEffect(() => { if (historyRefocus) { try { sessionStorage.removeItem('mapHistoryRefocus') } catch { /* Search still works when storage is unavailable. */ } } }, [historyRefocus])
    const restoreUnfilteredCountry = Boolean(restored && restored.initialRegionZoom === undefined && restored.searchScope === 'country' && !restored.searchCity && !restored.region && !restored.geoZone && !restored.geoSettlement && !restored.localCategoryId && !restored.deliveryMethod && !restored.mapSearch && !restored.mapQuery && restored.searchIn === 'all' && restored.showProducts && restored.showBuyRequests && restored.radius === 2 && restored.nearbyRadius === 5)
    const [subscriptionResult, setSubscriptionResult] = useState<{ count: number; subscription: Partial<SubscriptionCriteria> & { category: { id: string; name: string } }; unmappedRequests: { id: string; title: string; geoArea: string; settlement: Settlement | null }[] } | null>(null)
    const location = useSearchLocation(request, userId, city, locationReady, Boolean(restored?.searchScope === 'country' || restored?.region), restored?.searchScope === 'nearby' ? restored.nearbyPoint : null, restored?.searchScope === 'nearby', restored?.searchCity, restored?.nearbyAddress)
    const [locationInvalid, setLocationInvalid] = useState(false)
    const locationErrorRef = useRef<HTMLDivElement>(null)
    const [pickingPoint, setPickingPoint] = useState(false)
    const [pointDraft, setPointDraft] = useState<MapPoint | null>(null)
    const pointPickerReturn = useRef({ paramsOpen: false, expanded: false })
    const searchCity = location.city
    const homeLocation = useMemo(() => validCoordinates(location.address.coordinates) ? { ...location.address.coordinates, city: location.address.city } : null, [location.address])
    useEffect(() => { if (homeLocation) setLocationInvalid(false) }, [homeLocation])
    const [searchScope, setSearchScope] = useState<'city' | 'nearby' | 'area' | 'country'>(() => restored?.searchScope ?? (searchCity ? 'city' : 'country'))
    const [geoInputMode, setGeoInputMode] = useState<'area' | 'nearby'>(() => restored?.searchScope === 'nearby' ? 'nearby' : 'area')
    const mapElement = useRef<HTMLDivElement>(null)
    const mapInstance = useRef<L.Map | null>(null)
    const markerLayer = useRef<L.LayerGroup | null>(null)
    const markerElements = useRef(new Map<string, HTMLElement>())
    const summaryElement = useRef<HTMLElement>(null)
    const resultsList = useRef<HTMLDivElement>(null)
    const resultsScroll = useRef((() => { try { return Number(sessionStorage.getItem('mapResultsScroll') || 0) } catch { return 0 } })())
    const [summaryArrows, setSummaryArrows] = useState({ up: false, down: false })
    const [center, setCenter] = useState<MapPoint>(() => restored?.center ?? city ?? { latitude: 50.45, longitude: 30.52 })
    const [radius, setRadius] = useState(() => restored?.radius ?? 2)
    const [nearbyRadius, setNearbyRadius] = useState(() => restored?.nearbyRadius ?? 5)
    const [zoom, setZoom] = useState(() => restored?.zoom ?? (city ? 12 : 6))
    const [geoZone, setGeoZone] = useState(() => restored?.geoZone ?? '')
    const [region, setRegion] = useState(() => restored?.region ?? '')
    const [geoSettlement, setGeoSettlement] = useState<Settlement | null>(() => restored?.geoSettlement ?? null)
    const [localCategoryId, setLocalCategoryId] = useState(() => restored?.localCategoryId ?? '')
    const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | ''>(() => restored?.deliveryMethod ?? '')
    const categoryId = sharedCategoryId ?? localCategoryId
    const setCategoryId = (id: string) => { setLocalCategoryId(id); onCategoryChange?.(id) }
    useEffect(() => {
        if (categoryId && categories.length) {
            const canonicalId = canonicalCategoryId(categories, categoryId)
            if (canonicalId !== categoryId) setCategoryId(canonicalId)
        }
    }, [categories, categoryId])
    const [showProducts, setShowProducts] = useState(() => subscriptionId ? productSubscription : restored?.showProducts ?? true)
    const [showBuyRequests, setShowBuyRequests] = useState(() => subscriptionId ? !productSubscription : restored?.showBuyRequests ?? true)
    const [markers, setMarkers] = useState<MapMarker[]>([])
    const [geoGroups, setGeoGroups] = useState<MapGeoGroup[]>([])
    const [fetching, setLoading] = useState(true)
    const [loadedKey, setLoadedKey] = useState('')
    const [error, setError] = useState('')
    const [mapQuery, setMapQuery] = useState(() => restored?.mapQuery ?? '')
    const [mapSearch, setMapSearch] = useState(() => restored?.mapSearch ?? '')
    const [searchIn, setSearchIn] = useState<'title' | 'all' | 'owner'>(() => restored?.searchIn ?? 'all')
    const [searchRevision, setSearchRevision] = useState(0)
    const [focusRevision, setFocusRevision] = useState(0)
    const [initialRegionZoom, setInitialRegionZoom] = useState<number | null>(() => restored?.initialRegionZoom ?? null)
    const displayMode: 'sellers' | 'products' = mapSearch.trim() && searchIn !== 'owner' ? 'products' : 'sellers'
    const [viewport, setViewport] = useState<MapViewport | null>(null)
    const [expanded, setExpanded] = useState(false)
    const [expandedFilters, setExpandedFilters] = useState(false)
    const [selection, updateSelection] = useState<MapSelection | null>(() => restored?.selection ?? null)
    const [largeGroupHint, setLargeGroupHint] = useState<MapPoint | null>(null)
    const [expandedPoint, setExpandedPoint] = useState<string | null>(null)
    useEffect(() => { if (zoom < 17) setExpandedPoint(null) }, [zoom])
    const [groupOwner, setGroupOwner] = useState('')
    const [groupCategory, setGroupCategory] = useState('')
    const [groupQuery, setGroupQuery] = useState('')
    const [activeMarkerKey, setActiveMarkerKey] = useState<string | null>(null)
    const [resultPage, setResultPage] = useState(() => restored?.resultPage ?? 1)
    const historyKey = `deshchotreba:map-search-history:${userId || 'guest'}`
    const [searchHistory, setSearchHistory] = useState<MapReturnState[]>(() => readMapHistory(historyKey))
    const [historyExpanded, setHistoryExpanded] = useState(false)
    const [typesOpen, setTypesOpen] = useState(false)
    const [paramsOpen, setParamsOpen] = useState(() => { try { const edit = sessionStorage.getItem('mapSearchEdit') === '1'; sessionStorage.removeItem('mapSearchEdit'); return edit } catch { return false } })
    const beforeParams = useRef<MapReturnState | null>((() => { try { return JSON.parse(sessionStorage.getItem('mapSearchBeforeEdit') || 'null') } catch { return null } })())
    const editingHistory = useRef<string | null>((() => { try { return sessionStorage.getItem('mapSearchEditingId') } catch { return null } })())
    const closingParams = useRef(false)
    useEffect(() => { setSearchHistory(readMapHistory(historyKey)) }, [historyKey])
    useEffect(() => {
        if (!paramsOpen) return
        if (beforeParams.current && !window.history.state?.mapParamsOpen) window.history.pushState({ ...(window.history.state ?? {}), mapParamsOpen: true }, '', window.location.href)
        const onBack = () => {
            if (closingParams.current) { closingParams.current = false; return }
            setParamsOpen(false)
            if (beforeParams.current) { try { sessionStorage.removeItem('mapSearchEditingId'); sessionStorage.removeItem('mapSearchBeforeEdit'); sessionStorage.setItem('discoverMapState', JSON.stringify(beforeParams.current)); window.location.reload() } catch { /* Keep the current search when storage is unavailable. */ } }
        }
        window.addEventListener('popstate', onBack)
        return () => window.removeEventListener('popstate', onBack)
    }, [paramsOpen])
    useLayoutEffect(() => {
        if (!['/discover', '/map'].includes(window.location.pathname) || subscriptionId) return
        const state: MapReturnState = { initialRegionZoom, searchCity, nearbyPoint: homeLocation, nearbyAddress: location.address.address, selection, center, zoom, radius, nearbyRadius, geoZone, region, geoSettlement, localCategoryId: categoryId, deliveryMethod, showProducts, showBuyRequests, mapQuery, mapSearch, searchIn, searchScope, resultPage }
        try { sessionStorage.setItem('discoverMapState', JSON.stringify(state)); window.history.replaceState({ ...(window.history.state ?? {}), mapReturn: state }, '', window.location.href) } catch { /* Search remains usable when browser storage is unavailable. */ }
    }, [initialRegionZoom, searchCity, homeLocation, selection, center, zoom, radius, nearbyRadius, geoZone, region, geoSettlement, categoryId, deliveryMethod, showProducts, showBuyRequests, mapQuery, mapSearch, searchIn, searchScope, resultPage, subscriptionId])
    const [previewDetail, setPreviewDetail] = useState<{ key: string; description?: string; loading: boolean; error?: string } | null>(null)
    const groupRequestSequence = useRef(0)
    const openingGroup = useRef(false)
    const setSelection = (next: MapSelection | null) => { groupRequestSequence.current++; updateSelection(next); if (next !== selection) { setGroupOwner(''); setGroupCategory(''); setGroupQuery(''); setLargeGroupHint(null) }; if (!next) { setActiveMarkerKey(null); setExpandedPoint(null) } }
    useEffect(() => {
        const map = mapInstance.current
        if (!map || !selection?.reveal) return
        let previousZoom = map.getZoom()
        const onZoomEnd = () => {
            const nextZoom = map.getZoom()
            if (!openingGroup.current && nextZoom < previousZoom) setSelection(null)
            previousZoom = nextZoom
        }
        map.on('zoomend', onZoomEnd)
        return () => { map.off('zoomend', onZoomEnd) }
    }, [selection?.reveal, Boolean(viewport)])
    const updateSummaryArrows = () => {
        const panel = summaryElement.current
        if (panel) setSummaryArrows({ up: panel.scrollTop > 2, down: panel.scrollTop + panel.clientHeight < panel.scrollHeight - 2 })
    }
    useEffect(() => {
        const panel = summaryElement.current
        if (!panel) return
        const observer = new ResizeObserver(updateSummaryArrows)
        observer.observe(panel)
        for (const child of panel.children) observer.observe(child)
        panel.addEventListener('scroll', updateSummaryArrows, { passive: true })
        updateSummaryArrows()
        return () => { observer.disconnect(); panel.removeEventListener('scroll', updateSummaryArrows) }
    }, [selection, activeMarkerKey, resultPage, markers.length])
    useEffect(() => {
        const revealMap = () => {
            const element = mapElement.current
            if (!element) return
            const header = document.querySelector('.mobile-topbar')?.getBoundingClientRect().height ?? 0
            const top = window.scrollY + element.getBoundingClientRect().top - header - 8
            window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' })
        }
        window.addEventListener('step17:find-map', revealMap)
        return () => window.removeEventListener('step17:find-map', revealMap)
    }, [])
    const [sellerProfile, setSellerProfile] = useState<PublicProfile | null>(null)
    const [sellerProfileLoading, setSellerProfileLoading] = useState(false)
    const searchCityKey = JSON.stringify([searchCity?.name, searchCity?.settlement?.code, searchCity?.latitude, searchCity?.longitude])
    const previousSearchCity = useRef(searchCityKey)
    useEffect(() => { if (previousSearchCity.current === searchCityKey) return; previousSearchCity.current = searchCityKey; setSelection(null); setGeoZone(''); if (searchCity) setRegion(''); setGeoSettlement(null); setFocusRevision(0); setSearchScope(searchCity ? 'city' : 'country') }, [searchCityKey])
    const filtered = Boolean(subscriptionId || categoryId || mapSearch || deliveryMethod)
    const searchOrigin = searchScope === 'nearby' ? homeLocation ?? center : searchCity ?? center
    const requestKey = subscriptionId ? JSON.stringify([subscriptionId, searchRevision]) : JSON.stringify([searchScope, searchCity?.name ?? '', searchCity?.settlement?.code ?? '', searchOrigin.latitude, searchOrigin.longitude, homeLocation?.latitude, homeLocation?.longitude, radius, nearbyRadius, location.busy, showProducts, showBuyRequests, categoryId, deliveryMethod, geoZone, region, geoSettlement?.code, mapSearch, searchIn, searchRevision, center.latitude, center.longitude, zoom, viewport?.south, viewport?.north, viewport?.west, viewport?.east])
    const currentRequestKey = useRef(requestKey)
    currentRequestKey.current = requestKey
    const pending = mapQuery.trim() !== mapSearch || loadedKey !== requestKey
    const loading = fetching || pending
    const categoryById = useMemo(() => new Map(categories.map((item) => [item.id, item])), [categories])
    const visibleGeoGroups = useMemo(() => pending || selection?.reveal ? [] : geoGroups, [pending, geoGroups, selection?.reveal])
    const areaMarkers = useMemo(() => pending ? [] : subscriptionId || searchScope === 'nearby' ? markers : viewport ? markers.filter((item) => inViewport(item, viewport)) : [], [markers, viewport, pending, searchScope, subscriptionId])
    const areaProducts = useMemo(() => areaMarkers.filter((item) => item.kind === 'product'), [areaMarkers])
    const sellers = useMemo(() => groupMapSellers(areaProducts), [areaProducts])
    const scopedMarkers = useMemo(() => selectionMarkers(selection, markers, areaMarkers), [markers, areaMarkers, selection])
    const activeMarker = scopedMarkers.find(item => markerKey(item) === activeMarkerKey) ?? null
    const displayMarkers = useMemo(() => {
        const points = new Map(areaMarkers.map(item => [markerKey(item), item]))
        if (selection && viewport) for (const item of scopedMarkers) if (inViewport(item, viewport)) points.set(markerKey(item), item)
        return [...points.values()]
    }, [areaMarkers, scopedMarkers, selection, viewport])
    const showSellerList = !selection && displayMode === 'sellers'
    const groupFilteredMarkers = useMemo(() => scopedMarkers.filter(item => !selection || ((!groupOwner || item.owner?.id === groupOwner) && (!groupCategory || categoryTrail(categories, item.category.id, categoryById).some(category => category.id === groupCategory)) && (!groupQuery.trim() || item.title.toLocaleLowerCase('uk-UA').includes(groupQuery.trim().toLocaleLowerCase('uk-UA'))))), [scopedMarkers, selection, groupOwner, groupCategory, groupQuery, categories, categoryById])
    const resultItems = useMemo(() => showSellerList ? [...sellers, ...areaMarkers.filter((item) => item.kind === 'buyRequest')] : groupFilteredMarkers, [showSellerList, sellers, areaMarkers, groupFilteredMarkers])
    const groupOwners = useMemo(() => [...new Map(scopedMarkers.filter(item => item.owner).map(item => [item.owner!.id, item.owner!])).values()], [scopedMarkers])
    const groupCategories = useMemo(() => [...new Map(scopedMarkers.filter(item => !groupOwner || item.owner?.id === groupOwner).flatMap(item => categoryTrail(categories, item.category.id, categoryById)).map(item => [item.id, item])).values()], [scopedMarkers, groupOwner, categories, categoryById])
    const pageSize = 20
    const resultPages = Math.max(1, Math.ceil(resultItems.length / pageSize))
    const activePage = Math.min(resultPage, resultPages)
    const visibleResults = useMemo(() => resultItems.slice((activePage - 1) * pageSize, activePage * pageSize), [resultItems, activePage, pageSize])
    useLayoutEffect(() => { if (resultsList.current && visibleResults.length) resultsList.current.scrollLeft = resultsScroll.current }, [visibleResults.length, activePage])
    const selectedIds = useMemo(() => new Set<string>(selection ? visibleResults.map((item) => item.id) : []), [selection, visibleResults])
    const stage = mapStage(zoom, viewport?.width ?? 0, viewport?.height ?? 0)
    const baseGeoLevel = geoLevelForViewport(zoom, viewport, !subscriptionId && searchScope === 'country')
    const geoLevel = selection?.reveal || (selection?.geoLevel === 'district' && viewport && viewport.width < 350 && zoom >= 7)
        ? null
        : baseGeoLevel === 'region' && initialRegionZoom !== null && zoom >= initialRegionZoom ? 'district' : baseGeoLevel
    const groupedCount = visibleGeoGroups.reduce((sum, group) => sum + group.count, 0)
    const selectionOwner = selection && scopedMarkers.length && scopedMarkers.every(item => item.owner?.id === scopedMarkers[0].owner?.id) ? scopedMarkers[0].owner : null
    const scope = selection ? selection.label || selectionOwner?.nickname || selectionOwner?.username || 'Обрана точка' : ''
    useEffect(() => { onResultsChange?.({ markers: groupFilteredMarkers, loading, error, query: mapSearch, scope, groupedCount }) }, [onResultsChange, groupFilteredMarkers, loading, error, mapSearch, scope, groupedCount])
    const categorySuggestions = useMemo(() => {
        const counts = new Map<string, { category: Category; count: number }>()
        for (const marker of scopedMarkers) {
            const trail = categoryTrail(categories, marker.category.id, categoryById)
            const index = categoryId ? trail.findIndex((item) => item.id === categoryId) + 1 : 0
            const category = trail[index]
            if (!category || category.id === categoryId) continue
            const current = counts.get(category.id) ?? { category, count: 0 }
            current.count++; counts.set(category.id, current)
        }
        return [...counts.values()].sort((a, b) => b.count - a.count || a.category.name.localeCompare(b.category.name, 'uk')).slice(0, 8)
    }, [scopedMarkers, categories, categoryById, categoryId])

    useEffect(() => {
        const timer = window.setTimeout(() => setMapSearch(mapQuery.trim()), 300)
        return () => window.clearTimeout(timer)
    }, [mapQuery])
    const previousPageInputs = useRef({ categoryId, mapSearch, selection })
    const previousGroupInputs = useRef(JSON.stringify([groupOwner, groupCategory, groupQuery]))
    const filterInputs = JSON.stringify([categoryId, deliveryMethod, mapSearch, geoZone, region, geoSettlement?.code, showProducts, showBuyRequests, searchIn])
    const previousFilterInputs = useRef(filterInputs)
    useEffect(() => { const previous = previousPageInputs.current; if (previous.categoryId === categoryId && previous.mapSearch === mapSearch && previous.selection === selection) return; previousPageInputs.current = { categoryId, mapSearch, selection }; setResultPage(1) }, [categoryId, mapSearch, selection])
    useEffect(() => { const current = JSON.stringify([groupOwner, groupCategory, groupQuery]); if (previousGroupInputs.current === current) return; previousGroupInputs.current = current; setResultPage(1); setActiveMarkerKey(null) }, [groupOwner, groupCategory, groupQuery])
    useEffect(() => { if (previousFilterInputs.current === filterInputs) return; previousFilterInputs.current = filterInputs; setSelection(null); setResultPage(1) }, [filterInputs])
    useEffect(() => {
        if (!activeMarker) { setPreviewDetail(null); return }
        const controller = new AbortController(), key = markerKey(activeMarker)
        setPreviewDetail({ key, loading: true })
        request(`/api/${activeMarker.kind === 'product' ? 'products' : 'buy-requests'}/${activeMarker.id}`, { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) setPreviewDetail({ key, loading: false, description: (result.product ?? result.buyRequest)?.description }) })
            .catch(error => { if (!controller.signal.aborted) setPreviewDetail({ key, loading: false, error: 'Не вдалося завантажити опис. Основні дані показані нижче.' }) })
        return () => controller.abort()
    }, [activeMarker?.id, activeMarker?.kind])
    useEffect(() => {
        const controller = new AbortController()
        setSellerProfile(null); setSellerProfileLoading(Boolean(selectionOwner && scopedMarkers.length > 0 && scopedMarkers.every(item => item.kind === 'product')))
        if (selectionOwner && scopedMarkers.length > 0 && scopedMarkers.every(item => item.kind === 'product')) request('/api/profiles/' + encodeURIComponent(selectionOwner.username), { signal: controller.signal })
            .then(result => { if (!controller.signal.aborted) setSellerProfile(result.profile) })
            .catch(() => { /* The owner name and listings remain available. */ })
            .finally(() => { if (!controller.signal.aborted) setSellerProfileLoading(false) })
        return () => controller.abort()
    }, [selectionOwner?.username, selection?.kind, scopedMarkers])
    useEffect(() => {
        const escape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || pickingPoint) return
            if (selection) setSelection(null)
            else setExpanded(false)
        }
        window.addEventListener('keydown', escape)
        return () => window.removeEventListener('keydown', escape)
    }, [selection, pickingPoint])
    useEffect(() => {
        if (!expanded) return
        const previous = document.body.style.overflow
        document.body.style.overflow = 'hidden'
        return () => { document.body.style.overflow = previous }
    }, [expanded])

    useEffect(() => {
        if (!subscriptionId && (!viewport || location.busy || (searchScope === 'nearby' && !homeLocation))) return
        const controller = new AbortController()
        setLoading(true); setError('')
        const timer = window.setTimeout(async () => {
            const origin = searchScope === 'area' ? center : searchOrigin
            const activeRadius = searchScope === 'nearby' ? nearbyRadius : radius
            const params = new URLSearchParams({ latitude: String(origin.latitude), longitude: String(origin.longitude), radiusKm: String(activeRadius), zoom: String(zoom), showProducts: String(showProducts), showBuyRequests: String(showBuyRequests) })
            if (searchScope === 'nearby') params.set('nearby', 'true')
            const initialSearch = focusRevision === 0 && (!restored || restoreUnfilteredCountry || historyRefocus || searchRevision > 0)
            if (viewport && !initialSearch && searchScope !== 'nearby') for (const key of ['south', 'north', 'west', 'east'] as const) params.set(key, String(viewport[key]))
            if (searchScope === 'country') params.set('nationwide', 'true')
            const requestedGeoLevel = searchScope === 'country' && initialSearch ? 'region' : geoLevel
            if (requestedGeoLevel) params.set('geoLevel', requestedGeoLevel)
            if (searchScope === 'city' && searchCity) { params.set('cityName', searchCity.name); if (searchCity.settlement?.code) params.set('settlementCode', searchCity.settlement.code); params.set('cityOutsideKm', String(radius)) }
            if (geoZone.trim()) params.set('geoZone', geoZone.trim())
            if (region) params.set('region', region)
            if (geoSettlement) params.set('geoSettlementCode', geoSettlement.code)
            if (mapSearch) params.set('q', mapSearch)
            params.set('searchIn', searchIn)
            if (searchIn === 'owner' && searchScope !== 'nearby') params.set('includeOwnerListings', 'true')
            if (categoryId) params.set('categoryId', categoryId)
            if (deliveryMethod) params.set('deliveryMethod', deliveryMethod)
            try {
                const result = await request(subscriptionId ? (productSubscription ? '/api/product-subscriptions/' : '/api/demand-subscriptions/') + encodeURIComponent(subscriptionId) + '/matches' : '/api/map/markers?' + params, { signal: controller.signal })
                let points = result.markers as MapMarker[]
                if (subscriptionId) {
                    // A city-only Request can have a verified approximate city marker.
                    // This display estimate never replaces the server's suburb-matching point.
                    const places = new Map<string, ReturnType<typeof resolveSettlement>>()
                    const estimates = await Promise.all((productSubscription ? [] : result.unmappedRequests).map(async item => {
                        if (!item.settlement) return null
                        try {
                            if (!places.has(item.settlement.code)) places.set(item.settlement.code, resolveSettlement(item.settlement, controller.signal))
                            const place = await places.get(item.settlement.code)!
                            if (!validCoordinates(place.coordinates)) return null
                            return { id: item.id, kind: 'buyRequest', title: item.title, category: categoryById.get(item.category.id) ?? item.category, quantity: item.quantity, unit: item.unit,
                                geoZone: `${item.geoArea || place.name} · Орієнтовно в населеному пункті`, approximate: true, distanceBand: '',
                                latitude: Math.floor(place.coordinates.latitude * 100 + .5) / 100, longitude: Math.floor(place.coordinates.longitude * 100 + .5) / 100 }
                        } catch { return null } // Keep the Request in the list when HERE cannot confirm it.
                    }))
                    const located = new Set(estimates.filter(Boolean).map(item => item.id))
                    points = [...points, ...estimates.filter(Boolean)]
                    if (!controller.signal.aborted) setSubscriptionResult({ ...result, unmappedRequests: result.unmappedRequests.filter(item => !located.has(item.id)) })
                }
                if (!controller.signal.aborted) {
                    setMarkers(points); setGeoGroups(result.groups ?? []); setLoadedKey(requestKey)
                    const map = mapInstance.current
                    if (map && (subscriptionId || searchScope !== 'nearby') && initialSearch) {
                        const origin = !subscriptionId && searchScope === 'city' && searchCity ? [searchCity.latitude, searchCity.longitude] as [number, number] : [49.0, 31.0] as [number, number]
                        if (!subscriptionId && !points.length && searchScope === 'city' && searchCity) map.setView(origin, 12, { animate: false })
                        else {
                            const groups = result.groups ?? []
                            const bounds = L.latLngBounds(points.map((item) => [item.latitude, item.longitude]))
                            for (const group of groups) {
                                bounds.extend([group.bounds.south, group.bounds.west])
                                bounds.extend([group.bounds.north, group.bounds.east])
                            }
                            if (!bounds.isValid()) bounds.extend([[44, 22], [52.5, 40.5]])
                            if (!subscriptionId && searchScope === 'city') {
                                bounds.extend(origin)
                                const latitudeSpan = Math.max(Math.abs(bounds.getSouth() - origin[0]), Math.abs(bounds.getNorth() - origin[0]))
                                const longitudeSpan = Math.max(Math.abs(bounds.getWest() - origin[1]), Math.abs(bounds.getEast() - origin[1]))
                                bounds.extend([origin[0] - latitudeSpan, origin[1] - longitudeSpan])
                                bounds.extend([origin[0] + latitudeSpan, origin[1] + longitudeSpan])
                            }
                            const oneRegion = !subscriptionId && searchScope === 'country' && groups.length === 1 && groups[0].level === 'region' && (groups[0].bounds.south !== groups[0].bounds.north || groups[0].bounds.west !== groups[0].bounds.east)
                            map.fitBounds(bounds, { padding: [55, 55], maxZoom: subscriptionId || searchScope === 'city' || Boolean(mapSearch || categoryId || deliveryMethod || region || geoZone || geoSettlement || !showProducts || !showBuyRequests) ? 12 : oneRegion ? 9 : 7, animate: false })
                            setInitialRegionZoom(oneRegion ? map.getZoom() : null)
                        }
                        setFocusRevision((value) => value + 1)
                    } else if (map && searchScope === 'nearby' && homeLocation && initialSearch) {
                        const points = result.markers.map((item) => [item.latitude, item.longitude] as [number, number])
                        if (points.length) map.fitBounds(L.latLngBounds([[homeLocation.latitude, homeLocation.longitude], ...points]), { padding: [55, 55], maxZoom: 15, animate: false })
                        else map.setView([homeLocation.latitude, homeLocation.longitude], 13)
                        setFocusRevision((value) => value + 1)
                    }
                }
            } catch (caught) {
                if (!controller.signal.aborted) { setError((caught as Error).message); setMarkers([]); setGeoGroups([]); if (subscriptionId) setSubscriptionResult(null); setLoadedKey(requestKey) }
            } finally { if (!controller.signal.aborted) setLoading(false) }
        }, 120)
        return () => { window.clearTimeout(timer); controller.abort() }
    }, [requestKey, subscriptionId ? 0 : focusRevision, subscriptionId ? true : Boolean(viewport), geoLevel])


    useEffect(() => {
        if (!mapElement.current || mapInstance.current) return
        const map = L.map(mapElement.current, { zoomControl: true, attributionControl: true, minZoom: 3, maxZoom: 19, worldCopyJump: true }).setView([center.latitude, center.longitude], zoom)
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map)
        markerLayer.current = L.layerGroup().addTo(map)
        const updateViewport = () => {
            const bounds = map.getBounds(), size = map.getSize()
            const wrap = (value: number) => ((value + 180) % 360 + 360) % 360 - 180
            const fullWorld = bounds.getEast() - bounds.getWest() >= 360
            setViewport({ south: Math.max(-90, bounds.getSouth()), north: Math.min(90, bounds.getNorth()), west: fullWorld ? -180 : wrap(bounds.getWest()), east: fullWorld ? 180 : wrap(bounds.getEast()), width: size.x, height: size.y })
            const point = map.getCenter().wrap()
            setCenter({ latitude: Number(point.lat.toFixed(5)), longitude: Number(point.lng.toFixed(5)) })
            setZoom(map.getZoom())
        }
        map.on('moveend resize', updateViewport)
        map.on('click', () => { if (!mapElement.current?.classList.contains('map-picking-point')) setSelection(null) })
        const element = mapElement.current
        const markInteraction = () => setFocusRevision(value => value || 1)
        element.addEventListener('pointerdown', markInteraction)
        element.addEventListener('wheel', markInteraction, { passive: true })
        element.addEventListener('keydown', markInteraction)
        mapInstance.current = map
        updateViewport()
        const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
        observer.observe(element)
        return () => { groupRequestSequence.current++; observer.disconnect(); element.removeEventListener('pointerdown', markInteraction); element.removeEventListener('wheel', markInteraction); element.removeEventListener('keydown', markInteraction); map.remove(); mapInstance.current = null; markerLayer.current = null }
    }, [])

    const finishPointPicker = (apply: boolean) => {
        if (apply && !pointDraft) return
        if (apply && pointDraft) { location.choosePoint(pointDraft); setFocusRevision(0); setSelection(null) }
        setPickingPoint(false); setExpanded(pointPickerReturn.current.expanded)
        if (pointPickerReturn.current.paramsOpen) setParamsOpen(true)
    }
    useEffect(() => {
        const map = mapInstance.current
        if (!map || !pickingPoint) return
        const choose = (event: L.LeafletMouseEvent) => { const point = event.latlng.wrap(); setPointDraft({ latitude: Number(point.lat.toFixed(6)), longitude: Number(point.lng.toFixed(6)) }) }
        const cancel = (event: KeyboardEvent) => { if (event.key === 'Escape') finishPointPicker(false) }
        map.on('click', choose); window.addEventListener('keydown', cancel)
        return () => { map.off('click', choose); window.removeEventListener('keydown', cancel) }
    }, [pickingPoint, pointDraft])

    useEffect(() => {
        const map = mapInstance.current
        if (!map) return
        const current = map.getCenter().wrap()
        if (Math.abs(current.lat - center.latitude) > 0.00001 || Math.abs(current.lng - center.longitude) > 0.00001 || map.getZoom() !== zoom) map.setView([center.latitude, center.longitude], zoom)
    }, [center.latitude, center.longitude, zoom])

    const openMarker = async (marker: MapMarker) => {
        try {
            if (marker.kind === 'product') openProduct((await request('/api/products/' + marker.id)).product)
            else openRequest(marker.id, { center, zoom, radius, nearbyRadius, geoZone, region, geoSettlement, localCategoryId, deliveryMethod, showProducts, showBuyRequests, mapQuery, mapSearch, searchIn, searchScope, resultPage })
        } catch (caught) { notify((caught as Error).message) }
    }
    const revealSummary = () => {
        const panel = summaryElement.current
        if (!panel) return
        panel.scrollTo({ top: 0, behavior: 'smooth' })
        if (window.matchMedia('(max-width: 900px)').matches) panel.scrollIntoView({ behavior: 'smooth', block: 'start' })
        panel.focus({ preventScroll: true })
    }
    const focusMap = (item: Pick<MapMarker, 'latitude' | 'longitude'>, source: 'marker' | 'cluster' | 'list') => {
        const map = mapInstance.current
        if (!map) return
        const plan = mapFocusPlan(item, map.getZoom(), source)
        if (plan.scrollToMap) mapElement.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        map.setView(plan.center, plan.zoom, { animate: true })
    }
    const showMarkerPreview = (item: MapMarker, fromList = false) => {
        setSelection(selectionForMarker(item, selection)); setActiveMarkerKey(markerKey(item))
        const mobileMarker = !fromList && window.matchMedia('(max-width: 760px)').matches
        if (selection?.reveal && !fromList) {
            // Keep the whole revealed group in view when opening one listing.
        } else if (mobileMarker && mapInstance.current && mapElement.current) {
            const map = mapInstance.current, canvas = mapElement.current
            const plan = mapFocusPlan(item, map.getZoom(), 'marker')
            const center = map.unproject(map.project([item.latitude, item.longitude], plan.zoom).add(L.point(0, Math.max(0, canvas.clientHeight / 2 - 60))), plan.zoom)
            map.setView(center, plan.zoom, { animate: false })
        } else focusMap(item, fromList ? 'list' : 'marker')
        if (mobileMarker) {
            window.requestAnimationFrame(() => {
                const canvas = mapElement.current, panel = summaryElement.current
                if (!canvas || !panel) return
                panel.scrollTop = 0
                const header = document.querySelector('.mobile-topbar')?.getBoundingClientRect().height ?? 0
                const bottom = document.querySelector('.mobile-nav')?.getBoundingClientRect().height ?? 0
                const canvasTop = window.scrollY + canvas.getBoundingClientRect().top
                const panelTop = window.scrollY + panel.getBoundingClientRect().top
                const target = Math.min(canvasTop + 60 - header - 12, panelTop + 96 - (window.innerHeight - bottom - 12))
                window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' })
            })
        }
    }
    const showGroupPreview = (items: MapMarker[], label?: string, geoLevel?: 'region' | 'district') => {
        setSelection({ ids: items.map(item => item.id), items, label, geoLevel, reveal: items.length > 1 && items.length <= 8 }); setActiveMarkerKey(null); setResultPage(1)
    }
    const openSeller = (owner: NonNullable<MapMarker['owner']>, kind: 'product' | 'buyRequest' = 'product') => {
        const points = markers.filter(item => item.owner?.id === owner.id && item.kind === kind)
        setSelection({ ownerId: owner.id, kind, items: points }); setActiveMarkerKey(null); setResultPage(1); revealSummary()
        if (points.length) mapInstance.current?.fitBounds(L.latLngBounds(points.map(point => [point.latitude, point.longitude])), { padding: [55, 55], maxZoom: points.length === 1 ? 14 : 16 })
    }
    useEffect(() => {
        const map = mapInstance.current, layer = markerLayer.current
        if (!map || !layer || !viewport) return
        layer.clearLayers(); markerElements.current.clear()
        if (pickingPoint) {
            if (pointDraft) {
                const marker = L.marker([pointDraft.latitude, pointDraft.longitude], { draggable: true, zIndexOffset: 2000, title: 'Перемістіть точку пошуку', icon: L.divIcon({ className: 'search-point-pin', html: '<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 40C13 34 2 23 2 15a14 14 0 0 1 28 0c0 8-11 19-14 25Z" fill="#087b3b" stroke="white" stroke-width="2"/><path d="M9 15.3 16 9l7 6.3h-2v6h-4v-4h-2v4h-4v-6Z" fill="white"/></svg>', iconSize: [32, 42], iconAnchor: [16, 40] }) })
                marker.on('dragend', () => { const point = marker.getLatLng().wrap(); setPointDraft({ latitude: Number(point.lat.toFixed(6)), longitude: Number(point.lng.toFixed(6)) }) })
                marker.addTo(layer)
            }
            return
        }
        const enableMarkerKeyboard = (marker: L.Marker, label: string) => {
            const target = marker.getElement()
            if (!target) return
            target.setAttribute('role', 'button'); target.setAttribute('aria-label', label)
            target.addEventListener('keydown', event => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault(); event.stopPropagation(); marker.fire('click')
            })
        }
        const points = selection?.reveal ? groupFilteredMarkers : visibleGeoGroups.length ? [] : selection && (groupOwner || groupCategory || groupQuery.trim()) ? groupFilteredMarkers.filter(item => inViewport(item, viewport)) : displayMarkers
        const nodes = buildMapNodes(points, (item) => map.latLngToContainerPoint([item.latitude, item.longitude]), {
            zoom, width: viewport.width, height: viewport.height, filtered, mode: displayMode, selectedIds, expandedPoint, revealSelected: selection?.reveal,
            reservedPoints: searchScope === 'nearby' && homeLocation ? [map.latLngToContainerPoint([homeLocation.latitude, homeLocation.longitude])] : [],
        })
        for (const group of visibleGeoGroups) {
            const element = document.createElement('div')
            const compact = map.getSize().x < 500
            element.className = 'map-geo-group' + (compact ? ' map-geo-group-compact' : '')
            element.dataset.level = group.level
            const count = document.createElement('strong')
            count.textContent = String(group.count)
            const name = document.createElement('span')
            name.textContent = group.name
            const kinds = document.createElement('small')
            kinds.textContent = `Т ${group.productCount} · З ${group.buyRequestCount}`
            element.append(count, name, kinds)
            const label = `${group.name}: ${group.count} результатів, ${group.productCount} товарів, ${group.buyRequestCount} запитів. Наблизити мапу.`
            const marker = L.marker([group.latitude, group.longitude], { icon: L.divIcon({ className: 'map-geo-wrap', html: element, iconSize: compact ? [48, 48] : [112, 78], iconAnchor: compact ? [24, 24] : [56, 39] }), title: label, alt: label, keyboard: true })
            marker.on('click', async () => {
                const initialKey = currentRequestKey.current
                const sequence = ++groupRequestSequence.current
                const params = new URLSearchParams({ latitude: String(searchOrigin.latitude), longitude: String(searchOrigin.longitude), radiusKm: String(radius), nationwide: 'true', geoGroupId: group.id, showProducts: String(showProducts), showBuyRequests: String(showBuyRequests), searchIn })
                const padding = .000001
                params.set('south', String(Math.max(-90, group.bounds.south - padding)))
                params.set('north', String(Math.min(90, group.bounds.north + padding)))
                params.set('west', String(Math.max(-180, group.bounds.west - padding)))
                params.set('east', String(Math.min(180, group.bounds.east + padding)))
                if (geoZone.trim()) params.set('geoZone', geoZone.trim())
                if (region) params.set('region', region)
                if (geoSettlement) params.set('geoSettlementCode', geoSettlement.code)
                if (mapSearch) params.set('q', mapSearch)
                if (searchIn === 'owner') params.set('includeOwnerListings', 'true')
                if (categoryId) params.set('categoryId', categoryId)
                if (deliveryMethod) params.set('deliveryMethod', deliveryMethod)
                try {
                    const result = await request('/api/map/markers?' + params)
                    if (currentRequestKey.current !== initialKey || groupRequestSequence.current !== sequence) return
                    const items = result.markers as MapMarker[]
                    if (!items.length) { notify('Не вдалося знайти товари цієї групи. Спробуйте ще раз.'); return }
                    if (items.length > 1 && items.length <= 8) {
                        openingGroup.current = true
                        map.once('moveend', () => { openingGroup.current = false })
                    }
                    showGroupPreview(items, group.name, group.level)
                    const bounds = L.latLngBounds(items.map(item => [item.latitude, item.longitude]))
                    const nextZoom = items.length > 1 && items.length <= 8 ? 19 : group.level === 'region' ? Math.max(map.getZoom() + 1, 9) : Math.max(map.getZoom() + 1, 10)
                    const distinct = items.some(item => item.latitude !== items[0].latitude || item.longitude !== items[0].longitude)
                    if (distinct && items.length > 1 && items.length <= 8) map.flyToBounds(bounds, { duration: .6, padding: [55, 55], maxZoom: nextZoom })
                    else if (distinct) map.flyToBounds(bounds.pad(.2), { duration: .6, maxZoom: nextZoom })
                    else map.flyTo([items[0].latitude, items[0].longitude], nextZoom, { duration: .6 })
                } catch { if (currentRequestKey.current === initialKey && groupRequestSequence.current === sequence) notify('Не вдалося відкрити групу. Спробуйте ще раз.') }
            })
            marker.addTo(layer); enableMarkerKeyboard(marker, label)
        }
        for (const node of nodes) {
            const location = map.containerPointToLatLng([node.x, node.y])
            const focused = node.items.some((item) => activeMarkerKey ? markerKey(item) === activeMarkerKey : selectedIds.has(item.id))
            if (node.displaced) {
                L.polyline([[node.latitude, node.longitude], location], { color: focused ? '#17825a' : '#607d73', weight: focused ? 1.5 : 1, opacity: .55, interactive: false, dashArray: '3 3' }).addTo(layer)
                L.circleMarker([node.latitude, node.longitude], { radius: 2, color: '#607d73', weight: 1, fillOpacity: 1, interactive: false }).addTo(layer)
            }
            const element = mapMarkerElement(node, imageUrl)
            if (focused) element.classList.add('map-pin-selected')
            const label = mapMarkerLabel(node)
            const marker = L.marker(location, {
                icon: L.divIcon({ className: 'map-adaptive-wrap', html: element, iconSize: [node.size, node.size], iconAnchor: [node.size / 2, node.size / 2] }),
                title: label, alt: label, keyboard: true, zIndexOffset: focused ? 1000 : 0,
            })
            const tooltip = document.createElement('span')
            tooltip.textContent = label
            marker.bindTooltip(tooltip)
            marker.on('click', () => {
                if (node.items.length === 1 || node.type === 'product' || node.type === 'request') { showMarkerPreview(node.items[0]); return }
                if (!(selection && (groupOwner || groupCategory || groupQuery.trim()) && node.items.every(item => scopedMarkers.some(selected => markerKey(selected) === markerKey(item))))) showGroupPreview(node.items)
                if (node.type === 'cluster' || node.type === 'seller') {
                    const points = node.items.map(item => [item.latitude, item.longitude] as L.LatLngTuple)
                    const distinct = node.items.some(item => item.latitude !== node.items[0].latitude || item.longitude !== node.items[0].longitude)
                    if (node.items.length > 8) {
                        const sequence = groupRequestSequence.current
                        const showHint = () => {
                            if (groupRequestSequence.current !== sequence) return
                            setLargeGroupHint({ latitude: node.latitude, longitude: node.longitude })
                            if (!expanded && window.matchMedia('(max-width: 760px)').matches) window.requestAnimationFrame(() => {
                                const panel = summaryElement.current
                                if (!panel) return
                                const bottom = document.querySelector('.mobile-nav')?.getBoundingClientRect().height ?? 0
                                const target = window.scrollY + panel.getBoundingClientRect().top + 150 - (window.innerHeight - bottom - 12)
                                if (target > window.scrollY) window.scrollTo({ top: target, behavior: 'smooth' })
                            })
                        }
                        if (!distinct && map.getZoom() >= map.getMaxZoom()) showHint()
                        else map.once('moveend', showHint)
                    }
                    if (node.items.length <= 8) {
                        openingGroup.current = true
                        map.once('moveend', () => { openingGroup.current = false })
                        if (distinct) map.flyToBounds(L.latLngBounds(points), { padding: [55, 55], maxZoom: 19, duration: .6 })
                        else map.flyTo(points[0], 17, { duration: .6 })
                    } else if (distinct) {
                        const bounds = L.latLngBounds(points)
                        const currentZoom = map.getZoom()
                        if (map.getBoundsZoom(bounds, false, L.point(110, 110)) > currentZoom) map.fitBounds(bounds, { padding: [55, 55], maxZoom: Math.min(currentZoom + 2, 19) })
                        else map.setView([node.items[0].latitude, node.items[0].longitude], Math.min(currentZoom + 2, 19))
                    } else if (map.getZoom() < map.getMaxZoom()) map.setView([node.items[0].latitude, node.items[0].longitude], map.getMaxZoom())
                    else setExpandedPoint(`${node.items[0].latitude}:${node.items[0].longitude}`)
                }
            })
            marker.addTo(layer); enableMarkerKeyboard(marker, label)
            for (const item of node.items) markerElements.current.set(item.id, element)
        }
        if (searchScope === 'nearby' && homeLocation) L.marker([homeLocation.latitude, homeLocation.longitude], { zIndexOffset: 2000, title: 'Ваша адреса пошуку', icon: L.divIcon({ className: 'search-point-pin', html: '<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 40C13 34 2 23 2 15a14 14 0 0 1 28 0c0 8-11 19-14 25Z" fill="#087b3b" stroke="white" stroke-width="2"/><path d="M9 15.3 16 9l7 6.3h-2v6h-4v-4h-2v4h-4v-6Z" fill="white"/></svg>', iconSize: [32, 42], iconAnchor: [16, 40] }) }).bindTooltip('Ваша адреса пошуку · видима лише вам').addTo(layer)
    }, [pickingPoint, pointDraft, displayMarkers, visibleGeoGroups, homeLocation, searchScope, displayMode, zoom, stage, viewport, filtered, selectedIds, activeMarkerKey, selection, expanded, expandedPoint, resultPages, groupOwner, groupCategory, groupQuery, groupFilteredMarkers, searchOrigin.latitude, searchOrigin.longitude, radius, showProducts, showBuyRequests, searchIn, geoZone, region, geoSettlement?.code, mapSearch, categoryId, deliveryMethod])
    useEffect(() => {
        const map = mapInstance.current
        if (!map || !largeGroupHint || !selection || pickingPoint || zoom < map.getMaxZoom()) return
        const tooltip = L.tooltip({ permanent: true, direction: 'top', offset: [0, -24], className: 'map-group-guidance' }).setLatLng([largeGroupHint.latitude, largeGroupHint.longitude]).setContent('Багато оголошень у точці. Перегляньте список під мапою.').addTo(map)
        return () => { map.removeLayer(tooltip) }
    }, [largeGroupHint, Boolean(selection), pickingPoint, zoom])

    const highlight = (ids: string[], active: boolean) => {
        for (const id of ids) markerElements.current.get(id)?.classList.toggle('map-pin-highlight', active)
    }
    const searchSnapshot = (scope = searchScope, query = mapSearch): MapReturnState => ({ initialRegionZoom: null, searchCity, nearbyPoint: scope === 'nearby' ? homeLocation : null, nearbyAddress: scope === 'nearby' ? location.address.address : undefined, center, zoom, radius, nearbyRadius, geoZone, region, geoSettlement, localCategoryId: categoryId, deliveryMethod, showProducts, showBuyRequests, mapQuery: query, mapSearch: query, searchIn, searchScope: scope, resultPage: 1 })
    const persistHistory = (items: MapReturnState[]) => { setSearchHistory(items); try { localStorage.setItem(historyKey, JSON.stringify(items)) } catch { /* Search remains usable without storage. */ } }
    const historyIdentity = (item: MapReturnState) => mapHistoryIdentity(item)
    const rememberSearch = (item: MapReturnState) => { const key = mapHistoryIdentity(item, true), editing = editingHistory.current; persistHistory([item, ...searchHistory.filter(saved => mapHistoryIdentity(saved, true) !== key && historyIdentity(saved) !== editing)].slice(0, 30)); editingHistory.current = null; try { sessionStorage.removeItem('mapSearchEditingId'); sessionStorage.removeItem('mapSearchBeforeEdit') } catch { /* Search remains usable without storage. */ } }
    const historyLabel = (item: MapReturnState) => [item.mapSearch || 'Усі оголошення', item.searchScope === 'nearby' ? `Поруч · ${item.nearbyRadius} км` : item.searchScope === 'city' ? `${item.searchCity?.name || 'Місто'} · ${item.radius} км` : item.region || 'Уся Україна'].join(' · ')
    const restoreSearch = (item: MapReturnState, edit = false) => { rememberSearch(item); try { if (edit) { sessionStorage.setItem('mapSearchBeforeEdit', JSON.stringify(searchSnapshot())); sessionStorage.setItem('mapSearchEditingId', historyIdentity(item)); if (window.matchMedia('(max-width: 760px)').matches) sessionStorage.setItem('mapSearchEdit', '1') }; sessionStorage.setItem('discoverMapState', JSON.stringify(item)); sessionStorage.setItem('mapHistoryRefocus', '1'); window.location.reload() } catch { notify('Не вдалося відновити пошук. Перевірте налаштування зберігання браузера.') } }
    const openParams = () => { closingParams.current = false; beforeParams.current = searchSnapshot(); setParamsOpen(true); window.history.pushState({ ...(window.history.state ?? {}), mapParamsOpen: true }, '', window.location.href) }
    const closeParams = () => { if (!showProducts && !showBuyRequests) { notify('Оберіть товари продавців або запити покупців.'); return }; if (geoInputMode === 'nearby' && !homeLocation) { setLocationInvalid(true); locationErrorRef.current?.focus(); locationErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return }; runSearch(geoInputMode === 'nearby' ? 'nearby' : 'city'); setParamsOpen(false); if (window.history.state?.mapParamsOpen) { closingParams.current = true; window.history.back() }; window.setTimeout(() => mapElement.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100) }
    const runSearch = (scope: 'city' | 'nearby') => {
        if (!showProducts && !showBuyRequests) { notify('Оберіть товари продавців або запити покупців.'); return }
        if (scope === 'nearby' && !homeLocation) { notify('Спочатку оберіть адресу пошуку або натисніть «Моє місце».'); return }
        setTypesOpen(false)
        rememberSearch({ ...searchSnapshot(scope === 'nearby' ? 'nearby' : searchCity ? 'city' : 'country', mapQuery.trim()), geoZone: '', geoSettlement: null })
        setSearchScope(scope === 'nearby' ? 'nearby' : searchCity ? scope : 'country'); setMapSearch(mapQuery.trim()); setGeoZone(''); setGeoSettlement(null); setFocusRevision(0); setSearchRevision(value => value + 1); setSelection(null); setResultPage(1)
    }
    const refocusAfterFilterChange = () => { setFocusRevision(0); setSearchRevision(value => value + 1); setSelection(null); setResultPage(1) }
    const clearFilters = () => { setShowProducts(true); setShowBuyRequests(true); setRadius(2); setNearbyRadius(5); setGeoInputMode('area'); setSearchScope(searchCity ? 'city' : 'country'); setResultPage(1); setMapQuery(''); setMapSearch(''); setCategoryId(''); setDeliveryMethod(''); setGeoZone(''); setRegion(''); setGeoSettlement(null); setFocusRevision(0); setSelection(null); setResultPage(1) }
    const chooseCategory = (id: string) => { setCategoryId(id); if (selection?.ids) setSelection(null) }
    const renderAvatar = (owner: MapMarker['owner']) => <span className="map-user-avatar" aria-hidden="true">{avatarInitials(owner)}{owner?.avatarUrl && <img src={imageUrl(owner.avatarUrl)} alt="" onError={(event) => { event.currentTarget.hidden = true }} />}</span>
    const guidance = selection
        ? 'Оберіть короткий опис — відповідна точка виділиться на мапі. Повна інформація відкривається окремою кнопкою.'
        : filtered
            ? 'Кожна картинка категорії — окреме оголошення. Наблизьте мапу, щоб побачити фото. Аватар із числом відкриває кілька оголошень одного продавця.'
            : 'Оберіть категорію або введіть назву, щоб бачити окремі товари. Аватар із числом показує продавця з кількома товарами.'
    const scrollSearchRow = (button: HTMLButtonElement, direction: number) => { const row = button.parentElement?.querySelector<HTMLElement>('.map-history-items, .map-mobile-active'); row?.scrollBy({ left: direction * Math.max(160, row.clientWidth * 0.7), behavior: 'smooth' }) }
    const historyPanel = searchHistory.length > 0 && <section className="map-search-history" aria-label="Історія пошуку">
        <div className="map-history-heading"><strong>Історія пошуку</strong><button type="button" className="text-button" onClick={() => setHistoryExpanded(true)}>Всі</button></div>
        <div className="map-search-scroll-row"><button type="button" className="map-search-scroll-arrow" aria-label="Прокрутити історію ліворуч" onClick={event => scrollSearchRow(event.currentTarget, -1)}>‹</button><div className="map-history-items">{searchHistory.slice(0, 5).map(item => <div className="map-history-card" key={historyIdentity(item)}><button type="button" onClick={() => restoreSearch(item)}>{historyLabel(item)}</button></div>)}</div><button type="button" className="map-search-scroll-arrow" aria-label="Прокрутити історію праворуч" onClick={event => scrollSearchRow(event.currentTarget, 1)}>›</button></div>
        {historyExpanded && <div className="map-history-backdrop" onClick={() => setHistoryExpanded(false)}><div className="map-history-dialog" role="dialog" aria-modal="true" aria-label="Уся історія пошуку" onClick={event => event.stopPropagation()} onKeyDown={event => { if (event.key === 'Escape') setHistoryExpanded(false) }}>
            <div className="map-history-dialog-heading"><h2>Історія пошуку</h2><button type="button" autoFocus aria-label="Закрити історію пошуку" onClick={() => setHistoryExpanded(false)}>×</button></div>
            <div className="map-history-dialog-list">{searchHistory.map(item => <div className="map-history-dialog-card" key={historyIdentity(item)}><button type="button" className="map-history-dialog-search" onClick={() => restoreSearch(item)}>{historyLabel(item)}</button><button type="button" aria-label={`Редагувати ${historyLabel(item)}`} onClick={() => restoreSearch(item, true)}>✎</button><button type="button" aria-label={`Видалити ${historyLabel(item)}`} onClick={() => persistHistory(searchHistory.filter(saved => historyIdentity(saved) !== historyIdentity(item)))}>×</button></div>)}</div>
            <button type="button" className="text-button" onClick={() => { if (window.confirm('Очистити всю історію пошуку?')) { persistHistory([]); setHistoryExpanded(false) } }}>Очистити історію</button>
        </div></div>}
    </section>
    return <section className="content map-view">
        <div className="view-header"><div><span className="eyebrow">Орієнтир</span><h1>{subscriptionId ? 'Пошук за підпискою' : 'Мапа поруч'}</h1><p className="view-subtitle">{subscriptionId ? (productSubscription ? 'Відповідні товари на мапі та у списку.' : 'Відповідні запити покупців на мапі та у списку.') : 'Знайдіть товар у місті, поруч з адресою або по всій Україні.'}</p></div></div>
        <div className={'map-layout map-discovery-layout ' + (expanded ? 'map-layout-expanded' : '') + (pickingPoint ? ' map-point-picker' : '') + (expanded && expandedFilters ? ' map-layout-controls-open' : '') + (historyPanel && !subscriptionId ? ' map-has-history' : '') + (subscriptionId ? ' map-subscription-layout' : '')}>
            {expanded && !pickingPoint && <button type="button" className="map-expanded-filter-toggle" aria-expanded={expandedFilters || paramsOpen} onClick={() => { if (window.matchMedia('(max-width: 760px)').matches) openParams(); else setExpandedFilters(value => !value) }}>{expandedFilters || paramsOpen ? 'Сховати фільтри' : 'Пошук і фільтри'}</button>}
            {!subscriptionId && <div className="map-mobile-compact">
                <form className="map-mobile-search" role="search" onSubmit={event => { event.preventDefault(); runSearch(searchScope === 'nearby' ? 'nearby' : 'city') }}>
                    <label><span className="sr-only">Що шукаєте?</span><input type="search" value={mapQuery} maxLength={160} onChange={event => { setMapQuery(event.target.value); setSelection(null) }} placeholder="Що шукаєте?" /></label>
                    <button type="submit" className={'primary-button' + (searchScope === 'nearby' ? ' map-nearby-action' : '')} disabled={location.busy}>{searchScope === 'nearby' ? 'Знайти поруч' : 'Знайти'}</button>
                </form>
                <div className="map-mobile-actions"><div className="map-types-menu"><button type="button" aria-expanded={typesOpen} onClick={() => setTypesOpen(value => !value)}>Тип оголошень ▾</button>{typesOpen && <div className="map-types-popover"><label><input type="checkbox" checked={showProducts} onChange={event => { setShowProducts(event.target.checked); setSelection(null) }} /> Товари продавців</label><label><input type="checkbox" checked={showBuyRequests} onChange={event => { setShowBuyRequests(event.target.checked); setSelection(null) }} /> Запити покупців</label></div>}</div><button type="button" onClick={openParams}>Параметри</button></div>
                {!showProducts && !showBuyRequests && <p className="map-mobile-warning" role="status">Оберіть хоча б один тип оголошень.</p>}
                {historyPanel}
                <div className="map-search-scroll-row map-active-scroll-row"><button type="button" className="map-search-scroll-arrow" aria-label="Прокрутити критерії ліворуч" onClick={event => scrollSearchRow(event.currentTarget, -1)}>‹</button><div className="map-active-filters map-mobile-active">
                    {categoryId && <button type="button" onClick={() => { setCategoryId(''); refocusAfterFilterChange() }}>{categoryById.get(categoryId)?.name} ×</button>}
                    {mapSearch && <button type="button" onClick={() => { setMapQuery(''); setMapSearch(''); refocusAfterFilterChange() }}>«{mapSearch}» ×</button>}
                    {searchIn !== 'all' && <button type="button" onClick={() => { setSearchIn('all'); refocusAfterFilterChange() }}>{searchIn === 'owner' ? 'Автор' : 'Назва'} ×</button>}
                    {searchCity && searchScope === 'city' && <button type="button" onClick={() => { location.chooseCity(null); setSearchScope('country'); refocusAfterFilterChange() }}>{searchCity.name} ×</button>}
                    {searchScope === 'city' && radius !== 2 && <button type="button" onClick={() => { setRadius(2); refocusAfterFilterChange() }}>За межі міста · {radius} км ×</button>}
                    {region && <button type="button" onClick={() => { setRegion(''); refocusAfterFilterChange() }}>{region} ×</button>}
                    {geoZone && <button type="button" onClick={() => { setGeoZone(''); refocusAfterFilterChange() }}>{geoZone} ×</button>}
                    {geoSettlement && <button type="button" onClick={() => { setGeoSettlement(null); refocusAfterFilterChange() }}>{geoSettlement.name} ×</button>}
                    {searchScope === 'nearby' && <button type="button" onClick={() => { setSearchScope('country'); setGeoInputMode('area'); refocusAfterFilterChange() }}>Поруч · {nearbyRadius} км ×</button>}
                    {deliveryMethod && <button type="button" onClick={() => { setDeliveryMethod(''); refocusAfterFilterChange() }}>{{ SELF_PICKUP: 'Самовивіз', SELLER_DELIVERY: 'Доставка продавцем', POSTAL_DELIVERY: 'Поштова доставка', FLEXIBLE: 'Можна домовитися' }[deliveryMethod] || 'Доставка'} ×</button>}
                    {!showProducts && showBuyRequests && <button type="button" onClick={() => { setShowProducts(true); refocusAfterFilterChange() }}>Лише запити ×</button>}
                    {showProducts && !showBuyRequests && <button type="button" onClick={() => { setShowBuyRequests(true); refocusAfterFilterChange() }}>Лише товари ×</button>}
                    {selection && <button type="button" onClick={() => setSelection(null)}>Обрана група ×</button>}
                </div><button type="button" className="map-search-scroll-arrow" aria-label="Прокрутити критерії праворуч" onClick={event => scrollSearchRow(event.currentTarget, 1)}>›</button></div>
            </div>}
            <div className={'map-search-controls' + (expandedFilters ? ' map-search-controls-open' : '') + (paramsOpen ? ' map-params-open' : '')} role={paramsOpen ? 'dialog' : undefined} aria-modal={paramsOpen ? true : undefined} aria-label={paramsOpen ? 'Параметри пошуку' : undefined}>
                {subscriptionId ? <div className="map-search-hint"><h2>Збіги підписки{subscriptionResult ? `: ${subscriptionResult.subscription.category.name}` : ''}</h2><p>Знайдено: {subscriptionResult?.count ?? '…'}. Показано всі відповідні {productSubscription ? 'товари' : 'запити покупців'}.</p>
                  {subscriptionResult && <div className="demand-subscriptions">
                    <p>Території: {[...(subscriptionResult.subscription.countryCodes ?? []).map(countryName), ...(subscriptionResult.subscription.regions ?? []), ...(subscriptionResult.subscription.settlements ?? []).map(city => city.name + ' (' + city.region + ')')].join('; ')}</p>
                    {subscriptionResult.subscription.cityOutsideKm != null && <p>Передмістя: до {subscriptionResult.subscription.cityOutsideKm} км</p>}
                    {productSubscription ? <p>{subscriptionResult.subscription.radiusKm != null ? `Радіус: ${subscriptionResult.subscription.radiusKm} км від вибраної точки` : subscriptionResult.subscription.districtName || ''}</p> : <details><summary>Значення пошуку за підпискою</summary><div className="subscription-form"><fieldset disabled>
                      <CategoryPicker categories={categories} value={subscriptionResult.subscription.category.id} onChange={() => {}} label="Категорія підписки" />
                      <SubscriptionCriteriaFields value={criteriaDraft(subscriptionResult.subscription)} onChange={() => {}} />
                    </fieldset></div><a className="text-button" href="/settings/demand-subscriptions">Редагувати критерії підписки</a></details>}
                  </div>}
                  <a className="outline-button" href={productSubscription ? "/settings/product-subscriptions" : "/settings/demand-subscriptions"}>До підписок</a> <a className="text-button" href="/discover">Звичайний пошук</a></div> : <>
                <div className="map-params-heading"><strong>Параметри пошуку</strong><button type="button" aria-label="Закрити параметри" onClick={closeParams}>×</button></div>
                <div className="map-geo-mode" role="group" aria-label="Режим пошуку"><button type="button" aria-pressed={geoInputMode === 'area'} onClick={() => setGeoInputMode('area')}>{"Місто або область"}</button><button type="button" className={geoInputMode === 'nearby' ? 'map-nearby-action' : undefined} aria-pressed={geoInputMode === 'nearby'} onClick={() => setGeoInputMode('nearby')}>Знайти поруч</button></div>
                <form className="map-search-row" role="search" onSubmit={(event) => { event.preventDefault(); if (geoInputMode === 'area') runSearch('city'); else if (homeLocation) runSearch('nearby'); else notify('\u041e\u0431\u0435\u0440\u0456\u0442\u044c \u0442\u043e\u0447\u043a\u0443 \u043f\u043e\u0448\u0443\u043a\u0443.') }}>
                    <label className="map-search-main"><span>{searchIn === 'owner' ? 'Продавець або покупець' : geoInputMode === 'nearby' ? 'Пошук товару поруч' : region ? 'Пошук товару в області' : searchCity ? 'Пошук товару в місті' : 'Пошук товару по Україні'}</span><input type="search" value={mapQuery} maxLength={160} onChange={(event) => { setMapQuery(event.target.value); setSelection(null) }} placeholder={searchIn === 'owner' ? 'Ім’я або логін' : 'Наприклад, велосипед Trek'} /></label>
                    <CategoryPicker categories={categories} value={categoryId} onChange={chooseCategory} allowAll className="map-search-category" label="Категорія" />
                    {geoInputMode === 'area' && <SettlementSearchInput region={region} value={searchCity} onChange={location.chooseCity} onSelectStart={location.cancelPendingLocation} onRegionChange={nextRegion => { setRegion(nextRegion ?? ''); setGeoSettlement(null); setFocusRevision(0); if (nextRegion) location.chooseCity(null) }} />}
                    {geoInputMode === 'area' && searchCity && <label className="map-search-radius"><span>За межі міста: <b>{radius} км</b><input type="number" min="1" max="100" value={radius} aria-label="Кілометри за межі міста" onChange={(event) => { const value = Math.max(1, Math.min(100, Number(event.target.value) || 1)); setRadius(value); setSearchScope('city'); setSelection(null) }} /></span><input type="range" min="1" max="100" value={radius} onChange={(event) => { setRadius(Number(event.target.value)); setSearchScope('city'); setSelection(null) }} /></label>}
                    {geoInputMode === 'area' && <button type="submit" className="primary-button" disabled={location.busy}>Знайти</button>}
                </form>
                {geoInputMode === 'nearby' && <SearchLocationControls invalid={locationInvalid} errorRef={locationErrorRef} location={location} pickingPoint={pickingPoint} onPickPoint={() => { pointPickerReturn.current = { paramsOpen, expanded }; setPointDraft(homeLocation); setParamsOpen(false); setExpanded(true); setPickingPoint(true) }} hideCity nearbyRadius={nearbyRadius} setNearbyRadius={value => { setNearbyRadius(value); if (searchScope === 'nearby') { setFocusRevision(0); setSelection(null) } }} />}
                <p className="map-search-hint" role="status">{geoInputMode === 'nearby' && searchScope !== 'nearby' ? 'Попередній застосований пошук' : 'Зараз застосовано'}: {searchScope === 'nearby' ? homeLocation ? `Поруч з будиночком у радіусі ${nearbyRadius} км.` : 'Оберіть точку для пошуку поруч повторно.' : searchScope === 'city' ? `Пошук у ${searchCity?.name} і до ${radius} км за межами міста.` : searchScope === 'country' ? region ? `Пошук у всій області: ${region}.` : 'Місто не обрано — пошук по всій Україні.' : 'Пошук у видимій області та вибраному радіусі.'}{!loading && searchScope !== 'area' && ` Знайдено оголошень у поточному пошуку: ${visibleGeoGroups.length ? groupedCount : markers.length}.`}{searchCity && !homeLocation && ' Для пошуку поруч оберіть адресу або поставте точку на мапі.'}</p>
                <div className="map-filter-row">
                    <div className="map-toggles"><label><input type="checkbox" checked={showProducts} onChange={(event) => { setShowProducts(event.target.checked); setSelection(null) }} /> Продавці</label><label><input type="checkbox" checked={showBuyRequests} onChange={(event) => { setShowBuyRequests(event.target.checked); setSelection(null) }} /> Запити покупців</label></div>
                    <label className="map-delivery-filter">Спосіб отримання<select value={deliveryMethod} onChange={event => setDeliveryMethod(event.target.value as DeliveryMethod | '')}><option value="">Усі способи</option><option value="SELF_PICKUP">Самовивіз</option><option value="SELLER_DELIVERY">Доставка продавцем</option><option value="POSTAL_DELIVERY">Поштова доставка</option><option value="FLEXIBLE">Можна домовитися</option></select></label>
                    {(filtered || geoZone || region || geoSettlement || !showProducts || !showBuyRequests || radius !== 2 || nearbyRadius !== 5) && <button type="button" className="text-button" onClick={clearFilters}>Скинути фільтри</button>}
                </div>
                <div className="map-active-filters">
                    {categoryId && <button type="button" onClick={() => setCategoryId('')}>{categoryById.get(categoryId)?.name} ×</button>}
                    {mapSearch && <button type="button" onClick={() => { setMapQuery(''); setMapSearch('') }}>«{mapSearch}» ×</button>}
                    {region && <button type="button" onClick={() => { setRegion(''); setFocusRevision(0) }}>{region} ×</button>}
                    {selection && <button type="button" onClick={() => setSelection(null)}>{selectionOwner?.nickname || selectionOwner?.username || 'Обрана точка'} ×</button>}
                </div>
                {!filtered && !selection && <p className="map-search-hint">Шукаєте конкретний товар? Оберіть категорію або введіть назву — точки стануть детальнішими.</p>}
                <div className={'map-params-actions' + (geoInputMode === 'nearby' ? ' map-params-nearby-actions' : '')}><button type="button" className="outline-button" onClick={clearFilters}>Скинути</button><button type="button" className="primary-button" onClick={closeParams}>Застосувати</button></div>
                </>}
            </div>
            {!subscriptionId && !expanded && historyPanel && <div className="map-desktop-history">{historyPanel}</div>}
            <div className={'map-canvas-wrapper' + (!pickingPoint && searchScope === 'nearby' && homeLocation ? ' map-with-nearby-radius' : '')}>
                {!pickingPoint && searchScope === 'nearby' && homeLocation && <label className="map-quick-radius"><span>Радіус пошуку: <b>{nearbyRadius} км</b></span><input type="range" min="1" max="20" step="1" value={nearbyRadius} aria-label="Радіус пошуку поруч" onChange={event => { setNearbyRadius(Number(event.target.value)); setFocusRevision(0); setSearchRevision(value => value + 1); setSelection(null) }} /></label>}
                <div ref={mapElement} className={'map-canvas' + (pickingPoint ? ' map-picking-point' : '')} aria-label="Мапа товарів, продавців та запитів" />
                {!pickingPoint && <button type="button" className="map-expand-button" onClick={() => { setExpanded((value) => !value); setExpandedFilters(false) }} aria-pressed={expanded}>{expanded ? '↙ Згорнути' : '⛶ Розгорнути'}</button>}
                {pickingPoint && <div className="map-point-picker-actions"><button type="button" className="map-point-picker-close" aria-label="Скасувати вибір точки" onClick={() => finishPointPicker(false)}>×</button><button type="button" className="primary-button" disabled={!pointDraft} onClick={() => finishPointPicker(true)}>Застосувати точку</button></div>}
                {!pickingPoint && loading && <div className="map-status map-status-loading"><LoadingIndicator compact text="Оновлюємо результати…" /></div>}
                {!pickingPoint && !loading && !areaMarkers.length && !visibleGeoGroups.length && <span className="map-status">{!showProducts && !showBuyRequests ? 'Увімкніть продавців або запити покупців' : 'Нічого не знайдено. Змініть пошук або перемістіть мапу.'}</span>}
                {!pickingPoint && <span className="map-displacement-note">Лінія з’єднує оголошення з його місцем</span>}

            </div>
            <div className="map-summary-wrap"><aside ref={summaryElement} tabIndex={-1} className={'map-summary' + (selection ? ' map-summary-selected' : '')} aria-label="Результати пошуку на мапі" aria-busy={loading}>
                <div className="map-summary-heading"><span className="eyebrow">{selection ? selection.label ? 'Обрана група' : 'Обрана точка' : subscriptionId ? 'За підпискою' : 'У видимій області'}</span>{selection && <button type="button" className="text-button" onClick={() => setSelection(null)}>← Усі результати</button>}</div>
                {activeMarker && <MapListingPreview hideDistance={Boolean(subscriptionId)} item={activeMarker} description={previewDetail?.key === activeMarkerKey ? previewDetail.description : undefined} loading={!previewDetail || previewDetail.key !== activeMarkerKey || previewDetail.loading} error={previewDetail?.key === activeMarkerKey ? previewDetail.error : undefined} imageUrl={imageUrl} onOpen={() => openMarker(activeMarker)} onOwner={() => activeMarker.owner && openProfile(activeMarker.owner.username)} onMap={() => { focusMap(activeMarker, 'list'); highlight([activeMarker.id], true) }} />}
                {!activeMarker && (sellerProfileLoading || sellerProfile) && <section className="map-seller-profile" aria-live="polite">
                    {sellerProfileLoading ? <p>Завантажуємо профіль продавця…</p> : sellerProfile && <><div>{renderAvatar(sellerProfile)}<span><strong>{sellerProfile.nickname || sellerProfile.username}</strong><small>@{sellerProfile.username}</small></span></div>{sellerProfile.bio && <p>{sellerProfile.bio}</p>}<small>Місце профілю: {sellerProfile.exactAddress || sellerProfile.location || 'не вказано'}</small><small>{sellerProfile.statistics.listingsCount} оголошень · {sellerProfile.sellerRating.count ? `рейтинг ${sellerProfile.sellerRating.average}` : 'ще без відгуків'}</small><button type="button" className="outline-button compact" onClick={() => openProfile(sellerProfile.username)}>Відкрити профіль →</button></>}
                </section>}
                <h2>{selection ? activeMarker && scopedMarkers.length === 1 ? 'Обране оголошення' : selection.label || selectionOwner?.nickname || selectionOwner?.username || 'Оголошення в цій точці' : visibleGeoGroups.length ? groupedCount + ' оголошень' : showProducts ? areaProducts.length + ' товарів' : areaMarkers.length + ' запитів'}</h2>
                <p className="map-result-count">{selection ? `У вибраній групі: ${resultItems.length} із ${scopedMarkers.length} оголошень · ${groupOwners.length} авторів` : visibleGeoGroups.length ? `${groupedCount} результатів у ${visibleGeoGroups.length} групах. Натисніть групу, щоб наблизити територію.` : showSellerList ? sellers.length + ' продавців · ' + (areaMarkers.length - areaProducts.length) + ' запитів' : `${areaProducts.length} товарів · ${areaMarkers.length - areaProducts.length} запитів`}</p>
                {selection && scopedMarkers.length > 100 && <section className="map-large-group-notice" aria-label="Велика група оголошень">
                    <p>{selectionOwner && scopedMarkers.every(item => item.kind === 'product')
                        ? `У цього продавця ${scopedMarkers.length} оголошень. Щоб не перевантажувати карту, ми показуємо їх списком. Перегляньте товари нижче або відкрийте профіль продавця.`
                        : `У цій групі ${scopedMarkers.length} оголошень. Щоб не перевантажувати карту, ми показуємо їх списком. Перегляньте результати нижче.`}</p>
                    <div><button type="button" className="text-button" onClick={() => { const list = summaryElement.current?.querySelector<HTMLElement>('.map-result-list'); list?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); list?.focus({ preventScroll: true }) }}>{selectionOwner && scopedMarkers.every(item => item.kind === 'product') ? 'Переглянути товари' : 'Переглянути результати'}</button>
                    {selectionOwner && scopedMarkers.every(item => item.kind === 'product') && <button type="button" className="text-button" onClick={() => openProfile(selectionOwner.username)}>Профіль продавця</button>}</div>
                </section>}
                {selection && scopedMarkers.length > 1 && <details className="map-group-filters"><summary>Пошук і фільтри в цій точці</summary>
                    <label>Пошук у групі<input value={groupQuery} onChange={event => setGroupQuery(event.target.value)} placeholder="Назва товару" /></label>
                    <label>Автор<select value={groupOwner} onChange={event => { setGroupOwner(event.target.value); setGroupCategory('') }}><option value="">Усі автори</option>{groupOwners.map(owner => <option key={owner.id} value={owner.id}>{owner.nickname || owner.username}</option>)}</select></label>
                    <label>Категорія / підкатегорія<select value={groupCategory} onChange={event => setGroupCategory(event.target.value)}><option value="">Усі категорії</option>{groupCategories.map(category => <option key={category.id} value={category.id}>{categoryTrail(categories, category.id, categoryById).map(part => part.name).join(' → ')}</option>)}</select></label>
                </details>}
                <button type="button" className="map-back-to-map text-button" onClick={() => mapElement.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })}>↑ До мапи</button>
                <p>{guidance}</p>
                {!selection && !subscriptionId && categorySuggestions.length > 0 && <div className="map-category-suggestions"><strong>{categoryId ? 'Уточнити підкатегорію' : 'Категорії в цій області'}</strong><div>{categorySuggestions.map(({ category, count }) => <button type="button" key={category.id} onClick={() => chooseCategory(category.id)}><CategoryImage category={category} /><span>{category.name}</span><b>{count}</b></button>)}</div></div>}
                {selection && !scopedMarkers.length && !loading && <p>У цього користувача або в цій точці немає оголошень за поточними фільтрами та межами мапи.</p>}
                {error && <p className="form-error" role="alert">{error}</p>}
                <div className={'map-carousel' + (visibleResults.length > 1 ? ' map-carousel-scrollable' : '')}>
                {visibleResults.length > 1 && <div className="map-carousel-controls" aria-label="Прокручування результатів"><button type="button" aria-label="Попередні результати" onClick={() => resultsList.current?.scrollBy({ left: -240, behavior: 'smooth' })}>‹</button><button type="button" aria-label="Наступні результати" onClick={() => resultsList.current?.scrollBy({ left: 240, behavior: 'smooth' })}>›</button></div>}
                <div ref={resultsList} className="map-result-list" tabIndex={-1} onScroll={event => { resultsScroll.current = event.currentTarget.scrollLeft; try { sessionStorage.setItem('mapResultsScroll', String(resultsScroll.current)) } catch { /* Scrolling still works without storage. */ } }}>{visibleResults.map((item) => {
                    if ('products' in item) {
                        const owner = item.products[0].owner
                        return <div key={'seller-' + item.id} className="map-listing-result map-profile-result"><button className="map-result" onClick={() => owner && openSeller(owner)} onMouseEnter={() => highlight(item.products.map((product) => product.id), true)} onMouseLeave={() => highlight(item.products.map((product) => product.id), false)} onFocus={() => highlight(item.products.map((product) => product.id), true)} onBlur={() => highlight(item.products.map((product) => product.id), false)}>
                            {renderAvatar(owner)}<span><strong>{owner?.nickname || item.username}</strong><small>{item.products.length} товарів · {item.products[0]?.publicAddress || item.geoZone}</small><small>Показати товари на мапі →</small></span>
                        </button>{owner && <FavoriteButton targetType="profile" targetId={owner.id} favorite={favoriteKeys.has(favoriteKey('profile', owner.id))} onFavorite={onFavorite} />}</div>
                    }
                    const category = categoryById.get(item.category.id) ?? { ...item.category, parentId: null }
                    return <div className={'map-listing-result ' + (markerKey(item) === activeMarkerKey ? 'map-listing-active' : '')} key={item.kind + '-' + item.id}>
                        <button type="button" className="map-result" aria-pressed={markerKey(item) === activeMarkerKey} onClick={() => { if (window.matchMedia('(max-width: 760px)').matches) openMarker(item); else showMarkerPreview(item, true) }} onMouseEnter={() => highlight([item.id], true)} onMouseLeave={() => highlight([item.id], false)} onFocus={() => highlight([item.id], true)} onBlur={() => highlight([item.id], false)}>
                            <span className="map-result-picture">{category && <CategoryImage category={category} />}{item.photoUrl && <img src={imageUrl(photoThumbnailUrl(item.photoUrl))} alt="" loading="lazy" onError={(event) => { event.currentTarget.hidden = true }} />}</span>
                            <span className="map-result-details"><strong>{item.kind === 'buyRequest' ? 'Шукає: ' : ''}{item.title}</strong>{item.owner && <small className="map-result-owner"><span className="map-result-nickname">{item.owner.nickname || item.owner.username}</span>{item.kind === 'product' && item.owner.sellerRating !== undefined && <span className={'map-result-rating' + (item.owner.sellerRating === null ? '' : ' map-result-rating-rated')} aria-label={item.owner.sellerRating === null ? 'Немає відгуків' : `Рейтинг продавця: ${item.owner.sellerRating} із 12`}>{item.owner.sellerRating ?? 0} <span aria-hidden="true">★</span></span>}</small>}{item.createdAt && !Number.isNaN(Date.parse(item.createdAt)) && <small className="map-result-date">{new Date(item.createdAt).toLocaleDateString('uk-UA', { day: 'numeric', month: 'short', year: 'numeric' })}</small>}</span>
                        </button>
                        <FavoriteButton targetType={item.kind === 'product' ? 'product' : 'buy_request'} targetId={item.id} favorite={favoriteKeys.has(favoriteKey(item.kind === 'product' ? 'product' : 'buy_request', item.id))} onFavorite={onFavorite} />
                        <div className="map-listing-actions"><button type="button" onClick={() => openMarker(item)}>{item.kind === 'product' ? 'Відкрити товар' : 'Відкрити запит'} →</button>{item.owner && <button type="button" onClick={() => openProfile(item.owner.username)}>Профіль {item.kind === 'product' ? 'продавця' : 'покупця'} →</button>}</div>
                    </div>
                })}</div></div>
                {resultPages > 1 && <div className="map-result-pagination"><button disabled={activePage <= 1} onClick={() => setResultPage(activePage - 1)}>← Назад</button><label>Сторінка <select aria-label="Сторінка оголошень" value={activePage} onChange={event => setResultPage(Number(event.target.value))}>{Array.from({ length: resultPages }, (_, index) => <option value={index + 1} key={index}>{index + 1} / {resultPages}</option>)}</select></label><button disabled={activePage >= resultPages} onClick={() => setResultPage(activePage + 1)}>Далі →</button></div>}
                {subscriptionId && !!subscriptionResult?.unmappedRequests.length && <div className="map-result-list"><h3>Без публічної точки на мапі</h3>{subscriptionResult.unmappedRequests.map(item => <a className="map-result" href={`/${productSubscription ? 'products' : 'buy-requests'}/${encodeURIComponent(item.id)}`} key={item.id}><span><strong>{item.title}</strong><small>{item.geoArea}</small></span></a>)}</div>}
                <div className="map-legend"><span><i className="legend-product" /> Товари продавців</span><span><i className="legend-request" /> Запити покупців</span><small>Число — кількість оголошень, що відповідають пошуку.</small></div>
            </aside>{summaryArrows.up && <button type="button" className="map-summary-arrow map-summary-arrow-up" aria-label="Прокрутити картки вгору" onClick={() => summaryElement.current?.scrollBy({ top: -Math.max(120, summaryElement.current.clientHeight * .65), behavior: 'smooth' })}>↑</button>}{summaryArrows.down && <button type="button" className="map-summary-arrow map-summary-arrow-down" aria-label="Прокрутити картки вниз" onClick={() => summaryElement.current?.scrollBy({ top: Math.max(120, summaryElement.current.clientHeight * .65), behavior: 'smooth' })}>↓</button>}</div>
        </div>
    </section>
}

const listingErrorMessages: Record<string, string> = {
    categoryId: 'Оберіть категорію', title: 'Назва має містити від 2 до 160 символів', description: 'Опис — до 5000 символів',
    quantity: 'Кількість має бути більшою за нуль', unit: 'Оберіть одиницю виміру', price: 'Вкажіть невід’ємну ціну',
    currency: 'Оберіть валюту', photos: 'Виберіть зображення PNG, JPG, WEBP або GIF до 5 МБ',
    minPrice: 'Перевірте мінімальну ціну', maxPrice: 'Перевірте максимальну ціну', priceRange: 'Максимальна ціна має бути не меншою за мінімальну',
    settlementCode: 'Оберіть населений пункт із підказок', publicLocation: 'Не вдалося автоматично визначити місто. Перевірте його й за потреби підтвердьте самостійно.', publicLocationConflict: 'Вибрана точка не відповідає місту. Виправте місце на мапі або виберіть інший населений пункт.', geoZone: 'Оберіть населений пункт', geoArea: 'Оберіть населений пункт', address: 'Адреса — до 500 символів',
    latitude: 'Перевірте місце на мапі', longitude: 'Перевірте місце на мапі', deadline: 'Перевірте дату',
}
const listingErrors = (error: ApiError) => Object.fromEntries((error.fields ?? []).map((field) => [field, listingErrorMessages[field] || 'Перевірте це поле']))

function useListingCategory(initialCategory: string, initialAttributes: Record<string, unknown>) {
    const [categoryId, setCategoryId] = useState(initialCategory)
    const [attributes, setAttributes] = useState(initialAttributes)
    const savedByCategory = useRef<Record<string, Record<string, unknown>>>({})
    const changeCategory = (next: string) => {
        if (next === categoryId) return
        if (Object.keys(attributes).length && !window.confirm('Характеристики цієї категорії можна відновити, повернувшись до неї до закриття форми. Після збереження іншої категорії вони не збережуться. Продовжити?')) return
        savedByCategory.current[categoryId] = attributes
        setAttributes(savedByCategory.current[next] ?? {})
        setCategoryId(next)
    }
    return { categoryId, attributes, setAttributes, changeCategory }
}

const sameListingPoint = (point: { latitude: number; longitude: number; settlementCode: string } | null, coordinates: { latitude: number; longitude: number } | null | undefined, code: string | undefined) => point ? Boolean(coordinates && point.latitude === coordinates.latitude && point.longitude === coordinates.longitude && point.settlementCode === code) : !coordinates || !code
const deliveryGeographyChanged = (old: DeliveryOption[], next: DeliveryOption[]) => next.some(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) && !old.some(before => before.method === option.method)) || old.some(before => {
    if (before.useListingPoint || !['SELF_PICKUP', 'SELLER_DELIVERY'].includes(before.method)) return false
    const after = next.find(option => option.method === before.method)
    return !after || after.radiusKm !== before.radiusKm || after.region !== before.region || JSON.stringify(after.regions) !== JSON.stringify(before.regions)
})
const markNewDeliveryOptions = (old: DeliveryOption[], next: DeliveryOption[]) => next.map(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) && !old.some(before => before.method === option.method) ? { ...option, place: undefined, useListingPoint: true as const } : option)
const transitionDeliveryOptions = (options: DeliveryOption[]) => options.map(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) ? { ...option, useListingPoint: true as const } : option)
const transitionWarning = 'Після збереження зона доставки використовуватиме точку оголошення. Попередній центр перестане використовуватися для нових перевірок. Продовжити?'

function ProductEditor({ categories, product, onSaved, onCancel }: { categories: Category[]; product?: Product; onSaved: (location?: AddressValue, published?: boolean) => void; onCancel: () => void }) {
    const [duplicateNotice, setDuplicateNotice] = useState<{ message: string; existing: { id: string }[] } | null>(null)
    const [title, setTitle] = useState(product?.title ?? '')
    const { categoryId, attributes, setAttributes, changeCategory } = useListingCategory(product?.category.id ?? '', product?.attributes ?? {})
    const [photos, setPhotos] = useState(() => product?.photos.map((photo) => photo.url) ?? [])
    const [photoChanged, setPhotoChanged] = useState(false)
    const [location, setLocation] = useState<AddressValue>({ address: product?.address ?? '', city: product?.deliveryGeoZone ?? product?.geoZone ?? '', coordinates: product?.coordinates ?? null, settlement: product?.deliverySettlement ?? null, publicSettlement: product?.settlement ?? null, addressVisibility: product?.addressVisibility ?? 'private', addressVisibilityConsent: product?.addressVisibility === 'public', mapLocationMode: product?.mapLocationMode, publicLocationConfirmed: Boolean(product?.coordinates) })
    const [status, setStatus] = useState(product?.status ?? 'active')
    const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>(product?.deliveryOptions ?? [])
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [locationBusy, setLocationBusy] = useState(false)
    const setImages = (next: string[]) => { setPhotos(next); setPhotoChanged(true); setErrors((current) => ({ ...current, photos: '' })) }
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (busy || locationBusy) return
        setErrors({}); setError('')
        if (!categoryId) { setErrors({ categoryId: listingErrorMessages.categoryId }); return }
        const geography = addressFields(location)
        const city = location.city.trim() || location.publicSettlement?.name || ''
        const savingDraft = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'draft'
        const publishing = (!product && !savingDraft) || (product?.status === 'draft' && status === 'active')
        if ((publishing || location.publicLocationConfirmed) && !geography.publicLocation) { setErrors({ location: location.publicSettlement ? 'Оберіть і підтвердьте публічне місце.' : 'Оберіть населений пункт публічного орієнтира.' }); return }
        if (!product && !city) { setErrors({ location: 'Оберіть населений пункт.' }); return }
        if (!deliveryOptions.length) { setErrors({ deliveryOptions: 'Оберіть хоча б один спосіб отримання.' }); return }
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        const next = {
            categoryId, title: title.trim(), description: data.description, attributes, quantity: Number(data.quantity), unit: data.unit,
            price: Number(data.price), currency: data.currency, deliveryMode: deliveryOptions[0] ? { SELF_PICKUP: 'pickup', SELLER_DELIVERY: 'seller_delivery', POSTAL_DELIVERY: 'carrier', FLEXIBLE: 'flexible' }[deliveryOptions[0].method] : product?.deliveryMode ?? 'pickup', deliveryOptions: deliveryOptions.length ? (product ? deliveryOptions : deliveryOptions.map(option => option.method === 'SELF_PICKUP' || option.method === 'SELLER_DELIVERY' ? { ...option, useListingPoint: true } : option)) : undefined, geoZone: city,
            ...geography, status: product ? status : savingDraft ? 'draft' : 'active',
            ...((photoChanged || !product) ? { photos: photos.filter(Boolean).map((photo) => ({ ...(photo.startsWith('data:') ? { dataUrl: photo } : { url: photo }), alt: title.trim() })) } : {}),
        }
        const locationChanged = !product || !sameListingPoint(next.publicLocation, product.coordinates, product.settlement?.code)
        const legacy = Boolean(product?.deliveryOptions?.some(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) && !option.useListingPoint))
        const transition = Boolean(product && legacy && (locationChanged || deliveryGeographyChanged(product.deliveryOptions ?? [], deliveryOptions)))
        if (transition && !geography.publicLocation) { setErrors({ location: 'Оберіть публічну точку для оновлення умов доставки.' }); return }
        if (transition && !window.confirm(transitionWarning)) return
        const nextDeliveryOptions = product ? markNewDeliveryOptions(product.deliveryOptions ?? [], deliveryOptions) : deliveryOptions
        const payload: Record<string, unknown> = !product ? next : {
            ...(transition ? { confirmListingPoint: true, publicLocation: geography.publicLocation, deliveryOptions: transitionDeliveryOptions(nextDeliveryOptions) } : {}),
            ...(next.categoryId !== product.category.id ? { categoryId: next.categoryId } : {}),
            ...(next.title !== product.title ? { title: next.title } : {}),
            ...(next.description !== product.description ? { description: next.description } : {}),
            ...(JSON.stringify(attributes) !== JSON.stringify(product.attributes ?? {}) ? { attributes } : {}),
            ...(next.quantity !== product.quantity ? { quantity: next.quantity } : {}),
            ...(next.unit !== product.unit ? { unit: next.unit } : {}),
            ...(next.price !== product.price.amount ? { price: next.price } : {}),
            ...(next.currency !== product.price.currency ? { currency: next.currency } : {}),
            ...(next.deliveryMode !== product.deliveryMode ? { deliveryMode: next.deliveryMode } : {}),
            ...(!transition && nextDeliveryOptions.length && JSON.stringify(nextDeliveryOptions) !== JSON.stringify(product.deliveryOptions) ? { deliveryOptions: nextDeliveryOptions } : {}),
            ...(locationChanged ? { publicLocation: geography.publicLocation } : {}),
            ...(next.status !== product.status ? { status: next.status } : {}),
            ...(photoChanged ? { photos: next.photos } : {}),
        }
        if (product && !Object.keys(payload).length) { setError('Змін немає.'); return }
        setBusy(true)
        try { const result = await request(product ? '/api/products/' + product.id : '/api/products', { method: product ? 'PATCH' : 'POST', body: JSON.stringify(payload) }); clearUnsavedListing(); if (result.duplicate) setDuplicateNotice(result.duplicate); else onSaved(location, !product && !savingDraft) }
        catch (caught) { setError((caught as Error).message); setErrors(listingErrors(caught as ApiError)) }
        finally { setBusy(false) }
    }
    if (duplicateNotice) return <section className="form-view"><h1>Товар збережено</h1><p>{duplicateNotice.message}</p><a href={'/products/' + duplicateNotice.existing[0].id}>Відкрити схоже оголошення</a><button className="primary-button" type="button" onClick={() => onSaved(location)}>Продовжити</button></section>
    return <section className="form-view"><div className="view-header"><div><span className="eyebrow">Пропозиція продавця</span><h1>{product ? 'Редагувати товар' : 'Додати товар'}</h1></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Закрити форму">×</button></div>
        <form className="product-form listing-form" onSubmit={submit}>
            <ListingBasics categories={categories} attributes={attributes} categoryId={categoryId} onCategoryChange={changeCategory} title={title} onTitleChange={setTitle} description={product?.description} errors={errors} />
            <CategoryAttributes categoryId={categoryId} value={attributes} onChange={setAttributes} sourceText={title} />
            <fieldset className="listing-section"><legend>Фото товару</legend><PhotoPicker photos={photos} onChange={setImages} max={8} error={errors.photos} /></fieldset>
            <fieldset className="listing-section" data-guide="listing-quantity"><legend>Кількість і ціна</legend><QuantityFields quantity={product?.quantity} unit={product?.unit ?? 'piece'} errors={errors} />
                <div className="field-row"><label>Ціна за одиницю<input name="price" type="number" min="0" step=".01" defaultValue={product?.price.amount ?? 0} required /><FieldError message={errors.price} /></label><CurrencyField currency={product?.price.currency} error={errors.currency} /></div>
            </fieldset>
            <ListingLocationFields value={location} onChange={setLocation} request={request} onBusyChange={setLocationBusy} error={errors.location || errors.publicLocationConflict || errors.publicLocation || errors.settlementCode || errors.geoZone || errors.address || errors.latitude || errors.longitude} />
            <DeliveryOptionsFields role="seller" value={deliveryOptions} onChange={setDeliveryOptions} basePlace={listingDeliveryPlace(location)} /><FieldError message={errors.deliveryOptions} />
            {product && <fieldset className="listing-section"><legend>Умови публікації</legend>
                <label>Статус<select value={status} onChange={(event) => setStatus(event.target.value)}>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            </fieldset>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="listing-form-actions" data-guide="listing-publish"><button type="button" className="outline-button" onClick={onCancel}>Скасувати</button><button type="submit" value="active" className="primary-button" disabled={busy || locationBusy}>{busy ? 'Збереження…' : product ? 'Зберегти зміни' : 'Опублікувати товар'}</button>{!product && <button type="submit" value="draft" className="outline-button" disabled={busy || locationBusy}>Зберегти чернетку</button>}</div>
        </form>
    </section>
}
const ProductForm = ProductEditor

function BuyRequestForm({ categories, onSaved, onCancel }: { categories: Category[]; onSaved: (location?: AddressValue) => void; onCancel: () => void }) {
    const [duplicateNotice, setDuplicateNotice] = useState<{ message: string; existing: { id: string }[] } | null>(null)
    const [title, setTitle] = useState('')
    const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>([])
    const { categoryId, attributes, setAttributes, changeCategory } = useListingCategory('', {})
    const [photos, setPhotos] = useState<string[]>([])
    const [location, setLocation] = useState<AddressValue>(emptyAddress)
    const [locationDisplayLabel, setLocationDisplayLabel] = useState('')
    const [busy, setBusy] = useState(false)
    const [locationBusy, setLocationBusy] = useState(false)
    const [error, setError] = useState('')
    const [errors, setErrors] = useState<Record<string, string>>({})
    const [fulfillmentMode, setFulfillmentMode] = useState<'single_seller' | 'multiple_sellers'>('single_seller')
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault()
        if (busy || locationBusy) return
        setError(''); setErrors({})
        if (!categoryId) { setErrors({ categoryId: listingErrorMessages.categoryId }); return }
        const geography = addressFields(location)
        if (!location.publicSettlement) { setErrors({ location: 'Оберіть населений пункт публічного орієнтира.' }); return }
        if (!geography.publicLocation) { setErrors({ location: 'Оберіть і підтвердьте публічне місце.' }); return }
        if (!deliveryOptions.length) { setErrors({ deliveryOptions: 'Оберіть хоча б один спосіб отримання.' }); return }
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        if (data.minPrice !== '' && data.maxPrice !== '' && Number(data.minPrice) > Number(data.maxPrice)) { setErrors({ priceRange: listingErrorMessages.priceRange }); return }
        const payload = {
            categoryId, title: title.trim(), description: data.description || '', attributes, quantity: Number(data.quantity), unit: data.unit,
            currency: data.currency, minPrice: data.minPrice === '' ? null : Number(data.minPrice), maxPrice: data.maxPrice === '' ? null : Number(data.maxPrice),
            receiptMethod: deliveryOptions.find(option => option.method === 'SELF_PICKUP' || option.method === 'SELLER_DELIVERY')?.method ?? null, deliveryOptions: deliveryOptions.map(option => option.method === 'SELF_PICKUP' || option.method === 'SELLER_DELIVERY' ? { ...option, useListingPoint: true } : option), countryCode: data.countryCode, geoArea: location.city.trim() || location.publicSettlement.name, ...geography,
            deadline: data.deadline ? new Date(data.deadline + 'T23:59:59').toISOString() : null, fulfillmentMode,
            photos: photos.map(dataUrl => ({ dataUrl, alt: title.trim() })),
        }
        setBusy(true)
        try { const result = await request('/api/buy-requests', { method: 'POST', body: JSON.stringify(payload) }); clearUnsavedListing(); if (result.duplicate) setDuplicateNotice(result.duplicate); else onSaved(location) }
        catch (caught) { setError((caught as Error).message); setErrors(listingErrors(caught as ApiError)) }
        finally { setBusy(false) }
    }
    if (duplicateNotice) return <section className="form-view"><h1>Запит збережено</h1><p>{duplicateNotice.message}</p><a href={'/buy-requests/' + duplicateNotice.existing[0].id}>Відкрити схожий запит</a><button className="primary-button" type="button" onClick={() => onSaved(location)}>Продовжити</button></section>
    return <section className="form-view"><div className="view-header"><div><span className="eyebrow">Запит покупця</span><h1>Створити запит на купівлю</h1></div><button className="icon-button" type="button" onClick={onCancel} aria-label="Закрити форму">×</button></div>
        <form className="product-form request-form listing-form" onSubmit={submit}>
            <ListingBasics categories={categories} attributes={attributes} categoryId={categoryId} onCategoryChange={changeCategory} title={title} onTitleChange={setTitle} errors={errors} />
            <CategoryAttributes categoryId={categoryId} value={attributes} onChange={setAttributes} sourceText={title} />
            <fieldset className="listing-section"><legend>Фотографії</legend><PhotoPicker photos={photos} onChange={setPhotos} max={8} error={errors.photos} /></fieldset>
            <fieldset className="listing-section" data-guide="listing-quantity"><legend>Кількість і бюджет</legend><QuantityFields errors={errors} />
                <div className="field-row"><label>Ціна від, за одиницю<input name="minPrice" type="number" min="0" step=".01" placeholder="Не вказано" /><FieldError message={errors.minPrice} /></label><label>Ціна до, за одиницю<input name="maxPrice" type="number" min="0" step=".01" placeholder="Не вказано" /><FieldError message={errors.maxPrice} /></label></div>
                <p className="listing-location-note">Бюджет необов’язковий. Якщо його не вказано, ціну можна узгодити з продавцем.</p>
                <FieldError message={errors.priceRange} /><CurrencyField error={errors.currency} />
            </fieldset>
            <fieldset className="listing-section"><legend>Як можна виконати запит?</legend>
                <label className="fulfillment-checkbox"><input type="checkbox" checked={fulfillmentMode === 'multiple_sellers'} onChange={event => setFulfillmentMode(event.target.checked ? 'multiple_sellers' : 'single_seller')} />Можна придбати частинами у різних продавців</label>
            </fieldset>
            <label>Країна запиту<select name="countryCode" defaultValue="UA">{COUNTRIES.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select><FieldError message={errors.countryCode} /></label><ListingLocationFields value={location} onChange={setLocation} request={request} onBusyChange={setLocationBusy} error={errors.location || errors.publicLocationConflict || errors.publicLocation || errors.settlementCode || errors.geoArea || errors.address || errors.latitude || errors.longitude} onDisplayLabelChange={setLocationDisplayLabel} />
            <DeliveryOptionsFields role="buyer" value={deliveryOptions} onChange={setDeliveryOptions} basePlace={listingDeliveryPlace(location)} destination={locationDisplayLabel} /><FieldError message={errors.deliveryOptions} />
            <fieldset className="listing-section"><legend>Умови запиту</legend>
                <label>Потрібно до дати<input name="deadline" type="date" /><FieldError message={errors.deadline} /></label>
            </fieldset>
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="listing-form-actions" data-guide="listing-publish"><button type="button" className="outline-button" onClick={onCancel}>Скасувати</button><button className="primary-button" disabled={busy || locationBusy}>{busy ? 'Збереження…' : 'Опублікувати запит'}</button></div>
        </form>
    </section>
}

function Sidebar({ user, profileAvatar, view, go, logout, unreadCount, onNotificationScope, messageUnreadCount }: { user: User; profileAvatar: string | null; view: View; go: (view: View) => void; logout: () => void; unreadCount: number; messageUnreadCount: number; onNotificationScope: (scope: 'selling' | 'buying') => void }) {
    const [sellingOpen, setSellingOpen] = useState(true)
    const [buyingOpen, setBuyingOpen] = useState(true)
    const [mainArea, setMainArea] = useState<Element | null>(null)
    useEffect(() => { setMainArea(document.querySelector('.main-area')) }, [])
    const item = (key: View, icon: string, text: string, notificationScope?: 'selling' | 'buying') => <button key={`${key}-${notificationScope ?? ''}`} className={view === key ? 'active' : ''} onClick={() => { if (notificationScope) onNotificationScope(notificationScope); go(key) }}><span>{icon}</span><span>{text}</span>{key === 'messages' && <MessageUnreadBadge count={messageUnreadCount} />}{notificationScope && unreadCount > 0 && <b className="sidebar-notification-count" aria-label={`Непрочитані сповіщення: ${unreadCount}`}>{unreadCount}</b>}</button>
    return <><aside className="sidebar">
        <button type="button" className="brand sidebar-logo" onClick={() => go('find')} aria-label="На сторінку пошуку"><img className="brand-logo" src="/brand/logo-full.png" alt="ДещоТреба" /></button>
        <button type="button" className="seller-badge" onClick={() => go('profile')}><div className="avatar">{profileAvatar ? <img src={profileAvatar} alt="Аватар профілю" /> : user.username[0].toUpperCase()}</div><div><strong>{user.username}</strong><small>Мій кабінет</small></div></button>
        <nav className="sidebar-primary">
            {item('find', '⌕', 'Знайти')}
            {item('messages', <UiIcon name="chat" />, 'Повідомлення')}
        </nav>
        <nav className="sidebar-groups" aria-label="Розділи кабінету">
            <section className="sidebar-group"><button type="button" className="sidebar-group-toggle" onClick={() => setSellingOpen(value => !value)} aria-expanded={sellingOpen}><span>Продаю</span><span aria-hidden="true">{sellingOpen ? '⌃' : '⌄'}</span></button>{sellingOpen && <div>{item('create', '＋', 'Додати оголошення')}{item('mine', '▣', 'Мої оголошення')}{item('market', '⇄', 'Відгуки на запити')}{item('subscriptions', '♧', 'Підписки на запити')}{item('orders', '▤', 'Мої угоди')}{item('notifications', '•', 'Сповіщення', 'selling')}</div>}</section>
            <section className="sidebar-group"><button type="button" className="sidebar-group-toggle" onClick={() => setBuyingOpen(value => !value)} aria-expanded={buyingOpen}><span>Запити на покупку</span><span aria-hidden="true">{buyingOpen ? '⌃' : '⌄'}</span></button>{buyingOpen && <div>{item('request', '＋', 'Подати запит')}{item('requests', '⇅', 'Мої запити')}{item('orders', '▤', 'Мої домовленості')}{item('productSubscriptions', '♧', 'Підписки на товари')}{item('notifications', '•', 'Сповіщення', 'buying')}</div>}</section>
        </nav>
        <a href="/my/feedback">Мої звернення</a><a href="/feedback">Зворотний зв'язок</a>
        <button className="sidebar-exit" onClick={logout}>↪ Вийти</button>
    </aside>{mainArea && viewForPath(window.location.pathname) && createPortal(<ViewBreadcrumbs view={view} />, mainArea)}</>
}

function MobileHeader({ go, profileAvatar, unread }: { go: (view: View) => void; profileAvatar: string | null; unread: number }) {
    return <header className="topbar mobile-topbar"><button className="mobile-brand" onClick={() => go('find')} aria-label="Знайти"><img className="brand-mini" src="/brand/logo-mini.png" alt="" /><span>ДещоТреба</span></button><div className="notification-header-actions"><button className="mobile-header-icon" onClick={() => go('notifications')} aria-label={`Сповіщення, непрочитаних: ${unread}`}><span aria-hidden="true">🔔</span>{unread > 0 && <b aria-hidden="true">{unread > 99 ? '99+' : unread}</b>}</button><HelpButton /><button className="mobile-avatar" onClick={() => go('profile')} aria-label="Профіль">{profileAvatar ? <img src={imageUrl(profileAvatar)} alt="" /> : <UiIcon name="person" />}</button></div></header>
}

function MobileNavigation({ view, go, messageUnreadCount }: { view: View; go: (view: View) => void; messageUnreadCount: number }) {
    const [addOpen, setAddOpen] = useState(false)
    const active = mobileTabForPath(window.location.pathname)
    return <><nav className="mobile-nav" aria-label="Основна навігація">{[['find', '⌕', 'Знайти'], ['favorites', '♡', 'Обране'], ['add', '＋', 'Додати'], ['messages', '♧', 'Чати'], ['cabinet', '♙', 'Кабінет']].map(([key, icon, text]) => <button key={key} className={(key === 'add' ? 'mobile-nav-add ' : '') + ((key === 'add' ? addOpen || active === 'add' : active === key) ? 'active' : '')} onClick={() => { if (key === 'add') { setAddOpen(value => !value); return } setAddOpen(false); go(key as View); if (key === 'find') window.requestAnimationFrame(() => window.dispatchEvent(new Event('step17:find-map'))) }}><span>{key === 'favorites' ? <UiIcon name="heart" /> : key === 'messages' ? <UiIcon name="chat" /> : key === 'cabinet' ? <UiIcon name="person" /> : icon}</span>{text}{key === 'messages' && <MessageUnreadBadge count={messageUnreadCount} />}</button>)}</nav>{addOpen && <div className="mobile-add-menu" role="dialog" aria-label="Додати"><button onClick={() => { setAddOpen(false); go('create') }}>＋ Додати товар</button><button onClick={() => { setAddOpen(false); go('request') }}>↗ Створити запит</button></div>}</>
}

function FavoriteToggle({ user, targetType, targetId, favorite, onFavorite }: { user: User | null; targetType: 'product' | 'buy_request' | 'profile'; targetId: string; favorite: boolean; onFavorite?: (targetType: 'product' | 'buy_request' | 'profile', targetId: string) => Promise<void> | void }) {
    return <FavoriteButton targetType={targetType} targetId={targetId} favorite={favorite} onFavorite={user ? onFavorite : undefined} className="favorite-toggle" />
}

function Cabinet({ go, logout }: { go: (view: View) => void; logout: () => void }) {
    const section = (title: string, rows: [View, string][]) => <section className="cabinet-section"><h2>{title}</h2>{rows.map(([view, label]) => <button key={view + label} onClick={() => go(view)}>{label}<span>›</span></button>)}</section>
    return <section className="content cabinet-view"><div className="view-header"><div><span className="eyebrow">Особистий простір</span><h1>Кабінет</h1></div></div>{section('Продаю', [['create', 'Додати товар'], ['mine', 'Мої товари'], ['market', 'Мої пропозиції на запити'], ['subscriptions', 'Підписки на запити'], ['orders', 'Угоди']])}{section('Купую', [['request', 'Створити запит'], ['requests', 'Мої запити'], ['productSubscriptions', 'Підписки на товари'], ['orders', 'Мої угоди']])}{section('Акаунт', [['profile', 'Профіль'], ['profile', 'Відгуки'], ['profile', 'Налаштування']])}<section className="cabinet-section"><a href="/my/feedback">Мої звернення</a><a href="/feedback">Зворотний зв'язок</a><PwaInstallMenu /></section><button className="outline-button cabinet-logout" onClick={logout}>Вийти</button></section>
}

function UnavailableFavorite({ item, onRemove }: { item: { inactiveTitle: string }; onRemove: () => void }) {
    return <article className="request-card unavailable-favorite"><header><h3>{item.inactiveTitle}</h3><span className="status status-inactive">Неактивне</span></header><p>Оголошення більше недоступне для перегляду.</p><button className="outline-button compact" onClick={onRemove}>Видалити з обраного</button></article>
}

function FavoritesView({ onOpenProduct, onOpenRequest, onOpenProfile, onFavorite }: { onOpenProduct: (item: Product) => void; onOpenRequest: (id: string) => void; onOpenProfile: (username: string) => void; onFavorite: (targetType: FavoriteTargetType, targetId: string) => Promise<void> }) {
    const [tab, setTab] = useState<'product' | 'buy_request' | 'profile'>('product')
    const [items, setItems] = useState<any[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('')
    const load = () => { setLoading(true); setError(''); request('/api/favorites').then(async result => {
        const hydrated = await Promise.all(result.favorites.map(async (item: any) => {
            try {
                if (item.targetType === 'product') return { ...item, data: (await request('/api/products/' + item.targetId)).product }
                if (item.targetType === 'buy_request') return { ...item, data: (await request('/api/buy-requests/' + item.targetId)).buyRequest }
                return { ...item, data: (await request('/api/profiles/' + encodeURIComponent(item.username))).profile }
            } catch { return item.inactiveTitle ? { ...item, unavailable: true } : null }
        }))
        setItems(uniqueFavorites(hydrated.filter(Boolean)))
    }).catch(caught => setError(caught.message)).finally(() => setLoading(false)) }
    useEffect(load, [])
    const visible = items.filter(item => item.targetType === tab)
    const remove = async (item: any) => { await onFavorite(item.targetType, item.targetId); setItems(current => current.filter(value => value !== item)) }
    return <section className="content favorites-view"><div className="view-header"><div><span className="eyebrow">Збережене</span><h1>Обране</h1></div></div><div className="activity-tabs" role="tablist"><button role="tab" aria-selected={tab === 'product'} className={tab === 'product' ? 'active' : ''} onClick={() => setTab('product')}>Товари</button><button role="tab" aria-selected={tab === 'buy_request'} className={tab === 'buy_request' ? 'active' : ''} onClick={() => setTab('buy_request')}>Запити</button><button role="tab" aria-selected={tab === 'profile'} className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Користувачі</button></div>{loading ? <LoadingIndicator text="Завантажуємо обране…" /> : error ? <section className="empty-state" role="alert"><h3>Не вдалося завантажити обране</h3><p>{error}</p><button className="primary-button compact" onClick={load}>Повторити</button></section> : !visible.length ? <Empty text="У цій вкладці поки немає збережень" /> : tab === 'product' ? <div className="product-grid favorite-card-grid">{visible.map(item => item.unavailable ? <UnavailableFavorite key={item.targetId} item={item} onRemove={() => void remove(item)} /> : <Card key={item.targetId} product={item.data} onOpen={() => onOpenProduct(item.data)} favorite onFavorite={() => void remove(item)} />)}</div> : tab === 'buy_request' ? <div className="request-list favorite-card-list">{visible.map(item => item.unavailable ? <UnavailableFavorite key={item.targetId} item={item} onRemove={() => void remove(item)} /> : <BuyRequestCard key={item.targetId} item={item.data} onOpen={() => onOpenRequest(item.targetId)} favorite onFavorite={() => void remove(item)} />)}</div> : <div className="favorite-profile-list">{visible.map(item => <FavoriteProfileCard key={item.targetId} profile={item.data} imageUrl={imageUrl} onOpen={() => onOpenProfile(item.data.username)} favorite onFavorite={() => void remove(item)} />)}</div>}</section>
}

type Breadcrumb = { label: string; href?: string }
function findPageHeading(node: any): string | null { if (Array.isArray(node)) return node.map(findPageHeading).find(Boolean) ?? null; if (!isValidElement(node)) return null; if (node.type === 'h1' && typeof node.props.children === 'string') return node.props.children; return findPageHeading(node.props.children) }
function PublicPage({ children, user, onAccount, onCreate, crumbs, favoriteKeys = new Set<string>(), onFavorite }: { children: any; user: User | null; onAccount: (returnPath?: string) => void; onCreate: () => void; crumbs?: Breadcrumb[]; favoriteKeys?: Set<string>; onFavorite?: (targetType: 'product' | 'buy_request' | 'profile', targetId: string) => Promise<void> }) {
    const heading = findPageHeading(children)
    const productMatch = window.location.pathname.match(/^\/products\/([^/]+)$/)
    const requestMatch = window.location.pathname.match(/^\/buy-requests\/([^/]+)$/)
    const profileMatch = window.location.pathname.match(/^\/profiles\/([^/]+)$/)
    const trail = crumbs ?? (productMatch ? [{ label: 'Товари', href: '/products' }, { label: heading ?? 'Товар' }] : requestMatch ? [{ label: 'Запити на покупку', href: '/requests' }, { label: heading ?? 'Запит' }] : [{ label: 'Профілі', href: '/discover' }, { label: heading ?? 'Профіль користувача' }])
    const [profileFavoriteId, setProfileFavoriteId] = useState<string | null>(null)
    useEffect(() => {
        if (!profileMatch) { setProfileFavoriteId(null); return }
        request('/api/profiles/' + encodeURIComponent(decodeURIComponent(profileMatch[1]))).then(result => setProfileFavoriteId(result.profile.id)).catch(() => setProfileFavoriteId(null))
    }, [profileMatch?.[1]])
    const favorite = productMatch ? { type: 'product' as const, id: decodeURIComponent(productMatch[1]) } : requestMatch ? { type: 'buy_request' as const, id: decodeURIComponent(requestMatch[1]) } : profileFavoriteId ? { type: 'profile' as const, id: profileFavoriteId } : null
    return <>{!user && <header className="market-header detail-market-header"><div className="market-header-inner"><a className="market-logo" href="/discover"><img className="market-logo-full" src="/brand/logo-full.png" alt="ДещоТреба" /></a><HelpButton /><button className="market-account" onClick={() => onAccount()}><UiIcon name="person" /> Увійти або зареєструватися</button><button className="market-add" onClick={onCreate}>＋ Додати пропозицію</button></div></header>}<main className="public-detail-page"><nav className="breadcrumbs" aria-label="Навігаційний шлях"><a href={user ? '/dashboard' : '/discover'}>Головна</a>{trail.map((crumb, index) => <span key={`${crumb.label}-${index}`}><i>›</i>{crumb.href ? <a href={crumb.href}>{crumb.label}</a> : <b aria-current="page">{crumb.label}</b>}</span>)}</nav>{favorite && <FavoriteToggle user={user} targetType={favorite.type} targetId={favorite.id} favorite={favoriteKeys.has(favorite.type + ':' + favorite.id)} onFavorite={onFavorite} />}{children}</main></>
}

function CompactPersonCard({ profile, role, favorite = false, onFavorite }: { profile: PublicProfile | null; role: 'Продавець' | 'Покупець'; favorite?: boolean; onFavorite?: (targetType: FavoriteTargetType, targetId: string) => Promise<void> | void }) { return <aside className="listing-person-card listing-card">{!profile ? <p>Завантажуємо дані {role.toLowerCase()}…</p> : <><div className="listing-person-heading"><div className="listing-person-avatar">{profile.avatarUrl ? <img src={imageUrl(profile.avatarUrl)} alt="" /> : avatarInitials(profile.nickname || profile.username)}</div><div><small>{role}</small><strong>{profile.nickname || profile.username}</strong><span>★ {(role === 'Продавець' ? profile.sellerRating : profile.buyerRating).average ?? '—'} · {(role === 'Продавець' ? profile.sellerRating : profile.buyerRating).count} відгуків</span></div></div><p>⌖ {profile.location || 'Місце не вказано'}</p><div className="listing-person-stats"><span><b>{profile.statistics.listingsCount}</b> оголошень</span><span><b>{profile.statistics.completedDealsCount}</b> угод</span></div><a className="outline-button compact" href={'/profiles/' + encodeURIComponent(profile.username)}>Переглянути профіль</a><FavoriteButton targetType="profile" targetId={profile.id} favorite={favorite} onFavorite={onFavorite} /></>}</aside> }

function CategoryReportButton({ targetType, targetId, user, onAccount }: { targetType: 'product' | 'buy_request'; targetId: string; user: User | null; onAccount: (returnPath?: string) => void }) {
    const [open, setOpen] = useState(false)
    const [help, setHelp] = useState(false)
    const [message, setMessage] = useState('')
    return <div className="category-report"><button type="button" className="text-button" onClick={() => user ? setOpen(true) : onAccount(window.location.pathname)}>Повідомити про проблему з оголошенням</button><button type="button" className="category-report-help" aria-label="Пояснення скарги" aria-expanded={help} onClick={() => setHelp(value => !value)}>?</button>
        {help && <p className="category-report-explanation">Якщо оголошення розміщене в неправильній категорії, повідомте нам. Наприклад, мед у розділі автомобілів. Це допомагає підтримувати порядок у каталозі. Скарга не видаляє оголошення автоматично.</p>}
        {message && <small role="status">{message}</small>}
        {open && <TextEntryDialog title="Неправильна категорія" label="Коментар (необов’язково)" maxLength={2000} submitLabel="Надіслати скаргу" onClose={() => setOpen(false)} onSubmit={async details => {
            try { await request('/api/reports', { method: 'POST', body: JSON.stringify({ targetType, targetId, reason: 'Неправильна категорія', details }) }); setMessage('Скаргу збережено для розгляду.'); setOpen(false) }
            catch (error) { setMessage((error as Error).message); setOpen(false) }
        }} />}
    </div>
}

function ProductPage({ id, user, onEdit, onAccount, onCreate, onChat, favoriteKeys, onFavorite }: { id: string; user: User | null; onEdit: (product: Product) => void; onAccount: (returnPath?: string) => void; onCreate: () => void; onChat: (product: Product) => void; favoriteKeys: Set<string>; onFavorite: (targetType: 'product' | 'buy_request' | 'profile', targetId: string) => Promise<void> }) {
    const [product, setProduct] = useState<Product | null>(null), [error, setError] = useState('')
    const [direct, setDirect] = useState<{ conversationId: string; context: DirectContext; parentId: string | null } | null>(null)
    const [directBusy, setDirectBusy] = useState(false), [directMessage, setDirectMessage] = useState('')
    const openDirect = async () => {
        if (!product || directBusy) return
        setDirectBusy(true); setDirectMessage('')
        try { const result = await request(`/api/products/${product.id}/conversation`, { method: 'POST', body: '{}' }); const data = await request(`/api/conversations/${result.conversation.id}/direct-proposals`); const latest = data.proposals.at(-1); if (latest?.status === 'pending') { setDirectMessage('У вас вже є пропозиція, що очікує відповіді. Перегляньте її в повідомленнях.'); return }; setDirect({ conversationId: result.conversation.id, context: data.context, parentId: latest?.id ?? null }) }
        catch (caught) { setDirectMessage((caught as Error).message) } finally { setDirectBusy(false) }
    }
    const load = () => { if (!UUID_PATTERN.test(id)) { setError('Товар не знайдено або він недоступний.'); return }; void request('/api/products/' + encodeURIComponent(id)).then(result => { setProduct(result.product); setError('') }).catch((error: ApiError) => setError(error.status === 404 ? 'Товар не знайдено або він недоступний.' : error.message)) }
    useEffect(() => { load() }, [id])
    const [seller, setSeller] = useState<PublicProfile | null>(null)
    useEffect(() => { if (product?.owner.username) request('/api/profiles/' + encodeURIComponent(product.owner.username)).then(result => setSeller(result.profile)).catch(() => setSeller(null)) }, [product?.owner.username])
    useEffect(() => {
        if (!product || !user || user.id === product.owner.id) return
        const intent = new URLSearchParams(window.location.search).get('intent')
        if (intent === 'message') { removeIntent(); onChat(product) }
        if (intent === 'direct-deal') { removeIntent(); void openDirect() }
    }, [product, user?.id])
    return <PublicPage user={user} onAccount={onAccount} onCreate={onCreate} favoriteKeys={favoriteKeys} onFavorite={onFavorite}><ContextAdminTools resource="products" id={id} signedIn={Boolean(user)} onUpdated={load} />{error ? <p className="form-error">{error}</p> : !product ? <p>Завантажуємо товар…</p> : <div className="listing-page-layout"><article className="listing-detail-page"><RequestGallery photos={product.photos ?? []} category={{ ...product.category, parentId: null }} title={product.title} /><div className="detail-body"><span className={`status status-${listingState('product', product.status)}`}>{listingStateLabel('product', product.status)}</span><span className="eyebrow">{product.category.name}</span><h1>{product.title}</h1>{product.status === 'active' && <ShareButton type="product" id={product.id} />}<strong className="detail-price">{formatPrice(product.price.amount, product.price.currency)} <small>/ {unitLabel(product.unit)}</small></strong><ConvertedPrice amount={product.price.amount} currency={product.price.currency} detail /><div className="detail-facts"><span>⌖ <b>{product.publicAddress || product.geoZone}</b><small>{!product.coordinates ? 'Публічне місце не обрано' : 'Публічне місце'}</small>{product.settlementConfirmation === 'owner' && <small>Місто підтверджено власником</small>}</span><span>▧ <b>{product.availableQuantity ?? product.quantity} {unitLabel(product.unit)}</b><small>В наявності</small></span><span>♧ <b>{product.deliveryOptions?.length ? deliveryOptionsLabel(product.deliveryOptions) : DELIVERY_LABELS[product.deliveryMode] ?? product.deliveryMode}</b><small>Отримання</small></span></div><section className="listing-description"><h2>Опис товару</h2><p>{product.description || 'Продавець ще не додав опис.'}</p></section><AttributeSummary categoryId={product.category.id} value={product.attributes} />{user?.id === product.owner.id ? <button className="primary-button" onClick={() => onEdit(product)}>Редагувати товар</button> : <div className="deal-actions">{product.status === 'active' && (product.availableQuantity ?? product.quantity) > 0 && <button className="primary-button" disabled={directBusy} onClick={() => user ? void openDirect() : onAccount(pathWithIntent('direct-deal'))}>Запропонувати угоду</button>}<button className="outline-button" onClick={() => user ? onChat(product) : onAccount(pathWithIntent('message'))}><UiIcon name="chat" /> Написати продавцю</button></div>}{directMessage && <p role="status">{directMessage}</p>}{direct && <DirectProposalForm context={direct.context} parentId={direct.parentId} busy={directBusy} onCancel={() => setDirect(null)} onSubmit={async value => { setDirectBusy(true); setDirectMessage(''); try { await request(`/api/conversations/${direct.conversationId}/direct-proposals`, { method: 'POST', body: JSON.stringify(value) }); setDirectMessage('Пропозицію надіслано продавцю. Перегляньте обговорення в повідомленнях.'); setDirect(null) } catch (caught) { setDirectMessage((caught as Error).message) } finally { setDirectBusy(false) } }} />}{user?.id !== product.owner.id && <CategoryReportButton targetType="product" targetId={product.id} user={user} onAccount={onAccount} />}</div></article><CompactPersonCard profile={seller} role="Продавець" favorite={Boolean(seller && favoriteKeys.has(favoriteKey('profile', seller.id)))} onFavorite={user ? onFavorite : undefined} /></div>}</PublicPage>
}

function BuyRequestPage({ id, user, mine, notify, onAccount, onCreate, onChat, favoriteKeys, onFavorite }: { id: string; user: User | null; mine: Product[]; notify: (message: string) => void; onAccount: (returnPath?: string) => void; onCreate: () => void; onChat: (item: BuyRequest) => void; favoriteKeys: Set<string>; onFavorite: (targetType: 'product' | 'buy_request' | 'profile', targetId: string) => Promise<void> }) {
    const [item, setItem] = useState<BuyRequest | null>(null), [error, setError] = useState(''), [offerOpen, setOfferOpen] = useState(false)
    const [buyer, setBuyer] = useState<PublicProfile | null>(null)
    const load = () => { if (!UUID_PATTERN.test(id)) { setError('Запит не знайдено або він недоступний.'); return Promise.resolve() }; return request('/api/buy-requests/' + encodeURIComponent(id)).then(result => { setItem(result.buyRequest); setError('') }).catch((error: ApiError) => setError(error.status === 404 ? 'Запит не знайдено або він недоступний.' : error.message)) }
    useEffect(() => { load() }, [id])
    useEffect(() => { if (item?.buyer?.username) request('/api/profiles/' + encodeURIComponent(item.buyer.username)).then(result => setBuyer(result.profile)).catch(() => setBuyer(null)) }, [item?.buyer?.username])
    useEffect(() => {
        if (!item || !user || item.buyer?.id === user.id) return
        const intent = new URLSearchParams(window.location.search).get('intent')
        if (intent === 'offer') { removeIntent(); setOfferOpen(true) }
        if (intent === 'message') { removeIntent(); onChat(item) }
    }, [item, user?.id])
    return <PublicPage user={user} onAccount={onAccount} onCreate={onCreate} favoriteKeys={favoriteKeys} onFavorite={onFavorite}><ContextAdminTools resource="requests" id={id} signedIn={Boolean(user)} onUpdated={load} />{error ? <p className="form-error">{error}</p> : !item ? <p>Завантажуємо запит…</p> : <div className="listing-page-layout"><article className="listing-detail-page request-detail-page"><div className="detail-body">
        <span className="eyebrow">Запит покупця · {item.category.name}</span><h1>{item.title}</h1>{isActiveRequest(item.status) && <ShareButton type="buy_request" id={item.id} />}<span className={`status status-${listingState('request', item.status)}`}>{listingStateLabel('request', item.status)}</span>
        <RequestGallery photos={item.photos ?? []} category={{ ...item.category, parentId: null }} title={item.title} />
        <div className="detail-facts"><span>⌖ <b>{item.geoArea}</b><small>{!item.coordinates ? 'Публічне місце не обрано' : 'Публічне місце'}</small>{item.settlementConfirmation === 'owner' && <small>Місто підтверджено власником</small>}</span><span>▧ <b>{item.quantity} {unitLabel(item.unit)}</b><small>Потрібно</small></span><span><b>{requestBudget(item.price)}</b><small>Бажана ціна за одиницю</small></span></div>
        <section className="listing-description"><h2>Що потрібно покупцеві</h2><p>{item.description || 'Покупець ще не додав опис.'}</p><p><b>Спосіб виконання:</b> {item.fulfillmentMode === 'single_seller' ? 'Один продавець' : 'Можна кількома продавцями'}</p><p><b>Отримання:</b> {item.deliveryOptions?.length ? deliveryOptionsLabel(item.deliveryOptions) : receiptLabel(item.receiptMethod)}</p>{item.deadline && <p><b>Потрібно до:</b> {date(item.deadline)}</p>}</section>
        <AttributeSummary categoryId={item.category.id} value={item.attributes} />
        {item.buyer?.id !== user?.id && <p>Запитано: {item.quantity} {unitLabel(item.unit)} · Погоджено та отримано: {item.selectedQuantity + item.completedQuantity} {unitLabel(item.unit)} · Залишилось: {item.remainingQuantity} {unitLabel(item.unit)}</p>}
        {user && item.buyer?.id === user.id && <RequestOffers item={item} http={request} notify={notify} onRefresh={load} />}
        {item.buyer?.id !== user?.id && isActiveRequest(item.status) && (user ? (offerOpen ? <OfferForm buyRequest={item} viewerId={user.id} products={mine} notify={notify} onDone={() => { setOfferOpen(false); load() }} /> : <div className="deal-actions"><button className="primary-button" onClick={() => setOfferOpen(true)}>Запропонувати товар</button><button className="outline-button" onClick={() => onChat(item)}><UiIcon name="chat" /> Написати покупцю</button></div>) : <div className="deal-actions"><button className="primary-button" onClick={() => onAccount(pathWithIntent('offer'))}>Запропонувати товар</button><button className="outline-button" onClick={() => onAccount(pathWithIntent('message'))}><UiIcon name="chat" /> Написати покупцю</button></div>)}
    {item.buyer?.id !== user?.id && <CategoryReportButton targetType="buy_request" targetId={item.id} user={user} onAccount={onAccount} />}</div></article><CompactPersonCard profile={buyer} role="Покупець" favorite={Boolean(buyer && favoriteKeys.has(favoriteKey('profile', buyer.id)))} onFavorite={user ? onFavorite : undefined} /></div>}</PublicPage>
}

function PublicProfilePage({ username, user, categories, onAccount, onCreate, favoriteKeys, onFavorite }: { username: string; user: User | null; categories: Category[]; onAccount: () => void; onCreate: () => void; favoriteKeys: Set<string>; onFavorite: (targetType: 'product' | 'buy_request' | 'profile', targetId: string) => Promise<void> }) {
    const [profile, setProfile] = useState<PublicProfile | null>(null), [error, setError] = useState(''), [tab, setTab] = useState<'products' | 'requests' | 'reviews'>('products')
    const [products, setProducts] = useState<Product[]>([]), [buyRequests, setBuyRequests] = useState<BuyRequest[]>([]), [reviews, setReviews] = useState<{ id: string; rating: number; body: string; createdAt: string; reviewerUsername: string }[]>([])
    const [profileQuery, setProfileQuery] = useState(''), [profileCategory, setProfileCategory] = useState(''), [profilePlace, setProfilePlace] = useState(''), [profileDelivery, setProfileDelivery] = useState(''), [profileMin, setProfileMin] = useState(''), [profileMax, setProfileMax] = useState('')
    const [profilePage, setProfilePage] = useState(1), [profileTotal, setProfileTotal] = useState(0), [requestTotal, setRequestTotal] = useState(0), [profilePages, setProfilePages] = useState(1), [listLoading, setListLoading] = useState(false), [listError, setListError] = useState('')
    const [allProductCount, setAllProductCount] = useState(0), [allRequestCount, setAllRequestCount] = useState(0)
    useEffect(() => { setProfilePage(1) }, [username, tab, profileQuery, profileCategory, profilePlace, profileDelivery, profileMin, profileMax])
    useEffect(() => { const id = new URLSearchParams(window.location.search).get('review'); if (id && reviews.some(review => review.id === id)) { setTab('reviews'); window.setTimeout(() => document.getElementById(`review-${id}`)?.scrollIntoView({ block: 'center' }), 0) } }, [reviews])
    useEffect(() => {
        let active = true
        setError(''); setProfile(null)
        request('/api/profiles/' + encodeURIComponent(username) + '?includeReviews=1')
            .then(async result => { const profileReviews = result.reviews ?? (await request('/api/profiles/' + encodeURIComponent(username) + '/reviews')).reviews; if (active) { setProfile(result.profile); setReviews(profileReviews) } })
            .catch(error => { if (active) setError(error.message) })
        return () => { active = false }
    }, [username])
    useEffect(() => {
        const controller = new AbortController()
        Promise.all([request('/api/products?limit=1&ownerUsername=' + encodeURIComponent(username), { signal: controller.signal }), request('/api/buy-requests?limit=1&buyerUsername=' + encodeURIComponent(username), { signal: controller.signal })]).then(([productsResult, requestsResult]) => { if (!controller.signal.aborted) { setAllProductCount(productsResult.pagination.total); setAllRequestCount(requestsResult.pagination.total) } }).catch(() => {})
        return () => controller.abort()
    }, [username])
    useEffect(() => {
        if (tab === 'reviews') return
        const controller = new AbortController()
        const params = new URLSearchParams({ page: String(profilePage), limit: '20', searchIn: 'title' })
        params.set(tab === 'products' ? 'ownerUsername' : 'buyerUsername', username)
        if (profileQuery.trim()) params.set('q', profileQuery.trim())
        if (profileCategory) params.set('categoryId', profileCategory)
        if (profilePlace.trim()) params.set('geoZone', profilePlace.trim())
        if (profileDelivery) params.set('deliveryMethod', profileDelivery)
        if (profileMin) params.set('minPrice', profileMin)
        if (profileMax) params.set('maxPrice', profileMax)
        setListLoading(true)
        const timer = window.setTimeout(() => { request(`/api/${tab === 'products' ? 'products' : 'buy-requests'}?${params}`, { signal: controller.signal })
            .then(result => { if (controller.signal.aborted) return; if (tab === 'products') { setProducts(result.products); setProfileTotal(result.pagination.total) } else { setBuyRequests(result.buyRequests); setRequestTotal(result.pagination.total) }; setProfilePages(Math.max(1, result.pagination.pages)); setListError('') })
            .catch(error => { if (!controller.signal.aborted) setListError(error.message) })
            .finally(() => { if (!controller.signal.aborted) setListLoading(false) }) }, 250)
        return () => { window.clearTimeout(timer); controller.abort() }
    }, [username, tab, profilePage, profileQuery, profileCategory, profilePlace, profileDelivery, profileMin, profileMax])
    const [chatBusy, setChatBusy] = useState(false)
    const [chatError, setChatError] = useState('')
    const startProfileChat = async () => {
        if (!profile || chatBusy) return
        if (!user) { onAccount(); return }
        setChatBusy(true); setChatError('')
        try { const result = await request(`/api/users/${profile.id}/conversation`, { method: 'POST', body: '{}' }); openConversationRoute(result.conversation.id) }
        catch (caught) { setChatError((caught as Error).message) } finally { setChatBusy(false) }
    }
    const date = (value: string) => new Date(value).toLocaleDateString('uk-UA', { year: 'numeric', month: 'long' })
    const seen = profile?.lastSeenAt ? new Date(profile.lastSeenAt).toLocaleString('uk-UA', { dateStyle: 'medium', timeStyle: 'short' }) : 'ще не заходив'
    return <PublicPage user={user} onAccount={onAccount} onCreate={onCreate} favoriteKeys={favoriteKeys} onFavorite={onFavorite}>{profile && <ContextAdminTools resource="users" id={profile.id} signedIn={Boolean(user)} />}{error ? <p className="form-error">{error}</p> : !profile ? <p>Завантажуємо профіль…</p> : <section className="profile-public-page"><header className="public-profile-header"><div className="public-profile-avatar">{profile.avatarUrl ? <img src={imageUrl(profile.avatarUrl)} alt={'Аватар ' + (profile.nickname || profile.username)} /> : <b>{avatarInitials(profile.nickname || profile.username)}</b>}</div><div className="public-profile-title"><span className="eyebrow">Профіль користувача</span><h1>{profile.nickname || profile.username}</h1><ShareButton type="profile" id={profile.username} /><p>@{profile.username} · ⌖ {profile.location || 'Місце не вказано'}</p><small>На сайті з {date(profile.createdAt)} · Був онлайн: {seen}</small></div>{profile.phone && <a className="primary-button profile-call" href={'tel:' + profile.phone}>Зателефонувати</a>}{user?.id !== profile.id && <button type="button" className="outline-button" disabled={chatBusy} onClick={() => void startProfileChat()}>Написати повідомлення</button>}</header>{chatError && <p role="alert" className="form-error">{chatError}</p>}<div className="public-profile-stats"><div><b>{profile.sellerRating.average ?? '—'}/12</b><span>★ Продавець ({profile.sellerRating.count})</span></div><div><b>{profile.buyerRating.average ?? '—'}/12</b><span>★ Покупець ({profile.buyerRating.count})</span></div><div><b>{profile.statistics.listingsCount}</b><span>Оголошень</span></div><div><b>{profile.statistics.completedDealsCount}</b><span>Підтверджених угод</span></div><div><b>{profile.statistics.responseRate ?? '—'}{profile.statistics.responseRate !== null ? '%' : ''}</b><span>Відповідей</span></div></div>{user && user.id !== profile.id && <ParticipantActions id={profile.id} http={request} notify={message => window.alert(message)} />}<section className="public-profile-bio"><h2>Про себе</h2><p>{profile.bio || 'Користувач ще не додав опис.'}</p></section><div className="public-profile-tabs" role="tablist" aria-label="Вміст профілю"><button role="tab" aria-selected={tab === 'products'} className={tab === 'products' ? 'active' : ''} onClick={() => setTab('products')}>Усі товари <small>{allProductCount}</small></button><button role="tab" aria-selected={tab === 'requests'} className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>Запити на покупку <small>{allRequestCount}</small></button><button role="tab" aria-selected={tab === 'reviews'} className={tab === 'reviews' ? 'active' : ''} onClick={() => setTab('reviews')}>Відгуки <small>{reviews.length}</small></button></div><div className="public-profile-content">{tab !== 'reviews' && <div className="profile-list-filters"><label>Пошук за назвою<input value={profileQuery} onChange={event => setProfileQuery(event.target.value)} /></label><details><summary>Фільтри</summary><label>Категорія та підкатегорія<select value={profileCategory} onChange={event => setProfileCategory(event.target.value)}><option value="">Усі категорії</option>{categories.map(category => <option key={category.id} value={category.id}>{categoryTrail(categories, category.id).map(part => part.name).join(' → ')}</option>)}</select></label><><label>Місце<input value={profilePlace} onChange={event => setProfilePlace(event.target.value)} placeholder="Населений пункт" /></label><label>Отримання<select value={profileDelivery} onChange={event => setProfileDelivery(event.target.value)}><option value="">Усі способи</option><option value="SELF_PICKUP">Самовивіз</option><option value="SELLER_DELIVERY">Доставка продавцем</option><option value="POSTAL_DELIVERY">Поштова доставка</option><option value="FLEXIBLE">За домовленістю</option></select></label><><label>Ціна від (у валюті оголошення)<input type="number" min="0" value={profileMin} onChange={event => setProfileMin(event.target.value)} /></label><label>Ціна до (у валюті оголошення)<input type="number" min="0" value={profileMax} onChange={event => setProfileMax(event.target.value)} /></label></></><button type="button" onClick={() => { setProfileQuery(''); setProfileCategory(''); setProfilePlace(''); setProfileDelivery(''); setProfileMin(''); setProfileMax('') }}>Скинути фільтри</button></details><p>{listLoading ? 'Завантажуємо…' : `Знайдено: ${tab === 'products' ? profileTotal : requestTotal}`}</p>{listError && <p role="alert" className="form-error">{listError}</p>}</div>}{tab === 'products' && !listLoading && !listError && (products.length ? <div className="product-grid">{products.map(product => <Card key={product.id} product={product} onOpen={() => window.location.assign('/products/' + encodeURIComponent(product.id))} favorite={favoriteKeys.has(favoriteKey('product', product.id))} onFavorite={user ? () => void onFavorite('product', product.id) : undefined} />)}</div> : <Empty text={profileQuery || profileCategory || profilePlace || profileDelivery || profileMin || profileMax ? 'За вибраними фільтрами товарів не знайдено' : 'Активних товарів поки немає'} />)}{tab === 'requests' && !listLoading && !listError && (buyRequests.length ? <div className="request-list">{buyRequests.map(item => <BuyRequestCard key={item.id} item={item} onOpen={() => window.location.assign('/buy-requests/' + encodeURIComponent(item.id))} favorite={favoriteKeys.has(favoriteKey('buy_request', item.id))} onFavorite={user ? onFavorite : undefined} />)}</div> : <Empty text={profileQuery || profileCategory || profilePlace || profileDelivery || profileMin || profileMax ? 'За вибраними фільтрами запитів не знайдено' : 'Активних запитів поки немає'} />)}{tab !== 'reviews' && !listLoading && !listError && profilePages > 1 && <div className="pagination"><button disabled={profilePage <= 1} onClick={() => setProfilePage(profilePage - 1)}>←</button><span>{profilePage} / {profilePages}</span><button disabled={profilePage >= profilePages} onClick={() => setProfilePage(profilePage + 1)}>→</button></div>}{tab === 'reviews' && (reviews.length ? <div className="profile-review-list">{reviews.map(review => <article id={`review-${review.id}`} key={review.id} className="profile-review"><div><b>★ {review.rating}/12</b><small>{review.reviewerUsername} · {date(review.createdAt)}</small></div><p>{review.body || 'Без коментаря'}</p><ShareButton type="review" id={profile.username} reviewId={review.id} /></article>)}</div> : <Empty text="Відгуків поки немає" />)}</div></section>}</PublicPage>
}

const loadCategoryCatalog = async (signal: AbortSignal): Promise<Category[]> => (await request('/api/categories', { signal })).categories

function App() {
    return <CategoryCatalogProvider load={loadCategoryCatalog}><AppContent /></CategoryCatalogProvider>
}

function AppContent() {
    const updateHelpAuth = useContext(HelpAuthContext)
    const [user, setUser] = useState<User | null>(null)
    const [sessionId, setSessionId] = useState<string | null>(null)
    const [authOpen, setAuthOpen] = useState(false)
    const [authReady, setAuthReady] = useState(false)
    useEffect(() => { updateHelpAuth(authReady, Boolean(user)) }, [authReady, user, updateHelpAuth])
    const [pendingCreate, setPendingCreate] = useState(false)
    const [view, setView] = useState<View>(() => viewForPath(window.location.pathname) ?? (new URLSearchParams(window.location.search).get('view') as View) ?? 'home')
    const [products, setProducts] = useState<Product[]>([]) // This line is unchanged
    const [mine, setMine] = useState<Product[]>([])
    const [mineLoading, setMineLoading] = useState(true)
    const [mineError, setMineError] = useState('')
    const { categories } = useCategoryCatalog()!
    const [editing, setEditing] = useState<Product>()
    const [mapFocus, setMapFocus] = useState<HomeCity>()
    const [search, setSearch] = useState('')
    const [page, setPage] = useState(1)
    const [pages, setPages] = useState(1)
    const [toast, setToast] = useState('')
    const [loading, setLoading] = useState(false)
    const [profileAvatar, setProfileAvatar] = useState<string | null>(null)
    const [unreadNotifications, setUnreadNotifications] = useState(0)
    const [favoriteKeys, setFavoriteKeys] = useState<Set<string>>(new Set())
    const [conversations, setConversations] = useState<Conversation[]>([])
    const [conversationsLoaded, setConversationsLoaded] = useState(false)
    const conversationRevision = useRef(0)
    const refreshConversations = useCallback(async () => {
        const revision = ++conversationRevision.current
        const next = (await request('/api/conversations')).conversations as Conversation[]
        if (revision === conversationRevision.current) { setConversations(next); setConversationsLoaded(true) }
        return next
    }, [])
    useEffect(() => {
        if (!user) { ++conversationRevision.current; setConversations([]); setConversationsLoaded(false); return }
        void refreshConversations().catch(() => undefined)
        const timer = window.setInterval(() => void refreshConversations().catch(() => undefined), 8000)
        return () => { clearInterval(timer); ++conversationRevision.current }
    }, [user?.id, view, refreshConversations])
    const messageUnreadCount = conversations.reduce((total, item) => total + (item.archivedAt ? 0 : item.unreadCount ?? 0), 0)
    const messagesState = { conversations, loaded: conversationsLoaded, refresh: refreshConversations }

    const [notificationScope, setNotificationScope] = useState<'selling' | 'buying'>(() => localStorage.getItem('notificationContext') === 'buying' ? 'buying' : 'selling')
    const [notificationNavVersion, setNotificationNavVersion] = useState(0)
    const openNotificationScope = (scope: 'selling' | 'buying') => { setNotificationScope(scope); setNotificationNavVersion(value => value + 1) }
    const [path, setPath] = useState(() => window.location.pathname)
    useEffect(() => { const sync = () => { setPath(window.location.pathname); const nextView = viewForPath(window.location.pathname); if (nextView) setView(nextView) }; window.addEventListener('popstate', sync); return () => window.removeEventListener('popstate', sync) }, [])
    useEffect(() => { const destination = legacyDestination(window.location.search); if (destination) { window.history.replaceState(window.history.state, '', destination); setPath(window.location.pathname); setView(viewForPath(window.location.pathname) ?? 'home') } }, [])
    const navigate = (next: string, replace = false) => { if (!confirmListingNavigation(next)) return false; window.history[replace ? 'replaceState' : 'pushState']({}, '', next); setPath(window.location.pathname); const nextView = viewForPath(window.location.pathname); if (nextView) setView(nextView); window.dispatchEvent(new Event('help:location')); window.scrollTo(0, 0); return true }
    useEffect(() => { if (path !== '/discover' && path !== '/products' && !/^\/products\/[^/]+$/.test(path)) releaseRateSet() }, [path])
    const editingProductId = productEditIdForPath(path)
    const syncNotificationUnread = (counts: NotificationUnreadCounts) => setUnreadNotifications(counts.total)
    const openProductPage = (product: Product) => navigate('/products/' + encodeURIComponent(product.id))
    const openRequestPage = (id: string, mapState?: MapReturnState) => { if (mapState) window.history.replaceState({ ...(window.history.state ?? {}), mapReturn: mapState }, '', window.location.href); navigate('/buy-requests/' + encodeURIComponent(id)) }
    const openProfilePage = (username: string) => navigate('/profiles/' + encodeURIComponent(username))
    const notify = (message: string) => { if (message === 'Нових повідомлень немає') { go('notifications'); return }; setToast(message); window.setTimeout(() => setToast(''), 3000) }
    const loadProducts = async (nextPage = 1) => { setLoading(true); try { const params = new URLSearchParams({ page: String(nextPage), limit: '8' }); if (search) params.set('geoZone', search); const result = await request(`/api/products?${params}`); setProducts(result.products); setPage(result.pagination.page); setPages(result.pagination.pages) } catch (error) { notify((error as Error).message) } finally { setLoading(false) } }
    const loadMine = async () => { setMineLoading(true); setMineError(''); try { setMine(await loadActivityPages<Product>('/api/products/mine?limit=50', 'products')) } catch (error) { setMineError((error as Error).message) } finally { setMineLoading(false) } }
    const go = (next: View) => { const destination = viewRoutes[next]; if (window.location.pathname !== destination && !navigate(destination)) return; setView(next); setEditing(undefined) }
    const openProductEdit = (product: Product) => { setEditing(product); navigate(productEditPath(product.id)) }
    const logout = async () => { if (!user || !sessionId) return; const wasDirty = hasUnsavedListing(); if (!confirmListingNavigation('/discover')) return; try { await disconnectPush(user.id, sessionId).catch(() => undefined); await request('/api/auth/logout', { method: 'POST', body: JSON.stringify({ expectedUserId: user.id, expectedSessionId: sessionId }) }); setUser(null); setSessionId(null); setView('find'); setAuthOpen(false); setPendingCreate(false); setMine([]); setProfileAvatar(null); navigate('/discover', true) } catch { if (wasDirty) restoreUnsavedListing(); notify('Не вдалося вийти. Перевірте з’єднання та спробуйте ще раз.') } }
    const rememberLocation = (location?: AddressValue) => {
        if (location?.publicSettlement && validCoordinates(location.coordinates)) {
            setMapFocus({ name: location.publicSettlement.name, ...location.coordinates, settlement: location.publicSettlement })
        }
    }
    const saved = (location?: AddressValue, published = false) => { rememberLocation(location); setEditing(undefined); loadProducts(page); loadMine(); go(published ? 'map' : 'mine'); notify('Товар збережено'); window.dispatchEvent(new Event('pwa:offer-install')) }
    const requestSaved = (location?: AddressValue) => { rememberLocation(location); go('map'); notify('Запит опубліковано на мапі'); window.dispatchEvent(new Event('pwa:offer-install')) }
    const removeProduct = async (product: Product) => { if (!window.confirm(`Видалити товар «${product.title}»?`)) return; try { await request(`/api/products/${product.id}`, { method: 'DELETE' }); await loadProducts(page); await loadMine(); notify('Товар видалено') } catch (error) { notify((error as Error).message) } }
    const startListingChat = async (kind: 'products' | 'buy-requests', item: { id: string }) => { try { const result = await request(`/api/${kind}/${item.id}/conversation`, { method: 'POST', body: '{}' }); navigate(conversationPath(result.conversation.id)) } catch (error) { notify((error as Error).message) } }
    const toggleFavorite = async (targetType: FavoriteTargetType, targetId: string, remove = false) => {
        const key = favoriteKey(targetType, targetId)
        const wasFavorite = remove || favoriteKeys.has(key)
        setFavoriteKeys(current => withFavorite(current, targetType, targetId, !wasFavorite))
        try {
            if (wasFavorite) await request(`/api/favorites/${targetType}/${targetId}`, { method: 'DELETE' })
            else await request('/api/favorites', { method: 'PUT', body: JSON.stringify({ targetType, targetId }) })
        } catch (error) {
            setFavoriteKeys(current => withFavorite(current, targetType, targetId, wasFavorite))
            notify((error as Error).message)
            throw error
        }
    }
    useEffect(() => { request('/api/auth/me').then((result) => { setUser(result.user); setSessionId(result.sessionId) }).catch(() => undefined).finally(() => setAuthReady(true)) }, [])
    useEffect(() => { if (user && sessionId) void reconcilePushOwner(user.id, sessionId).catch(() => undefined) }, [user?.id, sessionId])
    useEffect(() => { if (user || view === 'products') loadProducts(); if (user) { loadMine(); request('/api/profile/me').then((result) => setProfileAvatar(result.profile.avatarUrl ?? null)).catch(() => undefined); request('/api/notifications').then((result) => syncNotificationUnread((result as NotificationListResponse).unreadCounts)).catch(() => undefined); request('/api/favorites').then(result => setFavoriteKeys(favoriteKeysFrom(result.favorites))).catch(() => undefined) } else { setUnreadNotifications(0); setFavoriteKeys(new Set()) } }, [user, view])
    useEffect(() => { if (!user) return; const refresh = () => { if (document.visibilityState === 'visible') void request('/api/notifications?limit=1').then(result => syncNotificationUnread((result as NotificationListResponse).unreadCounts)).catch(() => undefined) }; document.addEventListener('visibilitychange', refresh); return () => document.removeEventListener('visibilitychange', refresh) }, [user])
    useEffect(() => {
        if (!user || !editingProductId || editing?.id === editingProductId) return
        let active = true
        request('/api/products/' + encodeURIComponent(editingProductId)).then((result) => {
            if (!active) return
            if (result.product.owner.id !== user.id) { navigate(viewRoutes.mine, true); return }
            setEditing(result.product)
        }).catch(() => { if (active) navigate(viewRoutes.mine, true) })
        return () => { active = false }
    }, [user?.id, editingProductId, editing?.id])
    useEffect(() => { if (!authReady || path !== '/') return; navigate(user ? '/dashboard' : '/discover', true) }, [authReady, user, path])
    if (window.location.pathname === '/verify-email') return <VerifyEmail />
    const enter = (create = false) => { setPendingCreate(create); setAuthOpen(true) }
    const beginAuth = (returnPath = window.location.pathname + window.location.search, register = false) => navigate(`/auth/${register ? 'register' : 'login'}?${new URLSearchParams({ return: safeClientReturn(returnPath) })}`)
    const loggedIn = (nextUser: User, nextSessionId: string, externalDestination?: string) => { const destination = externalDestination ?? (pendingCreate ? viewRoutes.create : safeClientReturn(new URLSearchParams(window.location.search).get('return'), window.location.pathname.startsWith('/auth/') ? '/dashboard' : window.location.pathname + window.location.search)); setUser(nextUser); setSessionId(nextSessionId); setAuthOpen(false); setView(viewForPath(destination.split('?')[0]) ?? 'home'); setPendingCreate(false); navigate(destination, true) }
    if (window.location.pathname === '/auth/external/finish') return <ExternalSignup onDone={(nextUser, destination, nextSessionId) => loggedIn(nextUser as User, nextSessionId, destination)} />
    if (window.location.pathname === '/auth/login' || window.location.pathname === '/auth/register') return <Auth initialRegister={window.location.pathname === '/auth/register'} onLogin={loggedIn} />
    if (new URLSearchParams(window.location.search).has('reset-password') || (!user && authOpen)) return <><button className="auth-home-back" onClick={() => { window.history.replaceState({}, '', window.location.pathname); setAuthOpen(false); setPendingCreate(false) }}>← На головну</button><Auth initialRegister={!new URLSearchParams(window.location.search).has('reset-password')} onLogin={loggedIn} /></>
    const productRoute = path.match(/^\/products\/([^/]+)$/)
    const buyRequestRoute = path.match(/^\/buy-requests\/([^/]+)$/)
    const profileRoute = path.match(/^\/profiles\/([^/]+)$/)
    const guestGo = (next: View) => next === 'find' ? navigate('/discover') : beginAuth(viewRoutes[next])
    const guestNavigation = <><MobileNavigation view={view} go={guestGo} messageUnreadCount={0} />{viewForPath(path) && !['home', 'find'].includes(viewForPath(path)) && <div className="guest-help-fallback"><HelpButton /></div>}</>
    const detailShell = (content: any) => !user ? <div className="public-mobile-shell">{content}{guestNavigation}</div> : <MessagesContext.Provider value={messagesState}><div className="app-shell"><Sidebar user={user} profileAvatar={profileAvatar} view={view} go={go} logout={logout} messageUnreadCount={messageUnreadCount} unreadCount={unreadNotifications} onNotificationScope={openNotificationScope} /><main className="main-area"><MobileHeader go={go} profileAvatar={profileAvatar} unread={unreadNotifications} />{content}</main><MobileNavigation view={view} go={go} messageUnreadCount={messageUnreadCount} /></div></MessagesContext.Provider>
    if (productRoute) return detailShell(<ProductPage id={decodeURIComponent(productRoute[1])} user={user} onAccount={returnPath => beginAuth(returnPath)} onCreate={() => beginAuth(undefined, true)} onChat={(product) => startListingChat('products', product)} onEdit={openProductEdit} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} />)
    if (buyRequestRoute) return detailShell(authReady ? <BuyRequestPage id={decodeURIComponent(buyRequestRoute[1])} user={user} mine={mine} notify={notify} onAccount={returnPath => beginAuth(returnPath)} onCreate={() => beginAuth(undefined, true)} onChat={(item) => startListingChat('buy-requests', item)} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} /> : <LoadingIndicator text="Завантажуємо запит…" />)
    if (profileRoute) return detailShell(<PublicProfilePage username={decodeURIComponent(profileRoute[1])} user={user} categories={categories} onAccount={() => beginAuth()} onCreate={() => beginAuth('/my/products/new', true)} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} />)
    if (!authReady && (view === 'find' || view === 'map')) return <LoadingIndicator text="Завантажуємо мапу…" />
    const protectedView = viewForPath(path)
    if (!user && authReady && protectedView && !['find', 'products', 'map'].includes(protectedView)) return <div className="public-mobile-shell"><main className="public-detail-page"><nav className="breadcrumbs" aria-label="Навігаційний шлях"><a href="/discover">Головна</a><span><i>›</i><b aria-current="page">Потрібен вхід</b></span></nav><section className="empty-state" role="alert"><span><UiIcon name="person" /></span><h1>Увійдіть, щоб відкрити цю сторінку</h1><p>Після входу ви повернетеся до вибраного розділу.</p><button className="primary-button" onClick={() => beginAuth()}>Увійти або зареєструватися</button></section></main>{guestNavigation}</div>
    if (!user) {
        if (view === 'products') return <div className="public-mobile-shell"><Catalog categories={categories} products={products} loading={loading} search={search} setSearch={setSearch} searchNow={() => loadProducts(1)} page={page} pages={pages} onPage={loadProducts} open={openProductPage} onChat={(product) => startListingChat('products', product)} />{guestNavigation}</div>
        if (view === 'map') return <div className="public-mobile-shell"><MapView categories={categories} openProduct={openProductPage} openRequest={openRequestPage} openProfile={openProfilePage} notify={notify} locationReady={authReady} />{guestNavigation}</div>
        return <><PublicHome locationReady={authReady} categories={categories} request={request} user={null} onAccount={() => beginAuth()} onCreate={() => beginAuth('/my/products/new', true)} openProduct={openProductPage} mobileNavigation={guestNavigation} renderMap={(mapProps) => <MapView {...mapProps} categories={categories} openProduct={openProductPage} openRequest={openRequestPage} openProfile={openProfilePage} notify={notify} />} />{toast && <div className="toast">{toast}</div>}</>
    }
    return <MessagesContext.Provider value={messagesState}><div className="app-shell"><Sidebar user={user} profileAvatar={profileAvatar} view={view} go={go} logout={logout} messageUnreadCount={messageUnreadCount} unreadCount={unreadNotifications} onNotificationScope={openNotificationScope} /><main className="main-area"><MobileHeader go={go} profileAvatar={profileAvatar} unread={unreadNotifications} />{(view === 'home' || view === 'find') && <PushSettings userId={user.id} sessionId={sessionId!} compact />}{view === 'home' && <Home user={user} products={products} open={openProductPage} explore={() => go('find')} create={() => go('create')} onChat={(product) => startListingChat('products', product)} favoriteKeys={favoriteKeys} onFavorite={id => toggleFavorite('product', id)} />}{view === 'find' && ((new URLSearchParams(window.location.search).has('demandSubscription') || new URLSearchParams(window.location.search).has('productSubscription')) ? <MapView userId={user.id} locationReady={authReady} categories={categories} openProduct={openProductPage} openRequest={openRequestPage} openProfile={openProfilePage} notify={notify} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} /> : <PublicHome locationReady={authReady} categories={categories} request={request} user={user} onAccount={() => go('profile')} onCreate={() => go('create')} openProduct={openProductPage} onChat={(product) => startListingChat('products', product)} favoriteKeys={favoriteKeys} onFavorite={id => toggleFavorite('product', id)} renderMap={(mapProps) => <MapView {...mapProps} categories={categories} openProduct={openProductPage} openRequest={openRequestPage} openProfile={openProfilePage} notify={notify} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} />} />)}{view === 'favorites' && <FavoritesView onOpenProduct={openProductPage} onOpenRequest={openRequestPage} onOpenProfile={openProfilePage} onFavorite={(type, id) => toggleFavorite(type, id, true)} />}{view === 'cabinet' && <Cabinet go={go} logout={logout} />}{view === 'products' && <Catalog categories={categories} products={products} loading={loading} search={search} setSearch={setSearch} searchNow={() => loadProducts(1)} page={page} pages={pages} onPage={loadProducts} open={openProductPage} onChat={(product) => startListingChat('products', product)} favoriteKeys={favoriteKeys} onFavorite={id => toggleFavorite('product', id)} />}{view === 'map' && <MapView userId={user.id} city={mapFocus} categories={categories} openProduct={openProductPage} openRequest={openRequestPage} openProfile={openProfilePage} notify={notify} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} />}{view === 'messages' && <MessagesView notify={notify} />}{view === 'notifications' && <NotificationsView key={notificationNavVersion} userId={user.id} sessionId={sessionId!} notify={notify} scope={notificationScope} onNotificationsChange={syncNotificationUnread} onNavigate={navigate} onScopeChange={setNotificationScope} />}{view === 'request' && <BuyRequestForm categories={categories} onSaved={requestSaved} onCancel={() => go('home')} />}{view === 'mine' && <Mine products={mine} loading={mineLoading} error={mineError} retry={loadMine} remove={removeProduct} open={openProductPage} create={() => go('create')} edit={openProductEdit} setStatus={async (product, status) => { try { await request(`/api/products/${product.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }); await loadMine(); notify('Статус оновлено') } catch (error) { notify((error as Error).message) } }} />}{view === 'create' && (editingProductId && editing?.id !== editingProductId ? <LoadingIndicator text="Завантажуємо товар…" /> : <ProductForm categories={categories} product={editing} onSaved={saved} onCancel={() => go(editing ? 'mine' : 'home')} />)}{view === 'requests' && <MyRequests notify={notify} create={() => go('request')} />}{view === 'market' && <RequestsMarket mine={mine} notify={notify} viewerId={user.id} favoriteKeys={favoriteKeys} onFavorite={toggleFavorite} />}{view === 'orders' && <OrdersView notify={notify} viewerId={user.id} />}{view === 'subscriptions' && <DemandSubscriptions categories={categories} http={request} notify={notify} />}{view === 'productSubscriptions' && <DemandSubscriptions kind="product" categories={categories} http={request} notify={notify} />}{view === 'profile' && <ProfileView logout={logout} notify={notify} />}</main><MobileNavigation view={view} go={go} messageUnreadCount={messageUnreadCount} />{toast && <div className="toast">{toast}</div>}</div></MessagesContext.Provider>
}

function Home({ user, products, open, explore, create, onChat, favoriteKeys = new Set<string>(), onFavorite }: { user: User; products: Product[]; open: (product: Product) => void; explore: () => void; create: () => void; onChat: (product: Product) => void; favoriteKeys?: Set<string>; onFavorite?: (id: string) => void }) { return <section className="content"><div className="welcome"><div><span className="eyebrow">Понеділок, гарного дня</span><h1>Привіт, {user.username} <span>✦</span></h1><p>Що шукаєте або продаєте сьогодні?</p></div><button className="primary-button compact" onClick={create}>＋ Додати товар</button></div><div className="hero-strip"><div><span className="eyebrow">Локальний маркетплейс</span><h2>Ваш врожай<br /><em>має значення.</em></h2><button className="light-button" onClick={explore}>Переглянути товари <span>→</span></button></div><div className="hero-art">✦</div></div><div className="section-heading"><div><span className="eyebrow">Рекомендоване</span><h2>Товари поруч</h2></div><button className="text-button" onClick={explore}>Дивитись всі →</button></div><div className="product-grid">{products.slice(0, 4).map((product) => <Card key={product.id} product={product} onOpen={() => open(product)} onChat={() => onChat(product)} favorite={favoriteKeys.has('product:' + product.id)} onFavorite={onFavorite ? () => void onFavorite(product.id) : undefined} />)}</div>{!products.length && <Empty text="Поки немає активних товарів" />}</section> }
function Catalog({ categories, products, loading, search, setSearch, searchNow, page, pages, onPage, open, onChat, favoriteKeys = new Set<string>(), onFavorite }: { categories: Category[]; products: Product[]; loading: boolean; search: string; setSearch: (value: string) => void; searchNow: () => void; page: number; pages: number; onPage: (page: number) => void; open: (product: Product) => void; onChat: (product: Product) => void; favoriteKeys?: Set<string>; onFavorite?: (id: string) => void }) { const [savedCatalog] = useState(() => window.history.state?.catalogReturn ?? {}); const [sort, setSort] = useState(savedCatalog.sort ?? 'default'); const rateId = useRef(savedCatalog.rateId ?? ''); const [selectedCategory, setSelectedCategory] = useState(savedCatalog.category ?? ''); const [catalogQuery, setCatalogQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? ''); const [catalogSettlement, setCatalogSettlement] = useState<Settlement | null>(savedCatalog.settlement ?? null); const [catalogRegion, setCatalogRegion] = useState(savedCatalog.region ?? ''); const [catalogProducts, setCatalogProducts] = useState(products); const [catalogPage, setCatalogPage] = useState(savedCatalog.page ?? page); const [catalogPages, setCatalogPages] = useState(pages); const [catalogLoading, setCatalogLoading] = useState(false); const [catalogError, setCatalogError] = useState(''); const requestVersion = useRef(0); const runSearch = async (nextPage = 1, category = selectedCategory, selectedSort = sort) => {
        const version = ++requestVersion.current;
        setCatalogLoading(true);
        setCatalogError('');
        const url = new URL(window.location.href);
        if (catalogQuery.trim()) url.searchParams.set('q', catalogQuery.trim());
        else url.searchParams.delete('q');
        window.history.replaceState(window.history.state ?? {}, '', url.pathname + url.search);
        try {
            const params = new URLSearchParams({ page: String(nextPage), limit: '8' });
            if (search && !catalogRegion) params.set('geoZone', search);
            if (catalogSettlement) params.set('settlementCode', catalogSettlement.code);
            if (catalogRegion) params.set('region', catalogRegion);
            if (catalogQuery.trim()) params.set('q', catalogQuery.trim());
            if (category) params.set('categoryId', category);
            params.set('sort', selectedSort);
            if (nextPage > 1 && rateId.current && selectedSort.startsWith('price_')) params.set('rateId', rateId.current);
            const result = await request(`/api/products?${params}`);
            if (requestVersion.current === version) {
                rateId.current = result.rateSet?.id ?? '';
                if (result.rateSet) useRateSet(result.rateSet);
                setCatalogProducts(result.products);
                setCatalogPage(result.pagination.page);
                setCatalogPages(result.pagination.pages);
            }
        } catch (error) {
            if (requestVersion.current === version) { setCatalogError((error as Error).message + ' Показано попередній порядок.'); }
        } finally {
            if (requestVersion.current === version) setCatalogLoading(false);
        }
    }; useEffect(() => { window.history.replaceState({ ...(window.history.state ?? {}), catalogReturn: { sort, category: selectedCategory, settlement: catalogSettlement, region: catalogRegion, page: catalogPage, rateId: rateId.current } }, '', window.location.href) }, [sort, selectedCategory, catalogSettlement, catalogRegion, catalogPage, catalogProducts]); useEffect(() => { if (!sort.startsWith('price_')) releaseRateSet() }, [sort]); useEffect(() => { if (!selectedCategory && !search && !catalogQuery && !catalogRegion && sort === 'default' && !savedCatalog.page) { setCatalogProducts(products); setCatalogPage(page); setCatalogPages(pages) } }, [products, page, pages, selectedCategory, search, catalogQuery, catalogRegion]); useEffect(() => { if (catalogQuery || savedCatalog.sort || savedCatalog.category || savedCatalog.settlement || savedCatalog.region) void runSearch(savedCatalog.page ?? 1); return () => { requestVersion.current += 1 } }, []); const chooseCategory = (value: string) => { setSelectedCategory(value); runSearch(1, value) }; const busy = loading || catalogLoading; return <section className="content"><div className="view-header"><div><span className="eyebrow">Каталог</span><h1>Знайти товари</h1></div></div><div className="search-bar"><span>⌕</span><input type="search" aria-label="Пошук товару або продавця" value={catalogQuery} onChange={(event) => setCatalogQuery(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && runSearch(1)} placeholder="Товар або логін продавця" /><SettlementPicker value={catalogSettlement} legacyName={catalogRegion || search} onChange={item => { setCatalogSettlement(item); setCatalogRegion(''); setSearch(item?.name ?? '') }} onRegionChange={region => { setCatalogRegion(region ?? ''); setCatalogSettlement(null); setSearch(region ?? '') }} allowClear /><button onClick={() => runSearch(1)}>Пошук</button></div><div className="filter-row"><span className="result-label">Активні товари</span><label>Сортувати: <select value={sort} onChange={event => { const value = event.target.value; setSort(value); rateId.current = ''; if (!value.startsWith('price_')) releaseRateSet(); void runSearch(1, selectedCategory, value) }}><option value="default">За замовчуванням</option><option value="newest">Спочатку нові</option><option value="oldest">Спочатку старі</option><option value="price_asc">Спочатку дешевші</option><option value="price_desc">Спочатку дорожчі</option></select></label><CurrencySelector /><CategoryPicker categories={categories} value={selectedCategory} onChange={chooseCategory} allowAll /></div>{catalogError && <p role="alert" className="form-error">{catalogError}</p>}{busy ? <LoadingIndicator text="Завантаження каталогу..." /> : catalogProducts.length ? <><div className="product-grid">{catalogProducts.map((product) => <Card key={product.id} product={product} onOpen={() => { window.history.replaceState({ ...(window.history.state ?? {}), catalogReturn: { sort, category: selectedCategory, settlement: catalogSettlement, region: catalogRegion, page: catalogPage, rateId: rateId.current } }, '', window.location.href); open(product) }} onChat={() => onChat(product)} favorite={favoriteKeys.has('product:' + product.id)} onFavorite={onFavorite ? () => onFavorite(product.id) : undefined} />)}</div><Pagination page={catalogPage} pages={catalogPages} onPage={(nextPage) => { runSearch(nextPage); onPage(nextPage) }} /></> : <Empty text="Нічого не знайдено" />}</section> }
function Mine({ products, loading, error, retry, open, create, edit, remove, setStatus }: { products: Product[]; loading: boolean; error: string; retry: () => void; open: (product: Product) => void; create: () => void; edit: (product: Product) => void; remove: (product: Product) => void; setStatus: (product: Product, status: string) => void }) {
    const [group, setGroup] = useState<ActivityGroup | null>(null)
    const selectedGroup = group ?? activityGroups.product.find(item => activityItems('product', products, item.id).length)?.id ?? 'active'
    const visible = activityItems('product', products, selectedGroup)
    return <section className="content"><div className="view-header"><div><span className="eyebrow">Мій кабінет</span><h1>Мої товари</h1></div><button className="primary-button compact" onClick={create}>＋ Додати товар</button></div>
        {loading ? <LoadingIndicator text="Завантажуємо ваші товари…" /> : error ? <div className="empty-state" role="alert"><h3>Не вдалося завантажити товари</h3><p>{error}</p><button className="primary-button compact" onClick={retry}>Спробувати ще раз</button></div> : <><ActivityTabs kind="product" items={products} active={selectedGroup} onChange={setGroup} /><div className="product-grid">{visible.map(product => <Card key={product.id} product={product} onOpen={() => open(product)} onEdit={() => edit(product)} onDelete={() => remove(product)} onStatus={status => setStatus(product, status)} showFavorite={false} />)}</div>{!visible.length && <Empty text={products.length ? activityGroups.product.find(item => item.id === selectedGroup)!.empty : 'У вас ще немає товарів'} action={!products.length ? 'Створити перший товар' : undefined} onAction={create} />}</>}
    </section>
}
type Offer = { id: string; seller: { id: string; username: string }; buyRequestId: string; requestTitle: string; requestStatus: string; existingProduct: { id: string; title: string } | null; title: string; description: string; characteristics: string; creationMode?: string | null; photos: { url: string; alt: string }[]; request?: { title: string; description: string; quantity: number; unit: string; minPrice: number | null; maxPrice: number | null; delivery: string | null; receiptMethod: string | null; category?: { id: string; name: string; parentId: null; imageIndex?: number | null } }; quantity: number; acceptedQuantity: number; unit: string; price: { amount: number; currency: string }; delivery: string; deliveryOptions?: DeliveryOption[] | null; deliveryCompatibility?: {status: string; methods: string[]}; note: string; additionalPhotoUrl?: string | null; validUntil?: string | null; termsSnapshot?: { availableAt?: string }; deliverySnapshot?: { price?: number }; status: string; createdAt: string; updatedAt?: string; pendingNegotiation?: boolean; waitingConfirmation?: boolean }
type Order = { id: string; source?: string; buyRequestId: string | null; buyer: { id: string; username: string }; seller: { id: string; username: string }; quantity: number | null; unit: string; price: { unit: number | null; currency: string }; subtotal: number; status: string; createdAt?: string; updatedAt?: string; conditionsSnapshot: { productTitle?: string } | null; cancelReason?: string | null; dispute?: { status: string; reason: string; resolution: string | null } | null }
type ChatMessage = { id: string; senderId: string; senderUsername: string; body: string; createdAt: string }

type BuyRequestPreview = { title: string; quantity: number; unit: string; minPrice: number | null; maxPrice: number | null; currency: string; receiptMethod: ReceiptMethod | null; deliveryOptions?: DeliveryOption[] | null; deliveryPreferred: boolean; deadline: string | null; publicPlace: string; description: string }
function DemandNotificationDetails({ item }: { item: BuyRequestPreview }) {
    const budget = item.minPrice == null && item.maxPrice == null ? 'Не вказано' : item.minPrice != null && item.maxPrice != null ? item.minPrice === item.maxPrice ? formatPrice(item.minPrice, item.currency) : `${formatPrice(item.minPrice, item.currency)} – ${formatPrice(item.maxPrice, item.currency)}` : item.minPrice != null ? `від ${formatPrice(item.minPrice, item.currency)}` : `до ${formatPrice(item.maxPrice!, item.currency)}`
    const receipt = item.deliveryOptions?.length ? deliveryOptionsLabel(item.deliveryOptions) : item.receiptMethod ? receiptLabels[item.receiptMethod].split(' — ')[0] : item.deliveryPreferred ? 'Можна узгодити' : 'Не вказано'
    return <div className="demand-notification-details"><dl><div><dt>Кількість</dt><dd>{item.quantity} {unitLabel(item.unit)}</dd></div><div><dt>Бюджет за {unitLabel(item.unit)}</dt><dd>{budget}</dd></div><div><dt>Отримання</dt><dd>{receipt}</dd></div><div><dt>Населений пункт</dt><dd>{item.publicPlace}</dd></div>{item.deadline && <div><dt>Потрібно до</dt><dd>{new Date(item.deadline).toLocaleDateString('uk-UA')}</dd></div>}</dl>{item.description && <><p className="demand-notification-description-desktop">{item.description}</p><details className="demand-notification-description"><summary>Короткий опис</summary><p>{item.description}</p></details></>}</div>
}
type Notification = { buyRequestPreview?: BuyRequestPreview | null; id: string; type: string; title: string; body: string; context: 'selling' | 'buying' | null; orderId: string | null; conversationId: string | null; buyRequestId: string | null; productId?: string | null; offerId?: string | null; directProposalId?: string | null; feedbackId?: string | null; readAt: string | null; createdAt: string }
type NotificationUnreadCounts = { total: number; buying: number; selling: number; legacy: number }
type NotificationListResponse = { notifications: Notification[]; unreadCounts: NotificationUnreadCounts; nextCursor?: string | null }
type PublicProfile = { id: string; username: string; nickname: string | null; avatarUrl: string | null; bio: string | null; countryCode: string; location: string | null; phone: string | null; statistics: { listingsCount: number; completedDealsCount: number; responseRate: number | null }; ratingSummary: { average: number | null; count: number }; sellerRating: { average: number | null; count: number }; buyerRating: { average: number | null; count: number }; createdAt: string; lastSeenAt: string | null }
type PrivateProfile = { mapLocation?: ProfileMapLocation; id: string; username: string; nickname: string | null; avatarUrl: string | null; bio: string | null; countryCode: string; location: string | null; phone: string; email: string | null; emailVerified: boolean; recoveryEmail: string | null; exactAddress: string | null; privacy: { phoneVisibility: 'private' | 'authenticated' | 'public'; phoneDisclosureConsent: boolean }; statistics: { listingsCount: number; completedDealsCount: number; responseRate: number | null }; ratingSummary: { average: number | null; count: number }; sellerRating: { average: number | null; count: number }; buyerRating: { average: number | null; count: number } }
const OFFER_STATUS: Record<string, string> = { submitted: 'Очікує', accepted: 'Прийнято', partially_accepted: 'Частково прийнято', rejected: 'Відхилено', withdrawn: 'Відкликано', expired: 'Завершено' }
const ORDER_STATUS: Record<string, string> = { accepted: 'Прийняте', selected: 'Очікує продавця', in_progress: 'У процесі', buyer_marked_completed: 'Очікує продавця', seller_marked_completed: 'Очікує покупця', completed: 'Завершене', failed: 'Не відбулося', cancelled: 'Скасоване', rejected: 'Відхілене', expired: 'Закінчене', disputed: 'Спір' }
const REQUEST_STATUS: Record<string, string> = { open: 'Відкритий', partially_selected: 'Частину обрано', partially_completed: 'Частково виконаний', completed: 'Виконаний', partially_fulfilled: 'Частково виконаний', fulfilled: 'Виконаний', cancelled: 'Скасований', expired: 'Строк минув' }

function OfferForm({ buyRequest, viewerId, products, notify, onDone }: { buyRequest: BuyRequest; viewerId: string; products: Product[]; notify: (message: string) => void; onDone: () => void }) {
    const draftKey = `seller-offer-draft:${viewerId}:${buyRequest.id}`
    const attemptKey = `${draftKey}:attempt`
    const attempt = useRef<{ fingerprint: string; key: string } | null>(null)
    const [draft] = useState(() => { try { return JSON.parse(sessionStorage.getItem(draftKey) ?? '{}') as Record<string, unknown> } catch { return {} as Record<string, unknown> } })
    const savedText = (field: string, fallback = '') => typeof draft[field] === 'string' ? draft[field] as string : fallback
    const [mode, setMode] = useState<'product' | 'manual' | 'request_terms'>(['product', 'manual', 'request_terms'].includes(String(draft.mode)) ? draft.mode as 'product' | 'manual' | 'request_terms' : 'request_terms')
    const [productId, setProductId] = useState(savedText('productId'))
    const [title, setTitle] = useState(savedText('title', buyRequest.title))
    const [description, setDescription] = useState(savedText('description'))
    const [characteristics, setCharacteristics] = useState(savedText('characteristics'))
    const [attributes, setAttributes] = useState(draft.attributes && typeof draft.attributes === 'object' && !Array.isArray(draft.attributes) ? draft.attributes : buyRequest.attributes ?? {})
    const [quantity, setQuantity] = useState(savedText('quantity', String(buyRequest.remainingQuantity || buyRequest.quantity)))
    const [price, setPrice] = useState(savedText('price', buyRequest.price.max != null ? String(buyRequest.price.max) : buyRequest.price.min != null ? String(buyRequest.price.min) : ''))
    const [delivery, setDelivery] = useState(savedText('delivery', buyRequest.receiptMethod === 'SELF_PICKUP' ? 'Самовивіз' : buyRequest.receiptMethod === 'SELLER_DELIVERY' ? 'Доставка продавцем' : ''))
    const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>(Array.isArray(draft.deliveryOptions) ? draft.deliveryOptions as DeliveryOption[] : [])
    const [deliveryPrice, setDeliveryPrice] = useState(savedText('deliveryPrice', '0'))
    const [availableAt, setAvailableAt] = useState(savedText('availableAt'))
    const [note, setNote] = useState(savedText('note'))
    const [photos, setPhotos] = useState<string[]>(Array.isArray(draft.photos) ? draft.photos.filter((value): value is string => typeof value === 'string').slice(0, 8) : [])
    const [photosMissing, setPhotosMissing] = useState(draft.photosNotSaved === true)
    const [draftWarning, setDraftWarning] = useState('')
    const [review, setReview] = useState(false)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const sending = useRef(false)
    useEffect(() => {
        const next = { mode, productId, title, description, characteristics, attributes, quantity, price, delivery, deliveryOptions, deliveryPrice, availableAt, note, photos, photosNotSaved: photosMissing }
        let result: ReturnType<typeof saveOfferDraft>
        try { result = saveOfferDraft(sessionStorage, draftKey, next) } catch { result = 'unavailable' }
        setDraftWarning(result === 'unavailable' ? 'Чернетку не вдалося зберегти у браузері. Дані поки залишаються у формі, але можуть зникнути після виходу зі сторінки.' : result === 'photos-not-saved' ? photos.length ? 'Фото залишилися у формі, але не збереглися в чернетці. Після виходу зі сторінки додайте їх знову.' : 'Фото не збереглися в чернетці. Додайте їх знову перед надсиланням.' : '')
    }, [mode, productId, title, description, characteristics, attributes, quantity, price, delivery, deliveryOptions, deliveryPrice, availableAt, note, photos, photosMissing])
    const availableProducts = products.filter(product => product.status === 'active' && product.category.id === buyRequest.category.id && product.unit === buyRequest.unit && product.price.currency === buyRequest.price.currency && (product.availableQuantity ?? product.quantity) > 0)
    const chooseMode = (next: typeof mode) => {
        setMode(next); setReview(false); setProductId(''); setPhotos([]); setPhotosMissing(false); setDescription(''); setCharacteristics(''); setDeliveryOptions([])
        setAttributes(next === 'request_terms' ? buyRequest.attributes ?? {} : {})
        setTitle(next === 'request_terms' ? buyRequest.title : '')
        setQuantity(String(buyRequest.remainingQuantity || buyRequest.quantity))
        setPrice(next === 'request_terms' ? String(buyRequest.price.max ?? buyRequest.price.min ?? '') : '')
        setDelivery(next === 'request_terms' ? buyRequest.receiptMethod === 'SELF_PICKUP' ? 'Самовивіз' : buyRequest.receiptMethod === 'SELLER_DELIVERY' ? 'Доставка продавцем' : '' : '')
    }
    const chooseProduct = (id: string) => {
        setProductId(id); const product = availableProducts.find(item => item.id === id)
        if (!product) return
        setAttributes(product.attributes ?? {})
        setTitle(product.title); setDescription(product.description); setQuantity(String(Math.min(product.availableQuantity ?? product.quantity, buyRequest.remainingQuantity || buyRequest.quantity)))
        setPrice(String(product.price.amount)); setDelivery(DELIVERY_LABELS[product.deliveryMode] ?? product.deliveryMode); setDeliveryOptions([])
        setPhotos(product.photos.slice(0, 8).map(photo => photo.url)); setPhotosMissing(false); setReview(false)
    }
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (sending.current) return
        if (mode === 'product' && !productId) { setError('Оберіть свій активний товар.'); return }
        if (deliveryOptions.length !== 1) { setError('Підтвердьте один фактичний спосіб передачі товару.'); return }
        if (!review) { setReview(true); setError(''); return }
        sending.current = true; setBusy(true); setError('')
        try {
            const payload = { creationMode: mode, productId: productId || undefined, title: title.trim(), description, characteristics, attributes, photos: photos.map(photo => ({ ...(photo.startsWith('data:') ? { dataUrl: photo } : { url: photo }), alt: title.trim() })), quantity: Number(quantity), unit: buyRequest.unit, price: Number(price), currency: buyRequest.price.currency, delivery: deliveryOptionsLabel(deliveryOptions), deliveryOptions, deliveryPrice: Number(deliveryPrice || 0), availableAt, note }
            const fingerprint = JSON.stringify(payload)
            if (!attempt.current) { try { attempt.current = JSON.parse(sessionStorage.getItem(attemptKey) ?? 'null') } catch { /* Session storage is optional. */ } }
            if (!attempt.current || attempt.current.fingerprint !== fingerprint) attempt.current = { fingerprint, key: crypto.randomUUID() }
            try { sessionStorage.setItem(attemptKey, JSON.stringify(attempt.current)) } catch { /* The in-memory key still protects a retry on this page. */ }
            await request(`/api/buy-requests/${buyRequest.id}/offers`, { method: 'POST', body: JSON.stringify({ ...payload, requestKey: attempt.current.key }) })
            try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(attemptKey) } catch { /* A disabled draft store cannot block a sent offer. */ }
            notify('Пропозицію надіслано'); onDone()
        } catch (caught) { setError((caught as Error).message) } finally { sending.current = false; setBusy(false) }
    }
    return <form className="offer-form seller-offer-form" onSubmit={submit} onChange={() => { if (review) setReview(false) }}>
        <fieldset className="offer-modes"><legend>Як створити пропозицію?</legend>
            <label><input type="radio" name="mode" checked={mode === 'product'} onChange={() => chooseMode('product')} /> Свій товар</label>
            <label><input type="radio" name="mode" checked={mode === 'manual'} onChange={() => chooseMode('manual')} /> Вручну</label>
            <label><input type="radio" name="mode" checked={mode === 'request_terms'} onChange={() => chooseMode('request_terms')} /> Погодитися з умовами покупця</label>
        </fieldset>
        {mode === 'product' && <><label>Мій активний товар<select value={productId} onChange={event => chooseProduct(event.target.value)} required><option value="">Оберіть товар</option>{availableProducts.map(product => <option key={product.id} value={product.id}>{product.title} · доступно {product.availableQuantity ?? product.quantity} {unitLabel(product.unit)}</option>)}</select></label>{!availableProducts.length && <p className="form-hint">Немає доступних товарів цієї категорії з потрібною одиницею й валютою. Можна створити пропозицію вручну.</p>}{productId && <p className="form-hint">Дані й фото взято з вашого товару. Зміни нижче стосуватимуться тільки цієї пропозиції.</p>}</>}
        {mode === 'request_terms' && <><p className="form-hint">Запит: {buyRequest.title} · {buyRequest.quantity} {unitLabel(buyRequest.unit)} · бюджет {requestBudget(buyRequest.price)} · {receiptLabel(buyRequest.receiptMethod)}. Перед надсиланням підтвердьте заповнені умови.</p><label>Опис товару (необов’язково)<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={5000} /></label></>}
        {mode !== 'request_terms' && <><label>Назва товару<input value={title} onChange={event => setTitle(event.target.value)} minLength={2} maxLength={160} required /></label><label>Короткий опис<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={5000} /></label><label>Характеристики<textarea value={characteristics} onChange={event => setCharacteristics(event.target.value)} maxLength={3000} placeholder="Розмір, сорт, стан або інші важливі деталі" /></label></>}
        <CategoryAttributes categoryId={buyRequest.category.id} value={attributes} onChange={setAttributes} />
        <div className="field-row"><label>Кількість ({unitLabel(buyRequest.unit)})<input type="number" min=".001" step=".001" value={quantity} onChange={event => setQuantity(event.target.value)} required /></label><label>Ціна за {unitLabel(buyRequest.unit)}<input type="number" min="0" step="0.01" value={price} onChange={event => setPrice(event.target.value)} required /></label></div>
        <DeliveryOptionsFields role="seller" value={deliveryOptions} onChange={next => { setDeliveryOptions(next); setReview(false) }} ownPlace={mode !== 'product'} maxOptions={1} sourceOptions={mode === 'product' ? availableProducts.find(item => item.id === productId)?.deliveryOptions ?? [] : undefined} />
        {mode === 'product' && productId && <p className="form-hint">Підтвердьте спосіб, доступний у вибраному товарі: {deliveryOptionsLabel(availableProducts.find(item => item.id === productId)?.deliveryOptions)}.</p>}
        <div className="field-row"><label>Вартість доставки<input name="deliveryPrice" type="number" min="0" step="0.01" value={deliveryPrice} onChange={event => setDeliveryPrice(event.target.value)} /></label><label>Доступно з<input name="availableAt" maxLength={160} value={availableAt} onChange={event => setAvailableAt(event.target.value)} /></label></div>
        <label>Коментар покупцю<textarea name="note" maxLength={5000} value={note} onChange={event => setNote(event.target.value)} /></label>
        <fieldset className="listing-section"><legend>Фотографії</legend><PhotoPicker photos={photos} onChange={next => { setPhotos(next); setPhotosMissing(false) }} max={8} /></fieldset>
        {draftWarning && <p className="form-error" role="alert">{draftWarning}</p>}
        {review && <div className="offer-review" role="status"><strong>Перевірте перед надсиланням</strong><p>{title} · {quantity} {unitLabel(buyRequest.unit)} · {formatPrice(Number(price), buyRequest.price.currency)} за {unitLabel(buyRequest.unit)}</p><p>Отримання: {deliveryOptionsLabel(deliveryOptions)}. Фото: {photos.length}.</p><p>Покупець зможе прийняти або відхилити пропозицію. Угода зараз не створюється.</p></div>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="primary-button" disabled={busy}>{busy ? 'Надсилання…' : review ? 'Надіслати пропозицію' : 'Переглянути умови'}</button>
    </form>
}

function RequestsMarket({ mine, notify, viewerId, favoriteKeys = new Set<string>(), onFavorite }: { mine: Product[]; notify: (message: string) => void; viewerId: string; favoriteKeys?: Set<string>; onFavorite?: (targetType: FavoriteTargetType, targetId: string) => Promise<void> }) {
    const [requests, setRequests] = useState<BuyRequest[]>([])
    const [requestQuery, setRequestQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '')
    const [submittedQuery, setSubmittedQuery] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '')
    const [requestPage, setRequestPage] = useState(1)
    const [requestPages, setRequestPages] = useState(1)
    const requestVersion = useRef(0)
    const focusedSellerOfferRef = useRef<HTMLElement | null>(null)
    const [openForm, setOpenForm] = useState('')
    const [myOffers, setMyOffers] = useState<Offer[]>([])
    const [offerGroup, setOfferGroup] = useState<ActivityGroup | null>(null)
    const [editingOffer, setEditingOffer] = useState('')
    const [withdrawingOffer, setWithdrawingOffer] = useState<Offer | null>(null)
    const [chat, setChat] = useState<{ conversationId: string; title: string } | null>(null)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const load = async (query = submittedQuery, page = requestPage) => {
        const version = ++requestVersion.current
        setLoading(true)
        setLoadError('')
        try {
            const params = new URLSearchParams({ page: String(page), limit: '50', excludeMine: 'true' })
            if (query.trim()) params.set('q', query.trim())
            const [result, offers] = await Promise.all([request('/api/buy-requests?' + params), loadActivityPages<Offer>('/api/offers/mine', 'offers')])
            if (version !== requestVersion.current) return
            setRequests(result.buyRequests)
            setRequestPage(result.pagination?.page ?? page)
            setRequestPages(result.pagination?.pages ?? 1)
            setMyOffers(offers)
        } catch (error) { if (version === requestVersion.current) setLoadError((error as Error).message) } finally { if (version === requestVersion.current) setLoading(false) }
    }
    useEffect(() => { load() }, [])
    const searchRequests = () => {
        const query = requestQuery.trim()
        setSubmittedQuery(query)
        const url = new URL(window.location.href)
        if (query) url.searchParams.set('q', query)
        else url.searchParams.delete('q')
        window.history.replaceState(window.history.state, '', url.pathname + url.search)
        void load(query, 1)
    }
    const withdraw = (offer: Offer) => setWithdrawingOffer(offer)
    const openOfferChat = async (offer: Offer) => {
        try { const result = await request(`/api/offers/${offer.id}/conversation`, { method: 'POST', body: '{}' }); openConversationRoute(result.conversation.id) } catch (error) { notify((error as Error).message) }
    }
    const openRequestChat = async (item: BuyRequest) => {
        try { const result = await request(`/api/buy-requests/${item.id}/conversation`, { method: 'POST', body: '{}' }); openConversationRoute(result.conversation.id) } catch (error) { notify((error as Error).message) }
    }
    const focusedOfferId = new URLSearchParams(window.location.search).get('offer')
    const focusedOffer = myOffers.find(offer => offer.id === focusedOfferId)
    const selectedOfferGroup = offerGroup ?? (focusedOffer ? activityGroup('offer', focusedOffer) : activityGroups.offer.find(item => activityItems('offer', myOffers, item.id).length)?.id) ?? 'attention'
    useEffect(() => { if (!loading && focusedSellerOfferRef.current) { focusedSellerOfferRef.current.scrollIntoView({ block: 'center' }); focusedSellerOfferRef.current.focus({ preventScroll: true }) } }, [loading, focusedOfferId, selectedOfferGroup])
    return <section className="content"><div className="view-header"><div><span className="eyebrow">Продаю</span><h1>Мої пропозиції</h1><p className="view-subtitle">Стежте за відповідями на запити покупців і домовленостями.</p></div><button className="outline-button" onClick={() => void load()}>↻ Оновити</button></div>
        {loading ? <LoadingIndicator text="Завантаження запитів і пропозицій…" /> : loadError ? <div className="empty-state" role="alert"><span>!</span><h3>Не вдалося завантажити пропозиції</h3><p>{loadError}</p><button className="primary-button compact" onClick={() => void load()}>Спробувати ще раз</button></div> : <>
        <ActivityTabs kind="offer" items={myOffers} active={selectedOfferGroup} onChange={next => { setOfferGroup(next); setEditingOffer('') }} />
        <div className="request-list">{activityItems('offer', myOffers, selectedOfferGroup).map((offer) => <article key={offer.id} ref={offer.id === focusedOfferId ? focusedSellerOfferRef : undefined} tabIndex={offer.id === focusedOfferId ? -1 : undefined} className={`request-card${offer.id === focusedOfferId ? ' deal-offer-focused' : ''}`}><header><div><span className="eyebrow">Моя пропозиція на запит</span><h3>{offer.title || offer.requestTitle}</h3><a href={isActiveRequest(offer.requestStatus) ? '/buy-requests/' + encodeURIComponent(offer.buyRequestId) : '/requests?offer=' + encodeURIComponent(offer.id)}>Запит: {offer.requestTitle}</a>{offer.existingProduct && <small>Мій товар: {offer.existingProduct.title}</small>}</div><span className="status status-paused">{OFFER_STATUS[offer.status] ?? offer.status}</span></header>
            {!isActiveRequest(offer.requestStatus) && <p className="form-hint">Запит: {REQUEST_STATUS[offer.requestStatus] ?? offer.requestStatus}. Пропозиція збережена в історії.</p>}
            {focusedOfferId === offer.id && <div className="offer-history" aria-label="Історія власної пропозиції"><strong>Історія моєї пропозиції</strong><p>Запит: {offer.requestTitle} · {REQUEST_STATUS[offer.requestStatus] ?? offer.requestStatus}. Пропозиція: {OFFER_STATUS[offer.status] ?? offer.status}.</p><a href="/requests">← До пропозицій</a></div>}
            <OfferImage key={offer.photos?.[0]?.url || 'fallback'} url={offer.photos?.[0]?.url} alt={offer.title} category={offer.request?.category} className="deal-offer-photo" />
            {offer.pendingNegotiation && <p className="form-hint">Покупець запропонував змінити умови. Перегляньте їх у чаті.</p>}{offer.waitingConfirmation ? <p><a href="/orders">Покупець обрав пропозицію. Підтвердьте домовленість.</a></p> : offer.acceptedQuantity > 0 && <p><a href="/orders">Переглянути пов’язані угоди та їхній стан →</a></p>}<div className="card-meta"><span>{offer.quantity} {offer.unit}</span><span>{formatPrice(offer.price.amount, offer.price.currency)} / {offer.unit}</span><span>Прийнято: {offer.acceptedQuantity}</span></div>
            <details><summary>Деталі та порівняння</summary><OfferDetails offer={offer} /></details>
            <div className="request-actions">
                <button className="outline-button compact" onClick={() => openOfferChat(offer)}><UiIcon name="chat" /> Чат</button>
                {canEditSellerOffer(offer) && <button className="outline-button compact" onClick={() => setEditingOffer(editingOffer === offer.id ? '' : offer.id)}>Редагувати</button>}
                {canWithdrawSellerOffer(offer) && <button className="outline-button compact" onClick={() => withdraw(offer)}>Відкликати</button>}
            </div>
            {editingOffer === offer.id && canEditSellerOffer(offer) && <OfferEditForm offer={offer} products={mine} notify={notify} onDone={() => { setEditingOffer(''); load() }} />}
        </article>)}{!activityItems('offer', myOffers, selectedOfferGroup).length && <Empty text={myOffers.length ? activityGroups.offer.find(item => item.id === selectedOfferGroup)!.empty : 'Ви ще не надсилали пропозицій'} />}</div>
        <div className="view-header" style={{ marginTop: '2rem' }}><div><span className="eyebrow">Попит</span><h2>Запити покупців</h2><p className="view-subtitle">Відгукніться своєю пропозицією на запити поруч.</p></div></div>
        <div className="search-bar request-search-bar"><span>⌕</span><input type="search" aria-label="Пошук запитів покупців" value={requestQuery} onChange={(event) => setRequestQuery(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && searchRequests()} placeholder="Назва, опис або категорія" /><button onClick={searchRequests}>Пошук запитів</button></div>
        <div className="request-list">{requests.map((item) => <BuyRequestCard key={item.id} item={item} onOpen={() => window.location.assign('/buy-requests/' + encodeURIComponent(item.id))} favorite={favoriteKeys.has(favoriteKey('buy_request', item.id))} onFavorite={onFavorite}>{openForm === item.id ? <OfferForm buyRequest={item} viewerId={viewerId} products={mine} notify={notify} onDone={() => { setOpenForm(''); load() }} /> : <div className="request-actions"><button className="primary-button compact" onClick={() => setOpenForm(item.id)}>Запропонувати</button><button className="outline-button compact" onClick={() => openRequestChat(item)}><UiIcon name="chat" /> Написати покупцю</button></div>}</BuyRequestCard>)}{!requests.length && <Empty text={submittedQuery ? 'За цим запитом нічого не знайдено' : 'Відкритих запитів поки немає'} />}</div><Pagination page={requestPage} pages={requestPages} onPage={(page) => void load(submittedQuery, page)} /></>}
        {chat && <ChatPanel chat={chat} onClose={() => setChat(null)} notify={notify} />}
        {withdrawingOffer && <ConfirmationDialog title="Відкликати пропозицію?" confirmLabel="Відкликати пропозицію" destructive onClose={() => setWithdrawingOffer(null)} onConfirm={async () => { try { await request(`/api/offers/${withdrawingOffer.id}`, { method: 'DELETE' }); notify('Пропозицію відкликано'); setWithdrawingOffer(null); load() } catch (error) { notify((error as Error).message) } }}><p>Покупець більше не зможе обрати цю пропозицію. Її попередні домовленості не змінюються.</p></ConfirmationDialog>}
    </section>
}

function OfferEditForm({ offer, products, notify, onDone }: { offer: Offer; products: Product[]; notify: (message: string) => void; onDone: () => void }) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const [photos, setPhotos] = useState(() => offer.photos?.map(photo => photo.url) ?? [])
    const [photosChanged, setPhotosChanged] = useState(false)
    const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>(offer.deliveryOptions ?? [])
    const [attributes, setAttributes] = useState(offer.attributes ?? {})
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); setBusy(true); setError('')
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        const payload = buildOfferUpdatePayload(offer, data)
        if (JSON.stringify(attributes) !== JSON.stringify(offer.attributes ?? {})) payload.attributes = attributes
        if (data.delivery === undefined) delete payload.delivery
        if (deliveryOptions.length && JSON.stringify(deliveryOptions) !== JSON.stringify(offer.deliveryOptions)) { payload.deliveryOptions = deliveryOptions; payload.delivery = deliveryOptionsLabel(deliveryOptions) }
        if (photosChanged) payload.photos = photos.map(photo => ({ ...(photo.startsWith('data:') ? { dataUrl: photo } : { url: photo }), alt: data.title || offer.title }))
        if (!Object.keys(payload).length) { setError('Змін немає.'); setBusy(false); return }
        try { await request(`/api/offers/${offer.id}`, { method: 'PATCH', body: JSON.stringify(payload) }); notify('Пропозицію оновлено'); onDone() } catch (caught) { setError((caught as Error).message) } finally { setBusy(false) }
    }
    return <DealDialog title="Редагувати пропозицію" onClose={onDone} busy={busy}><form className="offer-form" onSubmit={submit}>
        <label>Назва товару<input name="title" defaultValue={offer.title} minLength={2} maxLength={160} required /></label>
        <label>Короткий опис<textarea name="description" defaultValue={offer.description} maxLength={5000} /></label>
        <label>Характеристики<textarea name="characteristics" defaultValue={offer.characteristics} maxLength={3000} /></label>
        <CategoryAttributes categoryId={offer.request?.category?.id} value={attributes} onChange={setAttributes} />
        <div className="field-row"><label>Кількість ({offer.unit})<input name="quantity" type="number" min=".001" step=".001" defaultValue={offer.quantity} required /></label><label>Ціна за {offer.unit}<input name="price" type="number" min="0" step="0.01" defaultValue={offer.price.amount} required /></label></div>
        <p className="form-hint">Валюта: {offer.price.currency}</p><label>Мій товар<select name="productId" defaultValue={offer.existingProduct?.id ?? ''}><option value="">Без прив’язки</option>{products.map((product) => <option key={product.id} value={product.id}>{product.title}</option>)}</select></label>
        {!offer.deliveryOptions?.length && <label>Доставка<input name="delivery" defaultValue={offer.delivery} maxLength={160} required /></label>}<DeliveryOptionsFields role="seller" value={deliveryOptions} onChange={setDeliveryOptions} ownPlace={!offer.existingProduct} maxOptions={1} /><div className="field-row"><label>Вартість доставки<input name="deliveryPrice" type="number" min="0" step=".01" defaultValue={offer.deliverySnapshot?.price ?? 0} /></label><label>Доступно з<input name="availableAt" defaultValue={offer.termsSnapshot?.availableAt ?? ''} maxLength={160} /></label></div>
        <label>Коментар<textarea name="note" defaultValue={offer.note} maxLength={5000} /></label><label>Посилання на додаткове фото<input name="additionalPhotoUrl" type="url" defaultValue={offer.additionalPhotoUrl ?? ''} placeholder="https://…" /></label><fieldset className="listing-section"><legend>Фотографії</legend><PhotoPicker photos={photos} onChange={next => { setPhotos(next); setPhotosChanged(true) }} max={8} /></fieldset><label>Чинна до<input name="validUntil" type="date" defaultValue={offer.validUntil?.slice(0, 10) ?? ''} /></label>
        {error && <p className="form-error">{error}</p>}
        <div className="deal-actions"><button type="button" className="outline-button" disabled={busy} onClick={onDone}>Скасувати</button><button className="primary-button" disabled={busy}>{busy ? 'Збереження…' : 'Зберегти пропозицію'}</button></div>
    </form></DealDialog>
}

function MyRequests({ notify, create }: { notify: (message: string) => void; create: () => void }) {
    const [requests, setRequests] = useState<BuyRequest[]>([])
    const [group, setGroup] = useState<ActivityGroup | null>(null)
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [offers, setOffers] = useState<Record<string, Offer[]>>({})
    const [expanded, setExpanded] = useState('')
    const [chat, setChat] = useState<{ conversationId: string; title: string } | null>(null)
    const [editingRequest, setEditingRequest] = useState<BuyRequest | null>(null)
    const [cancellingRequest, setCancellingRequest] = useState<BuyRequest | null>(null)
    const load = async () => { setLoading(true); setLoadError(''); try { setRequests(await loadActivityPages<BuyRequest>('/api/buy-requests?mine=true', 'buyRequests')) } catch (error) { setLoadError((error as Error).message) } finally { setLoading(false) } }
    useEffect(() => { load() }, [])
    const toggle = async (id: string) => {
        if (expanded === id) { setExpanded(''); return }
        setExpanded(id)
        try { const result = await request(`/api/buy-requests/${id}/offers`); setOffers((current) => ({ ...current, [id]: result.offers })) } catch (error) { notify((error as Error).message) }
    }
    const changeGroup = (next: ActivityGroup) => { setGroup(next); setExpanded('') }
    const focusParams = new URLSearchParams(window.location.search)
    const focusedRequestId = focusParams.get('request')
    const focusedOfferId = focusParams.get('offer')
    const focusedRequest = requests.find(item => item.id === focusedRequestId)
    const selectedGroup = group ?? (focusedRequest ? activityGroup('request', focusedRequest) : activityGroups.request.find(item => activityItems('request', requests, item.id).length)?.id) ?? 'active'
    useEffect(() => { if (focusedRequest && focusedOfferId) setExpanded(focusedRequest.id) }, [focusedRequest?.id, focusedOfferId])
    const visible = activityItems('request', requests, selectedGroup)
    useEffect(() => { if (expanded && !visible.some(item => item.id === expanded)) setExpanded('') }, [requests, group])
    const openOfferChat = async (offer: Offer) => {
        try { const result = await request(`/api/offers/${offer.id}/conversation`, { method: 'POST', body: '{}' }); openConversationRoute(result.conversation.id) } catch (error) { notify((error as Error).message) }
    }
    return <section className="content"><div className="view-header"><div><span className="eyebrow">Мій попит</span><h1>Мої запити</h1><p className="view-subtitle">Переглядайте пропозиції продавців і приймайте їх повністю або частково.</p></div></div>
        {loading ? <LoadingIndicator text="Завантажуємо ваші запити…" /> : loadError ? <div className="empty-state" role="alert"><h3>Не вдалося завантажити запити</h3><p>{loadError}</p><button className="primary-button compact" onClick={load}>Спробувати ще раз</button></div> : <><ActivityTabs kind="request" items={requests} active={selectedGroup} onChange={changeGroup} /><div className="request-list">{visible.map((item) => <BuyRequestCard key={item.id} item={item} onOpen={() => window.location.assign('/buy-requests/' + encodeURIComponent(item.id))} showDescription={false} showFavorite={false}>
            <div className="card-meta request-progress"><span>Спосіб: {item.fulfillmentMode === 'single_seller' ? 'один продавець' : 'кілька продавців'}</span>{item.fulfillmentMode === 'multiple_sellers' && <><span>Домовлено: {item.selectedQuantity} {unitLabel(item.unit)}</span><span>Отримано: {item.completedQuantity} {unitLabel(item.unit)}</span><span>Залишилось: {item.remainingQuantity} {unitLabel(item.unit)}</span></>}</div>
            <div className="request-actions"><button className="outline-button" onClick={() => toggle(item.id)}>Пропозиції ({item.offerCount ?? offers[item.id]?.length ?? 0})</button>
                {['open', 'partially_selected', 'partially_completed', 'partially_fulfilled'].includes(item.status) && <button className="outline-button" onClick={() => setEditingRequest(item)}>Редагувати</button>}
                {['open', 'partially_selected', 'partially_completed', 'partially_fulfilled'].includes(item.status) && <button className="outline-button" onClick={() => setCancellingRequest(item)}>Закрити запит</button>}{!['open', 'partially_selected', 'partially_completed', 'partially_fulfilled'].includes(item.status) && item.coordinates && <button className="outline-button" onClick={async () => { try { await request(`/api/buy-requests/${item.id}`, { method: 'PATCH', body: JSON.stringify({ publicLocation: null }) }); notify('Публічне місце приховано'); await load() } catch (error) { notify((error as Error).message) } }}>Приховати місце</button>}</div>
            {expanded === item.id && <RequestOffers item={item} http={request} notify={notify} onRefresh={load} focusedOfferId={focusedRequestId === item.id ? focusedOfferId : null} />}
        </BuyRequestCard>)}{!visible.length && <Empty text={requests.length ? activityGroups.request.find(item => item.id === selectedGroup)!.empty : 'У вас ще немає запитів'} action={!requests.length ? 'Створити запит' : undefined} onAction={create} />}</div></>}
        {chat && <ChatPanel chat={chat} onClose={() => setChat(null)} notify={notify} />}
        {editingRequest && <RequestEditDialog item={editingRequest} notify={notify} onClose={() => setEditingRequest(null)} onDone={() => { setEditingRequest(null); load() }} />}
        {cancellingRequest && <ConfirmationDialog title="Закрити запит?" confirmLabel="Закрити запит" destructive onClose={() => setCancellingRequest(null)} onConfirm={async () => { try { await request(`/api/buy-requests/${cancellingRequest.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'cancelled' }) }); notify('Запит скасовано'); setCancellingRequest(null); load() } catch (error) { notify((error as Error).message) } }}><p>Ви припините пошук ще {cancellingRequest.remainingQuantity} {unitLabel(cancellingRequest.unit)}. Поточні домовленості залишаться активними.</p></ConfirmationDialog>}
    </section>
}

function RequestEditDialog({ item, notify, onClose, onDone }: { item: BuyRequest; notify: (message: string) => void; onClose: () => void; onDone: () => void }) {
    const [title, setTitle] = useState(item.title)
    const [photos, setPhotos] = useState<string[]>(() => item.photos?.map(photo => photo.url) ?? [])
    const [photosChanged, setPhotosChanged] = useState(false)
    const { categories } = useCategoryCatalog()!
    const { categoryId, attributes, setAttributes, changeCategory } = useListingCategory(item.category.id, item.attributes ?? {})
    const [deliveryOptions, setDeliveryOptions] = useState<DeliveryOption[]>(item.deliveryOptions ?? [])
    const [fulfillmentMode, setFulfillmentMode] = useState(item.fulfillmentMode)
    const [location, setLocation] = useState<AddressValue>({ address: item.delivery.address ?? '', city: item.deliveryGeoArea ?? item.geoArea, coordinates: item.coordinates, settlement: item.deliverySettlement ?? null, publicSettlement: item.settlement, addressVisibility: item.addressVisibility ?? 'private', addressVisibilityConsent: item.addressVisibility === 'public', mapLocationMode: item.mapLocationMode, publicLocationConfirmed: Boolean(item.coordinates) })
    const [locationDisplayLabel, setLocationDisplayLabel] = useState('')
    const [busy, setBusy] = useState(false), [locationBusy, setLocationBusy] = useState(false), [error, setError] = useState(''), [errors, setErrors] = useState<Record<string, string>>({})
    const termsLocked = (item.offerCount ?? 0) > 0 || item.selectedQuantity > 0 || item.completedQuantity > 0
    const legacySellerDelivery = (item.deliveryOptions ?? []).some(option => option.method === 'SELLER_DELIVERY' && !option.useListingPoint)
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); if (busy || locationBusy || !title.trim()) return
        if (location.publicLocationConfirmed && !location.publicSettlement) { setErrors({ location: 'Оберіть населений пункт публічного орієнтира.' }); return }
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        if (data.minPrice !== '' && data.maxPrice !== '' && Number(data.minPrice) > Number(data.maxPrice)) { setErrors({ priceRange: listingErrorMessages.priceRange }); return }
        if (!termsLocked && !deliveryOptions.length) { setErrors({ deliveryOptions: 'Оберіть хоча б один спосіб отримання.' }); return }
        const { latitude: _latitude, longitude: _longitude, mapLocationMode: _mode, ...publicFields } = addressFields(location)
        const locationChanged = !sameListingPoint(publicFields.publicLocation, item.coordinates, item.settlement?.code)
        const legacy = Boolean(item.deliveryOptions?.some(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) && !option.useListingPoint))
        const transition = legacy && (locationChanged || deliveryGeographyChanged(item.deliveryOptions ?? [], deliveryOptions))
        if (transition && !publicFields.publicLocation) { setErrors({ location: 'Оберіть публічну точку для оновлення умов доставки.' }); return }
        if (transition && !window.confirm(transitionWarning)) return
        const payload: Record<string, unknown> = { title: title.trim(), description: data.description ?? '', minPrice: data.minPrice === '' ? null : Number(data.minPrice), maxPrice: data.maxPrice === '' ? null : Number(data.maxPrice), ...(!termsLocked ? { ...(deliveryOptions.length ? { receiptMethod: deliveryOptions.find(option => option.method === 'SELF_PICKUP' || option.method === 'SELLER_DELIVERY')?.method ?? null, deliveryOptions } : {}), countryCode: data.countryCode, ...(JSON.stringify(publicFields.publicLocation) !== JSON.stringify(item.coordinates && item.settlement ? { ...item.coordinates, settlementCode: item.settlement.code } : null) ? { publicLocation: publicFields.publicLocation } : {}) } : { ...(JSON.stringify(publicFields.publicLocation) !== JSON.stringify(item.coordinates && item.settlement ? { ...item.coordinates, settlementCode: item.settlement.code } : null) ? { publicLocation: publicFields.publicLocation } : {}) }), deadline: data.deadline ? new Date(data.deadline + 'T23:59:59').toISOString() : null }
        const nextDeliveryOptions = markNewDeliveryOptions(item.deliveryOptions ?? [], deliveryOptions)
        if (transition) Object.assign(payload, { confirmListingPoint: true, publicLocation: publicFields.publicLocation, deliveryOptions: transitionDeliveryOptions(nextDeliveryOptions) })
        else if (!termsLocked && deliveryOptions.length) payload.deliveryOptions = nextDeliveryOptions
        else if (!locationChanged) delete payload.publicLocation
        if (JSON.stringify(attributes) !== JSON.stringify(item.attributes ?? {})) payload.attributes = attributes
        if (photosChanged) payload.photos = photos.map(photo => ({ ...(photo.startsWith('data:') ? { dataUrl: photo } : { url: photo }), alt: title.trim() }))
        if (!termsLocked) Object.assign(payload, { categoryId, quantity: Number(data.quantity), unit: data.unit, currency: data.currency })
        if (fulfillmentMode !== item.fulfillmentMode) payload.fulfillmentMode = fulfillmentMode
        setBusy(true); setError(''); setErrors({})
        try { await request(`/api/buy-requests/${item.id}`, { method: 'PATCH', body: JSON.stringify(payload) }); notify('Запит оновлено'); onDone() } catch (caught) { setError((caught as Error).message); setErrors(listingErrors(caught as ApiError)) } finally { setBusy(false) }
    }
    return <DealDialog title="Редагувати запит" onClose={onClose} busy={busy}><form className="offer-form listing-form" onSubmit={submit}><ListingBasics categories={categories} attributes={attributes} categoryId={categoryId} onCategoryChange={changeCategory} title={title} onTitleChange={setTitle} description={item.description} errors={errors} categoryDisabled={termsLocked} /><CategoryAttributes categoryId={categoryId} value={attributes} onChange={setAttributes} sourceText={title} /><fieldset className="listing-section"><legend>Фотографії</legend><PhotoPicker photos={photos} onChange={next => { setPhotos(next); setPhotosChanged(true) }} max={8} error={errors.photos} /></fieldset><fieldset disabled={termsLocked}><QuantityFields quantity={item.quantity} unit={item.unit} errors={errors} /><CurrencyField currency={item.price.currency} error={errors.currency} /></fieldset><label className="fulfillment-checkbox"><input type="checkbox" checked={fulfillmentMode === 'multiple_sellers'} onChange={event => setFulfillmentMode(event.target.checked ? 'multiple_sellers' : 'single_seller')} />Можна придбати частинами у різних продавців</label>{termsLocked && <p className="form-hint">Категорію, кількість, одиниці, валюту, адресу та способи отримання вже не можна змінити, бо є пропозиції або угоди. Публічний орієнтир можна змінити окремо. Зміни бюджету діятимуть лише для нових пропозицій; погоджені умови угод збережуться.</p>}<div className="field-row"><label>Ціна від<input name="minPrice" type="number" min="0" step=".01" defaultValue={item.price.min ?? ''} /></label><label>Ціна до<input name="maxPrice" type="number" min="0" step=".01" defaultValue={item.price.max ?? ''} /></label></div><fieldset disabled={termsLocked}><label>Країна<select name="countryCode" defaultValue={item.deliveryCountryCode ?? item.countryCode ?? 'UA'}>{COUNTRIES.map(country => <option key={country.code} value={country.code}>{country.name}</option>)}</select></label></fieldset><ListingLocationFields value={location} onChange={setLocation} request={request} onBusyChange={setLocationBusy} error={errors.location || errors.publicLocationConflict || errors.publicLocation || errors.settlementCode || errors.geoArea || errors.address} onDisplayLabelChange={setLocationDisplayLabel} /><DeliveryOptionsFields role="buyer" value={deliveryOptions} onChange={setDeliveryOptions} basePlace={listingDeliveryPlace(location)} disabled={termsLocked} destination={legacySellerDelivery ? '' : locationDisplayLabel} />{legacySellerDelivery && <p className="form-hint">Діють попередні географічні умови доставки до підтвердження їх зміни.</p>}<FieldError message={errors.deliveryOptions} /><label>Потрібно до<input name="deadline" type="date" defaultValue={item.deadline?.slice(0, 10) ?? ''} /></label>{error && <p className="form-error" role="alert">{error}</p>}<div className="deal-actions"><button type="button" className="outline-button" disabled={busy} onClick={onClose}>Скасувати</button><button className="primary-button" disabled={busy || locationBusy}>{busy ? 'Збереження…' : 'Зберегти'}</button></div></form></DealDialog>
}

function ChatPanel({ chat, onClose, notify }: { chat: { conversationId: string; title: string }; onClose: () => void; notify: (message: string) => void }) {
    return <DealChat chat={chat} http={request} notify={notify} onClose={onClose} />
}

function BookmarkIcon({ filled = false }: { filled?: boolean }) {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.75A1.75 1.75 0 0 1 7.75 2h8.5A1.75 1.75 0 0 1 18 3.75V22l-6-3.75L6 22V3.75Z" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
}

function TrashIcon() {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7m-8.5 0 .8 12.5h9.4L17.5 7M10 11v5m4-5v5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

function ConversationThumbnail({ conversation }: { conversation: Conversation }) {
    const [failedUrl, setFailedUrl] = useState<string | null>(null)
    const direct = conversation.contextKind === 'direct'
    const url = direct ? conversation.otherAvatarUrl : conversation.imageUrl
    return <span className="conversation-thumb">{url && url !== failedUrl
        ? <img src={imageUrl(url)} alt="" onError={() => setFailedUrl(url)} />
        : !direct && conversation.categoryId
            ? <CategoryImage category={{ id: conversation.categoryId, name: conversation.categoryName ?? 'Категорія', parentId: null, imageIndex: conversation.categoryImageIndex ?? null }} />
            : direct ? avatarInitials({ username: conversation.otherUsername }) : '◫'}</span>
}

function MessagesView({ notify }: { notify: (message: string) => void }) {
    const params = new URLSearchParams(window.location.search)
    const initialScope = params.get('filter')
    const { conversations, loaded, refresh } = useContext(MessagesContext)
    const [chat, setChat] = useState<({ conversationId: string; title: string } & Partial<Conversation>) | null>(() => {
        const id = conversationIdForPath(window.location.pathname)
        return id ? { conversationId: id, title: 'Обговорення' } : null
    })
    const [scope, setScope] = useState<'all' | 'selling' | 'buying' | 'direct' | 'saved' | 'trash'>(['selling', 'buying', 'direct', 'saved', 'trash'].includes(initialScope ?? '') ? initialScope as 'selling' | 'buying' | 'direct' | 'saved' | 'trash' : 'all')
    const [search, setSearch] = useState('')
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')

    const toChat = (conversation?: Conversation) => conversation ? {
        ...conversation,
        conversationId: conversation.id,
        title: conversation.contextKind === 'direct' ? conversation.otherUsername : conversation.title || conversation.otherUsername,
    } : null
    const isMobileMessagesLayout = () => window.matchMedia('(max-width: 700px)').matches
    const matchesScope = (conversation: Conversation, value: typeof scope) => {
        if (value === 'trash') return Boolean(conversation.archivedAt)
        if (conversation.archivedAt) return false
        if (value === 'saved') return Boolean(conversation.pinnedAt)
        if (value === 'all') return true
        if (value === 'direct') return conversation.contextKind === 'direct'
        return conversation.contextKind !== 'direct' && conversation.contextKind !== 'unknown' && conversation.userRole === value
    }
    const matchesSearch = (conversation: Conversation) => (
        (String(conversation.title ?? '') + ' ' + conversation.otherUsername + ' ' + String(conversation.lastMessage ?? ''))
            .toLocaleLowerCase('uk-UA')
            .includes(search.trim().toLocaleLowerCase('uk-UA'))
    )
    const visible = conversations.filter((conversation) => matchesScope(conversation, scope) && matchesSearch(conversation))
    const load = async (showLoading = false) => {
        if (showLoading) {
            setLoading(true)
            setLoadError('')
        }
        try {
            await refresh()
        } catch (error) {
            setLoadError((error as Error).message)
        } finally {
            if (showLoading) setLoading(false)
        }
    }

    useEffect(() => {
        void load(true)
    }, [])

    useEffect(() => {
        if (loading || !loaded) return
        const routeId = conversationIdForPath(window.location.pathname)
        const routeConversation = conversations.find((conversation) => conversation.id === routeId)
        // A freshly created chat may not yet be present in a previous list
        // refresh. Keep its deep link until the next refresh catches up.
        if (routeId && !routeConversation) return
        const selected = routeConversation
            ?? visible.find((conversation) => conversation.id === chat?.conversationId)
            ?? (isMobileMessagesLayout() ? null : visible[0])
        if (selected?.id !== chat?.conversationId) setChat(toChat(selected))
        else if (selected && (chat?.pinnedAt !== selected.pinnedAt || chat?.archivedAt !== selected.archivedAt)) setChat(toChat(selected))
        const pathname = selected ? `/messages/${encodeURIComponent(selected.id)}` : '/messages'
        if (window.location.pathname !== pathname) {
            const url = new URL(window.location.href)
            url.pathname = pathname
            window.history.replaceState(window.history.state, '', url)
        }
    }, [conversations, scope, search, loading, loaded])

    useEffect(() => {
        const syncConversation = () => {
            const id = conversationIdForPath(window.location.pathname)
            setChat(id ? toChat(conversations.find(item => item.id === id)) : null)
        }
        window.addEventListener('popstate', syncConversation)
        return () => window.removeEventListener('popstate', syncConversation)
    }, [conversations, scope, search])

    useEffect(() => {
        const media = window.matchMedia('(max-width: 700px)')
        const selectChatForDesktop = () => {
            const firstVisibleConversation = visible[0]
            if (!media.matches) setChat((current) => current ?? (firstVisibleConversation ? toChat(firstVisibleConversation) : null))
        }
        media.addEventListener('change', selectChatForDesktop)
        return () => media.removeEventListener('change', selectChatForDesktop)
    }, [conversations, scope, search])

    const selectScope = (next: typeof scope) => {
        closeChatActionMenus()
        setScope(next)
        const current = conversations.find((item) => item.id === chat?.conversationId)
        const selected = current && matchesScope(current, next) && matchesSearch(current) ? current
            : isMobileMessagesLayout() ? null : conversations.find((item) => matchesScope(item, next) && matchesSearch(item))
        setChat(selected ? toChat(selected) : null)
        const url = new URL(window.location.href)
        url.pathname = selected ? `/messages/${encodeURIComponent(selected.id)}` : '/messages'
        url.searchParams.set('filter', next)
        window.history.replaceState({}, '', url)
    }
    const openConversation = (conversation: Conversation) => {
        closeChatActionMenus()
        window.history.pushState({}, '', `/messages/${encodeURIComponent(conversation.id)}${scope === 'all' ? '' : `?filter=${scope}`}`)
        setChat(toChat(conversation))
    }
    const closeConversation = () => {
        closeChatActionMenus()
        window.history.pushState({}, '', `/messages${scope === 'all' ? '' : `?filter=${scope}`}`)
        setChat(null)
    }
    const unreadInScope = (value: typeof scope) => conversations
        .filter((conversation) => matchesScope(conversation, value))
        .reduce((total, conversation) => total + (conversation.unreadCount ?? 0), 0)
    const time = (value: string | null) => {
        if (!value) return ''
        const date = new Date(value)
        const now = new Date()
        if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })
        const yesterday = new Date(now)
        yesterday.setDate(now.getDate() - 1)
        if (date.toDateString() === yesterday.toDateString()) return 'Вчора'
        return date.getFullYear() === now.getFullYear()
            ? date.toLocaleDateString('uk-UA', { day: 'numeric', month: 'short' })
            : date.toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit', year: 'numeric' })
    }
    const contextLabel = (conversation: Conversation) => ({ direct: 'Прямий чат', product: 'Товар', request: 'Запит на покупку', offer: 'Пропозиція продавця', deal: 'Угода', unknown: 'Обговорення' }[conversation.contextKind] ?? 'Обговорення')
    const contextStatus = (conversation: Conversation) => ({ sold: 'Товар продано', paused: 'Оголошення призупинено', completed: 'Завершено', cancelled: 'Скасовано', failed: 'Угода не відбулася', withdrawn: 'Пропозицію відкликано', rejected: 'Відхилено', expired: 'Строк минув' } as Record<string, string>)[conversation.status] ?? ''
    // Keep the dialog mounted while the list catches up with a new deep link;
    // unmounting here would discard text already entered by the user.
    const currentChat = chat
    const active = conversations.find((conversation) => conversation.id === currentChat?.conversationId)
    const listContent = loading
        ? <LoadingIndicator text="Завантаження повідомлень…" />
        : loadError && !conversations.length
            ? <div className="empty-state" role="alert"><span>!</span><h3>Не вдалося завантажити повідомлення</h3><p>{loadError}</p><button className="primary-button compact" onClick={() => void load(true)}>Спробувати ще раз</button></div>
        : visible.length
                ? visible.map((conversation) => <div className={'conversation-row ' + (chat?.conversationId === conversation.id ? 'active ' : '') + (conversation.unreadCount ? 'unread' : '')} key={conversation.id} role="button" tabIndex={0} onClick={(event) => { const target = event.target as Element; if (event.currentTarget.contains(target) && !target.closest('.chat-actions')) openConversation(conversation) }} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openConversation(conversation) } }} aria-label={'Відкрити чат: ' + (conversation.contextKind === 'direct' ? conversation.otherUsername : conversation.title || conversation.otherUsername) + (conversation.unreadCount ? `. Непрочитані повідомлення: ${conversation.unreadCount}` : '')}>
                    <ConversationThumbnail conversation={conversation} />
                    <span className="conversation-main"><strong>{conversation.contextKind === 'direct' ? conversation.otherUsername : conversation.title || 'Обговорення'}</strong><span>{conversation.contextKind === 'direct' || conversation.contextKind === 'unknown' ? '' : `${conversation.otherUsername} · ${conversation.userRole === 'selling' ? 'покупець' : 'продавець'}`}</span><em>{scope === 'trash' ? 'У кошику' : contextLabel(conversation)}</em>{contextStatus(conversation) && <small>{contextStatus(conversation)}</small>}{conversation.quantity != null && conversation.unit && <small>{Number(conversation.quantity)} {unitLabel(conversation.unit)}{conversation.contextKind === 'offer' && conversation.price != null ? ` · Разом: ${formatPrice(Number(conversation.quantity) * Number(conversation.price), conversation.currency || '')}` : ''}</small>}<small>{conversation.lastMessage ? (conversation.lastMessageIsMine ? 'Ви: ' : '') + conversation.lastMessage : 'Повідомлень ще немає'}</small></span>
                    <span className="conversation-side">{conversation.price !== null && conversation.price !== undefined && <b>{conversation.contextKind === 'request' ? 'до ' : ''}{formatPrice(Number(conversation.price), conversation.currency || '')}{conversation.unit ? ` / ${unitLabel(conversation.unit)}` : ''}</b>}<small>{time(conversation.lastMessageAt)}</small>{Boolean(conversation.unreadCount) && <MessageUnreadBadge count={conversation.unreadCount ?? 0} />}<ChatActions chat={{ ...conversation, id: conversation.id }} http={request} notify={notify} onChanged={refresh} onArchived={() => { if (chat?.conversationId === conversation.id) closeConversation() }} /></span>
                </div>)
                : <Empty text={search ? 'Нічого не знайдено' : 'Повідомлень поки немає'} />

    const savedCount = conversations.filter((conversation) => matchesScope(conversation, 'saved')).length
    const trashUnreadCount = unreadInScope('trash')
    return <section className="content messages-view">
        <div className="view-header">
            <div><span className="eyebrow">Спілкування</span><h1>Мої повідомлення</h1><p className="view-subtitle">Обговорюйте пропозиції та домовленості з покупцями й продавцями.</p></div>
        </div>
        <div className="messages-workspace">
            <aside className="messages-sidebar">
                <div className="message-list-tools">
                    <label className="message-search"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Пошук у повідомленнях" aria-label="Пошук у повідомленнях" /></label>
                    <div className="message-utilities" aria-label="Керування чатами">
                        <button type="button" className={'message-utility-button saved-utility ' + (scope === 'saved' ? 'active' : '')} onClick={() => selectScope('saved')} aria-label="Збережені" title="Збережені" aria-pressed={scope === 'saved'}><BookmarkIcon filled={scope === 'saved'} />{savedCount > 0 && <small>{savedCount}</small>}</button>
                        <button type="button" className={'message-utility-button trash-utility ' + (scope === 'trash' ? 'active' : '')} onClick={() => selectScope('trash')} aria-label={trashUnreadCount ? `Кошик. Непрочитані повідомлення: ${trashUnreadCount}` : 'Кошик'} title={trashUnreadCount ? `Кошик · непрочитані повідомлення: ${trashUnreadCount}` : 'Кошик'} aria-pressed={scope === 'trash'}><TrashIcon />{trashUnreadCount > 0 && <MessageUnreadBadge count={trashUnreadCount} />}</button>
                    </div>
                </div>
                <div className="message-scope-tabs" role="tablist" aria-label="Тип чатів">
                    {([['all', 'Усі чати'], ['buying', 'Покупки'], ['selling', 'Продажі'], ['direct', 'Прямі чати']] as const).map(([value, label]) => { const count = conversations.filter((item) => matchesScope(item, value)).length; return <button key={value} className={scope === value ? 'active' : ''} onClick={() => selectScope(value)} aria-pressed={scope === value} aria-label={`${label}, чатів: ${count}`}>{label}<small aria-hidden="true">{count}</small></button> })}
                </div>
                {(scope === 'saved' || scope === 'trash') && <div className="message-personal-heading"><strong>{scope === 'saved' ? 'Збережені' : 'Кошик'}</strong><button type="button" className="text-button" onClick={() => selectScope('all')}>До всіх чатів</button></div>}
                <div className="conversation-list">{listContent}</div>
            </aside>
            <div className="messages-dialog">
                {loading && !currentChat ? <LoadingIndicator text="Завантаження чату…" /> : currentChat ? <DealChat chat={{ ...currentChat, ...(active ?? {}), conversationId: currentChat.conversationId, title: active?.contextKind === 'direct' ? active.otherUsername : active?.title || currentChat.title }} embedded http={request} notify={notify} onClose={closeConversation} /> : <Empty text="Оберіть чат зі списку" />}
            </div>
        </div>
    </section>
}

function NotificationsView({ notify, scope, userId, sessionId, onNotificationsChange, onNavigate, onScopeChange }: { userId: string; sessionId: string; notify: (message: string) => void; scope: 'selling' | 'buying'; onNotificationsChange: (counts: NotificationUnreadCounts) => void; onNavigate: (path: string) => void; onScopeChange: (scope: 'selling' | 'buying') => void }) {
    const [settingsOpen, setSettingsOpen] = useState(false)
    const [notifications, setNotifications] = useState<Notification[]>([])
    const [unreadCounts, setUnreadCounts] = useState<NotificationUnreadCounts>({ total: 0, buying: 0, selling: 0, legacy: 0 })
    const [activeContext, setActiveContext] = useState<'buying' | 'selling' | 'legacy'>(() => (localStorage.getItem('notificationContext') as 'buying' | 'selling' | null) || scope)
    const [unreadOnly, setUnreadOnly] = useState(false)
    const [nextCursor, setNextCursor] = useState<string | null>(null)
    const loadSequence = useRef(0)
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [mutationError, setMutationError] = useState('')
    const load = async (cursor?: string) => { const sequence = ++loadSequence.current; setLoading(true); setError(''); try { const params = new URLSearchParams({ context: activeContext, limit: '20', ...(unreadOnly ? { unread: 'true' } : {}), ...(cursor ? { cursor } : {}) }); const result = await request(`/api/notifications?${params}`) as NotificationListResponse; if (sequence !== loadSequence.current) return; setNotifications(current => cursor ? [...current, ...result.notifications.filter(item => !current.some(existing => existing.id === item.id))] : result.notifications); setNextCursor(result.nextCursor ?? null); setUnreadCounts(result.unreadCounts); onNotificationsChange(result.unreadCounts) } catch (caught) { if (sequence === loadSequence.current) setError((caught as Error).message) } finally { if (sequence === loadSequence.current) setLoading(false) } }
    useEffect(() => { setNotifications([]); setNextCursor(null); void load(); return () => { loadSequence.current++ } }, [activeContext, unreadOnly])
    useEffect(() => { setActiveContext(scope) }, [scope])
    const contextItems = notifications
    const contextUnread = (context: 'buying' | 'selling' | 'legacy') => unreadCounts[context] ?? 0
    const goDestination = (destination: string) => { if (destination === '/my/feedback' || destination.startsWith('/my/feedback?')) window.location.assign(destination); else onNavigate(destination) }
    const markOneRead = async (item: Notification, destination?: string) => {
        if (item.readAt) { if (destination) goDestination(destination); return }
        setMutationError('')
        const sequence = loadSequence.current
        try {
            await request('/api/notifications/read', { method: 'PATCH', body: JSON.stringify({ notificationId: item.id }) })
            if (sequence !== loadSequence.current) return
            const result = await request('/api/notifications?limit=1') as NotificationListResponse
            if (sequence !== loadSequence.current) return
            setUnreadCounts(result.unreadCounts); onNotificationsChange(result.unreadCounts)
            setNotifications(current => unreadOnly ? current.filter(row => row.id !== item.id) : current.map(row => row.id === item.id ? { ...row, readAt: row.readAt || new Date().toISOString() } : row))
            if (destination) goDestination(destination)
        } catch (caught) { setMutationError((caught as Error).message); if (destination && (item.feedbackId || (item.type === 'system' && /^Відповідь на звернення №\d+$/.test(item.title)))) goDestination(destination) }
    }
    const markContextRead = async () => {
        setMutationError('')
        const sequence = loadSequence.current
        try {
            await request('/api/notifications/read', { method: 'PATCH', body: JSON.stringify({ context: activeContext }) })
            if (sequence !== loadSequence.current) return
            const result = await request('/api/notifications?limit=1') as NotificationListResponse
            if (sequence !== loadSequence.current) return
            setUnreadCounts(result.unreadCounts); onNotificationsChange(result.unreadCounts)
            setNotifications(current => unreadOnly ? [] : current.map(row => ({ ...row, readAt: row.readAt || new Date().toISOString() })))
        } catch (caught) { setMutationError((caught as Error).message) }
    }
    const destinationFor = (item: Notification) => item.feedbackId ? `/my/feedback?request=${encodeURIComponent(item.feedbackId)}` : item.type === 'system' && /^Відповідь на звернення №\d+$/.test(item.title) ? '/my/feedback' : item.productId ? `/products/${encodeURIComponent(item.productId)}` : item.offerId && item.context === 'buying' && item.buyRequestId ? `/my/requests?request=${encodeURIComponent(item.buyRequestId)}&offer=${encodeURIComponent(item.offerId)}` : item.offerId && item.context === 'selling' ? `/requests?offer=${encodeURIComponent(item.offerId)}` : item.conversationId ? `/messages/${encodeURIComponent(item.conversationId)}${item.directProposalId ? `?proposal=${encodeURIComponent(item.directProposalId)}` : ''}` : item.buyRequestId ? `/buy-requests/${encodeURIComponent(item.buyRequestId)}` : item.orderId ? `/orders?order=${encodeURIComponent(item.orderId)}` : '/my/requests'
    const selectContext = (context: 'buying' | 'selling' | 'legacy') => { setActiveContext(context); if (context !== 'legacy') { localStorage.setItem('notificationContext', context); onScopeChange(context) } }
    const dateGroup = (value: string) => { const date = new Date(value); const today = new Date(); const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1); return date.toDateString() === today.toDateString() ? 'Сьогодні' : date.toDateString() === yesterday.toDateString() ? 'Учора' : 'Раніше' }
    return <section className="content notifications-view">
        <div className="view-header"><div><span className="eyebrow">Центр подій</span><h1>Сповіщення</h1></div><button className="outline-button" disabled={!contextUnread(activeContext)} onClick={markContextRead}>Позначити всі прочитаними</button></div>
        <div className="notification-page-settings"><button type="button" className="outline-button" aria-expanded={settingsOpen} aria-controls="device-notification-settings" onClick={() => setSettingsOpen(open => !open)}>Сповіщення на пристрої</button><button type="button" className="text-button notification-settings" onClick={() => onNavigate('/settings/demand-subscriptions')}>Підписки на запити</button><button type="button" className="text-button notification-settings" onClick={() => onNavigate('/settings/product-subscriptions')}>Підписки на товари</button></div>
        <div id="device-notification-settings" hidden={!settingsOpen}>{settingsOpen && <PushSettings userId={userId} sessionId={sessionId} />}</div>
        <div className="notification-context-tabs" role="tablist" aria-label="Контекст сповіщень">{(['buying', 'selling', 'legacy'] as const).map(context => <button key={context} role="tab" aria-selected={activeContext === context} className={activeContext === context ? 'active' : ''} onClick={() => selectContext(context)}>{context === 'buying' ? 'Я покупець' : context === 'selling' ? 'Я продавець' : 'Інші події'} ({contextUnread(context)})</button>)}</div>
        <div className="notification-filters"><button aria-pressed={!unreadOnly} onClick={() => setUnreadOnly(false)}>Усі</button><button aria-pressed={unreadOnly} onClick={() => setUnreadOnly(true)}>Непрочитані</button></div>
        {activeContext === 'legacy' && <p>Сповіщення без прив’язки до ролі покупця чи продавця.</p>}
        {mutationError && <p className="form-error" role="alert">{mutationError} <button className="text-button" onClick={() => { setMutationError(''); void load() }}>Оновити список</button></p>}
        {error && <p className="form-error" role="alert">Не вдалося завантажити сповіщення: {error} <button className="text-button" onClick={() => void load()}>Повторити</button></p>}
        <div className="notification-list">{contextItems.map((item, index) => <div key={item.id}>{(index === 0 || dateGroup(contextItems[index - 1].createdAt) !== dateGroup(item.createdAt)) && <h2 className="notification-date">{dateGroup(item.createdAt)}</h2>}<article className={`notification-row ${item.readAt ? 'read' : 'unread'}`}><div className="notification-content"><strong className="notification-event-title">{item.title}</strong><p className="notification-event-body">{item.body}</p>{item.buyRequestPreview && <div className="notification-request-preview"><strong>{item.buyRequestPreview.title}</strong><DemandNotificationDetails item={item.buyRequestPreview} /></div>}<small>{item.readAt ? 'Прочитано' : 'Непрочитано'} · {new Date(item.createdAt).toLocaleString('uk-UA')}</small></div><div className="notification-actions">{!item.readAt && <button className="text-button" onClick={() => void markOneRead(item)}>Позначити прочитаним</button>}<button className="text-button" onClick={() => void markOneRead(item, destinationFor(item))}>Переглянути</button></div></article></div>)}</div>
        {!loading && !error && !contextItems.length && <Empty text="Поки немає сповіщень" />}
        {loading && <LoadingIndicator text="Завантажуємо сповіщення…" />}
        {!loading && nextCursor && <button className="outline-button" onClick={() => void load(nextCursor)}>Показати ще</button>}
    </section>
}

function ReviewForm({ order, notify, onDone, onCancel, viewerId }: { viewerId: string; order: Order; notify: (message: string) => void; onDone: () => void; onCancel: () => void }) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); setBusy(true); setError('')
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        try { await request(`/api/orders/${order.id}/reviews`, { method: 'POST', body: JSON.stringify({ rating: Number(data.rating), communicationRating: Number(data.communicationRating), complianceRating: Number(data.complianceRating), descriptionRating: data.descriptionRating ? Number(data.descriptionRating) : undefined, body: data.body }) }); notify('Відгук надіслано'); onDone() } catch (caught) { setError((caught as Error).message) } finally { setBusy(false) }
    }
    const reviewingSeller = order.buyer.id === viewerId
    const counterpart = reviewingSeller ? order.seller.username : order.buyer.username
    return <form className="offer-form" onSubmit={submit} aria-label={`Відгук про ${reviewingSeller ? 'продавця' : 'покупця'} ${counterpart}`}>
        <p className="form-hint">Відгук про {reviewingSeller ? 'продавця' : 'покупця'}: <b>@{counterpart}</b>. Угода: «{order.conditionsSnapshot?.productTitle || 'Домовленість'}».</p>
        <div className="field-row">
            <label>Загальна оцінка (1–12)<select name="rating" required><option value="">Оберіть оцінку</option>{Array.from({ length: 12 }, (_, index) => index + 1).map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
        </div>
        {[['communicationRating', 'Спілкування'], ['complianceRating', 'Дотримання домовленостей'], ...(order.buyer.id === viewerId ? [['descriptionRating', 'Товар відповідав опису']] : [])].map(([name,label]) => <label key={name}>{label} (1–12)<select name={name} required><option value="">Оберіть оцінку</option>{Array.from({length:12},(_,i) => <option value={i+1} key={i}>{i+1}</option>)}</select></label>)}
        <p className="form-hint">Відгуки відкриються після відповіді обох сторін або після завершення строку очікування.</p>
        <label>Коментар<input name="body" maxLength={2000} placeholder="Як пройшла угода?" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="request-actions"><button className="primary-button" disabled={busy}>{busy ? 'Надсилання…' : 'Залишити відгук'}</button><button type="button" className="outline-button" disabled={busy} onClick={onCancel}>Скасувати</button></div>
    </form>
}

function OrdersView({ notify, viewerId }: { notify: (message: string) => void; viewerId: string }) {
    const [orders, setOrders] = useState<Order[]>([])
    const [loading, setLoading] = useState(true)
    const [loadError, setLoadError] = useState('')
    const [chat, setChat] = useState<{ conversationId: string; title: string } | null>(null)
    const [reviewing, setReviewing] = useState('')
    const [resultDialog, setResultDialog] = useState(null)
    const [disputeOrder, setDisputeOrder] = useState<Order | null>(null)
    const [resolutionDialog, setResolutionDialog] = useState<{ order: Order; outcome: string } | null>(null)
    const [scope, setScope] = useState<ActivityGroup | null>(null)
    const [busy, setBusy] = useState(false)
    const load = async () => { setLoading(true); setLoadError(''); try { setOrders((await request('/api/orders')).orders) } catch (error) { setLoadError((error as Error).message) } finally { setLoading(false) } }
    useEffect(() => { load() }, [])
    const focusedOrderId = new URLSearchParams(window.location.search).get('order')
    const selectedScope = scope ?? (focusedOrderId && orders.some(order => order.id === focusedOrderId) ? 'all' : undefined) ?? activityGroups.deal.find(item => activityItems('deal', orders, item.id, viewerId).length)?.id ?? 'attention'
    const visible = activityItems('deal', orders, selectedScope, viewerId)
    useEffect(() => { if (focusedOrderId && visible.some(order => order.id === focusedOrderId)) { const card = document.getElementById(`order-${focusedOrderId}`); card?.scrollIntoView({ block: 'center' }); card?.focus({ preventScroll: true }) } }, [focusedOrderId, orders, selectedScope])
    const setStatus = async (order: Order, status: string) => {
        try { await request(`/api/orders/${order.id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }); notify('Статус оновлено'); load() } catch (error) { notify((error as Error).message) }
    }
    const openChat = async (order: Order) => {
        try { const result = await request(`/api/orders/${order.id}/conversation`); openConversationRoute(result.conversation.id) } catch (error) { notify((error as Error).message) }
    }
    const confirmDeal = async (order: Order) => { if (busy) return; setBusy(true); try { await request(`/api/orders/${order.id}/seller-confirm`, { method: 'POST', body: '{}' }); notify('Домовленість підтверджено'); load() } catch (error) { notify((error as Error).message) } finally { setBusy(false) } }
    return <section className="content"><div className="view-header"><div><span className="eyebrow">Угоди</span><h1>Мої домовленості</h1><p className="view-subtitle">Узгодьте передачу товару, підтвердьте результат і залиште відгук.</p></div><button className="outline-button" onClick={load}>↻ Оновити</button></div>
        {loading ? <LoadingIndicator text="Завантажуємо угоди…" /> : loadError ? <div className="empty-state" role="alert"><h3>Не вдалося завантажити угоди</h3><p>{loadError}</p><button className="primary-button compact" onClick={load}>Спробувати ще раз</button></div> : <><ActivityTabs kind="deal" items={orders} active={selectedScope} onChange={next => { setScope(next); setReviewing('') }} viewerId={viewerId} />
        <div className="order-list">{visible.map((order) => <article key={order.id} id={`order-${order.id}`} tabIndex={-1} className="order-card"><header><div className="order-heading">{order.source === 'direct_product' && <OfferImage className="order-product-image" url={order.conditionsSnapshot?.photos?.[0]?.url} alt={order.conditionsSnapshot?.productTitle || 'Товар'} />}<div><span className="eyebrow">{order.buyer.id === viewerId ? `Купую · продавець ${order.seller.username}` : `Продаю · покупець ${order.buyer.username}`}</span><h3>{order.conditionsSnapshot?.productTitle || 'Замовлення'}</h3>{order.source === 'direct_product' && <small>З товару</small>}</div></div><span className="status status-active">{ORDER_STATUS[order.status] ?? 'Домовленість'}</span></header>
            <p>{dealStatusText(order, viewerId)}</p><div className="deal-timeline"><span className="done">✓ Пропозицію обрано</span><span className={order.sellerConfirmedAt || ['in_progress','buyer_marked_completed','seller_marked_completed','completed'].includes(order.status) ? 'done' : ''}>Продавець підтвердив</span><span className={order.status === 'completed' ? 'done' : ''}>Результат угоди</span><span className={order.myReviewCreated ? 'done' : ''}>Відгук</span></div><div className="card-meta"><span>{order.quantity ?? '—'} {order.unit}</span><span>{formatPrice(order.price.unit ?? 0, order.price.currency)} / {order.unit}</span><span>{formatPrice(order.subtotal, order.price.currency)}</span></div>
            {order.actualQuantity != null && <p>Фактично отримано: {order.actualQuantity} {unitLabel(order.unit)} · {formatPrice(order.actualTotal ?? order.subtotal, order.price.currency)}</p>}
            {order.failureReason && <p>Причина: {failureReasons[order.failureReason.split(':')[0]] ?? 'Інше'}{order.failureReason.includes(':') ? ': ' + order.failureReason.split(':').slice(1).join(':') : ''}</p>}
            {order.conditionsSnapshot?.delivery?.delivery && <p>Отримання: {order.source === 'direct_product' ? ({ SELF_PICKUP: 'Самовивіз', SELLER_DELIVERY: 'Доставка продавцем', POSTAL_DELIVERY: 'Поштова доставка' } as Record<string, string>)[order.conditionsSnapshot.delivery.delivery] ?? order.conditionsSnapshot.delivery.delivery : order.conditionsSnapshot.delivery.delivery}{order.conditionsSnapshot.delivery.postalOperator && ` · ${{ NOVA_POSHTA: 'Нова пошта', UKRPOSHTA: 'Укрпошта' }[order.conditionsSnapshot.delivery.postalOperator as 'NOVA_POSHTA' | 'UKRPOSHTA'] ?? order.conditionsSnapshot.delivery.postalOperator}`}</p>}
            {order.cancelReason && <p className="form-hint">Причина скасування: {order.cancelReason}</p>}
            {order.dispute && <div>{[['????????', order.buyerResult], ['?????????', order.sellerResult]].map(([label, result]) => result && <p key={label}>{label}: {result.outcome === 'completed' ? `${result.quantity} ${unitLabel(order.unit)}, ${formatPrice(result.total, order.price.currency)}` : '????? ?? ?????????'}{result.resolutionOutcome ? ' ? ????????????? ???????? ?????????' : ''}</p>)}</div>}{order.dispute && <p className={order.dispute.status === 'open' ? 'form-error' : 'form-hint'}>Узгодження результату: {order.dispute.reason}{order.dispute.resolution ? ` — Рішення: ${order.dispute.resolution}` : ''}</p>}
            <div className="request-actions">
                {order.status === 'selected' && order.seller.id === viewerId && <button className="primary-button compact" disabled={busy} onClick={() => confirmDeal(order)}>Підтвердити домовленість</button>}
                {order.status === 'accepted' && order.seller.id === viewerId && <button className="primary-button compact" onClick={() => setStatus(order, 'in_progress')}>▶ Розпочати</button>}
                {['in_progress', 'buyer_marked_completed', 'seller_marked_completed'].includes(order.status) && !(order.source === 'direct_product' && order.dispute?.status === 'open') && !(order.buyer.id === viewerId ? order.buyerResult : order.sellerResult) && <button className="primary-button compact" onClick={() => setResultDialog({ order, mode: 'complete' })}>{order.source === 'direct_product' ? (order.buyer.id === viewerId ? 'Підтверджую отримання товару' : 'Підтверджую передачу товару') : '✔ Угода відбулася'}</button>}
                {['selected','accepted','in_progress'].includes(order.status) && !(order.source === 'direct_product' && order.dispute?.status === 'open') && <details><summary>Інші дії</summary><button className="text-button" onClick={() => setResultDialog({ order, mode: 'cancel' })}>Скасувати домовленість</button></details>}
                {['selected', 'in_progress', 'buyer_marked_completed', 'seller_marked_completed'].includes(order.status) && (order.source !== 'direct_product' || order.dispute?.status !== 'open' && !['buyer_marked_completed', 'seller_marked_completed'].includes(order.status)) && <button className="outline-button" onClick={() => setResultDialog({ order, mode: 'fail' })}>{order.status === 'selected' && order.seller.id === viewerId ? 'Відмовитися' : 'Угода не відбулася'}</button>}
                {(['accepted', 'in_progress', 'completed'].includes(order.status) || order.source === 'direct_product' && ['buyer_marked_completed', 'seller_marked_completed'].includes(order.status)) && !order.dispute && <button className="outline-button" onClick={() => setDisputeOrder(order)}>⚠ Спір</button>}
                {order.dispute?.status === 'open' && <><button className="primary-button compact" onClick={() => setResolutionDialog({ order, outcome: 'completed' })}>Вирішити: виконано</button><button className="outline-button compact" onClick={() => setResolutionDialog({ order, outcome: 'cancelled' })}>Вирішити: скасувати</button></>}
                <button className="outline-button" onClick={() => openChat(order)}>{order.buyer.id === viewerId ? 'Написати продавцю' : 'Написати покупцю'}</button>
                {order.buyRequestId && ['accepted', 'selected', 'in_progress', 'buyer_marked_completed', 'seller_marked_completed', 'completed'].includes(order.status) && <OrderDeliveryAddress id={order.id} http={request} />}
                {['in_progress','buyer_marked_completed','seller_marked_completed','completed','disputed'].includes(order.status) && <OrderContact id={order.id} http={request} />}
                {order.status === 'completed' && !order.myReviewCreated && <button className="outline-button" onClick={() => setReviewing(reviewing === order.id ? '' : order.id)}>Залишити відгук</button>}
            </div>
            {order.myReviewCreated && <p className="form-hint">Ваш відгук збережено.</p>}{order.counterpartReviewCreated && !order.myReviewCreated && <p>Інша сторона вже залишила відгук. Залиште свій, щоб побачити оцінки.</p>}
            {reviewing === order.id && <ReviewForm viewerId={viewerId} order={order} notify={notify} onCancel={() => setReviewing('')} onDone={() => { setReviewing(''); load() }} />}
        </article>)}{!visible.length && <Empty text={orders.length ? activityGroups.deal.find(item => item.id === selectedScope)!.empty : 'Домовленостей поки немає'} />}</div></>}
        {resultDialog && <OrderResultDialog {...resultDialog} viewerId={viewerId} http={request} onClose={() => setResultDialog(null)} onDone={() => { setResultDialog(null); notify('Вашу відповідь збережено'); load() }} />}
        {disputeOrder && <TextEntryDialog title="Відкрити спір" label="Опишіть проблему" minLength={5} maxLength={2000} submitLabel="Відкрити спір" onClose={() => setDisputeOrder(null)} onSubmit={async (reason) => { try { await request(`/api/orders/${disputeOrder.id}/dispute`, { method: 'POST', body: JSON.stringify({ reason }) }); notify('Спір відкрито'); setDisputeOrder(null); load() } catch (error) { notify((error as Error).message) } }} />}
        {resolutionDialog && <TextEntryDialog title={resolutionDialog.outcome === 'completed' ? 'Підтвердити виконання угоди' : 'Скасувати угоду за результатом спору'} label="Опишіть рішення" minLength={1} maxLength={2000} submitLabel="Зберегти рішення" onClose={() => setResolutionDialog(null)} onSubmit={async (resolution) => { try { await request(`/api/orders/${resolutionDialog.order.id}/dispute/resolve`, { method: 'POST', body: JSON.stringify({ outcome: resolutionDialog.outcome, resolution }) }); notify('Вашу відповідь щодо результату збережено'); setResolutionDialog(null); load() } catch (error) { notify((error as Error).message) } }} />}
        {chat && <ChatPanel chat={chat} onClose={() => setChat(null)} notify={notify} />}
    </section>
}

function ProfileView({ logout, notify }: { logout: () => void; notify: (message: string) => void }) {
    const [hasPassword, setHasPassword] = useState(true)
    const [locationBusy, setLocationBusy] = useState(false)
    const [profile, setProfile] = useState<PrivateProfile | null>(null)
    const [visibility, setVisibility] = useState('private')
    const [consent, setConsent] = useState(false)
    const [busy, setBusy] = useState(false)
    const [message, setMessage] = useState('')
    const [editingAvatar, setEditingAvatar] = useState(false)
    const [phoneCode, setPhoneCode] = useState('')
    const [phoneCodeSent, setPhoneCodeSent] = useState(false)
    const [phoneCodeError, setPhoneCodeError] = useState('')
    const [editingPhone, setEditingPhone] = useState(false)
    const [editingEmail, setEditingEmail] = useState(false)
    const [emailCodeSent, setEmailCodeSent] = useState(false)
    const [emailCode, setEmailCode] = useState('')
    const [emailDraft, setEmailDraft] = useState('')
    const [editingPassword, setEditingPassword] = useState(false)
    const [passwordMessage, setPasswordMessage] = useState('')
    const [phoneCountry, setPhoneCountry] = useState(profile?.countryCode ?? 'UA')
    const loadAvatar = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => { const image = new Image(); image.onload = () => { const size = 512; const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size; const scale = Math.max(size / image.width, size / image.height); canvas.getContext('2d')?.drawImage(image, (size - image.width * scale) / 2, (size - image.height * scale) / 2, image.width * scale, image.height * scale); resolve(canvas.toDataURL('image/jpeg', .82)) }; image.onerror = reject; image.src = String(reader.result) }; reader.onerror = reject; reader.readAsDataURL(file) })
    const saveAvatar = async () => { if (!profile) return; setBusy(true); try { const result = await request('/api/profile/me', { method: 'PATCH', body: JSON.stringify({ avatarUrl: profile.avatarUrl }) }); setProfile(result.profile); setEditingAvatar(false); notify('Аватар збережено') } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) } }
    useEffect(() => {
        request('/api/profile/me').then((result) => { setProfile(result.profile); setEmailDraft(result.profile.email ?? ''); setVisibility(result.profile.privacy.phoneVisibility); setConsent(result.profile.privacy.phoneDisclosureConsent) }).catch((error) => notify((error as Error).message))
    }, [])
    if (!profile) return <section className="content"><Empty text="Завантаження профілю…" /></section>
    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault(); setMessage('')
        if (locationBusy || busy) return
        if (profile.mapLocation?.mode !== 'approximate' && profile.mapLocation && (!validCoordinates(profile.mapLocation) || !profile.mapLocation.consent)) { setMessage('Оберіть публічну точку та підтвердіть згоду на її показ.'); return }
        setBusy(true)
        const data = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>
        try { const result = await request('/api/profile/me', { method: 'PATCH', body: JSON.stringify({ ...(data.email !== (profile.email ?? '') ? { email: data.email } : {}), nickname: data.nickname, bio: data.bio, avatarUrl: profile.avatarUrl, location: profile.location, exactAddress: profile.exactAddress, settlementCode: profile.settlement?.code ?? null, addressSettlementCode: profile.addressSettlement?.code ?? null, addressCoordinates: profile.addressCoordinates ?? null, mapLocation: profile.mapLocation, phone: data.phone }) }); const privacy = await request('/api/profile/me/privacy', { method: 'PATCH', body: JSON.stringify({ phoneVisibility: visibility, phoneDisclosureConsent: consent }) }); setProfile(privacy.profile ?? result.profile); if (privacy.profile) setVisibility(privacy.profile.privacy.phoneVisibility); notify('Профіль збережено') }
        catch (caught) { setMessage((caught as Error).message) } finally { setBusy(false) }
    }
    const savePrivacy = async () => {
        setMessage('')
        try { const result = await request('/api/profile/me/privacy', { method: 'PATCH', body: JSON.stringify({ phoneVisibility: visibility, phoneDisclosureConsent: consent }) }); setProfile(result.profile); notify('Налаштування приватності збережено') }
        catch (caught) { setMessage((caught as Error).message) }
    }
    const openEditor = (editor: 'avatar' | 'phone' | 'email' | 'password') => { setEditingAvatar(editor === 'avatar'); setEditingPhone(editor === 'phone'); setEditingEmail(editor === 'email'); setEditingPassword(editor === 'password'); setPhoneCodeSent(false); setEmailCodeSent(false); setPasswordMessage(''); if (editor === 'email') setEmailDraft(profile.email ?? '') }
    return <section className="content profile-view"><span className="eyebrow">Налаштування</span><h1>Налаштування профілю</h1>
        <div className="profile-hero"><div className="profile-rating"><span>★ Продавець: {profile.sellerRating.average ?? '—'}/12 ({profile.sellerRating.count})</span><span>★ Покупець: {profile.buyerRating.average ?? '—'}/12 ({profile.buyerRating.count})</span></div><div className="profile-avatar-wrap"><div className="profile-avatar">{profile.avatarUrl ? <img src={profile.avatarUrl} alt="Аватар профілю" /> : <span>{(profile.nickname || profile.username)[0]?.toUpperCase()}</span>}</div><button type="button" className="avatar-edit" aria-label="Редагувати фото та нікнейм" onClick={() => openEditor('avatar')}>✎</button></div><strong>{profile.nickname || profile.username}</strong><small>@{profile.username}</small><div className="profile-hero-stats"><span><b>{profile.statistics.listingsCount}</b> активних товарів</span><span><b>{profile.statistics.completedDealsCount}</b> завершених угод</span><span><b>{profile.statistics.responseRate ?? '—'}%</b> відповідей</span></div>{editingAvatar && <div className="avatar-editor editor-popup"><button type="button" className="modal-close" onClick={() => setEditingAvatar(false)}>×</button><input type="file" accept="image/*" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; try { const avatarUrl = await loadAvatar(file); setProfile({ ...profile, avatarUrl }) } catch { setMessage('Не вдалося прочитати зображення') } }} /><input placeholder="Або URL зображення" value={profile.avatarUrl ?? ''} onChange={(event) => setProfile({ ...profile, avatarUrl: event.target.value })} /><div className="avatar-editor-actions"><button type="button" className="primary-button compact" disabled={busy} onClick={saveAvatar}>Зберегти</button><button type="button" className="outline-button compact" onClick={() => { setEditingAvatar(false); request('/api/profile/me').then((result) => setProfile(result.profile)) }}>Скасувати</button></div></div>}</div>
        <div className="profile-stats"><span><b>{profile.statistics.listingsCount}</b><small>товарів</small></span><span><b>{profile.statistics.completedDealsCount}</b><small>угод</small></span><span><b>{profile.sellerRating.average ?? '—'}</b><small>продавець ({profile.sellerRating.count})</small></span><span><b>{profile.buyerRating.average ?? '—'}</b><small>покупець ({profile.buyerRating.count})</small></span></div>
        {!hasPassword && <p>Пароль не встановлено. Для входу використовуйте підключений спосіб.</p>}
        <form className={`product-form${hasPassword ? '' : ' profile-has-no-password'}`} onSubmit={save}>
            <label>Логін<input value={profile.username} readOnly /></label>
            <label className={`phone-field ${profile.phoneVerified ? 'phone-verified' : 'phone-unverified'} ${editingPhone ? 'editor-popup' : ''}`}>Телефон <span className="phone-status">({profile.phoneVerified ? 'підтверджений' : 'не підтверджений'})</span><div className="phone-display"><input value={profile.phone} readOnly /><button type="button" className="avatar-edit inline-edit" onClick={() => openEditor('phone')}>✎</button></div>{editingPhone && <div className="phone-editor"><button type="button" className="modal-close" onClick={() => setEditingPhone(false)}>×</button><PhoneInput countryCode={phoneCountry} phone={profile.phone} onCountryCode={setPhoneCountry} onPhone={(value) => setProfile({ ...profile, phone: value })} /><button type="button" className="outline-button compact" onClick={async () => { try { setPhoneCodeError(''); setPhoneCodeSent(true); await request('/api/profile/me/phone-verification', { method: 'POST', body: JSON.stringify({ countryCode: phoneCountry, phone: profile.phone }) }); notify('Код підтвердження виведено в термінал бекенду') } catch (error) { setPhoneCodeSent(false); setMessage((error as Error).message) } }}>Підтвердити телефон</button></div>}{phoneCodeSent && <div className="verification-popup-inline"><input value={phoneCode} onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6-значний код" /><button type="button" className="outline-button compact" disabled={phoneCode.length !== 6} onClick={async () => { try { await request('/api/profile/me/phone-verification/confirm', { method: 'POST', body: JSON.stringify({ code: phoneCode }) }); setPhoneCodeSent(false); setPhoneCode(''); setEditingPhone(false); notify('Телефон підтверджено') } catch (error) { setPhoneCodeError((error as Error).message) } }}>Підтвердити</button><ResendCodeButton onResend={() => request('/api/profile/me/phone-verification', { method: 'POST', body: JSON.stringify({ countryCode: phoneCountry, phone: profile.phone }) })} />{phoneCodeError && <span className="field-error">{phoneCodeError}</span>}</div>}</label>
            <label className={`email-field ${profile.emailVerified ? 'email-verified' : 'email-unverified'} ${editingEmail ? 'editor-popup' : ''}`}>Електронна пошта <span className="email-status">({profile.emailVerified ? 'підтверджена' : 'не підтверджена'})</span><div className="phone-display"><input name="email" type="email" value={editingEmail ? emailDraft : (profile.email ?? '')} maxLength={254} readOnly={!editingEmail} autoFocus={editingEmail} onChange={(event) => setEmailDraft(event.target.value)} />{!editingEmail && <button type="button" className="avatar-edit inline-edit" onClick={() => openEditor('email')}>✎</button>}</div>{editingEmail && <button type="button" className="modal-close" onClick={() => setEditingEmail(false)}>×</button>}{editingEmail && emailDraft.trim().toLowerCase() !== (profile.email ?? '').toLowerCase() && <button type="button" className="outline-button compact" onClick={async () => { try { await request('/api/profile/me', { method: 'PATCH', body: JSON.stringify({ email: emailDraft }) }); await request('/api/profile/me/email-verification', { method: 'POST', body: JSON.stringify({ email: emailDraft }) }); setEmailCodeSent(true); notify('Код підтвердження виведено в термінал бекенду') } catch (error) { setMessage((error as Error).message) } }}>{emailCodeSent ? 'Надіслати повторно' : 'Підтвердити email'}</button>}{emailCodeSent && <div className="verification-popup-inline"><input value={emailCode} onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" placeholder="6-значний код" /><button type="button" className="outline-button compact" disabled={emailCode.length !== 6} onClick={async () => { try { await request('/api/profile/me/email-verification/confirm', { method: 'POST', body: JSON.stringify({ code: emailCode }) }); setEmailCodeSent(false); setEmailCode(''); setEditingEmail(false); const result = await request('/api/profile/me'); setProfile(result.profile); setEmailDraft(result.profile.email ?? ''); notify('Email підтверджено') } catch (error) { setMessage((error as Error).message) } }}>Підтвердити код</button><ResendCodeButton onResend={() => request('/api/profile/me/email-verification', { method: 'POST', body: JSON.stringify({ email: emailDraft }) })} /></div>}</label>
            <div className={`password-change ${editingPassword ? 'editor-popup' : ''}`}><label>Пароль<div className="phone-display"><input type="password" value="••••••••••••" readOnly aria-label="Поточний пароль прихований" /><button type="button" className="avatar-edit inline-edit" onClick={() => openEditor('password')}>✎</button></div></label>{editingPassword && <div className="password-editor"><button type="button" className="modal-close" onClick={() => setEditingPassword(false)}>×</button><div className="password-current-row"><PasswordInput name="currentPassword" placeholder="Поточний пароль" autoComplete="current-password" /><a href="/?reset-password">Забув пароль</a></div><PasswordInput name="newPassword" placeholder="Новий пароль" autoComplete="new-password" minLength={12} /><PasswordInput name="passwordConfirmation" placeholder="Підтвердження нового паролю" autoComplete="new-password" minLength={12} /><button type="button" className="outline-button compact" onClick={async (event) => { const box = event.currentTarget.parentElement; const currentPassword = (box?.querySelector('[name=currentPassword]') as HTMLInputElement)?.value; const newPassword = (box?.querySelector('[name=newPassword]') as HTMLInputElement)?.value; const confirmation = (box?.querySelector('[name=passwordConfirmation]') as HTMLInputElement)?.value; try { await request('/api/profile/me/password', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword, confirmation }) }); setEditingPassword(false); setPasswordMessage('Пароль змінено') } catch (error) { setPasswordMessage((error as Error).message) } }}>Змінити пароль</button>{passwordMessage && <span className="field-error">{passwordMessage}</span>}</div>}</div>
            <div className="field-row">
                <label>Нікнейм<input name="nickname" defaultValue={profile.nickname ?? ''} maxLength={50} /></label>
            </div>
            <label>Про себе<textarea name="bio" defaultValue={profile.bio ?? ''} rows={3} maxLength={500} placeholder="Розкажіть про свою ферму або господарство" /></label>
            <div className="field-row">
                <label>Резервна електронна пошта<input name="recoveryEmail" type="email" defaultValue={profile.recoveryEmail ?? ''} /></label>
            </div>
            <ProfileLocationFields profile={profile} onChange={(patch) => setProfile((current) => ({ ...current, ...patch }))} onBusyChange={setLocationBusy} />
            <div className="profile-privacy">
                <strong>Видимість телефону</strong>
                <select value={visibility} onChange={(event) => setVisibility(event.target.value)}><option value="private">Не видимий нікому</option><option value="authenticated">Лише авторизованим користувачам</option><option value="public">Видимий усім</option></select>
                <label className="consent-row"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> Підтверджую згоду на розкриття номера телефону</label>
                <button type="button" className="outline-button" onClick={savePrivacy}>Зберегти приватність</button>
            </div>
            {message && <p className="form-error">{message}</p>}
            <div className="field-row"><button className="primary-button" disabled={busy || locationBusy}>{busy ? 'Збереження…' : 'Зберегти профіль'}</button><button type="button" className="outline-button" onClick={logout}>Вийти з акаунта</button></div>
        </form>
        <LoginMethods onPasswordStatus={setHasPassword} />
    </section>
}

function VerifyEmail() {
    const [message, setMessage] = useState('Натисніть кнопку, щоб підтвердити електронну пошту.')
    const [busy, setBusy] = useState(false)
    const [done, setDone] = useState(false)
    const token = useRef(new URLSearchParams(window.location.search).get('token') ?? '')
    useEffect(() => { window.history.replaceState({}, '', '/verify-email') }, [])
    return <main className="auth-page"><section className="auth-card"><h2>Підтвердження пошти</h2><p role="status">{message}</p>{!done && <button className="primary-button" disabled={busy || !token.current} onClick={async () => { setBusy(true); try { await request('/api/auth/confirm-email', { method: 'POST', body: JSON.stringify({ token: token.current }) }); setDone(true); setMessage('Електронну пошту підтверджено.') } catch (error) { setMessage((error as Error).message) } finally { setBusy(false) } }}>Підтвердіть пошту</button>}<a href="/">До кабінету / входу</a></section></main>
}

export default App
