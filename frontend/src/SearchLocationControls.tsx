import { useCallback, useEffect, useRef, useState } from 'react'
import AddressInput from './AddressInput'
import SettlementSearchInput from './SettlementSearchInput'
import { findSettlements, matchesSettlement, resolveSettlement, type SelectedSettlement } from './settlement-model'
import { validCoordinates, type AddressValue, type Coordinates } from './address-model'
import { CITIES, CITY_KEY, normalizeCity, parseIpCity, savedSearchCity, type HomeCity } from './search-location-model'

type Request = (path: string, options?: RequestInit) => Promise<any>
async function geocode(query: string, reverse?: Coordinates) {
    const apiKey = import.meta.env.VITE_HERE_API_KEY
    if (!apiKey) return null
    const params = new URLSearchParams({ lang: 'uk-UA', apiKey, limit: '1' })
    if (reverse) params.set('at', `${reverse.latitude},${reverse.longitude}`)
    else { params.set('q', query); params.set('in', 'countryCode:UKR') }
    const response = await fetch(`https://${reverse ? 'revgeocode' : 'geocode'}.search.hereapi.com/v1/${reverse ? 'revgeocode' : 'geocode'}?${params}`, { signal: AbortSignal.timeout(10000), credentials: 'omit', referrerPolicy: 'no-referrer' })
    return response.ok ? (await response.json()).items?.[0] ?? null : null
}
async function resolveCity(name: string, fallback?: Coordinates, settlement?: SelectedSettlement | null): Promise<HomeCity | null> {
    if (settlement) {
        try {
            const resolved = validCoordinates(settlement.coordinates) ? settlement : await resolveSettlement(settlement)
            if (resolved.coordinates) return { name: settlement.name, ...resolved.coordinates, settlement: resolved }
        } catch { /* An already confirmed address remains a valid local origin. */ }
        return fallback ? { name: settlement.name, ...fallback, settlement, privateOrigin: true } : null
    }
    const known = CITIES.find(city => normalizeCity(city.name) === normalizeCity(name))
    if (known) return known
    try {
        const item = await geocode(name)
        if (item?.position) return { name: item.address?.city || name, latitude: item.position.lat, longitude: item.position.lng }
    } catch { /* A manually confirmed address can still supply the centre. */ }
    return fallback ? { name, ...fallback, privateOrigin: true } : null
}
let ipLookup: Promise<HomeCity | null> | undefined
export function lookupIpCity() {
    return ipLookup ??= fetch('https://api.ipapi.is/', { signal: AbortSignal.timeout(6000), credentials: 'omit', referrerPolicy: 'no-referrer' })
        .then(response => response.ok ? response.json() : null).then(parseIpCity).catch(() => null)
}

