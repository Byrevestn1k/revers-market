import { useEffect, useState, type FormEvent } from 'react';
import CategoryPicker from './CategoryPicker';
import { categoryLabel, type Category } from './categories';
import { ConfirmationDialog } from './DealInteraction';
import './demand-subscriptions.css';
import SubscriptionCriteriaFields from './SubscriptionCriteriaFields';
import SimpleSubscriptionGeography from './SimpleSubscriptionGeography';
import { countryName, criteriaDraft, criteriaPayload, emptyCriteria, type CriteriaDraft, type SubscriptionCriteria } from './subscription-criteria';
import { unitLabel, currencyLabel } from './listing-options';
import { deliveryOptionsLabel, type DeliveryPlace } from './DeliveryOptionsFields';

type Subscription = Partial<SubscriptionCriteria> & { criteriaMode?: 'legacy' | 'simple'; id: string; matchCount?: number; category: { id: string; name: string }; region: string | null; active: boolean };
type Http = (path: string, options?: RequestInit) => Promise<unknown>;
type Props = { categories: Category[]; http: Http; notify: (message: string) => void; kind?: 'request' | 'product' };
type Draft = CriteriaDraft & { criteriaMode: 'legacy' | 'simple'; id?: string; categoryId: string; active: boolean };
const emptyDraft = (): Draft => ({ ...emptyCriteria(), criteriaMode: 'simple', categoryId: '', active: true });

