import { distanceKm } from './city-boundaries.js';
import type { MapPoint } from './map-service.js';
import { getSettlement, listSettlementRegions } from './settlements.js';
import { isDeepStrictEqual } from 'node:util';

export const DELIVERY_METHODS = ['SELF_PICKUP', 'SELLER_DELIVERY', 'POSTAL_DELIVERY', 'FLEXIBLE'] as const;
export type DeliveryMethod = typeof DELIVERY_METHODS[number];
export type DeliveryStatus = 'EXACT_MATCH' | 'POSSIBLE_AGREEMENT' | 'NO_MATCH' | 'UNKNOWN';
export const POSTAL_OPERATORS = ['NOVA_POSHTA', 'UKRPOSHTA'] as const;
export type DeliveryOption = {
  method: DeliveryMethod;
  radiusKm?: number;
  region?: string;
  regions?: string[];
  nationwide?: boolean;
  place?: DeliveryPlace;
  useListingPoint?: boolean;
  postalOperators?: typeof POSTAL_OPERATORS[number][];
};
export type DeliveryPlace = { settlementCode: string | null; region: string | null; publicPoint: MapPoint | null; precision?: 'exact'; confirmCity?: boolean; verifiedPoint?: boolean };
export type DeliveryParty = { options: DeliveryOption[] | null; place: DeliveryPlace };
export type DeliveryMatch = { status: DeliveryStatus; methods: DeliveryMethod[] };

// New listings always use their own public point. A supplied delivery centre
// is not retained as a second active location.
export function newListingDeliveryOptions(options: DeliveryOption[] | undefined): DeliveryOption[] | undefined {
  return options?.map(option => {
    if (option.method !== 'SELF_PICKUP' && option.method !== 'SELLER_DELIVERY') return option;
    const { place: _place, ...terms } = option;
    return { ...terms, useListingPoint: true };
  });
}

// Retired delivery centres remain in storage, never in listing responses.
export function publicDeliveryOptions(options: DeliveryOption[] | null): DeliveryOption[] | null {
  return options?.map(option => {
    if (!option.useListingPoint) return option;
    const { place: _place, ...publicTerms } = option;
    return publicTerms;
  }) ?? null;
}

// A legacy centre can only be retired in an explicit geographic update.
export function validListingPointTransition(previous: DeliveryOption[] | null, next: DeliveryOption[] | undefined, input: Record<string, unknown>, current: { latitude: number | null; longitude: number | null; settlementCode: string | null }): boolean {
  if (input.confirmListingPoint !== undefined && input.confirmListingPoint !== true) return false;
  const old = previous ?? [];
  const point = input.publicLocation as { latitude?: number; longitude?: number; settlementCode?: string } | null | undefined;
  const moving = Boolean(point && (point.latitude !== current.latitude || point.longitude !== current.longitude || point.settlementCode !== current.settlementCode));
  if (!next) return input.confirmListingPoint === undefined && !(moving && old.some(option => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method) && !option.useListingPoint));
  if (next.some(option => old.find(item => item.method === option.method)?.useListingPoint && !option.useListingPoint)) return false;
  const isGeo = (option: DeliveryOption) => ['SELF_PICKUP', 'SELLER_DELIVERY'].includes(option.method);
  if (next.some(option => isGeo(option) && !old.some(item => item.method === option.method) && !option.useListingPoint)) return false;
  const switching = next.filter(option => option.useListingPoint && old.some(item => item.method === option.method && !item.useListingPoint));
  const removedLegacy = old.some(option => isGeo(option) && !option.useListingPoint && !next.some(item => item.method === option.method));
  if (!switching.length && removedLegacy) return input.confirmListingPoint === true && Boolean(input.publicLocation && typeof input.publicLocation === 'object') && !next.some(option => isGeo(option) && old.some(item => item.method === option.method && !item.useListingPoint));
  if (!switching.length) return input.confirmListingPoint === undefined && !((moving || next.some(option => isGeo(option) && (!old.some(item => item.method === option.method) || old.some(item => item.method === option.method && !item.useListingPoint && !isDeepStrictEqual(item, option))))) && old.some(option => isGeo(option) && !option.useListingPoint));
  if (input.confirmListingPoint !== true || !input.publicLocation || typeof input.publicLocation !== 'object') return false;
  if (next.some(option => isGeo(option) && old.some(item => item.method === option.method && !item.useListingPoint) && !option.useListingPoint)) return false;
  const location = input.publicLocation as { latitude: number; longitude: number; settlementCode: string };
  const pointChanged = location.latitude !== current.latitude || location.longitude !== current.longitude || location.settlementCode !== current.settlementCode;
  const termsChanged = removedLegacy || next.some(option => isGeo(option) && !old.some(item => item.method === option.method)) || switching.some(option => {
    const before = old.find(item => item.method === option.method);
    return before && (option.radiusKm !== before.radiusKm || option.region !== before.region || !isDeepStrictEqual(option.regions, before.regions));
  });
  if (!pointChanged && !termsChanged) return false;
  return switching.every(option => {
    const before = old.find(item => item.method === option.method);
    return !before?.place || isDeepStrictEqual(before.place, option.place);
  });
}

