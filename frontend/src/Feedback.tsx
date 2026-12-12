import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SiteFooter } from './LegalPages';
import { PwaInvitation } from './pwa-install';
import './feedback.css';

export const categoryLabels: Record<string, string> = { bug: 'Повідомити про помилку', improvement: 'Запропонувати покращення', complaint: 'Подати скаргу', question: 'Поставити запитання', other: 'Інше' };
export const statusLabels: Record<string, string> = { new: 'Нове', in_progress: 'У роботі', closed: 'Закрито' };
type Item = { id: string; number: string; category: string; message: string; status: string; created_at: string; attachments: { id: string }[]; replies: { message: string; createdAt: string }[] };
const fileData = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = reject; reader.readAsDataURL(file); });

export function FeedbackPage({ mine = false }: { mine?: boolean }) {
  const feedbackId = new URLSearchParams(location.search).get('request');
  const fileInput = useRef<HTMLInputElement>(null);
  const pending = useRef<{ key:string; body:string } | null>(null); const submitting = useRef(false); const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState(''); const [category, setCategory] = useState('bug'); const [message, setMessage] = useState('');
  const [files, setFiles] = useState<File[]>([]); const [includeInfo, setIncludeInfo] = useState(false); const [notice, setNotice] = useState(''); const [items, setItems] = useState<Item[]>([]); const [page,setPage] = useState(1); const [hasMore,setHasMore] = useState(false);
  useEffect(() => { void fetch('/api/auth/me', { credentials:'include', cache:'no-store' }).then(r => r.ok ? r.json() : null).then(body => { if (body?.user?.email) setEmail(body.user.email); }).catch(() => undefined);
    if (mine) void fetch(feedbackId ? `/api/feedback/mine/${encodeURIComponent(feedbackId)}` : `/api/feedback/mine?page=${page}`, { credentials:'include', cache:'no-store' }).then(async r => { if (!r.ok) throw new Error(r.status === 404 ? 'Звернення не знайдено або воно недоступне.' : 'Увійдіть у свій обліковий запис, щоб переглянути звернення.'); return r.json(); }).then(data => { setItems(feedbackId ? [data.data] : data.data); setHasMore(data.hasMore); }).catch(error => setNotice(error.message));
  }, [mine,page,feedbackId]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (submitting.current) return; setNotice('');
    if (files.length > 3 || files.some(f => f.size > 2 * 1024 * 1024 || !['image/png','image/jpeg','image/webp'].includes(f.type))) { setNotice('Дозволено до 3 зображень PNG, JPEG або WebP, до 2 МБ кожне.'); return; }
    submitting.current = true; setLoading(true);
    try {
      let route = '/'; try { const previous = new URL(document.referrer); if (previous.origin === location.origin && ['/', '/map', '/products', '/my/requests'].includes(previous.pathname)) route = previous.pathname; } catch { /* no safe referrer */ }
      const technicalInfo = includeInfo && category === 'bug' ? { version: import.meta.env.VITE_APP_VERSION ?? 'невідомо', browser: navigator.userAgent.slice(0,120), os: navigator.platform.slice(0,120), screen: `${screen.width}x${screen.height}`, mode: matchMedia('(display-mode: standalone)').matches ? 'PWA' : 'browser', route, time: new Date().toISOString() } : null;
      if (!pending.current) pending.current = { key:crypto.randomUUID(), body:JSON.stringify({ category, message, email, attachments: await Promise.all(files.map(fileData)), technicalInfo }) };
      const response = await fetch('/api/feedback', { method:'POST', credentials:'include', cache:'no-store', headers:{ 'Content-Type':'application/json', 'X-Requested-With':'XMLHttpRequest', 'Idempotency-Key':pending.current.key }, body: pending.current.body });
      const result = await response.json(); if (!response.ok) throw new Error(result.message ?? 'Не вдалося надіслати звернення.');
      pending.current = null; setNotice(`Звернення №${result.number} збережено. Дякуємо!`); setMessage(''); setFiles([]); if (fileInput.current) fileInput.current.value = ''; setIncludeInfo(false);
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Не вдалося надіслати звернення.'); }
    finally { submitting.current = false; setLoading(false); }
  }
  return <><PwaInvitation autoOffer={false} /><main className="feedback-page"><a href="/">← На головну</a><h1>{mine ? 'Мої звернення' : "Зворотний зв'язок"}</h1>{notice && <p role="status">{notice}</p>}
    {mine ? <>{items.map(item => <article className="feedback-card" key={item.id}><h2>Звернення №{item.number}</h2><p>{new Date(item.created_at).toLocaleString('uk-UA')} · {categoryLabels[item.category]} · {statusLabels[item.status]}</p><p className="feedback-message">{item.message}</p>{item.attachments.map(a => <a key={a.id} href={`/api/feedback/attachments/${a.id}`} target="_blank" rel="noreferrer">Переглянути скриншот</a>)}{item.replies.map((reply,index) => <div key={index}><strong>Відповідь адміністрації · {new Date(reply.createdAt).toLocaleString('uk-UA')}</strong><p className="feedback-message">{reply.message}</p></div>)}</article>)}{feedbackId ? <a href="/my/feedback">Усі звернення</a> : <nav aria-label="Сторінки звернень"><button type="button" disabled={page === 1} onClick={() => setPage(page-1)}>Попередня</button> <span>Сторінка {page}</span> <button type="button" disabled={!hasMore} onClick={() => setPage(page+1)}>Наступна</button></nav>}<a href="/feedback">Нове звернення</a></> : <form onChange={() => { if (!submitting.current) pending.current = null; }} onSubmit={event => void submit(event)}><fieldset disabled={loading}><label>Тип звернення<select value={category} onChange={e => { setCategory(e.target.value); setIncludeInfo(false); }}>{Object.entries(categoryLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      {category === 'complaint' && <p>Для скарги на конкретне оголошення або користувача скористайтеся кнопкою скарги біля відповідного об’єкта.</p>}
      <label>Повідомлення<textarea required maxLength={5000} value={message} onChange={e => setMessage(e.target.value)} /></label><label>Електронна пошта для відповіді<input type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} /></label>
      <p>Не додавайте конфіденційну інформацію до повідомлення та скриншотів.</p><label>Скриншоти (необов’язково)<input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={e => setFiles(Array.from(e.target.files ?? []))} /></label>{files.length > 0 && <div><p>Вибрано файлів: {files.length}</p>{files.map((file,index) => <p key={`${file.name}-${index}`}>{file.name} <button type="button" onClick={() => { setFiles(old => old.filter((_,i) => i !== index)); if (fileInput.current) fileInput.current.value = ''; pending.current = null; }}>Видалити</button></p>)}</div>}
      {category === 'bug' && <label><input type="checkbox" checked={includeInfo} onChange={e => setIncludeInfo(e.target.checked)} /> Додати технічну інформацію про пристрій</label>}<button type="submit">{loading ? 'Надсилання…' : 'Надіслати'}</button></fieldset><p><a href="/my/feedback">Мої звернення</a></p></form>}
  </main><SiteFooter standalone /></>;
}
