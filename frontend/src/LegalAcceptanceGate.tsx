import { useEffect, useState } from 'react';
type RequiredDocument = { id: string; slug: string; title: string; number: number; accepted: boolean };
export default function LegalAcceptanceGate({ signedIn }: { signedIn: boolean }) {
  const [documents, setDocuments] = useState<RequiredDocument[]>([]);
  useEffect(() => {
    if (!signedIn) { setDocuments([]); return; }
    const controller = new AbortController();
    const load = () => { void fetch('/api/information/acceptances', { credentials: 'include', cache: 'no-store', signal: controller.signal }).then(response => response.ok ? response.json() : null).then(data => { if (data) setDocuments(data.documents.filter((item: RequiredDocument) => !item.accepted)); }).catch(() => undefined); };
    load(); window.addEventListener('focus', load);
    return () => { controller.abort(); window.removeEventListener('focus', load); };
  }, [signedIn]);
  if (!documents.length) return null;
  return <aside className="legal-acceptance-notice" aria-labelledby="legal-acceptance-heading"><h2 id="legal-acceptance-heading">Ознайомтеся з оновленими документами</h2><p>Перегляд оголошень, вихід та виконання наявних домовленостей доступні. Для нових оголошень і пропозицій відкрийте та прийміть кожну зазначену редакцію.</p><ul>{documents.map(item => <li key={item.id}><a href={`/legal/${encodeURIComponent(item.slug)}`}>{item.title} · редакція {item.number}</a></li>)}</ul></aside>;
}
