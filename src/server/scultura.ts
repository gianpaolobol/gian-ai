import { ErroreApi } from './contesto';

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
export const sculturaAttiva = () => Boolean(spazio() && process.env.HF_TOKEN_3D);
const indirizzo = (n: string) => `https://${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.hf.space/gradio_api`;
const testa = () => ({ authorization: `Bearer ${process.env.HF_TOKEN_3D}` });
const muto = () => new ErroreApi(502, 'motore', 'Il motore 3D non risponde. Riprova fra poco.');
// `manual`: la chiave non segue mai un rinvio verso un altro indirizzo.
const vai = async (url: string, init: RequestInit = {}, attesa = 20_000) => { try { return await fetch(url, { ...init, redirect: 'manual', headers: { ...testa(), ...init.headers }, signal: AbortSignal.timeout(attesa) }); } catch { throw muto(); } };

/** «pronto» = si può mandare la foto. «accensione» = lo Space dormiva e sta partendo. Tre richieste, quattro se va svegliato. */
export async function preparaMotore(): Promise<'pronto' | 'accensione'> {
  const n = spazio(); if (!n || !process.env.HF_TOKEN_3D) throw new ErroreApi(503, 'spento', 'Il motore 3D non è collegato.');
  const [conto, stato, scheda0] = await Promise.all([vai(`${HUB}/whoami-v2`), vai(`${HUB}/spaces/${n}/runtime`), vai(`${HUB}/spaces/${n}`)].map(async (p) => { const r = await p; return r.ok ? r.json().catch(() => null) : null; }));
  if (conto?.isPro !== false || conto?.canPay !== false) { console.warn('[scultura] BLOCCATO: il conto non risulta gratuito'); throw new ErroreApi(503, 'costo', 'Non posso confermare che il conto Hugging Face sia gratuito: non ho inviato nulla.'); }
  // La foto va solo a casa di Gian: uno Space pubblico, di altri o con un altro indirizzo non è il nostro.
  const casa = String(scheda0?.host ?? '').replace(/\/$/, '');
  if (scheda0?.private !== true || String(scheda0?.id ?? '').toLowerCase() !== n.toLowerCase() || n.split('/')[0].toLowerCase() !== String(conto?.name ?? '').toLowerCase() || (casa && casa !== new URL(indirizzo(n)).origin)) {
    console.warn('[scultura] BLOCCATO: Space non privato o non del conto'); throw new ErroreApi(503, 'riservatezza', 'Il motore 3D non risulta privato e tuo: non ho inviato nulla.');
  }
  const scheda = [stato?.hardware?.current, stato?.hardware?.requested].filter(Boolean);
  if (scheda.some((s) => !String(s).startsWith('zero-'))) { console.warn('[scultura] BLOCCATO: scheda video non gratuita'); throw new ErroreApi(503, 'costo', 'Il motore 3D non è sulla scheda video gratuita: non ho inviato nulla.'); }
  // Acceso: conta la scheda su cui gira adesso, non quella richiesta.
  if (stato?.stage === 'RUNNING' && !stato?.hardware?.current) { console.warn('[scultura] BLOCCATO: scheda video sconosciuta'); throw new ErroreApi(503, 'costo', 'Non so su quale scheda video gira il motore 3D: non ho inviato nulla.'); }
  if (stato?.stage === 'RUNNING') return 'pronto';
  if (['BUILDING', 'APP_STARTING', 'RUNNING_BUILDING', 'RUNNING_APP_STARTING', 'STARTING'].includes(stato?.stage)) return 'accensione';
  if (stato?.stage === 'SLEEPING') { await vai(`${indirizzo(n)}/info`, {}, 8_000).catch(() => null); return 'accensione'; }
  console.warn(`[scultura] Space non disponibile: ${String(stato?.stage).slice(0, 30)}`); throw new ErroreApi(503, 'spento', 'Il motore 3D è fermo su Hugging Face. Va riavviato da lì.');
}

async function lancia(nome: string, dati: unknown[]): Promise<string> {
  const r = await vai(`${indirizzo(spazio()!)}/call/${nome}`, { method: 'POST', body: JSON.stringify({ data: dati }), headers: { 'content-type': 'application/json' } });
  const id = r.ok ? (await r.json().catch(() => null))?.event_id : null;
  if (typeof id !== 'string' || !/^[\w-]{8,64}$/.test(id)) { console.warn(`[scultura] ${nome}: HTTP ${r.status}`); throw muto(); }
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
/** Il file passa da qui senza fermarsi: l'app non conosce né la chiave né l'indirizzo dello Space. */
export async function ritiraScultura(codice: string): Promise<Response> {
  const v = await chiedi('file', [codice]);
  if (typeof v.path !== 'string' || !FILE.test(v.path)) throw muto();
  const r = await vai(`${indirizzo(spazio()!)}/file=${v.path}`, {}, 60_000);
  if (!r.ok || !r.body || Number(r.headers.get('content-length') ?? 0) > MASSIMO) throw muto();
  // `content-length` può mancare o mentire: si conta ciò che passa davvero.
  let passati = 0;
  const conta = new TransformStream<Uint8Array, Uint8Array>({ transform(p, c) { passati += p.byteLength; if (passati > MASSIMO) c.error(new Error('troppo grande')); else c.enqueue(p); } });
  return new Response(r.body.pipeThrough(conta), { headers: { 'content-type': 'application/octet-stream' } });
}
