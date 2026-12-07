import { afterEach, describe, expect, it, vi } from 'vitest'
import { hereRequest, resolveSettlement, matchesHouseNumber, normalizeHouseNumber, splitHouseNumber, type Settlement } from './settlement-model'

describe('house number suffixes', () => {
    it('normalizes case, spaces, dashes and similar Latin letters', () => {
        expect(splitHouseNumber('91-А')).toEqual({ number: '91', letter: 'А' })
        expect(normalizeHouseNumber('91 A')).toBe('91А')
        for (const value of ['91А', '91 а', '91-А', '91A']) expect(matchesHouseNumber('91а', value)).toBe(true)
        expect(matchesHouseNumber('91В', '91B')).toBe(true)
        expect(matchesHouseNumber('91І', '91I')).toBe(true)
    })
    it('does not match a different or missing suffix', () => {
        expect(matchesHouseNumber('91', '91Б')).toBe(false)
        expect(matchesHouseNumber('91А', '91Б')).toBe(false)
        expect(matchesHouseNumber('91В', '91Є')).toBe(false)
    })
})

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('selected settlement identity', () => {
  it('offers a next step when the geocoding network is unavailable', async () => {
    vi.stubEnv('VITE_HERE_API_KEY','test-key')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    await expect(hereRequest('geocode', { q:'Рівне' })).rejects.toThrow('Перевірте з’єднання або оберіть точку на мапі')
  })
  for (const city of [
    { code:'UA56040110010080334', name:'Дубно', type:'city', district:'Дубенський район', region:'Рівненська область', community:'Дубенська' },
    { code:'UA05120070010068103', name:'Калинівка', type:'city', district:'Хмільницький район', region:'Вінницька область', community:'Калинівська' },
  ] as Settlement[]) {
    it(`keeps the selected city ${city.name} when a village has the same name in another district`, async () => {
      vi.stubEnv('VITE_HERE_API_KEY','test-key')
      vi.stubGlobal('fetch', vi.fn(async (input:string) => {
        if (String(input).includes('/api/settlements?')) return {ok:true,json:async()=>({settlements:[city,{...city,code:'OTHER',type:'village',district:'Інший район'}]})}
        return {ok:true,json:async()=>({items:[{id:'selected-city',resultType:'locality',address:{city:city.name,county:city.region,state:city.region,countryCode:'UKR'},position:{lat:50,lng:26}}]})}
      }))
      const selected=await resolveSettlement(city)
      expect(selected.code).toBe(city.code)
      expect(selected.coordinates).toEqual({latitude:50,longitude:26})
    })
  }
})
