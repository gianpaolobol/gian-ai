import { ErroreApi } from './contesto';
import { insieme, intera } from './insieme';

/**
 * Da una foto a un oggetto 3D intero: lo calcola il nostro motore su Hugging Face, in uno Space privato del proprietario.
 * Il lavoro ha un codice scelto dall'app: si avvia, si chiede a che punto è, si ritira. Nessuna attesa lunga, quindi il telefono può bloccarsi.
 *
 * Costo zero, controllato a ogni avvio prima di mandare la foto:
 * - il conto non è PRO e non ha un metodo di pagamento (`whoami-v2`): finiti i minuti gratuiti Hugging Face si ferma;
 * - lo Space è privato, è del conto stesso e risponde all'indirizzo che chiamiamo;
 * - gira su ZeroGPU, che nel piano gratuito non si paga. Qualunque altra scheda video è a pagamento.
 * Se una di queste cose non è certa non parte nulla.
 */
const HUB = 'https://huggingface.co/api', NOME = /^[A-Za-z0-9][\w.-]{0,95}\/[A-Za-z0-9][\w.-]{0,95}$/;
const FILE = /^\/tmp\/(?!.*\.\.)[\w./-]{1,300}\.maglia$/, MASSIMO = 25e6;
export const CODICE = /^[A-Za-z0-9_-]{24,64}$/, FOTO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+={0,2}$/;
/** Tetto nostro, sopra quello di Hugging Face: 5 minuti di scheda video al giorno in tutto. */
export const CANDIDATO = { id: 'hf-officina', fornitore: 'huggingface', minuto: 2, giorno: 12 };

