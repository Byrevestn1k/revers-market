import { COUNTRIES } from './countries';
import type { Settlement } from './settlement-model';
import type { DeliveryOption } from './DeliveryOptionsFields';

export const receiptLabels = {
  SELF_PICKUP: 'Самовивіз — покупець забирає товар у продавця',
  SELLER_DELIVERY: 'Доставка продавцем — продавець привозить товар у місце покупця',
};
export type ReceiptMethod = keyof typeof receiptLabels;
export type SubscriptionCriteria = {
  districtName?: string | null; districtRegion?: string | null;
  countryCode: string | null; region: string | null; countryCodes: string[]; regions: string[]; settlementCodes: string[]; settlements: Settlement[];
  center: { latitude: number; longitude: number } | null; radiusKm: number | null;
  cityOutsideKm: number | null;
  minQuantity: number | null; maxQuantity: number | null; unit: string | null;
  minPrice: number | null; maxPrice: number | null; currency: string | null; receiptMethods: ReceiptMethod[];
  deliveryOptions?: DeliveryOption[] | null;
};
export type CriteriaDraft = {
  districtName: string | null; districtRegion: string | null;
  countryCodes: string[]; regions: string[]; settlements: Settlement[]; suburbsEnabled: boolean; cityOutsideKm: string;
  center: { latitude: number; longitude: number } | null; radiusEnabled: boolean; radiusKm: string;
  minQuantity: string; maxQuantity: string; unit: string;
  minPrice: string; maxPrice: string; currency: string; receiptMethods: ReceiptMethod[];
  deliveryOptions: DeliveryOption[];
};
export const emptyCriteria = (): CriteriaDraft => ({ districtName: null, districtRegion: null, countryCodes: [], regions: [], settlements: [], suburbsEnabled: false, cityOutsideKm: '10', center: null, radiusEnabled: false, radiusKm: '10',
  minQuantity: '', maxQuantity: '', unit: '', minPrice: '', maxPrice: '', currency: '', receiptMethods: ['SELF_PICKUP', 'SELLER_DELIVERY'], deliveryOptions: [] });
export const criteriaDraft = (item: Partial<SubscriptionCriteria>): CriteriaDraft => ({
  ...emptyCriteria(), districtName: item.districtName ?? null, districtRegion: item.districtRegion ?? null, countryCodes: item.countryCodes ?? (item.countryCode ? [item.countryCode] : []), regions: item.regions ?? (item.region ? [item.region] : []), settlements: item.settlements ?? [],
  suburbsEnabled: item.cityOutsideKm != null, cityOutsideKm: String(Math.min(item.cityOutsideKm ?? 10, 20)),
  center: item.center ?? null, radiusEnabled: item.radiusKm != null, radiusKm: String(item.radiusKm ?? 10),
  minQuantity: item.minQuantity == null ? '' : String(item.minQuantity), maxQuantity: item.maxQuantity == null ? '' : String(item.maxQuantity), unit: item.unit ?? '',
  minPrice: item.minPrice == null ? '' : String(item.minPrice), maxPrice: item.maxPrice == null ? '' : String(item.maxPrice), currency: item.currency ?? '', receiptMethods: item.receiptMethods?.length ? item.receiptMethods : ['SELF_PICKUP', 'SELLER_DELIVERY'], deliveryOptions: item.deliveryOptions ?? [],
});
export const criteriaPayload = (draft: CriteriaDraft) => ({
  districtName: draft.districtName, districtRegion: draft.districtRegion, countryCodes: draft.countryCodes, regions: draft.countryCodes.includes('UA') ? [] : draft.regions,
  settlementCodes: draft.countryCodes.includes('UA') ? [] : draft.settlements.filter(city => draft.suburbsEnabled || !draft.regions.includes(city.region)).map(item => item.code),
  center: draft.radiusEnabled ? draft.center : null, radiusKm: draft.radiusEnabled ? Number(draft.radiusKm) : null,
  cityOutsideKm: !draft.countryCodes.includes('UA') && draft.suburbsEnabled && draft.settlements.length ? Number(draft.cityOutsideKm) : null,
  minQuantity: draft.minQuantity === '' ? null : Number(draft.minQuantity), maxQuantity: draft.maxQuantity === '' ? null : Number(draft.maxQuantity), unit: draft.unit || null,
  minPrice: draft.minPrice === '' ? null : Number(draft.minPrice), maxPrice: draft.maxPrice === '' ? null : Number(draft.maxPrice), currency: draft.currency || null, receiptMethods: draft.receiptMethods, deliveryOptions: draft.deliveryOptions,
});
export const countryName = (code: string | null | undefined) => COUNTRIES.find(item => item.code === code)?.name ?? code ?? 'Країна не обмежена';
export const receiptLabel = (method?: ReceiptMethod | null) => method ? receiptLabels[method] : 'Спосіб отримання не вказано';
