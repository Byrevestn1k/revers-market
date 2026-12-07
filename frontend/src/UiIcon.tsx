import './ui-icon.css'

type Props = { name: 'person' | 'chat' | 'heart'; filled?: boolean }

export default function UiIcon({ name, filled = false }: Props) {
    return <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {name === 'person' && <><circle cx="12" cy="7.5" r="3.5" /><path d="M5 20v-1.5a7 7 0 0 1 14 0V20Z" /></>}
        {name === 'chat' && <><path d="M20 11.5c0 4.1-3.6 7.2-8 7.2-1 0-2-.2-2.9-.5L5 20l.9-3.5A6.8 6.8 0 0 1 4 11.5c0-4.1 3.6-7.2 8-7.2s8 3.1 8 7.2Z" /><path d="M8.5 11.5h7" /></>}
        {name === 'heart' && <path fill={filled ? 'currentColor' : 'none'} d="M12 20.2 4.7 13.5C1.2 10.3 3.2 5 7.4 5c2 0 3.5 1 4.6 2.5C13.1 6 14.6 5 16.6 5c4.2 0 6.2 5.3 2.7 8.5Z" />}
    </svg>
}