// Unchanged legacy postal terms remain editable; new postal terms need an
// explicit operator. A missing legacy value never means all operators.
export function postalTermsDefined(options: DeliveryOption[] | null | undefined, previous?: DeliveryOption[] | null): boolean {
  const postal = options?.find(option => option.method === 'POSTAL_DELIVERY');
  if (!postal || postal.postalOperators?.length) return true;
  const old = previous?.find(option => option.method === 'POSTAL_DELIVERY');
  return Boolean(old && isDeepStrictEqual(old, postal));
}

export function productSupportsOption(productOption: DeliveryOption, offerOption: DeliveryOption): boolean {
  if (productOption.method !== 'POSTAL_DELIVERY' || offerOption.method !== 'POSTAL_DELIVERY') return isDeepStrictEqual(publicDeliveryOptions([productOption])?.[0], publicDeliveryOptions([offerOption])?.[0]);
  const { postalOperators: available, ...productTerms } = productOption;
  const { postalOperators: offered, ...offerTerms } = offerOption;
  if (!available?.length && !offered?.length) return isDeepStrictEqual(productOption, offerOption);
  return isDeepStrictEqual(productTerms, offerTerms) && Boolean(available?.length && offered?.length && offered.every(operator => available.includes(operator)));
}

const regions = new Set(listSettlementRegions().regions);
// A private public point may be rounded to 0.01 degrees. Two rounded points can
// shift their relative distance by roughly 1.3 km; keep threshold cases unknown.
const PUBLIC_POINT_UNCERTAINTY_KM = 1.5;
const radiusStatus = (a: MapPoint, b: MapPoint, radiusKm: number, exact: boolean): DeliveryStatus => {
  const distance = distanceKm(a, b);
  if (!Number.isFinite(distance)) return 'UNKNOWN';
  const margin = exact ? 0 : PUBLIC_POINT_UNCERTAINTY_KM;
  if (distance + margin <= radiusKm) return 'EXACT_MATCH';
  if (distance - margin > radiusKm) return 'NO_MATCH';
  return 'UNKNOWN';
};

export function validateDeliveryOptions(value: unknown, role: 'buyer' | 'seller'): value is DeliveryOption[] {
  if (!Array.isArray(value) || value.length < 1 || value.length > 4) return false;
  const seen = new Set<string>();
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !DELIVERY_METHODS.includes(item.method)) return false;
    if (seen.has(item.method)) return false;
    seen.add(item.method);
    const allowed = item.method === 'SELF_PICKUP' && role === 'buyer' ? ['method', 'radiusKm', 'region', 'place']
      : item.method === 'SELF_PICKUP' && role === 'seller' ? ['method', 'place']
      : item.method === 'SELLER_DELIVERY' && role === 'seller' ? ['method', 'radiusKm', 'regions', 'place']
      : item.method === 'POSTAL_DELIVERY' && role === 'seller' ? ['method', 'nationwide', 'regions', 'postalOperators']
      : item.method === 'POSTAL_DELIVERY' ? ['method', 'postalOperators'] : item.method === 'SELLER_DELIVERY' && role === 'buyer' ? ['method', 'place'] : ['method'];
    if (Object.keys(item).some(key => ![...allowed, 'useListingPoint'].includes(key))) return false;
    if (item.useListingPoint !== undefined && (item.useListingPoint !== true || !['SELF_PICKUP', 'SELLER_DELIVERY'].includes(item.method))) return false;
    // A zero-radius public point cannot prove that two private locations are
    // identical. New radius rules therefore start at one kilometre; existing
    // zero-radius records remain readable and are handled conservatively below.
    if (item.radiusKm !== undefined && (typeof item.radiusKm !== 'number' || !Number.isFinite(item.radiusKm) || item.radiusKm < 1 || item.radiusKm > 500)) return false;
    if (item.region !== undefined && !regions.has(item.region)) return false;
    if (item.regions !== undefined && (!Array.isArray(item.regions) || !item.regions.length || item.regions.length > 30
      || item.regions.some((region: unknown) => !regions.has(region as string)) || new Set(item.regions).size !== item.regions.length)) return false;
    if (item.nationwide !== undefined && item.nationwide !== true) return false;
    if (item.postalOperators !== undefined && (!Array.isArray(item.postalOperators) || !item.postalOperators.length || item.postalOperators.some((operator: unknown) => !POSTAL_OPERATORS.includes(operator as typeof POSTAL_OPERATORS[number])) || new Set(item.postalOperators).size !== item.postalOperators.length)) return false;
    if (item.place !== undefined) {
      const place = item.place as DeliveryPlace;
      if (!place || typeof place !== 'object' || Array.isArray(place) || Object.keys(place).some(key => !['settlementCode', 'region', 'publicPoint', 'precision', 'confirmCity'].includes(key))
        || (place.precision !== undefined && place.precision !== 'exact') || (place.confirmCity !== undefined && typeof place.confirmCity !== 'boolean')
        || place.settlementCode !== null && typeof place.settlementCode !== 'string'
        || place.region !== null && !regions.has(place.region)
        || place.settlementCode !== null && (!getSettlement(place.settlementCode) || getSettlement(place.settlementCode)?.region !== place.region)
        || place.publicPoint !== null && (!place.publicPoint || !Number.isFinite(place.publicPoint.latitude) || !Number.isFinite(place.publicPoint.longitude)
          || Math.abs(place.publicPoint.latitude) > 90 || Math.abs(place.publicPoint.longitude) > 180
          || (place.precision !== 'exact' && (Math.abs(place.publicPoint.latitude * 100 - Math.round(place.publicPoint.latitude * 100)) > 0.000001
          || Math.abs(place.publicPoint.longitude * 100 - Math.round(place.publicPoint.longitude * 100)) > 0.000001)))) return false;
    }
    if (item.method === 'SELF_PICKUP' && role === 'buyer' && item.radiusKm === undefined && item.region === undefined) return false;
    if (item.method === 'SELLER_DELIVERY' && role === 'seller' && item.radiusKm === undefined && item.regions === undefined) return false;
    if (item.method === 'POSTAL_DELIVERY' && role === 'seller' && !item.nationwide && !item.regions?.length) return false;
    if (item.radiusKm !== undefined && (item.region || item.regions)) return false;
    if (item.nationwide && item.regions) return false;
  }
  return true;
}