export default function DemandSubscriptions({ categories, http, notify, kind = 'request' }: Props) {
  const endpoint = kind === 'product' ? '/api/product-subscriptions' : '/api/demand-subscriptions';
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [deleting, setDeleting] = useState<Subscription | null>(null);
  const [basePoint, setBasePoint] = useState<{ latitude: number; longitude: number } | null>(null);
  const [basePlace, setBasePlace] = useState<DeliveryPlace | null>(null);

  const load = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await http(endpoint);
      setSubscriptions((list as { subscriptions: Subscription[] }).subscriptions);
    } catch (caught) { setLoadError((caught as Error).message); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  useEffect(() => {
    void http('/api/profile/me').then(result => {
      const profile = (result as { profile?: { settlement?: { code: string; region: string } | null; mapLocation?: { mode?: string; latitude?: number | null; longitude?: number | null } } }).profile;
      const point = profile?.mapLocation;
      if (point?.mode !== 'approximate' && typeof point?.latitude === 'number' && typeof point.longitude === 'number') {
        const publicPoint = { latitude: point.latitude, longitude: point.longitude };
        setBasePoint(publicPoint);
        if (profile?.settlement) setBasePlace({ settlementCode: profile.settlement.code, region: profile.settlement.region, publicPoint, precision: 'exact' });
      }
    }).catch(() => {});
  }, []);

  const mutate = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); }
    catch (caught) { setError((caught as Error).message); }
    finally { setBusy(false); }
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    if (!draft.categoryId) { setError('Оберіть категорію або підкатегорію.'); return; }
    if (!draft.radiusEnabled && !draft.districtName && !draft.countryCodes.length && !draft.regions.length && !draft.settlements.length) { setError('Оберіть країну, область або місто.'); return; }
    if (draft.radiusEnabled && (!draft.center || !Number.isFinite(Number(draft.radiusKm)) || Number(draft.radiusKm) < 1 || Number(draft.radiusKm) > 200)) { setError('Оберіть точку та радіус від 1 до 200 км.'); return; }
    if ((draft.minQuantity !== '' || draft.maxQuantity !== '' || draft.minPrice !== '' || draft.maxPrice !== '') && !draft.unit) { setError('Оберіть одиницю кількості та ціни.'); return; }
    if ((draft.minPrice !== '' || draft.maxPrice !== '') && !draft.currency) { setError('Оберіть валюту ціни.'); return; }
    void mutate(async () => {
      const result = await http(draft.id ? `${endpoint}/${draft.id}` : endpoint, {
        method: draft.id ? 'PATCH' : 'POST',
        body: JSON.stringify({ categoryId: draft.categoryId, ...criteriaPayload(draft), criteriaMode: draft.criteriaMode, ...(draft.criteriaMode === 'simple' || !draft.deliveryOptions.length ? { deliveryOptions: null } : {}), active: draft.active }),
      }) as { subscription: Subscription };
      setSubscriptions(current => draft.id ? current.map(item => item.id === draft.id ? result.subscription : item) : [result.subscription, ...current]);
      setDraft(null);
      notify('Підписку збережено');
      window.dispatchEvent(new Event('pwa:offer-install'));
    });
  };
  const toggle = (item: Subscription) => void mutate(async () => {
    const result = await http(`${endpoint}/${item.id}`, { method: 'PATCH', body: JSON.stringify({ active: !item.active }) }) as { subscription: Subscription };
    setSubscriptions(current => current.map(row => row.id === item.id ? result.subscription : row));
    notify(item.active ? 'Підписку вимкнено' : 'Підписку увімкнено');
  });
  const remove = () => void mutate(async () => {
    if (!deleting) return;
    await http(`${endpoint}/${deleting.id}`, { method: 'DELETE' });
    setSubscriptions(current => current.filter(item => item.id !== deleting.id));
    setDeleting(null);
    notify('Підписку видалено');
  });

  return <section className="content demand-subscriptions">
    <div className="view-header"><div><span className="eyebrow">Налаштування · {kind === 'product' ? 'Купую' : 'Продаю'}</span><h1>Підписки на {kind === 'product' ? 'товари' : 'запити'}</h1></div>
      <button className="primary-button" disabled={loading || Boolean(loadError) || busy || Boolean(draft)} onClick={() => { setError(''); setDraft(emptyDraft()); }}>Додати підписку</button>
    </div>
    <p className="subscription-intro">{kind === 'product' ? 'Ця підписка для покупців: отримуйте сповіщення про нові товари у вибраній категорії та на вибраній території. Так ви швидше знайдете те, що шукаєте.' : 'Ця підписка для продавців: ви отримуватимете сповіщення, коли покупці створять нові запити у вибраній категорії та на вибраній території. Так ви зможете запропонувати їм свої товари.'}</p>
    {loading ? <p role="status">Завантажуємо підписки…</p> : loadError ? <div className="empty-state" role="alert"><h2>Не вдалося завантажити підписки</h2><p>{loadError}</p><button className="outline-button" onClick={() => void load()}>Повторити</button></div> : <>
      {error && !deleting && <p className="form-error" role="alert">{error}</p>}
      {draft && <form className="subscription-form" onSubmit={save} aria-label={draft.id ? 'Редагування підписки' : 'Нова підписка'}>
        <h2>{draft.id ? 'Редагування підписки' : 'Нова підписка'}</h2>
        <fieldset disabled={busy}>
          <CategoryPicker categories={categories} value={draft.categoryId} onChange={categoryId => { setDraft({ ...draft, categoryId }); setError(''); }} label="Категорія або підкатегорія" inlineTree />
          {draft.criteriaMode === 'simple' ? <SimpleSubscriptionGeography value={draft} onChange={criteria => { setDraft({ ...draft, ...criteria }); setError(''); }} /> : <><p className="subscription-hint">Ця підписка має попередні розширені умови. Перевірте їх перед збереженням.</p><SubscriptionCriteriaFields value={draft} basePoint={basePoint} basePlace={basePlace} onChange={criteria => { setDraft({ ...draft, ...criteria }); setError(''); }} /></>}
          {draft.criteriaMode === 'simple' && <p className="subscription-hint">{categoryLabel(categories, draft.categoryId) || 'Оберіть категорію'} — {draft.radiusEnabled ? `у радіусі ${draft.radiusKm} км від вибраної точки` : draft.countryCodes.includes('UA') ? 'Уся Україна' : draft.districtName || draft.regions[0] || draft.settlements[0]?.name || 'оберіть територію'}</p>}
          <label className="subscription-active"><input type="checkbox" checked={draft.active} onChange={event => setDraft({ ...draft, active: event.target.checked })} /> Активна підписка</label>
          <div className="subscription-actions"><button className="primary-button" disabled={!categories.length}>{busy ? 'Збереження…' : 'Зберегти підписку'}</button><button type="button" className="outline-button" onClick={() => { setDraft(null); setError(''); }}>Скасувати</button></div>
        </fieldset>
      </form>}
      {!subscriptions.length ? <div className="empty-state"><h2>У вас ще немає підписок</h2><p>Оберіть категорію та країну, область або місто, щоб дізнаватися про нові {kind === 'product' ? 'товари' : 'запити'}.</p></div> : <div className="subscription-list">{subscriptions.map(item => <article key={item.id} className="subscription-card" aria-label={`Підписка: ${item.category.name}`}>
        <div className="subscription-summary"><h2>{categoryLabel(categories, item.category.id) || item.category.name}</h2><p>Територія: {item.districtName ? `${item.districtName}, ${item.districtRegion}` : [...(item.countryCodes ?? (item.countryCode ? [item.countryCode] : [])).map(countryName), ...(item.regions ?? (item.region ? [item.region] : []))].join(', ') || (item.radiusKm != null ? 'Поруч із точкою' : 'Вибрані міста')}</p>
          {!!item.settlements?.length && <p>Міста: {item.settlements.map(city => `${city.name} (${city.region})`).join(', ')}</p>}
          {item.radiusKm != null && <p>Радіус: {item.radiusKm} км від вибраної точки</p>}
          {item.cityOutsideKm != null && <p>Передмістя: до {item.cityOutsideKm} км від адміністративних меж вибраних міст</p>}
          {(item.minQuantity != null || item.maxQuantity != null) && <p>Кількість: {item.minQuantity ?? 'без мінімуму'} — {item.maxQuantity ?? 'без максимуму'} {unitLabel(item.unit ?? undefined)}</p>}
          {(item.minPrice != null || item.maxPrice != null) && <p>Ціна: {item.minPrice ?? 'без мінімуму'} — {item.maxPrice ?? 'без максимуму'} {currencyLabel(item.currency ?? '')} / {unitLabel(item.unit ?? undefined)}</p>}
          {item.unit && item.minQuantity == null && item.maxQuantity == null && item.minPrice == null && item.maxPrice == null && <p>Одиниця: {unitLabel(item.unit)}</p>}
          {item.currency && item.minPrice == null && item.maxPrice == null && <p>Валюта: {currencyLabel(item.currency)}</p>}
          {item.criteriaMode !== 'simple' && <p>{item.deliveryOptions?.length ? deliveryOptionsLabel(item.deliveryOptions) : 'Уточніть способи передачі для точних сповіщень'}</p>}
          <span className={`subscription-status ${item.active ? 'is-active' : ''}`}>Статус: {item.active ? 'Активна' : 'Вимкнена'}</span></div>
        <div className="subscription-actions"><a className="outline-button" href={`/discover?${kind === 'product' ? 'productSubscription' : 'demandSubscription'}=${encodeURIComponent(item.id)}`}>Збігів: {item.matchCount ?? 0}</a><button className="outline-button" disabled={busy || Boolean(draft)} onClick={() => { setError(''); setDraft({ ...criteriaDraft(item), criteriaMode: item.criteriaMode ?? 'legacy', id: item.id, categoryId: item.category.id, active: item.active }); }}>Редагувати</button><button className="outline-button" disabled={busy || Boolean(draft)} onClick={() => toggle(item)}>{item.active ? 'Вимкнути' : 'Увімкнути'}</button><button className="text-button" disabled={busy || Boolean(draft)} onClick={() => { setError(''); setDeleting(item); }}>Видалити</button></div>
      </article>)}</div>}
    </>}
    {deleting && <ConfirmationDialog title="Видалити підписку?" confirmLabel="Видалити" destructive busy={busy} onClose={() => { setDeleting(null); setError(''); }} onConfirm={remove}><p>{deleting.category.name} · {[...(deleting.countryCodes ?? (deleting.countryCode ? [deleting.countryCode] : [])).map(countryName), ...(deleting.regions ?? (deleting.region ? [deleting.region] : [])), ...(deleting.settlements ?? []).map(city => city.name)].join(', ')}</p><p>Нові сповіщення за цією підпискою більше не надходитимуть.</p>{error && <p className="form-error" role="alert">{error}</p>}</ConfirmationDialog>}
  </section>;
}
