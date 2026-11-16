import { useEffect, useRef, useState } from 'react'
import AddressInput from './AddressInput'
import LocationPointPicker from './LocationPointPicker'
import SettlementPicker from './SettlementPicker'
import { validCoordinates, type AddressValue, type ListingMapLocationMode } from './address-model'
import { FieldError } from './ListingFields'
import { findSettlements, hereRequest, matchesSettlement, settlementType } from './settlement-model'

type ProfileLocation = { location?: string | null; settlement?: AddressValue['settlement']; addressSettlement?: AddressValue['settlement']; addressCoordinates?: AddressValue['coordinates']; mapLocation?: { mode?: string; latitude?: number | null; longitude?: number | null } }

export function listingLocationLabel(value: AddressValue): string {
    const settlement = value.settlement
    if (settlement) return [settlement.region, `${settlementType(settlement)} ${settlement.name}`].filter(Boolean).join(', ')
    return value.city.trim()
}

export function LocationPrivacyControl({ value, onChange }: { value: AddressValue; onChange: (value: AddressValue) => void }) {
    return <div className="listing-location-privacy">
        <p className="listing-location-note">Оберіть місце, яке ви дозволяєте бачити іншим користувачам. Для приватності рекомендуємо не вказувати домашню адресу. Можна обрати зручний орієнтир поблизу.</p>
        <label className="consent-row"><input type="checkbox" checked={value.publicLocationConfirmed === true} disabled={!validCoordinates(value.coordinates)} onChange={event => onChange({ ...value, publicLocationConfirmed: event.target.checked })} />Дозволяю показувати вибрану точку іншим</label>
        <label className="consent-row"><input type="checkbox" checked={value.showExactLocation === true} onChange={event => onChange({ ...value, showExactLocation: event.target.checked })} />Показувати точне місце</label>
        <p className="listing-location-note">{value.showExactLocation ? 'Використовуйте для магазину, торгової точки чи іншого місця, точне розташування якого ви бажаєте опублікувати.' : 'Інші користувачі бачитимуть вибраний вами орієнтир на карті.'}</p>
    </div>
}

