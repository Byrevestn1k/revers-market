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
  const change = (patch: Partial<CriteriaDraft>) => onChange({ ...value, ...patch });
  const selectMode = (radiusEnabled: boolean) => { if (radiusEnabled !== value.radiusEnabled) change({ radiusEnabled, countryCodes: [], regions: [], settlements: [], districtName: null, districtRegion: null, suburbsEnabled: false, center: null }); };
  return <div className="subscription-criteria-section">
    <h3>Територія пошуку</h3>
    <div className="subscription-actions">
      <button type="button" className={value.radiusEnabled ? 'outline-button' : 'primary-button'} aria-pressed={!value.radiusEnabled} onClick={() => selectMode(false)}>Місто або область</button>
      <button type="button" className={value.radiusEnabled ? 'primary-button' : 'outline-button'} aria-pressed={value.radiusEnabled} onClick={() => selectMode(true)}>Поруч із точкою</button>
    </div>
    {value.radiusEnabled ? <>
      <p className="subscription-hint">Виберіть адресу, натисніть на мапу або скористайтеся своїм місцезнаходженням.</p>
      <AddressInput value={address} allowApproximate onChange={next => { setAddress(next); if (next.coordinates) change({ center: next.coordinates }); }} />
      <button type="button" className="outline-button" onClick={() => {
        setGeoError('');
        if (!navigator.geolocation) { setGeoError('Місцезнаходження недоступне на цьому пристрої.'); return; }
        navigator.geolocation.getCurrentPosition(position => change({ center: { latitude: position.coords.latitude, longitude: position.coords.longitude } }), error => setGeoError(error.code === 1 ? 'Дозвольте доступ до місцезнаходження в налаштуваннях браузера.' : 'Не вдалося визначити місцезнаходження. Спробуйте ще раз або виберіть точку на мапі.'));
      }}>Моє місцезнаходження</button>
      {geoError && <p className="form-error" role="alert">{geoError}</p>}
      <LocationPointPicker point={value.center} radiusKm={Number(value.radiusKm)} onChange={center => change({ center })} />
      <label>Радіус, км<input type="number" min="1" max="200" step="1" value={value.radiusKm} onChange={event => change({ radiusKm: event.target.value })} /></label>
    </> : <>
      <SettlementPicker value={null} territoryMode allowNationwide label="Країна, область або населений пункт" onCountryChange={code => change({ countryCodes: [code], regions: [], settlements: [], districtName: null, districtRegion: null })} onRegionChange={region => { if (region) change({ countryCodes: [], regions: [region], settlements: [], districtName: null, districtRegion: null }); }} onChange={city => { if (city) change({ countryCodes: [], regions: [], settlements: [city], districtName: null, districtRegion: null }); }} />
      {value.settlements[0]?.district && <button type="button" className="outline-button" onClick={() => change({ districtName: value.settlements[0].district, districtRegion: value.settlements[0].region, settlements: [] })}>Обрати весь {value.settlements[0].district}</button>}
      <p>{value.districtName ? `${value.districtName}, ${value.districtRegion}` : value.countryCodes.includes('UA') ? 'Уся Україна' : value.regions[0] || (value.settlements[0] ? settlementLabel(value.settlements[0]) : 'Територію не вибрано')}</p>
    </>}
  </div>;
}
