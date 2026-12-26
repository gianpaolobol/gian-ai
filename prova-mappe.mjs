import { writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('uscita');
const H = { 'user-agent': 'Mozilla/5.0 GianAI-prova', origin: 'https://gian-ai.expo.app', referer: 'https://gian-ai.expo.app/' };
const R = 20037508.342789244, px = (lon, lat, z) => { const n = 2 ** z; return [Math.floor(((lon + 180) / 360) * n), Math.floor(((1 - Math.log(Math.tan((lat * Math.PI) / 180) + 1 / Math.cos((lat * Math.PI) / 180)) / Math.PI) / 2) * n)]; };
const bb = (x, y, z) => { const s = (2 * R) / 2 ** z; return [x * s - R, R - (y + 1) * s, (x + 1) * s - R, R - y * s].join(','); };
async function g(n, u, file) { try { const t = Date.now(), r = await fetch(u, { headers: H, signal: AbortSignal.timeout(25000) }), b = Buffer.from(await r.arrayBuffer()); console.log(n, r.status, Date.now() - t + 'ms', r.headers.get('content-type'), b.length, 'cors=' + r.headers.get('access-control-allow-origin')); if (file && /image/.test(r.headers.get('content-type'))) writeFileSync('uscita/' + file, b); else if (!r.ok || /xml|html/.test(r.headers.get('content-type'))) console.log(b.toString().slice(0, 300)); } catch (e) { console.log(n, 'ERRORE', e.message, e.cause?.code); } await new Promise((r) => setTimeout(r, 1100)); }
await g('photon', 'https://photon.komoot.io/api/?q=bologna&limit=1');
await g('nominatim', 'https://nominatim.openstreetmap.org/search?q=bologna&format=jsonv2&limit=1');
await g('osrm', 'https://routing.openstreetmap.de/routed-foot/route/v1/foot/11.34,44.49;11.35,44.5?overview=false');
await g('valhalla', 'https://valhalla1.openstreetmap.de/status');
const wms = (base, layer, x, y, z, f = 'image/jpeg') => `${base}SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=${f}&BBOX=${bb(x, y, z)}`;
for (const z of [13, 16, 18, 19]) { const [x, y] = px(11.3428, 44.4938, z); await g('er23 z' + z, wms('https://servizigis.regione.emilia-romagna.it/wms/agea2023_rgb?', 'Agea2023_RGB', x, y, z), `er23-${z}.jpg`); }
for (const [k, u, l] of [['pcn12', 'https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&', 'OI.ORTOIMMAGINI.2012.32'], ['pcn12mase', 'https://wms.pcn.mase.gov.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&', 'OI.ORTOIMMAGINI.2012.32']]) for (const z of [15, 17]) { const [x, y] = px(11.2558, 43.7731, z); await g(k + ' z' + z, wms(u, l, x, y, z), `${k}-${z}.jpg`); }
for (const z of [13, 16, 18]) { const [x, y] = px(-16.7255, 28.1227, z); await g('pnoa z' + z, `https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}&format=image/jpeg`, `pnoa-${z}.jpg`); }
for (const y0 of ['', '-2025']) for (const z of [9, 13, 14, 15]) { const [x, y] = px(11.3428, 44.4938, z); await g('eox' + y0 + ' z' + z, `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless${y0}_3857/default/g/${z}/${y}/${x}.jpg`, `eox${y0}-${z}.jpg`); }
{ const [x, y] = px(11.0744, 44.3909, 15); await g('topo', `https://tile.opentopomap.org/15/${x}/${y}.png`, 'topo.png'); }