export default function ListingLocationFields({ value, onChange, request, error, onBusyChange, onDisplayLabelChange, hidePrivacy = false }: {
    value: AddressValue; onChange: (value: AddressValue) => void
    request: (path: string, options?: RequestInit) => Promise<any>; error?: string; onBusyChange?: (busy: boolean) => void; onDisplayLabelChange?: (label: string) => void; hidePrivacy?: boolean
}) {
    const [busy, setBusy] = useState(false)
    const [addressBusy, setAddressBusy] = useState(false)
    const [message, setMessage] = useState('')
    const [pinLabel, setPinLabel] = useState('')
    const pinLookup = useRef<AbortController | null>(null)
    const profileLookup = useRef(0)
    const valueRef = useRef(value)
    valueRef.current = value
    const mode: ListingMapLocationMode = value.mapLocationMode ?? 'profile'
    const displayLabel = mode === 'pin' && pinLabel ? pinLabel : listingLocationLabel(value)
    const change = (next: AddressValue) => { onChange(next); setMessage('') }
    const applyProfileLocation = async () => {
        const current = ++profileLookup.current
        setBusy(true); setMessage('')
        try {
            const { profile } = await request('/api/profile/me') as { profile: ProfileLocation }
            if (current !== profileLookup.current) return
            const mapCandidate = profile.mapLocation?.latitude != null && profile.mapLocation.longitude != null ? { latitude: Number(profile.mapLocation.latitude), longitude: Number(profile.mapLocation.longitude) } : null
            const profilePoint = validCoordinates(mapCandidate) ? mapCandidate : validCoordinates(profile.addressCoordinates) ? profile.addressCoordinates : null
            const settlement = profile.mapLocation?.mode && profile.mapLocation.mode !== 'approximate' ? profile.settlement ?? profile.addressSettlement : profile.addressSettlement ?? profile.settlement
            change({ ...value, city: settlement?.name ?? profile.location ?? '', settlement, publicSettlement: null, confirmPublicCity: false, coordinates: profilePoint, publicLocationConfirmed: false, mapLocationMode: 'profile' })
            if (!profilePoint) setMessage('У профілі ще не визначено місце. Оберіть точку або адресу для цього оголошення.')
        } catch { if (current === profileLookup.current) setMessage('Не вдалося завантажити місце з профілю.') }
        finally { if (current === profileLookup.current) setBusy(false) }
    }
    useEffect(() => { onBusyChange?.(busy || addressBusy); return () => onBusyChange?.(false) }, [busy, addressBusy, onBusyChange])
    useEffect(() => { onDisplayLabelChange?.(displayLabel) }, [displayLabel, onDisplayLabelChange])
    useEffect(() => () => { pinLookup.current?.abort(); profileLookup.current++ }, [])
    useEffect(() => { if (!value.mapLocationMode) void applyProfileLocation() }, [])
    const setMode = (nextMode: ListingMapLocationMode) => {
        pinLookup.current?.abort()
        setPinLabel('')
        if (nextMode === 'profile') { void applyProfileLocation(); return }
        profileLookup.current++
        setBusy(false)
        change({ ...value, mapLocationMode: nextMode })
    }
    const setPoint = (coordinates: AddressValue['coordinates']) => {
        change({ ...value, coordinates, publicSettlement: null, confirmPublicCity: false, mapLocationMode: 'pin', publicLocationConfirmed: true })
        pinLookup.current?.abort()
        if (!validCoordinates(coordinates)) { setPinLabel(''); return }
        const controller = new AbortController()
        pinLookup.current = controller
        setPinLabel('Визначаємо населений пункт…')
        void hereRequest('revgeocode', { at: `${coordinates.latitude},${coordinates.longitude}`, limit: '1' }, controller.signal)
            .then(async items => {
                if (controller.signal.aborted) return
                const address = items[0]?.address
                setPinLabel([address?.state, address?.city || address?.district].filter(Boolean).join(', ') || 'вибрана точка на мапі')
                const names = [address?.district, address?.city].filter((name): name is string => Boolean(name))
                const candidates = (await Promise.all(names.map(name => findSettlements(name, controller.signal)))).flat()
                const matches = candidates.filter((candidate, index) => candidates.findIndex(other => other.code === candidate.code) === index && matchesSettlement(items[0], candidate))
                if (!controller.signal.aborted && matches.length === 1) onChange({ ...valueRef.current, publicSettlement: matches[0] })
            })
            .catch(() => { if (!controller.signal.aborted) setPinLabel('вибрана точка на мапі') })
    }
    return <fieldset className="listing-section" data-guide="listing-location" disabled={busy}><legend>Місце оголошення на мапі</legend>
        <label>Місце цього оголошення<select value={mode} onChange={(event) => setMode(event.target.value as ListingMapLocationMode)}><option value="profile">Використати місце з профілю</option><option value="pin">Обрати точку на мапі</option><option value="address">Обрати адресу вручну</option></select></label>
        {displayLabel && <p className="listing-location-note" role="status"><strong>Місце: {displayLabel}</strong></p>}
        {mode === 'profile' && <p className="listing-location-note">Використовується вибране місце з профілю. Точність показу для цього оголошення обирається окремо.</p>}
        {mode === 'pin' && <p className="listing-location-note">Натисніть на мапу або перетягніть позначку до потрібного місця. Саме цю точку побачать інші.</p>}
        {mode === 'address' && <><p className="listing-location-note">Виберіть адресу для визначення точки. Текст адреси не показуватиметься в оголошенні.</p><AddressInput value={{ ...value, mapLocationMode: 'address' }} onChange={(next) => change({ ...next, mapLocationMode: 'address', showExactLocation: value.showExactLocation, publicSettlement: next.settlement ?? null, confirmPublicCity: false, publicLocationConfirmed: false })} onBusyChange={setAddressBusy} name="address" /></>}
        <LocationPointPicker point={value.coordinates} onChange={setPoint} />
        <p className="listing-location-note">Підтвердьте населений пункт вибраного публічного орієнтира. Він не змінює адресу доставки.</p>
        <SettlementPicker label="Публічний населений пункт" value={value.publicSettlement ?? null} onChange={publicSettlement => { pinLookup.current?.abort(); change({ ...value, publicSettlement, confirmPublicCity: false }) }} />
        {value.publicSettlement && <label className="consent-row"><input type="checkbox" checked={value.confirmPublicCity === true} onChange={event => change({ ...value, confirmPublicCity: event.target.checked })} />Якщо автоматично визначити місто неможливо, я підтверджую його самостійно. Адміністративні межі при цьому не перевірені.</label>}
        {!hidePrivacy && <LocationPrivacyControl value={value} onChange={change} />}
        <p className="listing-location-note" role="status">{busy ? 'Завантажуємо місце профілю…' : validCoordinates(value.coordinates) ? '✓ Точку для мапи визначено' : 'Оберіть місце для мапи.'}</p>
        {message && <p className="listing-location-note" role="status">{message}</p>}<FieldError message={error} />
    </fieldset>
}