const spazio = () => { const n = process.env.HF_SPAZIO_3D?.trim() ?? ''; return NOME.test(n) ? n : null; };
/** Tre condizioni insieme. Le chiavi da sole non bastano: finché il motore non è qualificato `MOTORE_3D` resta vuota e nessuna richiesta va a Hugging Face. */
export const sculturaAttiva = () => Boolean(process.env.MOTORE_3D === 'acceso' && spazio() && process.env.HF_TOKEN_3D);
const indirizzo = (n: string) => `https://${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.hf.space/gradio_api`;
const testa = () => ({ authorization: `Bearer ${process.env.HF_TOKEN_3D}` });
const enc = new TextEncoder(), b64 = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sigilla = async (segreto: string, utente: string, codice: string, conto: string, scade: number) => {
  const k = await crypto.subtle.importKey('raw', enc.encode(`scultura|${segreto}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, enc.encode([utente, codice, conto, spazio(), indirizzo(spazio() ?? ''), scade].join('\0'))));
};
/**
 * Dato solo dopo aver verificato lo Space e avviato il lavoro. Esito e file si chiedono solo con questo: valgono per quell'utente,
 * quel lavoro e quello Space. Se la configurazione cambia, o dopo un'ora come nel motore, la chiave non va più da nessuna parte.
 */
export async function biglietto(segreto: string, utente: string, codice: string, conto: string, adesso = Date.now()): Promise<string> { const s = adesso + 3_600_000; return `${s}.${conto}.${await sigilla(segreto, utente, codice, conto, s)}`; }
/** Restituisce il conto Hugging Face con cui il lavoro è partito, da confrontare con quello di adesso. Null = non vale. */
export async function valido(segreto: string, utente: string, codice: string, b: unknown, adesso = Date.now()): Promise<string | null> {
  const m = typeof b === 'string' ? /^(\d{13})\.([\w-]{22})\.([\w-]{43})$/.exec(b) : null; if (!m || Number(m[1]) < adesso || !spazio()) return null;
  const atteso = await sigilla(segreto, utente, codice, m[2], Number(m[1])); let d = 0; for (let i = 0; i < atteso.length; i++) d |= atteso.charCodeAt(i) ^ m[3].charCodeAt(i); return d === 0 ? m[2] : null;
}
/** Limiti dell'immagine, controllati prima di inoltrarla: gli stessi del contratto con il motore. */
export const LATI = { minimo: 64, massimo: 4_096 };
/** Pezzi del JPEG che servono a ricostruire i punti. Tutto il resto è informazione aggiunta: APPn, commenti, miniature, profili colore. */
const JPEG = new Set([0xc0, 0xc1, 0xc2, 0xc4, 0xdb, 0xdd]);
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b: Uint8Array) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/**
 * Riscrive l'immagine tenendo solo i pezzi ammessi, dall'inizio alla fine dichiarata: posizione, data, telefono, commenti, profili e
 * qualunque cosa sia stata aggiunta dopo la fine spariscono. Un file troncato, con pezzi sconosciuti o fuori misura si rifiuta (null).
 * Ciò che si vede nella foto resta, ed è un dato personale come prima.
 */
export function pulisciFoto(foto: string, lati = LATI): string | null {
  let b: Uint8Array;
  try { b = Uint8Array.from(atob(foto.slice(foto.indexOf(',') + 1)), (c) => c.charCodeAt(0)); } catch { return null; }
  const v = new DataView(b.buffer), tieni: Uint8Array[] = [], giusti = (l: number, h: number) => Math.min(l, h) >= lati.minimo && Math.max(l, h) <= lati.massimo;
  let i: number, misurata = false;
  if (foto.startsWith('data:image/jpeg')) {
    if (b.length < 12 || v.getUint16(0) !== 0xffd8) return null;
    tieni.push(b.subarray(0, 2)); let punti = false;
    for (i = 2; ;) {
      while (i + 1 < b.length && b[i] === 0xff && b[i + 1] === 0xff) i++; // riempitivo ammesso fra un pezzo e l'altro
      if (i + 2 > b.length || b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xd9) { if (!punti) return null; tieni.push(b.subarray(i, i + 2)); break; }
      if (i + 4 > b.length) return null;
      const n = v.getUint16(i + 2), dopo = i + 2 + n; if (n < 2 || dopo > b.length) return null;
      if (m === 0xda) {
        if (!misurata) return null;
        // I punti finiscono al primo marcatore vero: FF00 è un dato, FFD0-FFD7 sono riprese.
        let f = dopo; while (f + 1 < b.length && !(b[f] === 0xff && b[f + 1] !== 0 && b[f + 1] !== 0xff && !(b[f + 1] >= 0xd0 && b[f + 1] <= 0xd7))) f++;
        if (f + 1 >= b.length) return null;
        tieni.push(b.subarray(i, f)); punti = true; i = f; continue;
      }
      if (JPEG.has(m)) {
        if (m >= 0xc0 && m <= 0xc2) { if (misurata || n < 8 || !giusti(v.getUint16(i + 7), v.getUint16(i + 5))) return null; misurata = true; }
        tieni.push(b.subarray(i, dopo));
      } else if (m === 0xee && n === 14 && String.fromCharCode(...b.subarray(i + 4, i + 9)) === 'Adobe') {
        // Dice solo come leggere i colori: si riscrive con quel numero e nient'altro.
        tieni.push(Uint8Array.from([0xff, 0xee, 0, 14, 65, 100, 111, 98, 101, 0, 100, 0, 0, 0, 0, Math.min(2, b[i + 15])]));
      } else if (!((m >= 0xe0 && m <= 0xef) || m === 0xfe)) return null;
      i = dopo;
    }
  } else {
    if (b.length < 45 || v.getUint32(0) !== 0x89504e47 || v.getUint32(4) !== 0x0d0a1a0a) return null;
    tieni.push(b.subarray(0, 8)); let punti = false;
    for (i = 8; ;) {
      if (i + 12 > b.length) return null;
      const n = v.getUint32(i), tipo = String.fromCharCode(...b.subarray(i + 4, i + 8)), dopo = i + 12 + n;
      if (dopo > b.length || crc(b.subarray(i + 4, i + 8 + n)) !== v.getUint32(i + 8 + n)) return null;
      if (tipo === 'IHDR') { if (misurata || i !== 8 || n !== 13 || !giusti(v.getUint32(i + 8), v.getUint32(i + 12))) return null; misurata = true; }
      else if (!misurata) return null;
      if (tipo === 'IDAT') punti = true;
      if (/^(IHDR|PLTE|IDAT|IEND|tRNS)$/.test(tipo)) tieni.push(b.subarray(i, dopo));
      // Un pezzo indispensabile che non conosciamo: senza, l'immagine sarebbe un'altra.
      else if (/^[A-Z]/.test(tipo)) return null;
      if (tipo === 'IEND') { if (n || !punti) return null; break; }
      i = dopo;
    }
  }
  const t: string[] = []; for (const p of tieni) for (let k = 0; k < p.length; k += 32_768) t.push(String.fromCharCode(...p.subarray(k, k + 32_768)));
  return `${foto.slice(0, foto.indexOf(',') + 1)}${btoa(t.join(''))}`;
}
/** Dice se due richieste con lo stesso codice sono davvero lo stesso lavoro. Non si può risalire alla foto. */
export async function improntaLavoro(segreto: string, foto: string, o: Scelte): Promise<string> {
  const k = await crypto.subtle.importKey('raw', enc.encode(`lavoro|${segreto}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, enc.encode([o.altezza_mm, o.dettaglio, o.seme, foto].join('\0'))));
}
const muto = () => new ErroreApi(502, 'motore', 'Il motore 3D non risponde. Riprova fra poco.');
// Di un errore si legge subito anche il corpo: nessuno lo farebbe dopo, e resterebbe in viaggio.
// `manual`: la chiave non segue mai un rinvio verso un altro indirizzo.
const vai = async (url: string, init: RequestInit = {}, attesa = 20_000) => { try { const signal = AbortSignal.timeout(attesa), r = await fetch(url, { ...init, redirect: 'manual', headers: { ...testa(), ...init.headers }, signal }); return r.ok ? r : await intera(r, signal); } catch { throw muto(); } };

