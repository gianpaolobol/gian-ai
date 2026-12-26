import { coordinate, distanza, type Punto } from './formato';
import { ErroreMappa, NOMINATIM, PHOTON, chiedi, parole } from './servizi';

export type Trovato = { punto: Punto; nome: string };
type Candidato = Trovato & { testo: string; genere: string };

/** Entro questa distanza dal centro della zona un luogo con lo stesso nome è quello giusto. Oltre, è un omonimo. */
const RAGGIO = 60_000;
const SOGLIA = 0.6;

const piatto = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** Parole che dicono il genere del luogo, non quale luogo è. */
const GENERICHE = new Set('via viale vicolo strada piazza piazzale piazzetta largo corso localita loc borgo frazione chiesa parrocchia santuario di del della dello dei delle degli da a al alla in e il la lo le i gli l d san santa sant santo s calle plaza avenida playa street road square church the of rue place de las los el y les'.split(' '));

/** Una lettera di differenza si perdona: «Montefiorino» e «Montefiorina». */
function simili(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (a[i] === b[i] && i < a.length) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1);
}

/** Da 0 a 1: quante parole del nome cercato ci sono davvero in ciò che è stato trovato. */
export function somiglianza(cercato: string, trovato: string): number {
  const presenti = piatto(trovato).split(' ');
  const tutte = piatto(cercato).split(' ').filter(Boolean);
  const proprie = tutte.filter((p) => !GENERICHE.has(p));
  const conta = proprie.length ? proprie : tutte;
  if (!conta.length) return 0;
  return conta.filter((p) => presenti.some((q) => simili(p, q))).length / conta.length;
}

const GENERI: [RegExp, RegExp][] = [
  [/^(via|viale|vicolo|strada|piazza|piazzale|piazzetta|largo|corso|calle|plaza|avenida)\b/i, /^highway/],
  [/^(chiesa|parrocchia|santuario|pieve|basilica|cattedrale)\b/i, /place_of_worship|church|chapel/],
  [/^(rifugio|bivacco)\b/i, /alpine_hut|wilderness_hut/],
  [/^stazione\b/i, /^railway/],
];
const stessoGenere = (cercato: string, genere: string) => GENERI.some(([nome, osm]) => nome.test(cercato) && osm.test(genere));

const daPhoton = (corpo: any): Candidato[] =>
  (Array.isArray(corpo?.features) ? corpo.features : []).flatMap((f: any) => {
    const [lon, lat] = f?.geometry?.coordinates ?? [], p = f?.properties ?? {};
    if (typeof lat !== 'number' || typeof lon !== 'number') return [];
    const nome = p.name || [p.street, p.housenumber].filter(Boolean).join(' ');
    return [{ punto: [lat, lon] as Punto, nome: [nome, p.district, p.city].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), testo: [p.name, p.street, p.housenumber, p.locality, p.district, p.city, p.county].join(' '), genere: `${p.osm_key} ${p.osm_value}` }];
  });
const daNominatim = (corpo: any): Candidato[] =>
  (Array.isArray(corpo) ? corpo : []).flatMap((x: any) => {
    const punto: Punto = [Number(x?.lat), Number(x?.lon)];
    return punto.every(Number.isFinite) ? [{ punto, nome: String(x.display_name ?? '').split(', ').slice(0, 3).join(', '), testo: String(x.display_name ?? ''), genere: `${x.category} ${x.type}` }] : [];
  });

/** Il migliore fra quelli che portano davvero quel nome; a parità, il più vicino alla tappa di prima. */
function scegli(cercato: string, candidati: Candidato[], centro: Punto | null, vicino: Punto | null): Trovato | null {
  const da = vicino ?? centro;
  const buoni = candidati
    .map((c) => ({ c, voto: somiglianza(cercato, c.testo) + (stessoGenere(cercato, c.genere) ? 0.25 : 0), metri: da ? distanza(da, c.punto) : 0 }))
    .filter((x) => somiglianza(cercato, x.c.testo) >= SOGLIA && (!centro || distanza(centro, x.c.punto) <= RAGGIO));
  if (!buoni.length) return null;
  buoni.sort((a, b) => b.voto - a.voto || a.metri - b.metri);
  return { punto: buoni[0].c.punto, nome: buoni[0].c.nome };
}

const memoria = new Map<string, Trovato | null>();

/** Il centro della zona. Senza, «Piazza della Pace» potrebbe finire in un'altra regione. */
export async function centroDi(zona: string): Promise<Punto | null> {
  if (!zona) return null;
  const gia = memoria.get(`zona|${zona}`);
  if (gia) return gia.punto;
  // Dal nome più preciso al più largo: «Ciano, Savignano, Modena» → «Savignano, Modena» → «Modena».
  const parti = zona.split(',').map((x) => x.trim()).filter(Boolean);
  for (let i = 0; i < Math.min(2, parti.length); i++) {
    const t = daPhoton(await chiedi(`${PHOTON}?q=${parole(parti.slice(i).join(', '))}&limit=3`)).find((c) => somiglianza(parti[i], c.testo) >= SOGLIA);
    if (t) { memoria.set(`zona|${zona}`, t); return t.punto; }
  }
  return null;
}

/** `null` = nessun luogo con quel nome: si dice, non si mette un punto a caso. */
export async function trovaLuogo(luogo: string, zona: string, centro: Punto | null, vicino: Punto | null): Promise<Trovato | null> {
  const punto = coordinate(luogo);
  if (punto) return { punto, nome: luogo };
  const chiave = `${piatto(luogo)}|${piatto(zona)}`;
  if (memoria.has(chiave)) return memoria.get(chiave)!;
  // Prima solo attorno alla zona, poi con il nome della zona accanto, che è il modo in cui le persone scrivono un indirizzo.
  const riquadro = centro ? `&bbox=${[centro[1] - 0.3, centro[0] - 0.22, centro[1] + 0.3, centro[0] + 0.22].map((x) => x.toFixed(4)).join(',')}&lat=${centro[0].toFixed(4)}&lon=${centro[1].toFixed(4)}` : '';
  const primo = await chiedi(`${PHOTON}?q=${parole(luogo)}${riquadro}&limit=8`);
  let esito = scegli(luogo, daPhoton(primo), centro, vicino);
  let secondo: any = null;
  if (!esito) {
    secondo = await chiedi(`${NOMINATIM}?q=${parole(zona && !piatto(luogo).includes(piatto(zona)) ? `${luogo}, ${zona}` : luogo)}&format=jsonv2&limit=5&accept-language=it`);
    esito = scegli(luogo, daNominatim(secondo), centro, vicino);
  }
  if (primo === null && secondo === null) throw new ErroreMappa('La ricerca dei luoghi ora non risponde. Riprova fra poco.');
  memoria.set(chiave, esito);
  return esito;
}
