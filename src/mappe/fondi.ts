import type { Punto } from './formato';

export type Vista = 'mappa' | 'sentieri' | 'satellite';
export type Fondo = { nome: string; url: (z: number, x: number, y: number) => string; massimo: number; minimo?: number; firma: string };

const OSM = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
export const CORREGGI = '<a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">correggi la mappa</a>';
const LATO = 20037508.342789244;

/** Servizi WMS: vogliono il riquadro in metri invece del numero della tessera. */
const wms = (base: string, strato: string) => (z: number, x: number, y: number) => {
  const s = (2 * LATO) / 2 ** z;
  return `${base}SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${strato}&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&BBOX=${x * s - LATO},${LATO - (y + 1) * s},${(x + 1) * s - LATO},${LATO - y * s}`;
};

export const STRADE: Fondo = { nome: 'OpenStreetMap', url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`, massimo: 19, firma: `${OSM} · ${CORREGGI}` };
export const SENTIERI: Fondo = { nome: 'OpenTopoMap', url: (z, x, y) => `https://tile.opentopomap.org/${z}/${x}/${y}.png`, massimo: 17, firma: `${OSM}, SRTM · <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC BY-SA)` };
/**
 * Tutto il mondo, 10 metri per punto. Le annate dal 2018 in poi sono più recenti ma vietano l'uso commerciale;
 * la prima (2016-2017) è CC BY 4.0 e resta utilizzabile se un giorno Gian AI si paga. Licenze: https://cloudless.eox.at/license-non-commercial
 */
export const MONDO: Fondo = { nome: 'Sentinel-2', url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`, massimo: 14, firma: '<a href="https://cloudless.eox.at" target="_blank" rel="noopener">EOxCloudless</a> di EOX (dati Copernicus Sentinel 2016 e 2017)' };

type Zona = Fondo & { dove: Punto[] };
/** Fotografie aeree pubbliche, da pochi centimetri a mezzo metro per punto. Si sovrappongono a `MONDO` solo da vicino e solo dentro il loro confine. */
const AEREE: Zona[] = [
  {
    nome: 'Emilia-Romagna 2023', minimo: 14, massimo: 20, url: wms('https://servizigis.regione.emilia-romagna.it/wms/agea2023_rgb?', 'Agea2023_RGB'), firma: 'Ortofoto AGEA 2023, Regione Emilia-Romagna',
    dove: [[45.02, 9.45], [45.08, 9.75], [44.96, 10.4], [44.95, 11.2], [44.92, 12.25], [44.2, 12.4], [43.98, 12.7], [43.9, 12.35], [43.85, 12.0], [44.12, 11.7], [44.17, 11.2], [44.12, 10.85], [44.25, 10.6], [44.45, 10.0], [44.5, 9.6], [44.75, 9.35]],
  },
  { nome: 'Italia 2012', minimo: 14, massimo: 19, url: wms('https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&', 'OI.ORTOIMMAGINI.2012.32'), firma: 'Ortofoto AGEA 2012, Geoportale Nazionale', dove: [[47.1, 6.6], [47.1, 12], [38.7, 12], [38.7, 7.9], [43.7, 7.3]] },
  { nome: 'Italia 2012', minimo: 14, massimo: 19, url: wms('https://wms.pcn.minambiente.it/ogc?map=/ms_ogc/WMS_v1.3/raster/ortofoto_colore_12.map&', 'OI.ORTOIMMAGINI.2012.33'), firma: 'Ortofoto AGEA 2012, Geoportale Nazionale', dove: [[46.7, 12], [46.5, 13.7], [42.3, 14.6], [42, 16.3], [40, 18.6], [36.5, 15.3], [35.4, 12.5], [38, 12]] },
  { nome: 'Canarie', minimo: 13, massimo: 19, url: spagna, firma: '<a href="https://www.scne.es" target="_blank" rel="noopener">PNOA, scne.es</a> (CC BY 4.0)', dove: [[29.5, -18.3], [29.5, -13.3], [27.5, -13.3], [27.5, -18.3]] },
  { nome: 'Spagna', minimo: 13, massimo: 19, url: spagna, firma: '<a href="https://www.scne.es" target="_blank" rel="noopener">PNOA, scne.es</a> (CC BY 4.0)', dove: [[43.8, -9.4], [43.4, -1.8], [42.7, 0.7], [42.5, 3.3], [40.2, 4.5], [38.6, 1.2], [36.6, -2], [36, -5.6], [37.2, -7.4], [39, -7], [41.8, -6.6], [41.9, -8.9]] },
];
function spagna(z: number, x: number, y: number) {
  return `https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&tilematrix=${z}&tilerow=${y}&tilecol=${x}&format=image/jpeg`;
}

function dentro([lat, lon]: Punto, giro: Punto[]): boolean {
  let si = false;
  for (let i = 0, j = giro.length - 1; i < giro.length; j = i++) {
    const [a, b] = giro[i], [c, d] = giro[j];
    if (a > lat !== c > lat && lon < ((d - b) * (lat - a)) / (c - a) + b) si = !si;
  }
  return si;
}
/** La fotografia aerea più recente che copre quel punto. `null` = lì c'è solo il satellite. */
export const aereaDi = (p: Punto): Fondo | null => AEREE.find((z) => dentro(p, z.dove)) ?? null;
export const fondoDi = (v: Vista): Fondo => (v === 'mappa' ? STRADE : v === 'sentieri' ? SENTIERI : MONDO);
