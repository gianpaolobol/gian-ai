import { identita } from '@/lib/identita';
import { coordinate, distanza, type Mezzo, type Punto } from './formato';
import { ErroreMappa, NOMINATIM, PHOTON, perIdentita, parole } from './servizi';

/** `incerto` = il nome corrisponde solo in parte: si mostra, dicendo di controllarlo. */
export type Trovato = { punto: Punto; nome: string; incerto?: boolean; /** Altri punti con lo stesso nome: una via lunga ne ha molti, e quello giusto dipende dalle tappe vicine. */ altri?: Punto[] };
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
function voto(cercato: string, c: Candidato, larga = false): number {
  const [nome, ...dove] = cercato.split(',');
  const dritto = somiglianza(nome, c.proprio), nomeTrovato = c.nome.split(', ')[0];
  // «Chiesa di Riola» si chiama San Pietro: vale il genere giusto nel paese giusto, ma solo se non c'è di meglio.
  // Vicino alle altre tappe basta metà del nome: «Conad Castelletto» è il «Conad» che c'è lì.
  if (larga && dritto >= 0.5) return 0.2 + 0.1 * dritto;
  if (dritto < SOGLIA) return stessoGenere(cercato, c.genere) && !/^highway/.test(c.genere) && somiglianza(cercato, c.testo) === 1 ? 0.3 : 0;
  const resto = dove.join(' ').trim() ? 0.3 * somiglianza(dove.join(' '), c.testo) : 0;
  return dritto + 0.6 * somiglianza(nomeTrovato, nome) + (stessoGenere(cercato, c.genere) ? 0.3 : 0) + (/^(place|natural|boundary|tourism)/.test(c.genere) ? 0.15 : 0) + resto;
}
/** Il migliore fra quelli che portano davvero quel nome; a parità, il più vicino alla tappa di prima. */
function scegli(cercato: string, candidati: Candidato[], zona: Zona | null, vicino: Punto | null, larga = false): { t: Trovato; sicuro: boolean } | null {
  const da = vicino ?? zona?.punto ?? null;
  const buoni = candidati.map((c) => ({ c, v: voto(cercato, c, larga), metri: da ? distanza(da, c.punto) : 0 })).filter((x) => x.v > 0 && (!zona || distanza(zona.punto, x.c.punto) <= zona.raggio));
  if (!buoni.length) return null;
  buoni.sort((a, b) => (Math.abs(b.v - a.v) > 0.05 ? b.v - a.v : a.metri - b.metri));
  const altri = buoni.filter((b) => buoni[0].v - b.v <= 0.05).slice(0, 12).map((b) => b.c.punto);
  return { t: { punto: buoni[0].c.punto, nome: buoni[0].c.nome, ...(altri.length > 1 ? { altri } : {}), ...(buoni[0].v < 0.6 ? { incerto: true } : {}) }, sicuro: buoni[0].v >= 1.5 && (!zona || distanza(zona.punto, buoni[0].c.punto) < 10_000) };
}

const archivi = new WeakMap<AbortSignal, { memoria: Map<string, Trovato | null>; zone: Map<string, Zona> }>();
function archivio(signal: AbortSignal) {
  const esistente = archivi.get(signal);
  if (esistente) return esistente;
  const nuovo = { memoria: new Map<string, Trovato | null>(), zone: new Map<string, Zona>() };
  archivi.set(signal, nuovo);
  return nuovo;
}

/**
 * Il centro della zona. Senza, «Piazza della Pace» potrebbe finire in un'altra regione. Qui serve Nominatim, che mette prima i luoghi più
 * importanti: con Photon «Firenze» finiva in Florida.
 */