/** La foto va solo a casa di Gian: uno Space pubblico, di altri o con un indirizzo mancante, scritto male o diverso non è il nostro. */
function casaNostra(s: any, n: string, conto: string): void {
  if (s?.private !== true || String(s?.id ?? '').toLowerCase() !== n.toLowerCase() || n.split('/')[0].toLowerCase() !== conto.toLowerCase() || String(s?.host ?? '').replace(/\/$/, '') !== new URL(indirizzo(n)).origin) {
    console.warn('[scultura] BLOCCATO: Space non privato o non del conto'); throw new ErroreApi(503, 'riservatezza', 'Il motore 3D non risulta privato e tuo: non ho inviato nulla.');
  }
}
const ACCENDE = ['BUILDING', 'APP_STARTING', 'RUNNING_BUILDING', 'RUNNING_APP_STARTING', 'STARTING'];
const blocca = (motivo: string, codice: string, testo: string): never => { console.warn(`[scultura] BLOCCATO: ${motivo}`); throw new ErroreApi(503, codice, testo); };
/** Conto gratuito, Space privato e nostro, scheda video gratuita: si legge tutto da Hugging Face, adesso. Ciò che manca vale come un no. Tre richieste. */
async function verificaTutto(): Promise<{ n: string; conto: string; stage: string }> {
  const n = spazio(); if (!n || !process.env.HF_TOKEN_3D) throw new ErroreApi(503, 'spento', 'Il motore 3D non è collegato.');
  const [io, stato, scheda0] = await insieme([vai(`${HUB}/whoami-v2`), vai(`${HUB}/spaces/${n}/runtime`), vai(`${HUB}/spaces/${n}`)].map(async (p) => { const r = await p; return r.ok ? r.json().catch(() => null) : null; }));
  if (io?.isPro !== false || io?.canPay !== false) blocca('il conto non risulta gratuito', 'costo', 'Non posso confermare che il conto Hugging Face sia gratuito: non ho inviato nulla.');
  casaNostra(scheda0, n, String(io?.name ?? ''));
  if (stato?.stage && !['RUNNING', 'SLEEPING', ...ACCENDE].includes(stato.stage)) { console.warn(`[scultura] Space non disponibile: ${String(stato.stage).slice(0, 30)}`); throw new ErroreApi(503, 'spento', 'Il motore 3D è fermo su Hugging Face. Va riavviato da lì.'); }
  const h = stato?.hardware, zero = (x: unknown) => String(x ?? '').startsWith('zero-');
  if (!zero(h?.requested) || (h?.current && !zero(h.current))) blocca('scheda video non gratuita', 'costo', 'Il motore 3D non è sulla scheda video gratuita: non ho inviato nulla.');
  // Acceso: conta la scheda su cui gira adesso, non quella richiesta.
  if (stato?.stage === 'RUNNING' && !h?.current) blocca('scheda video sconosciuta', 'costo', 'Non so su quale scheda video gira il motore 3D: non ho inviato nulla.');
  return { n, conto: b64(await crypto.subtle.digest('SHA-256', enc.encode(`${io?.id ?? ''}|${io?.name}`))).slice(0, 22), stage: String(stato?.stage) };
}
/** Prima di ogni esito e di ogni ritiro: dall'avvio possono essere cambiati Space, conto, piano o scheda. `conto` viene dal biglietto firmato. */
export async function ricontrolla(conto: string): Promise<void> {
  const v = await verificaTutto();
  if (v.conto !== conto) blocca('conto diverso da quello dell’avvio', 'riservatezza', 'Il motore 3D è passato a un altro conto: non chiedo più nulla di questo lavoro.');
  if (v.stage !== 'RUNNING') throw new ErroreApi(503, 'motore', 'Il motore 3D si sta riavviando. Riprova fra poco.');
}

/** Con il conto si può mandare la foto. Null = lo Space dormiva e si sta accendendo. Tre richieste, quattro se va svegliato. */
export async function preparaMotore(): Promise<string | null> {
  const { n, conto, stage } = await verificaTutto();
  if (stage === 'RUNNING') return conto;
  if (stage === 'SLEEPING') await vai(`${indirizzo(n)}/info`, {}, 8_000).catch(() => null);
  return null;
}

