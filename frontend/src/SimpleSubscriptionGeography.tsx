import { useState } from 'react';
import AddressInput from './AddressInput';
import { emptyAddress } from './address-model';
import LocationPointPicker from './LocationPointPicker';
import SettlementPicker from './SettlementPicker';
import { settlementLabel } from './settlement-model';
import type { CriteriaDraft } from './subscription-criteria';

export default function SimpleSubscriptionGeography({ value, onChange }: { value: CriteriaDraft; onChange: (value: CriteriaDraft) => void }) {
  const [address, setAddress] = useState(emptyAddress);
  const [geoError, setGeoError] = useState('');
  const [pointMethod, setPointMethod] = useState<'map' | 'address'>('map');
  const change = (patch: Partial<CriteriaDraft>) => onChange({ ...value, ...patch });
  const selectMode = (radiusEnabled: boolean) => { if (radiusEnabled !== value.radiusEnabled) change({ radiusEnabled, countryCodes: [], regions: [], settlements: [], districtName: null, districtRegion: null, suburbsEnabled: false, center: null }); };
  return <div className="subscription-criteria-section">
    <h3>Територія пошуку</h3>
    <div className="subscription-actions">
      <button type="button" className={value.radiusEnabled ? 'outline-button' : 'primary-button'} aria-pressed={!value.radiusEnabled} onClick={() => selectMode(false)}>Місто або область</button>
      <button type="button" className={value.radiusEnabled ? 'primary-button' : 'outline-button'} aria-pressed={value.radiusEnabled} onClick={() => selectMode(true)}>Поруч із точкою</button>
    </div>
    {value.radiusEnabled ? <>
      <p className="subscription-hint">Оберіть спосіб визначення точки пошуку.</p>
      <div className="subscription-actions" role="group" aria-label="Спосіб вибору точки">
        <button type="button" className={pointMethod === 'map' ? 'primary-button' : 'outline-button'} aria-pressed={pointMethod === 'map'} onClick={() => setPointMethod('map')}>Точка на мапі</button>
        <button type="button" className={pointMethod === 'address' ? 'primary-button' : 'outline-button'} aria-pressed={pointMethod === 'address'} onClick={() => setPointMethod('address')}>Ввести адресу</button>
      </div>
      {pointMethod === 'address' && <AddressInput value={address} allowApproximate onChange={next => { setAddress(next); if (next.coordinates) change({ center: next.coordinates }); }} />}
      <button type="button" className="outline-button" onClick={() => {
        setGeoError('');
        if (!navigator.geolocation) { setGeoError('Місцезнаходження недоступне на цьому пристрої.'); return; }
        navigator.geolocation.getCurrentPosition(position => { setPointMethod('map'); setAddress(emptyAddress()); change({ center: { latitude: position.coords.latitude, longitude: position.coords.longitude } }); }, error => setGeoError(error.code === 1 ? 'Дозвольте доступ до місцезнаходження в налаштуваннях браузера.' : 'Не вдалося визначити місцезнаходження. Спробуйте ще раз або виберіть точку на мапі.'));
      }}>Моє місцезнаходження</button>
      {geoError && <p className="form-error" role="alert">{geoError}</p>}
      <LocationPointPicker point={value.center} radiusKm={Number(value.radiusKm)} interactive={pointMethod === 'map'} onChange={center => { setAddress(emptyAddress()); change({ center }); }} />
      <label className="subscription-radius"><span>Радіус пошуку: <b>{value.radiusKm} км</b></span><input type="range" min="1" max="200" step="1" value={value.radiusKm} aria-label="Радіус, км" onChange={event => change({ radiusKm: event.target.value })} /></label>
    </> : <>
      <SettlementPicker value={null} territoryMode allowNationwide label="Країна, область або населений пункт" onCountryChange={code => change({ countryCodes: [code], regions: [], settlements: [], districtName: null, districtRegion: null })} onRegionChange={region => { if (region) change({ countryCodes: [], regions: [region], settlements: [], districtName: null, districtRegion: null }); }} onChange={city => { if (city) change({ countryCodes: [], regions: [], settlements: [city], districtName: null, districtRegion: null }); }} />
      {value.settlements[0]?.district && <button type="button" className="outline-button" onClick={() => change({ districtName: value.settlements[0].district, districtRegion: value.settlements[0].region, settlements: [] })}>Обрати весь {value.settlements[0].district}</button>}
      <p>{value.districtName ? `${value.districtName}, ${value.districtRegion}` : value.countryCodes.includes('UA') ? 'Уся Україна' : value.regions[0] || (value.settlements[0] ? settlementLabel(value.settlements[0]) : 'Територію не вибрано')}</p>
    </>}
  </div>;
}
