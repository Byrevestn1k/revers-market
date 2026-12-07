import { useEffect, useRef, useState } from 'react'
import { validCoordinates, type AddressValue, type Coordinates } from './address-model'
import SettlementPicker from './SettlementPicker'
import { findSettlements, hereRequest, joinHouseNumber, matchesHouseNumber, normalizeHouseNumber, splitHouseNumber, matchesSettlement, matchesStreet, normalizePlace, resolveSettlement, savedAddressParts, searchStreets, settlementLabel, type HereItem, type SelectedSettlement, type Settlement } from './settlement-model'
import './listing-ui.css'

type Props = { initialValue?: string; value?: AddressValue; onChange?: (value: AddressValue) => void; onBusyChange?: (busy: boolean) => void; name?: string; requireStreet?: boolean; openRequest?: number; allowApproximate?: boolean }
export default function AddressInput({ initialValue = '', value, onChange, onBusyChange, name = 'exactAddress', requireStreet = true, openRequest = 0, allowApproximate = false }: Props) {
    const [saved, setSaved] = useState(initialValue)
    const [open, setOpen] = useState(false)
    const [selected, setSelected] = useState<SelectedSettlement | null>(null)
    const [street, setStreet] = useState('')
    const [house, setHouse] = useState('')
    const [letter, setLetter] = useState('')
    const houseNumber = joinHouseNumber(house, letter)
    const [streetChosen, setStreetChosen] = useState(false)
    const [streetResults, setStreetResults] = useState<HereItem[]>([])
    const [houseResults, setHouseResults] = useState<HereItem[]>([])
    const [chosenHouse, setChosenHouse] = useState<HereItem | null>(null)
    const [error, setError] = useState('')
    const [busy, setBusy] = useState(false)
    const [unconfirmed, setUnconfirmed] = useState(false)
    const editButton = useRef<HTMLButtonElement>(null)
    const popup = useRef<HTMLDivElement>(null)
    const operation = useRef(0)
    const committed = value ? value.address || value.city : saved
    useEffect(() => setSaved(initialValue), [initialValue])
    useEffect(() => { onBusyChange?.(busy); return () => onBusyChange?.(false) }, [busy, onBusyChange])
    useEffect(() => () => { operation.current++ }, [])
    const close = () => { operation.current++; setOpen(false); setBusy(false); editButton.current?.focus() }
    useEffect(() => {
        if (!open) return
        popup.current?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus()
        const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
        window.addEventListener('keydown', escape)
        return () => window.removeEventListener('keydown', escape)
    }, [open])
    useEffect(() => {
        if (!open || !selected || streetChosen || !street.trim()) { setStreetResults([]); return }
        const controller = new AbortController()
        setStreetResults([])
        const timer = window.setTimeout(async () => {
            try {
                const items = await searchStreets(selected, street, controller.signal)
                if (!controller.signal.aborted) {
                    setStreetResults(items)
                    setError(items.length ? '' : 'Вулиць не знайдено. Введіть ще кілька літер або змініть початок назви.')
                }
            } catch { if (!controller.signal.aborted) setError('Підказки вулиць недоступні. Вулицю можна ввести вручну.') }
        }, 300)
        return () => { clearTimeout(timer); controller.abort() }
    }, [open, selected, street, streetChosen])
    useEffect(() => {
        if (!open || !selected || !street.trim() || !house.trim()) { setHouseResults([]); return }
        const controller = new AbortController()
        const timer = window.setTimeout(() => {
            const parameters: Record<string, string> = { q: [selected.name, street.trim(), normalizeHouseNumber(houseNumber), selected.region].filter(Boolean).join(', '), in: 'countryCode:UKR', types: 'houseNumber', limit: '10' }
            if (selected.coordinates) parameters.at = `${selected.coordinates.latitude},${selected.coordinates.longitude}`
            void hereRequest('autocomplete', parameters, controller.signal).then(items => {
                if (!controller.signal.aborted) setHouseResults(items.filter(item => item.resultType === 'houseNumber' && matchesSettlement(item, selected) && matchesStreet(item.address?.street, street) && matchesHouseNumber(item.address?.houseNumber, houseNumber)))
            }).catch(() => { if (!controller.signal.aborted) setHouseResults([]) })
        }, 350)
        return () => { clearTimeout(timer); controller.abort() }
    }, [open, selected, street, houseNumber])
    const begin = () => {
        operation.current++
        const parts = savedAddressParts(value?.address || '', value?.settlement)
        setSelected(value?.settlement ?? null)
        const houseParts = splitHouseNumber(parts.house)
        setStreet(parts.street); setHouse(houseParts.number); setLetter(houseParts.letter)
        setStreetChosen(false); setStreetResults([]); setChosenHouse(null); setError(''); setUnconfirmed(false); setOpen(true)
        if (value?.settlement && !value.settlement.hereId) {
            const current = operation.current
            setBusy(true)
            resolveSettlement(value.settlement).then(resolved => { if (current === operation.current) setSelected(resolved) })
                .catch(error => { if (current === operation.current) setError(error.message) })
                .finally(() => { if (current === operation.current) setBusy(false) })
        }
    }
    const choose = async (item: Settlement | null) => {
        const current = ++operation.current
        setSelected(item); setStreet(''); setHouse(''); setLetter(''); setChosenHouse(null); setStreetChosen(false); setStreetResults([]); setError(''); setUnconfirmed(false)
        if (!item) return
        setBusy(true)
        try { const resolved = await resolveSettlement(item); if (current === operation.current) setSelected(resolved) }
        catch (error) { if (current === operation.current) setError((error as Error).message) }
        finally { if (current === operation.current) setBusy(false) }
    }
    useEffect(() => { if (openRequest) begin() }, [openRequest])
    const saveAddress = (coordinates: Coordinates | null) => {
        if (!selected || (requireStreet && (!street.trim() || !house.trim()))) return
        const address = street.trim() ? [selected.name, street.trim(), houseNumber, selected.district, selected.region].filter(Boolean).join(', ') : ''
        const next: AddressValue = { address, city: selected.name, settlement: selected, coordinates: validCoordinates(coordinates) ? coordinates : null, addressVisibility: value?.addressVisibility ?? 'private', addressVisibilityConsent: value?.addressVisibilityConsent ?? false }
        setSaved(address || selected.name); onChange?.(next); close()
    }
    const apply = async () => {
        if (!selected || busy || (requireStreet && (!street.trim() || !house.trim()))) return
        const current = ++operation.current
        setBusy(true); setError(''); setStreetResults([])
        const address = [selected.name, street.trim(), houseNumber, selected.district, selected.region].filter(Boolean).join(', ')
        let coordinates: Coordinates | null = !street.trim() ? selected.coordinates ?? null : address === value?.address ? value.coordinates : null
        if (street.trim()) {
            try {
                if (allowApproximate && chosenHouse?.houseNumberType === 'interpolated' && matchesHouseNumber(chosenHouse.address?.houseNumber, houseNumber)) {
                    const [item] = await hereRequest('lookup', { id: chosenHouse.id })
                    if (!item?.position || item.resultType !== 'houseNumber' || item.houseNumberType !== 'interpolated' || !matchesSettlement(item, selected) || !matchesStreet(item.address?.street, street) || !matchesHouseNumber(item.address?.houseNumber, houseNumber) || !validCoordinates({ latitude: item.position.lat, longitude: item.position.lng })) throw new Error('Не вдалося підтвердити приблизну точку саме цієї адреси. Оберіть точку вручну на мапі.')
                    if (current !== operation.current) return
                    saveAddress({ latitude: item.position.lat, longitude: item.position.lng })
                    return
                }
                if (!selected.hereId) {
                    const siblings = await findSettlements(selected.name)
                    if (siblings.some(other => other.code !== selected.code && normalizePlace(other.name) === normalizePlace(selected.name) && other.region === selected.region && (other.district === selected.district || selected.type === 'city'))) throw new Error('HERE не розрізняє ці однойменні пункти. Адресу можна зберегти без автоматичної точки та вказати координати вручну.')
                }
                const hereAddress = [selected.name, street.trim(), normalizeHouseNumber(houseNumber), selected.type === 'city' ? '' : selected.hereDistrict || selected.district, selected.region].filter(Boolean).join(', ')
                const parameters: Record<string, string> = { q: hereAddress, in: 'countryCode:UKR', limit: '20' }
                if (selected.coordinates) parameters.at = `${selected.coordinates.latitude},${selected.coordinates.longitude}`
                const items = await hereRequest('geocode', parameters)
                const matches = items.filter(item => item.position && validCoordinates({ latitude: item.position.lat, longitude: item.position.lng }) && matchesSettlement(item, selected) && matchesStreet(item.address?.street, street) && (house.trim() ? item.resultType === 'houseNumber' && item.houseNumberType === 'PA' && (item.scoring?.fieldScore?.houseNumber ?? 1) === 1 && matchesHouseNumber(item.address?.houseNumber, houseNumber) : item.resultType === 'street'))
                if (matches.length === 1) coordinates = { latitude: matches[0].position!.lat, longitude: matches[0].position!.lng }
                else throw new Error('Точну адресу не підтверджено. Збережіть адресу без координат і поставте точку вручну на мапі.')
            } catch (error) {
                if (current === operation.current) { setError((error as Error).message); setUnconfirmed(true); setBusy(false) }
                return
            }
        }
        if (current !== operation.current) return
        saveAddress(coordinates)
    }
    return <div className="address-editor"><input type="hidden" name={name} value={value?.address ?? saved} />
        <div className="address-display"><input value={committed} readOnly placeholder="Оберіть населений пункт та адресу" aria-label="Обрана адреса" /><button ref={editButton} type="button" className="outline-button compact" onClick={begin}>{committed ? 'Змінити адресу' : 'Обрати адресу'}</button></div>
        {open && <div className="address-dialog-backdrop" onMouseDown={close}><div ref={popup} className="address-popup" role="dialog" aria-modal="true" aria-label="Вибір адреси" onMouseDown={event => event.stopPropagation()}>
            <button type="button" className="modal-close" aria-label="Закрити адресу" onClick={close}>×</button><strong>Вибір адреси</strong>
            <p>{requireStreet ? 'Оберіть населений пункт, вулицю та будинок.' : 'Оберіть населений пункт. Вулиця й будинок допоможуть точніше визначити місце на мапі.'}</p>
            <SettlementPicker value={selected} legacyName={value?.city ?? ''} onChange={choose} disabled={busy} />
            <div className="address-street-row"><label>Вулиця<input value={street} disabled={busy || !selected} maxLength={200} autoComplete="off" placeholder="Назва вулиці" onKeyDown={event => { if (event.key === 'Enter') event.preventDefault() }} onChange={event => { operation.current++; setChosenHouse(null); setStreet(event.target.value); setHouse(''); setLetter(''); setStreetChosen(false); setStreetResults([]); setError('') }} />
                {streetResults.length > 0 && <div className="address-results">{streetResults.map(item => <button type="button" key={item.id} onClick={() => { setChosenHouse(null); setStreet(item.address?.street || item.title); setStreetChosen(true); setStreetResults([]) }}><b>{item.address?.street || item.title}</b><small>{selected && settlementLabel(selected)}</small></button>)}</div>}
            </label><label>Будинок<input value={house} disabled={busy || !selected || !street.trim()} maxLength={40} placeholder="12" onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void apply() } }} onChange={event => { const parts = splitHouseNumber(event.target.value); setChosenHouse(null); setHouse(parts.number); if (parts.letter) setLetter(parts.letter); setError(''); setUnconfirmed(false) }} />{houseResults.length > 0 && <div className="address-results">{houseResults.map(item => <button type="button" key={item.id} onClick={() => { const parts = splitHouseNumber(item.address?.houseNumber || ''); setHouse(parts.number); setLetter(parts.letter); setChosenHouse(item); setHouseResults([]) }}><b>{item.address?.label || item.title}</b><small>{item.houseNumberType === 'PA' ? 'Адреса будинку' : 'Приблизна адреса — потрібна точка на мапі'}</small></button>)}</div>}</label><label>Літера (необов’язково)<input value={letter} disabled={busy || !selected || !street.trim() || !house.trim()} maxLength={1} autoComplete="off" placeholder="А" onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); void apply() } }} onChange={event => { const next = event.target.value.trim(); if (!next || /^[a-zа-яіїєґ]$/iu.test(next)) { setChosenHouse(null); setLetter(next.toLocaleUpperCase('uk-UA')); setError(''); setUnconfirmed(false) } }} /></label></div>
            {allowApproximate && chosenHouse?.houseNumberType === 'interpolated' && <p className="form-hint" role="status">HERE надає приблизне розташування цієї адреси. Перевірте точку на мапі після застосування.</p>}{error && <span className="field-error" role="status">{error}</span>}
            {unconfirmed && !busy && selected && <button type="button" className="outline-button" onClick={() => saveAddress(null)}>Зберегти адресу без координат</button>}
            <div className="address-dialog-actions"><button type="button" className="outline-button" onClick={close}>Скасувати</button><button type="button" className="primary-button" disabled={busy || !selected || (requireStreet && (!street.trim() || !house.trim()))} onClick={apply}>{busy ? 'Визначаємо місце…' : allowApproximate && chosenHouse?.houseNumberType === 'interpolated' ? 'Застосувати приблизну точку' : 'Застосувати'}</button></div>
        </div></div>}
    </div>
}