async function lancia(nome: string, dati: unknown[]): Promise<string> {
  const r = await vai(`${indirizzo(spazio()!)}/call/${nome}`, { method: 'POST', body: JSON.stringify({ data: dati }), headers: { 'content-type': 'application/json' } });
  const id = r.ok ? (await r.json().catch(() => null))?.event_id : null;
  // Solo questi codici dicono che la richiesta non è entrata. Un 5xx può arrivare da un intermediario dopo che il motore l'ha accettata: non si sa.
  if (!r.ok) { console.warn(`[scultura] ${nome}: HTTP ${r.status}`); if ([400, 401, 403, 404, 405, 413, 415, 422, 429].includes(r.status)) throw new ErroreApi(502, 'rifiuto', 'Il motore 3D ha rifiutato la richiesta. Riprova fra poco.'); throw muto(); }
  if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) { console.warn(`[scultura] ${nome}: risposta inattesa`); throw muto(); }
  return id;
}
/** L'ultimo evento di una chiamata breve. */
export function leggiEventi(t: string): any {
  const u = t.trim().split(/\n\s*\n/).at(-1) ?? '';
  if (!/^event: complete$/m.test(u)) return null;
  try { const v = JSON.parse(/^data: (.*)$/m.exec(u)?.[1] ?? 'null'); return Array.isArray(v) ? v[0] : null; } catch { return null; }
}
async function chiedi(nome: string, dati: unknown[]): Promise<any> {
  const id = await lancia(nome, dati), r = await vai(`${indirizzo(spazio()!)}/call/${nome}/${id}`), v = r.ok ? leggiEventi((await r.text().catch(() => '')).slice(0, 60_000)) : null;
  if (!v) throw muto(); return v;
}

export type Scelte = { altezza_mm: number; dettaglio: 'bozza' | 'normale' | 'fine'; seme: number };
export const avviaScultura = (codice: string, foto: string, o: Scelte) => lancia('avvia', [codice, foto, { ...o, base_piatta: true }]);

export type Rapporto = { dimensioni: number[]; volume: number | null; triangoli: number; pezzi: number; chiuso: boolean; guscio: boolean; secondi: number };
export type EsitoScultura = { stato: 'lavoro' | 'pronto' | 'quota' | 'occupato' | 'errore' | 'sconosciuto'; messaggio?: string; rapporto?: Rapporto };
const num = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? x : 0);
export async function esitoScultura(codice: string): Promise<EsitoScultura> {
  const v = await chiedi('esito', [codice]), r = v.rapporto;
  if (!['lavoro', 'pronto', 'quota', 'occupato', 'errore', 'sconosciuto'].includes(v.stato)) throw muto();
  return { stato: v.stato, messaggio: typeof v.messaggio === 'string' ? v.messaggio.slice(0, 200) : undefined,
    rapporto: r && Array.isArray(r.dimensioni) ? { dimensioni: r.dimensioni.slice(0, 3).map(num), volume: r.volume === null ? null : num(r.volume), triangoli: num(r.triangoli), pezzi: num(r.pezzi), chiuso: r.chiuso === true, guscio: r.guscio_sottile === true, secondi: num(r.tempi_s?.scheda_video) } : undefined };
}
/** Il file passa da qui: l'app non conosce né la chiave né l'indirizzo dello Space. */
export async function ritiraScultura(codice: string): Promise<Response> {
  const v = await chiedi('file', [codice]);
  if (typeof v.path !== 'string' || !FILE.test(v.path) || !v.path.endsWith(`/${codice}.maglia`)) throw muto();
  const r = await vai(`${indirizzo(spazio()!)}/file=${v.path}`, {}, 60_000);
  if (!r.ok || !r.body || Number(r.headers.get('content-length') ?? 0) > MASSIMO) throw muto();
  // `content-length` può mancare o mentire: si conta ciò che passa davvero.
  let passati = 0;
  const conta = new TransformStream<Uint8Array, Uint8Array>({ transform(p, c) { passati += p.byteLength; if (passati > MASSIMO) c.error(new Error('troppo grande')); else c.enqueue(p); } });
  // Si raccoglie tutto (al massimo 25 MB) e poi si consegna dentro il turno: un file spezzato diventa un errore chiaro, non un file a metà.
  const file = await new Response(r.body.pipeThrough(conta)).arrayBuffer().catch(() => { throw muto(); });
  return new Response(file, { headers: { 'content-type': 'application/octet-stream' } });
}
