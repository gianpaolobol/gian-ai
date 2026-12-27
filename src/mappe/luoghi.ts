import { coordinate, distanza, type Punto } from './formato';
import { ErroreMappa, NOMINATIM, PHOTON, chiedi, parole } from './servizi';

export type Trovato = { punto: Punto; nome: string };
/** Dove si cerca: il centro della zona e fin dove può stare un luogo prima di essere un omonimo. */
export type Zona = { punto: Punto; raggio: number };
/** `proprio` = il nome del luogo; `testo` = nome con via, paese e provincia. */
type Candidato = Trovato & { proprio: string; testo: string; genere: string };

const RAGGIO = 60_000;
const SOGLIA = 0.6;

/** «XX Settembre», «Venti Settembre» e «20 Settembre» sono la stessa via. */
const NUMERI = new Map<string, string>([
  ['primo', 'i'], ['due', 'ii'], ['tre', 'iii'], ['quattro', 'iv'], ['cinque', 'v'], ['sei', 'vi'], ['otto', 'viii'], ['dieci', 'x'], ['undici', 'xi'], ['quindici', 'xv'], ['venti', 'xx'], ['ventuno', 'xxi'], ['ventiquattro', 'xxiv'], ['venticinque', 'xxv'],
].flatMap(([parola, romano], i) => { const n = String([1, 2, 3, 4, 5, 6, 8, 10, 11, 15, 20, 21, 24, 25][i]); return [[parola, n], ...(romano.length > 1 ? [[romano, n]] : [])] as [string, string][]; }));
const piatto = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'°]/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map((p) => NUMERI.get(p) ?? p).join(' ');
/** Parole che dicono il genere del luogo, non quale luogo è. */
const GENERICHE = new Set('via viale vicolo strada piazza piazzale piazzetta largo corso parco giardini localita loc borgo frazione chiesa parrocchia santuario monte cima passo lago rifugio stazione di del della dello dei delle degli da a al alla in e il la lo le i gli l d san santa sant santo s calle plaza avenida playa street road square church the of rue place de las los el y les'.split(' '));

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
  if (!conta.length || !conta[0]) return 0;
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
    return [{ punto: [lat, lon] as Punto, nome: [nome, p.district, p.city].filter((x, i, a) => x && a.indexOf(x) === i).join(', '), proprio: [p.name, p.street].filter(Boolean).join(' '), testo: [p.name, p.street, p.housenumber, p.locality, p.district, p.city, p.county].join(' '), genere: `${p.osm_key} ${p.osm_value}` }];
  });
const daNominatim = (corpo: any): Candidato[] =>
  (Array.isArray(corpo) ? corpo : []).flatMap((x: any) => {
    const punto: Punto = [Number(x?.lat), Number(x?.lon)];
    return punto.every(Number.isFinite) ? [{ punto, nome: String(x.display_name ?? '').split(', ').slice(0, 3).join(', '), proprio: String(x.display_name ?? '').split(', ').slice(0, 2).join(' '), testo: String(x.display_name ?? ''), genere: `${x.category} ${x.type}` }] : [];
  });

/**
 * Quanto un candidato è proprio quel luogo. Il nome cercato deve stare nel nome trovato, non nella provincia: «Puerto de la Cruz» non è una
 * via qualunque di Santa Cruz. Le parole in più tolgono punti: «Vidiciatico» è il paese, non la «Farmacia di Vidiciatico».
 */
function voto(cercato: string, c: Candidato): number {
  const [nome, ...dove] = cercato.split(',');
  const dritto = somiglianza(nome, c.proprio), nomeTrovato = c.nome.split(', ')[0];
  // «Chiesa di Riola» si chiama San Pietro: vale il genere giusto nel paese giusto, ma solo se non c'è di meglio.
  if (dritto < SOGLIA) return stessoGenere(cercato, c.genere) && !/^highway/.test(c.genere) && somiglianza(cercato, c.testo) === 1 ? 0.3 : 0;
  const resto = dove.join(' ').trim() ? 0.3 * somiglianza(dove.join(' '), c.testo) : 0;
  return dritto + 0.6 * somiglianza(nomeTrovato, nome) + (stessoGenere(cercato, c.genere) ? 0.3 : 0) + (/^(place|natural|boundary|tourism)/.test(c.genere) ? 0.15 : 0) + resto;
}
/** Il migliore fra quelli che portano davvero quel nome; a parità, il più vicino alla tappa di prima. */
function scegli(cercato: string, candidati: Candidato[], zona: Zona | null, vicino: Punto | null): { t: Trovato; sicuro: boolean } | null {
  const da = vicino ?? zona?.punto ?? null;
  const buoni = candidati.map((c) => ({ c, v: voto(cercato, c), metri: da ? distanza(da, c.punto) : 0 })).filter((x) => x.v > 0 && (!zona || distanza(zona.punto, x.c.punto) <= zona.raggio));
  if (!buoni.length) return null;
  buoni.sort((a, b) => (Math.abs(b.v - a.v) > 0.05 ? b.v - a.v : a.metri - b.metri));
  return { t: { punto: buoni[0].c.punto, nome: buoni[0].c.nome }, sicuro: buoni[0].v >= 1.5 && (!zona || distanza(zona.punto, buoni[0].c.punto) < 10_000) };
}