export async function centroDi(zona: string, chi = identita()): Promise<Zona | null> {
  const chiedi = perIdentita(chi);
  if (!zona) return null;
  const { zone } = archivio(chi.signal);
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

const riquadro = (z: Zona) => { const la = z.raggio / 133_000, lo = la / Math.cos((z.punto[0] * Math.PI) / 180); return [z.punto[1] - lo, z.punto[0] - la, z.punto[1] + lo, z.punto[0] + la].map((x) => x.toFixed(4)).join(','); };

/** Quanto possono stare lontane due tappe di seguito, in linea d'aria, prima di pensare a un errore. */
const PASSO: Record<Mezzo, number> = { piedi: 20_000, bici: 60_000, auto: 500_000, nessuno: 500_000 };
const diritta = (t: Trovato[]) => t.reduce((n, x, i) => n + (i ? distanza(t[i - 1].punto, x.punto) : 0), 0);
/** Tappe disperse o in buona parte introvabili: di solito la zona era sbagliata. */
export function poco(trovati: (Trovato | null)[], mezzo: Mezzo, km?: number): boolean {
  const ok = trovati.filter((x) => x !== null);
  // In linea d'aria non si può fare più strada di quella dichiarata.
  if (km && diritta(ok) > km * 1_300) return true;
  return trovati.length > 2 && (ok.length < trovati.length * 0.7 || ok.some((x, i) => i > 0 && distanza(ok[i - 1].punto, x.punto) > PASSO[mezzo]));
}
/**
 * La zona ricavata dai nomi: si cerca ogni luogo ovunque e si guarda dove ne stanno di più, vicini fra loro. Nella prima prova vera l'AI aveva
 * letto bene nove tappe dell'Appennino bolognese e le aveva messe in Romagna. Una richiesta per nome, al massimo otto.
 */
export async function zonaDaiNomi(luoghi: string[], mezzo: Mezzo, km?: number, avanza: (fase: string) => void = () => {}, chi = identita()): Promise<Zona | null> {
  const chiedi = perIdentita(chi);
  // Un giro di dodici chilometri sta tutto entro pochi chilometri dal suo centro.
  const raggio = Math.min(Math.min(PASSO[mezzo], RAGGIO - 1) * 0.75, km ? Math.max(4_000, km * 700) : Infinity);
  // Prima i nomi più particolari: «Piazza della Pace» c'è dappertutto.
  const nomi = [...new Map(luoghi.filter((l) => !coordinate(l)).map((l) => [piatto(l), l])).values()].sort((a, b) => piatto(b).split(' ').filter((p) => !GENERICHE.has(p)).join('').length - piatto(a).split(' ').filter((p) => !GENERICHE.has(p)).join('').length).slice(0, 8);
  if (nomi.length < 3) return null;
  const dove: Punto[][] = [];
  for (const n of nomi) { avanza('Cerco la zona giusta'); dove.push(daPhoton(await chiedi(`${PHOTON}?q=${parole(n)}&lang=default&limit=40`)).filter((c) => voto(n, c) >= SOGLIA).map((c) => c.punto)); }
  let migliore: { vicini: Punto[]; quanti: number; largo: number } | null = null;
  for (const seme of dove.flat()) {
    const vicini = dove.flatMap((g) => { const p = g.map((x) => [x, distanza(seme, x)] as const).filter(([, m]) => m <= raggio).sort((a, b) => a[1] - b[1])[0]; return p ? [p[0]] : []; });
    const largo = Math.max(...vicini.map((x) => distanza(seme, x)));
    if (!migliore || vicini.length > migliore.quanti || (vicini.length === migliore.quanti && largo < migliore.largo)) migliore = { vicini, quanti: vicini.length, largo };
  }
  // Due nomi vicini possono essere un caso; tre di solito no.
  if (!migliore || migliore.quanti < 3) return null;
  const media = (i: 0 | 1) => migliore.vicini.reduce((n, p) => n + p[i], 0) / migliore.vicini.length;
  return { punto: [media(0), media(1)], raggio };
}

/** `null` = nessun luogo con quel nome: si dice, non si mette un punto a caso. */
export async function trovaLuogo(luogo: string, zona: string, centro: Zona | null, vicino: Punto | null, chi = identita()): Promise<Trovato | null> {
  const chiedi = perIdentita(chi);
  const punto = coordinate(luogo);
  if (punto) return { punto, nome: luogo };
  const chiave = `${piatto(luogo)}|${piatto(zona)}|${centro ? `${centro.punto.map((x) => x.toFixed(2))},${Math.round(centro.raggio)}` : ''}`;
  const { memoria } = archivio(chi.signal);
  if (memoria.has(chiave)) return memoria.get(chiave)!;
  // Prima solo attorno alla zona, poi con il nome della zona accanto, che è il modo in cui le persone scrivono un indirizzo.
  const c = centro?.punto, stretta = c && centro.raggio <= RAGGIO;
  const attorno = c ? `&lat=${c[0].toFixed(4)}&lon=${c[1].toFixed(4)}${stretta ? `&bbox=${riquadro(centro)}` : ''}` : '';
  const primo = await chiedi(`${PHOTON}?q=${parole(luogo)}${attorno}&lang=default&limit=10`), da = daPhoton(primo);
  let esito = scegli(luogo, da, centro, vicino), secondo: any = null;
  /** Zona ricavata dai nomi: è piccola e senza un nome suo, quindi a Nominatim si dà il riquadro. */
  const ricavata = Boolean(c && centro.raggio < RAGGIO);
  if (!esito?.sicuro) {
    // Senza la zona in fondo se il luogo dice già il suo paese.
    secondo = await chiedi(`${NOMINATIM}?q=${parole(!ricavata && zona && !luogo.includes(',') ? `${luogo}, ${zona}` : luogo)}${ricavata ? `&bounded=1&viewbox=${riquadro(centro!)}` : ''}&format=jsonv2&limit=5&accept-language=it`);
    const tutti = [...da, ...daNominatim(secondo)];
    esito = scegli(luogo, tutti, centro, vicino);
    if (!esito && c && stretta) {
      // Solo qui vicino, e dicendo di controllare, basta una parte del nome: il «Conad Castelletto» sulla mappa si chiama in un altro modo.
      const presso = { punto: c, raggio: Math.min(centro.raggio, 15_000) }, [parola, altra] = luogo.split(/[\s,]+/).filter((p) => p.length > 3 && !GENERICHE.has(piatto(p)));
      esito = scegli(luogo, tutti, presso, vicino, true);
      if (!esito && altra) esito = scegli(luogo, daPhoton(await chiedi(`${PHOTON}?q=${parole(parola)}${attorno}&lang=default&limit=10`)), presso, vicino, true);
    }
  }
  if (primo === null && secondo === null) throw new ErroreMappa('La ricerca dei luoghi ora non risponde. Riprova fra poco.');
  memoria.set(chiave, esito?.t ?? null);
  return esito?.t ?? null;
}

/** Fra i punti di una stessa via si tiene quello che allunga meno la strada fra la tappa prima e quella dopo. */
export function raffina(trovati: (Trovato | null)[]): (Trovato | null)[] {
  const t = [...trovati];
  for (let volta = 0; volta < 3; volta++) for (const [i, x] of t.entries()) {
    if (!x?.altri) continue;
    const vicini = [t.slice(0, i).findLast(Boolean), t.slice(i + 1).find(Boolean)].filter((v) => v !== null && v !== undefined);
    const costo = (p: Punto) => vicini.reduce((n, v) => n + distanza(p, v.punto), 0);
    t[i] = { ...x, punto: x.altri.reduce((a, b) => (costo(b) < costo(a) ? b : a), x.punto) };
  }
  return t;
}
/** Meglio una tappa mancante che un giro di quattrocento chilometri a piedi: ciò che sta fuori dal gruppo più numeroso si toglie e si dice. */
export function senzaIntrusi(trovati: (Trovato | null)[], mezzo: Mezzo, km?: number): (Trovato | null)[] {
  if (!poco(trovati, mezzo, km)) return trovati;
  const ok = trovati.filter((x) => x !== null), limite = Math.min(PASSO[mezzo], km ? km * 1_000 : Infinity);
  const attorno = (x: Trovato) => ok.filter((y) => distanza(x.punto, y.punto) <= limite).length;
  const perno = [...ok].sort((a, b) => attorno(b) - attorno(a))[0];
  return perno ? trovati.map((x) => (x && distanza(x.punto, perno.punto) <= limite ? x : null)) : trovati;
}
/** Il percorso calcolato è troppo diverso da ciò che ha detto l'utente? */
export const nonTorna = (metri: number, km?: number) => Boolean(km && (metri > km * 1_200 || metri < km * 800));

/** `avanza` si chiama prima di ogni ricerca: se lancia un errore ci si ferma e nessun altro luogo esce dal dispositivo. Tutte le tappe, con la zona dell'AI e, se non torna, con quella che i nomi stessi indicano. */
export async function trovaTappe(luoghi: string[], zona: string, mezzo: Mezzo, avanza: (fase: string) => void = () => {}, km?: number, chi = identita()): Promise<{ trovati: (Trovato | null)[]; centro: Zona | null }> {
  const giro = async (centro: Zona | null) => {
    const trovati: (Trovato | null)[] = [];
    for (const [i, l] of luoghi.entries()) {
      avanza(`Cerco i luoghi: ${i + 1} di ${luoghi.length}`);
      trovati.push(await trovaLuogo(l, zona, centro, trovati.findLast(Boolean)?.punto ?? null, chi));
    }
    return trovati;
  };
  let centro = await centroDi(zona, chi), trovati: (Trovato | null)[] | null = null;
  if (centro || luoghi.length < 3) {
    trovati = await giro(centro);
    if (!poco(trovati, mezzo, km)) return { trovati: raffina(trovati), centro };
  }
  const vera = await zonaDaiNomi(luoghi, mezzo, km, avanza, chi);
  if (!vera) return { trovati: raffina(senzaIntrusi(trovati ?? (await giro(centro)), mezzo, km)), centro };
  centro = vera;
  return { trovati: raffina(senzaIntrusi(await giro(vera), mezzo, km)), centro };
}
