const UA = { 'user-agent': 'GianAI/0.1 (+https://gian-ai.expo.app)', referer: 'https://gian-ai.expo.app/' };
const dorme = (n) => new Promise((r) => setTimeout(r, n));
async function g(nome, url, leggi) {
  const t = Date.now();
  try { const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }); const b = Buffer.from(await r.arrayBuffer()); console.log(`\n## ${nome} HTTP ${r.status} ${Date.now() - t}ms ${r.headers.get('content-type')} ${b.length}b cors=${r.headers.get('access-control-allow-origin')} cache=${r.headers.get('cache-control')}`); if (r.ok && leggi) console.log(leggi(JSON.parse(b.toString()))); else if (!/image/.test(r.headers.get('content-type'))) console.log(b.toString().slice(0, 400)); } catch (e) { console.log(`\n## ${nome} ERRORE ${e.message}`); }
  await dorme(1200);
}
const ph = (c) => c.features.map((f) => [f.geometry.coordinates.join(','), ...['name', 'street', 'housenumber', 'district', 'city', 'county', 'osm_key', 'osm_value', 'type'].map((k) => f.properties[k])].join(' | ')).join('\n');
const nm = (c) => c.map((f) => [f.lon, f.lat, f.category, f.type, f.addresstype, f.display_name].join(' | ')).join('\n');
const casi = ['Fontana del Nettuno, Bologna', 'Conad Porretta Terme', 'Via dei Colli, Bologna', 'Santuario di San Luca, Bologna', 'Playa de las Teresitas, Tenerife', 'Chiesa di San Giacomo, Savigno, Valsamoggia', 'Piazza XV Agosto, Savigno', 'Machu Picchu'];
for (const q of casi) {
  await g(`photon ${q}`, `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=4`, ph);
  await g(`nominatim ${q}`, `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=4&accept-language=it`, nm);
}
await g('photon centro', `https://photon.komoot.io/api/?q=conad&lat=44.4&lon=11.07&zoom=13&location_bias_scale=0.1&limit=5`, ph);
await g('photon bbox', `https://photon.komoot.io/api/?q=conad&bbox=10.9,44.3,11.2,44.5&limit=5`, ph);
for (const [p, k] of [['foot', 'foot'], ['bike', 'bike'], ['car', 'driving']]) await g(`percorso ${p}`, `https://routing.openstreetmap.de/routed-${p}/route/v1/${k}/11.3428,44.4938;11.2981,44.4793;11.3279,44.4900?overview=full&geometries=polyline&steps=false`, (c) => JSON.stringify({ code: c.code, d: c.routes[0].distance, t: c.routes[0].duration, legs: c.routes[0].legs.map((l) => l.distance), n: c.routes[0].geometry.length, w: c.waypoints }).slice(0, 900));
const T = { osm: 'https://tile.openstreetmap.org/15/17413/11842.png', topo: 'https://a.tile.opentopomap.org/14/8706/5921.png' };
for (const [k, u] of Object.entries(T)) await g(k, u);
for (const y of ['', '-2018', '-2020', '-2021', '-2022', '-2023', '-2024', '-2025']) await g(`eox${y}`, `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${y}_3857/default/g/14/5921/8706.jpg`);
await g('pnoa', 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix=15&tilerow=13829&tilecol=14848&format=image/jpeg');
const eox = await (await fetch('https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml', { headers: UA })).text();
for (const m of eox.matchAll(/<ows:Title>([^<]*)<\/ows:Title>\s*<ows:Abstract>([^<]*)<\/ows:Abstract>/g)) if (/sentinel|s2|cloudless/i.test(m[0])) console.log('EOX', m[1], '|', m[2].slice(0, 500));
for (const [n, u] of [['er', 'https://servizigis.regione.emilia-romagna.it/wms/agea2020_rgb?service=WMS&request=GetCapabilities&version=1.3.0'], ['er23', 'https://servizigis.regione.emilia-romagna.it/wms/agea2023_rgb?service=WMS&request=GetCapabilities&version=1.3.0'], ['pcn', 'http://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&service=WMS&request=GetCapabilities&version=1.3.0']]) {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); const t = await r.text(); console.log('\n##', n, r.status, t.length, [...t.matchAll(/<(Name|Title|Abstract|Fees|AccessConstraints|CRS)>([^<]{0,300})/g)].slice(0, 40).map((m) => m[1] + '=' + m[2]).join(' ; ').slice(0, 2500)); } catch (e) { console.log('##', n, 'ERRORE', e.message); }
}