const memoria = new Map<string, Trovato | null>(), zone = new Map<string, Zona>();

/**
 * Il centro della zona. Senza, «Piazza della Pace» potrebbe finire in un'altra regione. Qui serve Nominatim, che mette prima i luoghi più
 * importanti: con Photon «Firenze» finiva in Florida.
 */
export async function centroDi(zona: string): Promise<Zona | null> {
  if (!zona) return null;
  const gia = zone.get(zona);
  if (gia) return gia;
  // Dal nome più preciso al più largo: «Ciano, Savignano, Modena» → «Savignano, Modena».
  const parti = zona.split(',').map((x) => x.trim()).filter(Boolean);
  for (let i = 0; i < Math.min(2, parti.length); i++) {
    const r = await chiedi(`${NOMINATIM}?q=${parole(parti.slice(i).join(', '))}&format=jsonv2&limit=1&accept-language=it`), x = Array.isArray(r) ? r[0] : null;
    const [sud, nord, ovest, est] = Array.isArray(x?.boundingbox) ? x.boundingbox.map(Number) : [], punto: Punto = [Number(x?.lat), Number(x?.lon)];
    if (!x || !punto.every(Number.isFinite)) continue;
    // Una regione o uno stato sono zone larghe: lì un luogo può stare lontano dal centro.
    const z = { punto, raggio: Math.max(RAGGIO, Number.isFinite(sud + nord + ovest + est) ? distanza([sud, ovest], [nord, est]) * 0.6 : 0) };
    zone.set(zona, z);
    return z;
  }
  return null;
}

/** `null` = nessun luogo con quel nome: si dice, non si mette un punto a caso. */
export async function trovaLuogo(luogo: string, zona: string, centro: Zona | null, vicino: Punto | null): Promise<Trovato | null> {
  const punto = coordinate(luogo);
  if (punto) return { punto, nome: luogo };
  const chiave = `${piatto(luogo)}|${piatto(zona)}`;
  if (memoria.has(chiave)) return memoria.get(chiave)!;
  // Prima solo attorno alla zona, poi con il nome della zona accanto, che è il modo in cui le persone scrivono un indirizzo.
  const c = centro?.punto, stretta = c && centro.raggio <= RAGGIO;
  const attorno = c ? `&lat=${c[0].toFixed(4)}&lon=${c[1].toFixed(4)}${stretta ? `&bbox=${[c[1] - 0.6, c[0] - 0.45, c[1] + 0.6, c[0] + 0.45].map((x) => x.toFixed(4)).join(',')}` : ''}` : '';
  const primo = await chiedi(`${PHOTON}?q=${parole(luogo)}${attorno}&lang=default&limit=10`), da = daPhoton(primo);
  let esito = scegli(luogo, da, centro, vicino), secondo: any = null;
  if (!esito?.sicuro) {
    // Senza la zona in fondo se il luogo dice già il suo paese.
    secondo = await chiedi(`${NOMINATIM}?q=${parole(zona && !luogo.includes(',') ? `${luogo}, ${zona}` : luogo)}&format=jsonv2&limit=5&accept-language=it`);
    esito = scegli(luogo, [...da, ...daNominatim(secondo)], centro, vicino);
  }
  if (primo === null && secondo === null) throw new ErroreMappa('La ricerca dei luoghi ora non risponde. Riprova fra poco.');
  memoria.set(chiave, esito?.t ?? null);
  return esito?.t ?? null;
}
