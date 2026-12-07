import './loading-indicator.css'

type Props = { text?: string; compact?: boolean; fullPage?: boolean }

export default function LoadingIndicator({ text = 'Завантаження…', compact = false, fullPage = false }: Props) {
    return <div className={'loading-map' + (compact ? ' loading-map-compact' : '') + (fullPage ? ' loading-map-full-page' : '')} role="status" aria-live="polite">
        <svg viewBox="0 0 120 74" fill="none" aria-hidden="true" focusable="false">
            <path className="loading-map-outline" d="M10 15 42 8l35 10 32-8v49l-32 8-35-10-32 8z M42 8v49 M77 18v49" />
            <path className="loading-map-road" d="M16 46c18-4 20-20 37-18s20 22 48 14" />
            {[[30, 34], [62, 28], [92, 46]].map(([x, y], index) => <g className={`loading-map-pin loading-map-pin-${index + 1}`} key={index}><g transform={`translate(${x} ${y})`}><ellipse cx="0" cy="2" rx="8" ry="2.2" fill="#087d36" /><path d="M0-19a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z" fill="#e52b20" /><circle cx="0" cy="-12" r="2.2" fill="white" /></g></g>)}
        </svg>
        <span>{text}</span>
    </div>
}
