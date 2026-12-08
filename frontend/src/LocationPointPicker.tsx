import { useEffect, useRef } from 'react'
import L from 'leaflet'
import type { Coordinates } from './address-model'

export default function LocationPointPicker({ point, onChange, radiusKm, interactive = true }: { point: Coordinates | null; onChange: (point: Coordinates) => void; radiusKm?: number; interactive?: boolean }) {
    const container = useRef<HTMLDivElement>(null)
    const map = useRef<L.Map | null>(null)
    const marker = useRef<L.Marker | null>(null)
    const circle = useRef<L.Circle | null>(null)
    const callback = useRef(onChange)
    const interactiveRef = useRef(interactive)
    callback.current = onChange
    interactiveRef.current = interactive
    useEffect(() => {
        if (!container.current) return
        const instance = L.map(container.current, { scrollWheelZoom: false }).setView(point ? [point.latitude, point.longitude] : [50.6199, 26.2516], point ? 16 : 12)
        map.current = instance
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(instance)
        instance.on('click', (event: L.LeafletMouseEvent) => { if (interactiveRef.current) callback.current({ latitude: Number(event.latlng.lat.toFixed(6)), longitude: Number(event.latlng.wrap().lng.toFixed(6)) }) })
        const resize = new ResizeObserver(() => instance.invalidateSize())
        resize.observe(container.current)
        return () => { resize.disconnect(); instance.remove(); map.current = null; marker.current = null; circle.current = null }
    }, [])
    useEffect(() => {
        if (!map.current) return
        if (marker.current) { marker.current.remove(); marker.current = null }
        if (!point) return
        const position: L.LatLngExpression = [point.latitude, point.longitude]
        const pin = L.marker(position, { draggable: interactive, icon: L.divIcon({ className: 'profile-public-pin', html: '<span aria-hidden="true">●</span>', iconSize: [34, 42], iconAnchor: [17, 42] }) }).addTo(map.current)
        pin.on('dragend', () => { const next = pin.getLatLng().wrap(); callback.current({ latitude: Number(next.lat.toFixed(6)), longitude: Number(next.lng.toFixed(6)) }) })
        marker.current = pin
        if (radiusKm === undefined) map.current.panTo(position)
    }, [point?.latitude, point?.longitude, interactive])
    useEffect(() => {
        const instance = map.current
        if (!instance) return
        if (circle.current) { circle.current.remove(); circle.current = null }
        if (!point || radiusKm === undefined || !Number.isFinite(radiusKm) || radiusKm <= 0) return
        const area = L.circle([point.latitude, point.longitude], { radius: radiusKm * 1000, color: '#087f3e', weight: 2, fillColor: '#087f3e', fillOpacity: 0.14 }).addTo(instance)
        circle.current = area
        instance.fitBounds(area.getBounds(), { padding: [20, 20], maxZoom: 16, animate: false })
    }, [point?.latitude, point?.longitude, radiusKm])
    return <div ref={container} className="profile-point-picker" role="region" aria-label="Оберіть публічну точку натисканням на мапі" />
}
