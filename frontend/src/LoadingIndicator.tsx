import './loading-indicator.css'

type Props = { text?: string; compact?: boolean }

export default function LoadingIndicator({ text = 'Завантаження…', compact = false }: Props) {
    return <div className={'loading-map' + (compact ? ' loading-map-compact' : '')} role="status" aria-live="polite">
        <svg viewBox="0 0 120 74" fill="none" aria-hidden="true" focusable="false">
            <path className="loading-map-outline" d="M10 15 42 8l35 10 32-8v49l-32 8-35-10-32 8z M42 8v49 M77 18v49" />
            <path className="loading-map-road" d="M16 46c18-4 20-20 37-18s20 22 48 14" />
            <g className="loading-map-pin loading-map-pin-one"><circle cx="30" cy="33" r="5" /><circle cx="30" cy="33" r="1.5" /></g>
            <g className="loading-map-pin loading-map-pin-two"><circle cx="62" cy="26" r="5" /><circle cx="62" cy="26" r="1.5" /></g>
            <g className="loading-map-pin loading-map-pin-three"><circle cx="92" cy="45" r="5" /><circle cx="92" cy="45" r="1.5" /></g>
        </svg>
        <span>{text}</span>
    </div>
}