export function useSearchLocation(request: Request, userId?: string, initialCity?: HomeCity, ready = true, preserveArea = false, restoredPoint?: Coordinates | null, restoreNearby = false, restoredCity?: HomeCity | null) {
    const [city, setCity] = useState<HomeCity | null>(() => preserveArea ? null : restoredCity !== undefined ? restoredCity : initialCity ?? savedSearchCity())
    const [address, setAddress] = useState<AddressValue>({ address: restoredPoint ? 'Точка пошуку' : '', city: city?.name ?? '', coordinates: validCoordinates(restoredPoint) ? restoredPoint : null })
    const [busy, setBusy] = useState(false)
    const [addressBusy, setAddressBusy] = useState(false)
    const [message, setMessage] = useState('')
    const [suggestion, setSuggestion] = useState<HomeCity | null>(null)
    const operation = useRef(0)
    const addressBusyChanged = useCallback((value: boolean) => {
        if (value) { operation.current++; setBusy(false) }
        setAddressBusy(value)
    }, [])
    const cityRef = useRef<HomeCity | null>(city); cityRef.current = city
    const remember = (next: HomeCity | null) => { try { if (next && !next.privateOrigin) localStorage.setItem(CITY_KEY, JSON.stringify(next)); else localStorage.removeItem(CITY_KEY) } catch { /* Optional storage. */ } }
    useEffect(() => {
        const version = ++operation.current
        const savedCity = savedSearchCity()
        const fallback = preserveArea ? null : restoredCity !== undefined ? restoredCity : initialCity ?? savedCity
        const preserveSelectedCity = !preserveArea && Boolean(fallback)
        setCity(fallback); setAddress({ address: restoredPoint ? 'Точка пошуку' : '', city: fallback?.name ?? '', settlement: initialCity?.settlement, coordinates: validCoordinates(restoredPoint) ? restoredPoint : !restoreNearby && initialCity ? { latitude: initialCity.latitude, longitude: initialCity.longitude } : null }); setSuggestion(null)
        setBusy(true); setMessage('')
        if (!ready) return () => { operation.current++ }
        if (initialCity && !preserveArea) { setBusy(false); return () => { operation.current++ } }
        const current = () => version === operation.current
        const load = async () => {
            if (userId) {
                try {
                    const { profile } = await request('/api/profile/me')
                    if (!current()) return
                    const base = profile.mapLocation?.mode !== 'approximate' ? { latitude: Number(profile.mapLocation?.latitude), longitude: Number(profile.mapLocation?.longitude) } : null
                    if (profile.mapLocation?.latitude != null && profile.mapLocation?.longitude != null && validCoordinates(base)) {
                        const name = profile.settlement?.name || profile.location || ''
                        const next = { name, ...base, settlement: profile.settlement ?? null }
                        if (!preserveArea && !preserveSelectedCity && !restoreNearby) setCity(next)
                        if (!restoreNearby) setAddress({ address: 'Базова точка профілю', city: name, settlement: profile.settlement ?? null, coordinates: base })
                        if (!restoreNearby) setMessage('Базова точка профілю. Зміни тут діють лише для пошуку.')
                        return
                    }
                    if (profile.location && !preserveArea && !preserveSelectedCity && !restoreNearby) {
                        const next = await resolveCity(profile.location, undefined, profile.settlement)
                        if (next && current()) { setCity(next); if (!restoreNearby) setAddress({ address: '', city: next.name, coordinates: null }); return }
                    }
                } catch { if (current()) setMessage('Не вдалося завантажити адресу профілю. Можна обрати її для пошуку вручну.') }
            }
            if (!initialCity && !savedSearchCity()) {
                const candidate = await lookupIpCity()
                const localized = candidate ? await resolveCity(candidate.name, candidate) : null
                if (localized && current()) setSuggestion(localized)
            }
        }
        load().finally(() => { if (current()) setBusy(false) })
        return () => { operation.current++ }
    }, [userId, initialCity?.name, initialCity?.latitude, initialCity?.longitude, ready, preserveArea])
    const chooseCity = (next: HomeCity | null) => {
        operation.current++; setBusy(false); setSuggestion(null); setCity(next); remember(next)
        setAddress({ address: '', city: next?.name ?? '', settlement: next?.settlement, coordinates: null }); setMessage(next ? 'Населений пункт змінено лише для пошуку. Оберіть адресу для пошуку поруч.' : 'Населений пункт не обрано — пошук відбуватиметься по всій Україні.')
    }
    const cancelPendingLocation = () => { operation.current++; setBusy(false) }
    const changeAddress = async (next: AddressValue) => {
        const version = ++operation.current
        setBusy(true); setSuggestion(null); setAddress(next)
        const nextCity = await resolveCity(next.city, next.coordinates ?? undefined, next.settlement)
        if (version !== operation.current) return
        if (nextCity) { setCity(nextCity); remember(nextCity) }
        setBusy(false); setMessage(validCoordinates(next.coordinates) ? 'Будиночок — ваша адреса пошуку. Профіль не змінено.' : 'Не вдалося визначити точку адреси. Поставте точку на мапі або натисніть «Моє місце».')
    }
    const choosePoint = (coordinates: Coordinates) => {
        if (!validCoordinates(coordinates)) return
        operation.current++
        setBusy(false); setSuggestion(null)
        setAddress({ address: 'Точка на мапі', city: '', coordinates })
        setMessage('Точку пошуку встановлено. Оберіть радіус і натисніть «Знайти поруч». Профіль не змінено.')
    }
    const locate = () => {
        const version = ++operation.current
        setSuggestion(null)
        if (!navigator.geolocation) { setBusy(false); setMessage('Геолокація недоступна. Оберіть адресу вручну.'); return }
        setBusy(true); setMessage('')
        navigator.geolocation.getCurrentPosition(async position => {
            const coordinates = { latitude: position.coords.latitude, longitude: position.coords.longitude }
            let item = null
            try { item = await geocode('', coordinates) } catch { /* GPS point remains usable. */ }
            let nextCity = cityRef.current
            if (item?.address) {
                try {
                    const matches = (await findSettlements(item.address.district || item.address.city || '')).filter(candidate => matchesSettlement(item, candidate))
                    if (matches.length === 1) nextCity = await resolveCity(matches[0].name, coordinates, matches[0])
                } catch { /* Preserve GPS coordinates; do not substitute a different settlement. */ }
            }
            if (version !== operation.current) return
            if (nextCity) { setCity(nextCity); remember(nextCity) }
            setAddress({ address: item?.address?.label || 'Моє поточне місце', city: nextCity?.name || cityRef.current?.name || '', settlement: nextCity?.settlement, coordinates })
            setBusy(false); setMessage(item ? 'Будиночок встановлено за вашим поточним місцем.' : 'Точку визначено. Перевірте місто пошуку: адресу визначити не вдалося.')
        }, () => { if (version === operation.current) { setBusy(false); setMessage('Не вдалося визначити місце. Оберіть адресу вручну.') } }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 })
    }
    return { city, address, busy: busy || addressBusy, message, suggestion, chooseCity, cancelPendingLocation, changeAddress, choosePoint, locate, setAddressBusy: addressBusyChanged, dismissSuggestion: () => setSuggestion(null) }
}

