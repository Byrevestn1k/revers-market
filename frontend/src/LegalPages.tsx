import { useEffect, useState, type ReactNode } from 'react'
import { legalDate, legalDocumentForPath, legalDocuments, legalVersion } from './legal-content'
import { CITY_KEY } from './search-location-model'
import { PwaInstallMenu, PwaInvitation } from './pwa-install'
import { InformationContent, type PublishedInformationPage } from './information-render'
import './legal.css'

type FooterSettings = { slogan: string; infoText: string; groups: { title: string; items: { kind: 'page' | 'help' | 'install' | 'how'; label: string; slug?: string; visible: boolean }[] }[] }
export function SiteFooter({ standalone = false }: { standalone?: boolean }) {
  const [settings, setSettings] = useState<FooterSettings | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/information/footer', { cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null).then(data => { if (data?.footer) setSettings(data.footer) }).catch(() => undefined)
    return () => controller.abort()
  }, [])
  if (settings) return <footer className="site-footer" aria-label="Інформація про сервіс"><div className="site-footer-columns">{settings.groups.map((group, index) => <nav key={index} aria-label={group.title}><h2>{group.title}</h2>{group.items.filter(item => item.visible).map((item, i) => item.kind === 'page' ? <a key={i} href={`/legal/${encodeURIComponent(item.slug ?? '')}`}>{item.label}</a> : item.kind === 'how' ? <a key={i} href="/legal/about#how-it-works">{item.label}</a> : item.kind === 'install' ? <PwaInstallMenu key={i} label={item.label} showArrow={false} /> : standalone ? <a key={i} href="/?help=1">{item.label}</a> : <button key={i} type="button" onClick={() => window.dispatchEvent(new Event('help:open'))}>{item.label}</button>)}{group.items.some(item => item.kind === 'help') && <a href="/feedback">Зворотний зв'язок</a>}</nav>)}</div><div className="site-footer-bottom"><span>© {new Date().getFullYear()} ДещоТреба · {settings.slogan}</span><span>{settings.infoText}</span></div></footer>
  return <footer className="site-footer" aria-label="Інформація про сервіс">
    <div className="site-footer-columns">
      <nav aria-label="Про нас"><h2>Про нас</h2>
        <a href="/legal/about">Про платформу</a>
        <a href="/legal/about#how-it-works">Як це працює</a>
        <a href="/legal/contacts">Контакти</a>
        <a href="/legal/updates">Новини та оновлення</a>
      </nav>
      <nav aria-label="Правова інформація"><h2>Правова інформація</h2>
        <a href="/legal/terms">Умови користування</a><a href="/legal/privacy">Політика конфіденційності</a>
        <a href="/legal/listing-rules">Правила розміщення оголошень</a>
      </nav>
      <nav aria-label="Допомога"><h2>Допомога</h2>
        {standalone ? <a href="/?help=1">Центр допомоги</a> : <button type="button" onClick={() => window.dispatchEvent(new Event('help:open'))}>Центр допомоги</button>}
        <a href="/feedback">Зворотний зв'язок</a>
        <a href="/legal/safety#report">Повідомити про порушення</a>
        <PwaInstallMenu showArrow={false} />
      </nav>
    </div>
    <div className="site-footer-bottom"><span>© {new Date().getFullYear()} ДещоТреба · Поруч і для тебе</span><span>Правові документи — проєкти</span></div>
  </footer>
}

function StorageSettings() {
  const [message, setMessage] = useState('')
  const clearPreferences = () => {
    try {
      for (const key of [CITY_KEY, 'productDisplayCurrency', 'notificationContext']) localStorage.removeItem(key)
      sessionStorage.removeItem('discoverMapState')
      setMessage('Налаштування пошуку, валюти й контексту сповіщень на цьому пристрої очищено. Відкриті вкладки можуть зберігати власний стан до перезавантаження.')
    } catch { setMessage('Браузер не дозволив очистити сховище. Скористайтеся налаштуваннями даних сайту в браузері.') }
  }
  return <section className="legal-settings" aria-labelledby="storage-settings-title" id="settings">
    <h2 id="storage-settings-title">Керування на цьому пристрої</h2>
    <p>Аналітика та маркетингове відстеження в коді не підключені. Пошукові налаштування можна стерти без видалення акаунта, чернеток або налаштувань push.</p>
    <button className="outline-button" type="button" onClick={clearPreferences}>Очистити збережені налаштування пошуку</button>
    <p role="status">{message}</p>
    <p>Push можна вимкнути в <a href="/settings/profile">налаштуваннях профілю</a>. Дозволи на сповіщення й геолокацію змінюються також у налаштуваннях сайту вашого браузера. Очищення пошуку їх не відкликає.</p>
  </section>
}

function InformationAcceptance({ revisionId }: { revisionId: string }) {
  const [status, setStatus] = useState<'loading' | 'login' | 'accepted' | 'needed' | 'error'>('loading')
  useEffect(() => {
    const controller = new AbortController()
    setStatus('loading')
    fetch('/api/information/acceptances', { credentials: 'include', cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401) { setStatus('login'); return }
      if (!response.ok) throw new Error('unavailable')
      const data = await response.json() as { documents: { id: string; accepted: boolean }[] }
      const current = data.documents.find(item => item.id === revisionId)
      setStatus(current ? current.accepted ? 'accepted' : 'needed' : 'error')
    }).catch(error => { if (error.name !== 'AbortError') setStatus('error') })
    return () => controller.abort()
  }, [revisionId])
  const accept = async () => {
    setStatus('loading')
    try {
      const response = await fetch(`/api/information/acceptances/${encodeURIComponent(revisionId)}`, { method: 'POST', credentials: 'include', headers: { 'X-Requested-With': 'XMLHttpRequest' } })
      setStatus(response.ok ? 'accepted' : 'error')
    } catch { setStatus('error') }
  }
  return <section aria-label="Прийняття редакції">{status === 'loading' ? <p>Перевіряємо стан прийняття…</p> : status === 'login' ? <p>Щоб прийняти цю редакцію, <a href="/auth/login">увійдіть</a>.</p> : status === 'accepted' ? <p>Цю редакцію прийнято.</p> : status === 'needed' ? <button type="button" onClick={() => void accept()}>Прийняти цю редакцію</button> : <p role="alert">Не вдалося перевірити прийняття. Оновіть сторінку та спробуйте ще раз.</p>}</section>
}

function LegalPage({ path }: { path: string }) {
  const document = legalDocumentForPath(path)
  const unpublishedLegal = !!document && ['terms', 'privacy', 'cookies', 'listing-rules', 'prohibited', 'safety'].includes(document.slug)
  const [published, setPublished] = useState<PublishedInformationPage | null>(null)
  const [archived, setArchived] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    setPublished(null)
    setArchived(false)
    const slug = path.replace(/^\/legal\//, '').replace(/\/$/, '')
    if (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fetch(`/api/information/pages/${encodeURIComponent(slug)}`, { signal: controller.signal, cache: 'no-store' }).then(response => { if (response.status === 410) setArchived(true); return response.ok ? response.json() : null }).then(result => { if (result?.page) setPublished(result.page) }).catch(() => undefined)
    return () => controller.abort()
  }, [path])
  useEffect(() => {
    const previous = window.document.title
    const description = window.document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const previousDescription = description?.content
    window.document.title = `${published?.seoTitle || published?.title || document?.title || 'Правова інформація'} — ДещоТреба`
    if (description && (published || document)) description.content = published?.seoDescription || document?.summary || ''
    const anchor = window.location.hash.slice(1)
    if (anchor) window.document.getElementById(anchor)?.scrollIntoView()
    return () => { window.document.title = previous; if (description && previousDescription !== undefined) description.content = previousDescription }
  }, [document, published])
  return <div className="legal-shell">
    <PwaInvitation autoOffer={false} />
    <a className="legal-skip" href="#legal-main">Перейти до змісту</a>
    <header className="legal-header"><a href="/"><img src="/brand/logo-full.png" alt="ДещоТреба — на головну" /></a><a href="/">До оголошень →</a></header>
    <main className="legal-main" id="legal-main">
      <nav className="legal-breadcrumbs" aria-label="Навігаційний шлях"><a href="/">Головна</a><span aria-hidden="true">/</span><span>Правова інформація</span></nav>
      {!archived && !published && unpublishedLegal && <aside className="legal-draft" aria-label="Статус документів"><strong>Документ ще не опубліковано</strong><p>Остаточний текст має бути погоджений власником.</p></aside>}
      <div className="legal-layout"><nav className="legal-menu" aria-label="Юридичні документи">{legalDocuments.map(item => <a key={item.slug} href={`/legal/${item.slug}`} aria-current={document?.slug === item.slug ? 'page' : undefined}>{item.title}</a>)}</nav>
        <article className="legal-article">{published ? <p className="legal-version">Редакція {published.number} · опубліковано {new Date(published.publishedAt).toLocaleDateString('uk-UA')} · діє з {new Date(published.effectiveAt).toLocaleDateString('uk-UA')}</p> : document && !archived && !unpublishedLegal && document.slug !== 'updates' && <p className="legal-version">Проєкт від {legalDate} · {legalVersion}</p>}
          <h1>{archived ? 'Сторінка недоступна' : published?.title ?? document?.title ?? 'Сторінку не знайдено'}</h1>
          {archived ? <p>Цю сторінку архівовано.</p> : published ? <><InformationContent blocks={published.content} />{published.legal && published.requireAcceptance && <InformationAcceptance revisionId={published.id} />}</> : !document ? <p>Оберіть документ у меню.</p> : <><p className="legal-summary">{document.summary}</p>
            <nav className="legal-toc" aria-label="Зміст документа">{document.sections.map(section => <a href={`#${section.id}`} key={section.id}>{section.title}</a>)}</nav>
            {document.sections.map(section => <section id={section.id} key={section.id}><h2>{section.title}</h2>{section.paragraphs.map((text, index) => <p key={index}>{text}</p>)}{section.items && <ul>{section.items.map(item => <li key={item}>{item}</li>)}</ul>}</section>)}
            {document.slug === 'cookies' && <StorageSettings />}
            <p className="legal-related">Дивіться також: <a href="/legal/privacy">конфіденційність</a> та <a href="/legal/contacts#data-requests">звернення щодо даних</a>.</p>
          </>}
        </article>
      </div>
    </main>
    <SiteFooter standalone />
    <nav className="legal-mobile-nav" aria-label="Основна навігація">{[['/', '⌕', 'Знайти'], ['/favorites', '♡', 'Обране'], ['/my/products/new', '＋', 'Додати'], ['/messages', '♧', 'Чати'], ['/cabinet', '♙', 'Кабінет']].map(([href, icon, label]) => <a href={href} key={href}><span aria-hidden="true">{icon}</span>{label}</a>)}</nav>
  </div>
}

// Keep public documents outside auth, catalog loading and onboarding overlays.
export function LegalBoundary({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(window.location.pathname)
  useEffect(() => {
    const sync = () => setPath(window.location.pathname)
    window.addEventListener('popstate', sync)
    window.addEventListener('help:location', sync)
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('help:location', sync) }
  }, [])
  return path === '/legal' || path.startsWith('/legal/') ? <LegalPage path={path} /> : children
}

// An entry link from standalone pages opens the existing Help Center through its event API.
export function LegalHelpEntry() {
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.get('help') !== '1') return
    const timer = window.setTimeout(() => {
      const current = new URL(window.location.href)
      current.searchParams.delete('help')
      window.history.replaceState(window.history.state, '', current.pathname + current.search + current.hash)
      window.dispatchEvent(new Event('help:open'))
    }, 0)
    return () => window.clearTimeout(timer)
  }, [])
  return null
}
