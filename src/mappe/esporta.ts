import type { Mezzo, Punto } from './formato';

export type Segnaposto = { punto: Punto; nome: string };
const x = (t: string) => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const FONTE = 'Dati © OpenStreetMap contributors, licenza ODbL';

/** Si apre in Komoot, Garmin, Strava, Wikiloc e in ogni app per escursioni. */
export const gpx = (titolo: string, tappe: Segnaposto[], linea: Punto[]) => `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Gian AI" xmlns="http://www.topografix.com/GPX/1/1">
<metadata><name>${x(titolo)}</name><desc>${FONTE}</desc></metadata>
${tappe.map((t) => `<wpt lat="${t.punto[0]}" lon="${t.punto[1]}"><name>${x(t.nome)}</name></wpt>`).join('\n')}
${linea.length ? `<trk><name>${x(titolo)}</name><trkseg>\n${linea.map(([a, b]) => `<trkpt lat="${a}" lon="${b}"/>`).join('\n')}\n</trkseg></trk>` : ''}
</gpx>`;

/** Si apre in Google Earth e in Google My Maps. */
export const kml = (titolo: string, tappe: Segnaposto[], linea: Punto[]) => `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${x(titolo)}</name><description>${FONTE}</description>
${linea.length ? `<Placemark><name>${x(titolo)}</name><Style><LineStyle><color>ffcc2bff</color><width>5</width></LineStyle></Style><LineString><tessellate>1</tessellate><coordinates>${linea.map(([a, b]) => `${b},${a}`).join(' ')}</coordinates></LineString></Placemark>` : ''}
${tappe.map((t) => `<Placemark><name>${x(t.nome)}</name><Point><coordinates>${t.punto[1]},${t.punto[0]}</coordinates></Point></Placemark>`).join('\n')}
</Document></kml>`;

/** Google Maps accetta al massimo nove tappe intermedie: oltre, se ne tengono nove distribuite lungo il giro. */
export function linkGoogle(punti: Punto[], mezzo: Mezzo): string {
  const c = ([a, b]: Punto) => `${a.toFixed(6)},${b.toFixed(6)}`;
  if (punti.length < 2) return `https://www.google.com/maps/search/?api=1&query=${c(punti[0])}`;
  const mezzo_ = punti.slice(1, -1), scelte = mezzo_.length > 9 ? Array.from({ length: 9 }, (_, i) => mezzo_[Math.round((i * (mezzo_.length - 1)) / 8)]) : mezzo_;
  const viaggio = { piedi: 'walking', bici: 'bicycling', auto: 'driving', nessuno: 'walking' }[mezzo];
  return `https://www.google.com/maps/dir/?api=1&origin=${c(punti[0])}&destination=${c(punti.at(-1)!)}${scelte.length ? `&waypoints=${encodeURIComponent(scelte.map(c).join('|'))}` : ''}&travelmode=${viaggio}`;
}
