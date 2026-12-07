import './loading-indicator.css'

type Props = { text?: string; compact?: boolean; fullPage?: boolean }

export default function LoadingIndicator({ text = 'Завантаження…', compact = false, fullPage = false }: Props) {
    return <div className={'loading-map' + (compact ? ' loading-map-compact' : '') + (fullPage ? ' loading-map-full-page' : '')} role="status" aria-live="polite">
        <svg viewBox="0 0 120 74" fill="none" aria-hidden="true" focusable="false">
            <path className="loading-map-outline" d="M10 15 42 8l35 10 32-8v49l-32 8-35-10-32 8z M42 8v49 M77 18v49" />
            <path className="loading-map-road" d="M16 46c18-4 20-20 37-18s20 22 48 14" />
            <g className="loading-map-pin loading-map-pin-one"><circle cx="30" cy="33" r="5" /><circle cx="30" cy="33" r="1.5" /></g>
            <g className="loading-map-pin loading-map-pin-two"><ellipse cx="62" cy="39" rx="9" ry="2.5" fill="#087d36" /><path d="M62 12a8 8 0 0 0-8 8c0 6 8 16 8 16s8-10 8-16a8 8 0 0 0-8-8Z" fill="#e52b20" /><circle cx="62" cy="20" r="2.6" fill="white" /></g>
            <g className="loading-map-pin loading-map-pin-three"><circle cx="92" cy="45" r="5" /><circle cx="92" cy="45" r="1.5" /></g>
        </svg>
        <span>{text}</span>
    </div>
}