function compatible(method: DeliveryMethod, buyer: DeliveryOption, seller: DeliveryOption, buyerPlace: DeliveryPlace, sellerPlace: DeliveryPlace): DeliveryStatus {
  if (method === 'SELF_PICKUP') {
    if (buyer.region && sellerPlace.region) return buyer.region === sellerPlace.region ? 'EXACT_MATCH' : 'NO_MATCH';
    if (buyer.region) return 'UNKNOWN';
    if (buyer.radiusKm !== undefined) {
      if (!buyerPlace.publicPoint || !sellerPlace.publicPoint) return 'UNKNOWN';
      if (!buyerPlace.verifiedPoint || !sellerPlace.verifiedPoint) return 'UNKNOWN';
      return radiusStatus(buyerPlace.publicPoint, sellerPlace.publicPoint, buyer.radiusKm, buyerPlace.precision === 'exact' && sellerPlace.precision === 'exact');
    }
  }
  if (method === 'SELLER_DELIVERY') {
    if (seller.regions?.length && buyerPlace.region) return seller.regions.includes(buyerPlace.region) ? 'EXACT_MATCH' : 'NO_MATCH';
    if (seller.regions?.length) return 'UNKNOWN';
    if (seller.radiusKm !== undefined) {
      if (!sellerPlace.publicPoint || !buyerPlace.publicPoint) return 'UNKNOWN';
      if (!sellerPlace.verifiedPoint || !buyerPlace.verifiedPoint) return 'UNKNOWN';
      return radiusStatus(sellerPlace.publicPoint, buyerPlace.publicPoint, seller.radiusKm, buyerPlace.precision === 'exact' && sellerPlace.precision === 'exact');
    }
  }
  if (method === 'POSTAL_DELIVERY') {
    if (!buyer.postalOperators?.length || !seller.postalOperators?.length) return 'UNKNOWN';
    if (!buyer.postalOperators.some(operator => seller.postalOperators!.includes(operator))) return 'NO_MATCH';
    if (!buyerPlace.region) return 'UNKNOWN';
    return seller.nationwide || seller.regions?.includes(buyerPlace.region) ? 'EXACT_MATCH' : 'NO_MATCH';
  }
  return 'UNKNOWN';
}

export function matchDelivery(buyer: DeliveryParty, seller: DeliveryParty): DeliveryMatch {
  if (!buyer.options || !seller.options) return { status: 'UNKNOWN', methods: [] };
  const exact: DeliveryMethod[] = [];
  let unknown = false;
  for (const buyerOption of buyer.options) {
    if (buyerOption.method === 'FLEXIBLE') continue;
    const sellerOption = seller.options.find(option => option.method === buyerOption.method);
    if (!sellerOption) continue;
    const result = compatible(buyerOption.method, buyerOption, sellerOption, buyerOption.useListingPoint ? buyer.place : buyerOption.place ?? buyer.place, sellerOption.useListingPoint ? seller.place : sellerOption.place ?? seller.place);
    if (result === 'EXACT_MATCH') exact.push(buyerOption.method);
    if (result === 'UNKNOWN') unknown = true;
  }
  if (exact.length) return { status: 'EXACT_MATCH', methods: exact };
  if (buyer.options.some(option => option.method === 'FLEXIBLE') || seller.options.some(option => option.method === 'FLEXIBLE')) return { status: 'POSSIBLE_AGREEMENT', methods: [] };
  return { status: unknown ? 'UNKNOWN' : 'NO_MATCH', methods: [] };
}
