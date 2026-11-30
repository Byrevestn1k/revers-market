import { describe, expect, it } from 'vitest';
import { matchDelivery, newListingDeliveryOptions, validListingPointTransition, postalTermsDefined, productSupportsOption, validateDeliveryOptions, type DeliveryOption, type DeliveryPlace } from './delivery-compatibility.js';

const rivne: DeliveryPlace = { settlementCode: 'UA56060470010041018', region: 'Рівненська область', publicPoint: { latitude: 50.62, longitude: 26.25 }, verifiedPoint: true };
const lutsk: DeliveryPlace = { settlementCode: null, region: 'Волинська область', publicPoint: { latitude: 50.75, longitude: 25.33 }, verifiedPoint: true };
const unknown: DeliveryPlace = { settlementCode: null, region: null, publicPoint: null };
const buyer = (options: DeliveryOption[], place = rivne) => ({ options, place });
const seller = (options: DeliveryOption[], place = rivne) => ({ options, place });

describe('delivery compatibility', () => {
  it('uses the listing point for new delivery options even if the client supplies another centre', () => {
    expect(newListingDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: 10, place: lutsk }])).toEqual([{ method: 'SELLER_DELIVERY', radiusKm: 10, useListingPoint: true }]);
    expect(newListingDeliveryOptions([{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }])).toEqual([{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }]);
  });

  it('checks pickup with geographic kilometres and regions', () => {
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 50 }]), seller([{ method: 'SELF_PICKUP' }])).status).toBe('EXACT_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 10 }]), seller([{ method: 'SELF_PICKUP' }], lutsk)).status).toBe('NO_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', region: 'Рівненська область' }]), seller([{ method: 'SELF_PICKUP' }], lutsk)).status).toBe('NO_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 50 }], unknown), seller([{ method: 'SELF_PICKUP' }])).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 1 }]), seller([{ method: 'SELF_PICKUP' }])).status).toBe('UNKNOWN');
  });

  it('keeps the old delivery centre until the listing is switched to its own point', () => {
    const old = { ...lutsk, precision: 'exact' as const };
    const listing = { ...rivne, precision: 'exact' as const };
    const wanted = buyer([{ method: 'SELLER_DELIVERY' }], listing);
    const legacy: DeliveryOption = { method: 'SELLER_DELIVERY', radiusKm: 10, place: old };
    expect(matchDelivery(wanted, seller([legacy], listing)).status).toBe('NO_MATCH');
    expect(matchDelivery(wanted, seller([{ ...legacy, useListingPoint: true }], listing)).status).toBe('EXACT_MATCH');
    expect(legacy.place).toEqual(old);
  });

  it('requires a confirmed geographic change and retains the legacy centre', () => {
    const previous: DeliveryOption[] = [{ method: 'SELLER_DELIVERY', radiusKm: 10, place: lutsk }];
    const next = [{ ...previous[0], useListingPoint: true as const }];
    const current = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    const publicLocation = { latitude: 50.63, longitude: 26.25, settlementCode: rivne.settlementCode };
    expect(validListingPointTransition(previous, undefined, { price: 20 }, current)).toBe(true);
    expect(validListingPointTransition(previous, next, { publicLocation }, current)).toBe(false);
    expect(validListingPointTransition(previous, next, { publicLocation, confirmListingPoint: false }, current)).toBe(false);
    expect(validListingPointTransition(previous, next, { publicLocation: { ...current }, confirmListingPoint: true }, current)).toBe(false);
    expect(validListingPointTransition(previous, next, { publicLocation, confirmListingPoint: true }, current)).toBe(true);
    expect(validListingPointTransition(next, next, { price: 20 }, current)).toBe(true);
    expect(validListingPointTransition(previous, [{ ...next[0], place: rivne }], { publicLocation, confirmListingPoint: true }, current)).toBe(false);
  });

  it('requires an explicit transition when a geographic method is added to a legacy listing', () => {
    const old: DeliveryOption[] = [{ method: 'SELF_PICKUP', place: rivne }];
    const current = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    const point = { ...rivne.publicPoint!, settlementCode: rivne.settlementCode };
    const added: DeliveryOption = { method: 'SELLER_DELIVERY', radiusKm: 5, useListingPoint: true };
    expect(validListingPointTransition(old, [...old, added], { publicLocation: point }, current)).toBe(false);
    const switched = [{ ...old[0], useListingPoint: true as const }, added];
    expect(validListingPointTransition(old, switched, { publicLocation: point }, current)).toBe(false);
    expect(validListingPointTransition(old, switched, { publicLocation: point, confirmListingPoint: true }, current)).toBe(true);
    expect(validListingPointTransition(switched, switched, { price: 20 }, current)).toBe(true);
  });

  it('rejects unconfirmed legacy radius and centre changes', () => {
    const old: DeliveryOption[] = [{ method: 'SELF_PICKUP', radiusKm: 5, place: rivne }];
    const current = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    expect(validListingPointTransition(old, [{ ...old[0], radiusKm: 10 }], {}, current)).toBe(false);
    expect(validListingPointTransition(old, [{ ...old[0], place: lutsk }], {}, current)).toBe(false);
    expect(validListingPointTransition(old, old, { price: 12 }, current)).toBe(true);
  });

  it('accepts an offer using the public terms of a transitioned product', () => {
    const stored: DeliveryOption = { method: 'SELLER_DELIVERY', radiusKm: 10, place: lutsk, useListingPoint: true };
    const offered: DeliveryOption = { method: 'SELLER_DELIVERY', radiusKm: 10, useListingPoint: true };
    expect(productSupportsOption(stored, offered)).toBe(true);
    expect(productSupportsOption(stored, { ...offered, radiusKm: 20 })).toBe(false);
  });

  it('requires confirmation before disabling a legacy delivery centre', () => {
    const old: DeliveryOption[] = [{ method: 'SELF_PICKUP', place: rivne }];
    const next: DeliveryOption[] = [{ method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }];
    const current = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    const publicLocation = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    expect(validListingPointTransition(old, next, { publicLocation }, current)).toBe(false);
    expect(validListingPointTransition(old, next, { publicLocation, confirmListingPoint: true }, current)).toBe(true);
  });

  it('rejects a partial transition that leaves another legacy centre active', () => {
    const old: DeliveryOption[] = [{ method: 'SELF_PICKUP', place: rivne }, { method: 'SELLER_DELIVERY', radiusKm: 10, place: lutsk }];
    const next: DeliveryOption[] = [{ ...old[0], useListingPoint: true }, old[1]];
    const current = { latitude: 50.62, longitude: 26.25, settlementCode: rivne.settlementCode };
    expect(validListingPointTransition(old, next, { publicLocation: { latitude: 50.63, longitude: 26.25, settlementCode: rivne.settlementCode }, confirmListingPoint: true }, current)).toBe(false);
  });

  it('checks seller delivery reach independently from pickup reach', () => {
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }]), seller([{ method: 'SELLER_DELIVERY', radiusKm: 20 }])).status).toBe('EXACT_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }]), seller([{ method: 'SELLER_DELIVERY', radiusKm: 20 }], lutsk)).status).toBe('NO_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }], unknown), seller([{ method: 'SELLER_DELIVERY', radiusKm: 20 }])).status).toBe('UNKNOWN');
  });

  it('does not trust old unverified coordinates even when they coincide', () => {
    const corrupt = { ...rivne, publicPoint: { latitude: 0, longitude: 0 }, verifiedPoint: false };
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }], corrupt), seller([{ method: 'SELLER_DELIVERY', radiusKm: 10 }], corrupt)).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 0 }], corrupt), seller([{ method: 'SELF_PICKUP' }], corrupt)).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }], corrupt), seller([{ method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }])).status).toBe('EXACT_MATCH');
  });

  it('treats legacy zero-radius and incomplete geography conservatively', () => {
    const sameSettlementWithoutPoints = { ...rivne, publicPoint: null, verifiedPoint: false };
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 0 }], sameSettlementWithoutPoints), seller([{ method: 'SELF_PICKUP' }], sameSettlementWithoutPoints)).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }], sameSettlementWithoutPoints), seller([{ method: 'SELLER_DELIVERY', radiusKm: 0 }], sameSettlementWithoutPoints)).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }], { ...sameSettlementWithoutPoints, settlementCode: null }), seller([{ method: 'SELLER_DELIVERY', radiusKm: 0 }], sameSettlementWithoutPoints)).status).toBe('UNKNOWN');
  });

  it('uses verified points for radius matches and rejects incompatible points', () => {
    const nearby = { ...rivne, publicPoint: { latitude: 50.62, longitude: 26.26 } };
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 5 }], nearby), seller([{ method: 'SELF_PICKUP' }], rivne)).status).toBe('EXACT_MATCH');
    expect(matchDelivery(buyer([{ method: 'SELLER_DELIVERY' }], lutsk), seller([{ method: 'SELLER_DELIVERY', radiusKm: 5 }], rivne)).status).toBe('NO_MATCH');
  });

  it('checks postal regions and prefers any real exact method', () => {
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA', 'UKRPOSHTA'] }]), seller([{ method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }])).status).toBe('EXACT_MATCH');
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }]), seller([{ method: 'POSTAL_DELIVERY', regions: ['Волинська область'], postalOperators: ['NOVA_POSHTA'] }])).status).toBe('NO_MATCH');
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY' }], unknown), seller([{ method: 'POSTAL_DELIVERY', nationwide: true }])).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([{ method: 'SELF_PICKUP', radiusKm: 0 }, { method: 'POSTAL_DELIVERY', postalOperators: ['NOVA_POSHTA'] }], { ...rivne, publicPoint: null, verifiedPoint: false }), seller([{ method: 'SELF_PICKUP' }, { method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] }])).methods).toEqual(['POSTAL_DELIVERY']);
  });

  it('requires shared operators without blocking an independent pickup match', () => {
    const buyerPostal: DeliveryOption = { method: 'POSTAL_DELIVERY', postalOperators: ['UKRPOSHTA'] };
    const sellerPostal: DeliveryOption = { method: 'POSTAL_DELIVERY', nationwide: true, postalOperators: ['NOVA_POSHTA'] };
    expect(matchDelivery(buyer([buyerPostal]), seller([sellerPostal])).status).toBe('NO_MATCH');
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY' }]), seller([sellerPostal])).status).toBe('UNKNOWN');
    expect(matchDelivery(buyer([buyerPostal, { method: 'SELF_PICKUP', region: 'Рівненська область' }]), seller([sellerPostal, { method: 'SELF_PICKUP' }])).methods).toEqual(['SELF_PICKUP']);
    expect(matchDelivery(buyer([{ method: 'FLEXIBLE' }]), seller([sellerPostal])).status).toBe('POSSIBLE_AGREEMENT');
    expect(validateDeliveryOptions([{ ...buyerPostal, postalOperators: ['UKRPOSHTA', 'UKRPOSHTA'] }], 'buyer')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'POSTAL_DELIVERY', postalOperators: ['INVALID'] }], 'buyer')).toBe(false);
    expect(postalTermsDefined([{ method: 'POSTAL_DELIVERY' }])).toBe(false);
    expect(postalTermsDefined([{ method: 'POSTAL_DELIVERY' }], [{ method: 'POSTAL_DELIVERY' }])).toBe(true);
    expect(productSupportsOption({ ...sellerPostal, postalOperators: ['NOVA_POSHTA', 'UKRPOSHTA'] }, sellerPostal)).toBe(true);
    expect(productSupportsOption(sellerPostal, { ...sellerPostal, postalOperators: ['UKRPOSHTA'] })).toBe(false);
  });

  it('keeps flexibility separate from confirmed compatibility', () => {
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY' }]), seller([{ method: 'SELF_PICKUP' }, { method: 'FLEXIBLE' }])).status).toBe('POSSIBLE_AGREEMENT');
    expect(matchDelivery(buyer([{ method: 'POSTAL_DELIVERY' }]), seller([{ method: 'SELF_PICKUP' }])).status).toBe('NO_MATCH');
    expect(matchDelivery({ options: null, place: rivne }, seller([{ method: 'FLEXIBLE' }])).status).toBe('UNKNOWN');
  });

  it('rejects incomplete or overlapping geographic options', () => {
    expect(validateDeliveryOptions([{ method: 'POSTAL_DELIVERY' }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: 20, regions: ['Рівненська область'] }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELF_PICKUP', radiusKm: -1 }], 'buyer')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELF_PICKUP', radiusKm: 0 }], 'buyer')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: 0 }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELF_PICKUP', radiusKm: 0.5 }], 'buyer')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: 0.99 }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: Number.NaN }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: Number.POSITIVE_INFINITY }], 'seller')).toBe(false);
    expect(validateDeliveryOptions([{ method: 'SELF_PICKUP', radiusKm: 1 }], 'buyer')).toBe(true);
    expect(validateDeliveryOptions([{ method: 'SELLER_DELIVERY', radiusKm: 1.5 }], 'seller')).toBe(true);
    expect(validateDeliveryOptions([{ method: 'POSTAL_DELIVERY', nationwide: true }], 'seller')).toBe(true);
  });
});
