// QA-only provider fixture. The application and its verification remain unchanged.
const target = new URL(process.env.DATABASE_URL || 'postgres://invalid/invalid');
if (target.hostname !== '127.0.0.1' || target.port !== '55443' || target.pathname !== '/step36_redesign_qa' || !process.env.STEP36_QA_NONCE || !process.env.STEP36_QA_SYSTEM_ID || process.env.NODE_ENV !== 'test') throw new Error('Nominatim fixture requires isolated QA environment');
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname !== 'nominatim.openstreetmap.org') return originalFetch(input, init);
  if (url.pathname === '/search') {
    const name = url.searchParams.get('city');
    const city = name === 'Рівне' ? { code: 'UA56060470010041018', lat: 50.62, lon: 26.25, south: 50.58, north: 50.66, west: 26.17, east: 26.32 }
      : name === 'Здолбунів' ? { code: 'UA56060250010051586', lat: 50.52, lon: 26.24, south: 50.49, north: 50.55, west: 26.20, east: 26.29 }
      : name === 'Дубно' ? { code: 'UA56040110010080334', lat: 50.4166, lon: 25.734, south: 50.39, north: 50.44, west: 25.69, east: 25.78 } : null;
    if (!city) return Response.json([]);
    const { west, east, south, north } = city;
    return Response.json([{ name, class: 'place', type: 'city', osm_type: 'relation', osm_id: 123, lat: String(city.lat), lon: String(city.lon), extratags: { katotth: city.code }, address: { state: 'Рівненська область', country_code: 'ua' }, geojson: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }]);
  }
  if (url.pathname !== '/reverse') return new Response('', { status: 503 });
  const lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  const city = lat >= 50.58 && lat <= 50.66 && lon >= 26.17 && lon <= 26.32 ? 'Рівне'
    : lat >= 50.49 && lat <= 50.55 && lon >= 26.20 && lon <= 26.29 ? 'Здолбунів'
    : lat >= 50.39 && lat <= 50.44 && lon >= 25.69 && lon <= 25.78 ? 'Дубно' : null;
  return city ? Response.json({ address: { city, state: 'Рівненська область', country_code: 'ua' } }) : new Response('', { status: 503 });
};