export default function SearchLocationControls({ location, nearbyRadius, setNearbyRadius, onNearby, nearbyDisabled, nearbyTitle, hideCity = false, pickingPoint = false, onPickPoint }: { location: ReturnType<typeof useSearchLocation>; nearbyRadius: number; setNearbyRadius: (value: number) => void; onNearby: () => void; nearbyDisabled: boolean; nearbyTitle: string; hideCity?: boolean; pickingPoint?: boolean; onPickPoint?: () => void }) {
    const { city, address, busy, message, suggestion } = location
    const [addressRequest, setAddressRequest] = useState(0)
    const [nearbyMessage, setNearbyMessage] = useState('')
    const findNearby = () => {
        if (!validCoordinates(address.coordinates)) {
            setNearbyMessage('Оберіть адресу й застосуйте її, потім натисніть «Знайти поруч». Або скористайтеся кнопкою «Моє місце».')
            setAddressRequest(value => value + 1)
            return
        }
        setNearbyMessage(''); onNearby()
    }
    return <div className={'map-location-group ' + (hideCity ? 'hide-city' : '')}>
        <div className="map-city-controls">
            <label className="map-search-radius map-nearby-radius"><span>Радіус: <b>{nearbyRadius} км</b></span><input type="range" min="1" max="20" step="1" value={nearbyRadius} onChange={(event) => setNearbyRadius(Number(event.target.value))} /></label>
            {!hideCity && <SettlementSearchInput value={city} onChange={location.chooseCity} onSelectStart={location.cancelPendingLocation} />}
            <div className="map-search-address"><span>Адреса пошуку</span><AddressInput value={address} onChange={location.changeAddress} onBusyChange={location.setAddressBusy} name="searchAddress" openRequest={addressRequest} /></div>
            <button type="button" className="outline-button" onClick={location.locate} disabled={busy}>{busy ? 'Визначаємо…' : '⌖ Моє місце'}</button>
            {onPickPoint && <button type="button" className="outline-button" onClick={onPickPoint} disabled={busy} aria-pressed={pickingPoint}>{pickingPoint ? 'Скасувати вибір точки' : 'Поставити точку на мапі'}</button>}
            <button type="button" className="primary-button compact map-nearby-button map-nearby-action" disabled={busy || (nearbyDisabled && validCoordinates(address.coordinates))} title={nearbyTitle} onClick={findNearby}>Знайти поруч</button>
        </div>
        {pickingPoint && <p className="map-search-hint" role="status">Натисніть на потрібне місце на мапі нижче. Escape — скасувати.</p>}
        {suggestion && <div className="map-city-suggestion" role="status">Ваше місто — {suggestion.name}? <small>Приблизно за IP · ipapi.is</small><button type="button" onClick={() => location.chooseCity(suggestion)}>Так</button><button type="button" onClick={location.dismissSuggestion}>Ні, оберу вручну</button></div>}
        {message && <p className="map-search-hint" role="status">{message}</p>}
        {nearbyMessage && !validCoordinates(address.coordinates) && <p className="map-search-hint" role="status">{nearbyMessage}</p>}
    </div>
}
