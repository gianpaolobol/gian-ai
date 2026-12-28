import type { Ricordo } from '@/lib/ricordi-formato';
import type { Messaggio } from './orchestratore';
import type { Argomento } from './argomenti';
import { ErroreApi, chiaveAperta, chiaveEsiste } from './contesto';
import { TurnoScaduto, type Turno } from './turno';

/**
 * Gian AI usata da altri programmi, nel formato di OpenAI. Solo testo: niente file, mappe, foto o strumenti del programma.
 * Tutto ciò che un programma manda è di provenienza sconosciuta: vale come riservato e non ha autorità, nemmeno le risposte precedenti e le istruzioni.
 * La chiave intera non si conserva: nel database c'è la sua impronta. Ha 256 bit casuali, quindi un'impronta semplice basta.
 */
export const MODELLO_API = 'gian-ai';
/** Richieste al giorno di tutte le chiavi insieme: il resto della capacità gratuita resta alla chat. */
export const API_AL_GIORNO = 60;
const FORMA = /^gai_[A-Za-z0-9_-]{43}$/, ISTRUZIONI_MAX = 2_000, MESSAGGIO_MAX = 12_000, TURNI = 40;

export function nuovaChiave(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return `gai_${btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
export async function improntaChiave(chiave: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(chiave)))].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const NEGATA = () => new ErroreApi(401, 'invalid_api_key', 'Chiave di Gian AI non valida o annullata.');
const chiaveDi = (req: Request) => { const k = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? ''; if (!FORMA.test(k)) throw NEGATA(); return k; };

/**
 * Freno ai tentativi, prima del database. Expo non dichiara limiti suoi per le rotte. Sta nella memoria di questa copia del server:
 * se ce ne sono più di una ognuna conta per sé. Frena chi insiste, non sostituisce il tetto del giorno, che sta nel database.
 */
const MINUTO = 60_000, TENTATIVI = 20, RAFFICA = 60, conti = new Map<string, { n: number; fino: number }>(), buone = new Map<string, number>();
export const azzeraFreno = () => { conti.clear(); buone.clear(); };
function conta(chi: string, massimo: number): void {
  const ora = Date.now();
  if (conti.size > 2_000) for (const [k, v] of conti) if (v.fino <= ora || conti.size > 4_000) conti.delete(k);
  let c = conti.get(chi);
  if (!c || c.fino <= ora) conti.set(chi, c = { n: 0, fino: ora + MINUTO });
  if (c.n >= massimo) throw new ErroreApi(429, 'rate_limit_exceeded', 'Troppe richieste ravvicinate: riprova tra un minuto.');
  c.n++;
}
/** Una chiave già risultata buona ha un conto suo: chi prova chiavi a caso dalla stessa rete non la ferma. Se è buona lo dice comunque sempre il database. */
const provata = (impronta: string) => (buone.get(impronta) ?? 0) > Date.now();
function esito(impronta: string, si: boolean): void { if (buone.size > 100) buone.clear(); if (si) buone.set(impronta, Date.now() + 10 * MINUTO); else buone.delete(impronta); }
/** Impronta della chiave, senza ancora chiedere al database. Una chiave scritta male si ferma qui. */
export async function presenta(req: Request): Promise<string> {
  const impronta = await improntaChiave(chiaveDi(req));
  if (provata(impronta)) conta(`k ${impronta}`, RAFFICA); else conta(`i ${(req.headers.get('x-real-ip') ?? '').slice(0, 64)}`, TENTATIVI);
  return impronta;
}
/** Controllo finale e consumo nello stesso passo del database. Si chiama solo con una richiesta già controllata: una sbagliata non si conta. */
export async function entra(turno: Turno, impronta: string, secondi: number, argomento: Argomento) {
  const v = await chiaveAperta(turno, impronta, API_AL_GIORNO, secondi, argomento);
  esito(impronta, Boolean(v));
  if (v === 'limite') throw new ErroreApi(429, 'rate_limit_exceeded', 'Le richieste di oggi da altri programmi sono finite. Si azzerano a mezzanotte.');
  if (!v) throw NEGATA();
  return v;
}

/** Solo per provare il collegamento: non conta come richiesta. */
export async function soloChiave(req: Request): Promise<void> { const i = await presenta(req), si = await chiaveEsiste(i); esito(i, si === true); if (!si) throw NEGATA(); }
/** Senza una risposta nostra Expo direbbe di sì a qualunque sito. L'API si usa dai programmi, non dalle pagine di altri siti. */
export const nienteAltriSiti = () => new Response(null, { status: 405, headers: { allow: 'GET, POST, DELETE', 'cache-control': 'no-store' } });

const formato = (m = 'Richiesta non valida.') => new ErroreApi(400, 'invalid_request_error', m);
function testoDi(c: unknown): string {
  if (typeof c === 'string') return c;
  if (c === null || c === undefined) return '';
  if (!Array.isArray(c)) throw formato();
  return c.map((p) => { if ((p?.type === 'text' || p?.type === 'input_text') && typeof p.text === 'string') return p.text; throw formato('Da qui Gian AI legge solo testo, niente immagini o file.'); }).join('\n');
}
/**
 * Un programma può mettere nella domanda un documento, una nota o un link: nessuna di queste cose è una richiesta di cercare.
 * Il permesso vero sta fuori dal testo: è una voce della chiave (`web`), spenta di partenza. In più la domanda intera deve essere un ordine:
 * «Cerca sul web …» e parole semplici. Si dice cosa è ammesso, non cosa è vietato: qualunque separatore, segno invisibile, virgoletta,
 * punteggiatura, indirizzo o seconda frase la esclude. Nella chat la regola è più larga, perché lì scrive la persona.
 */
export const vuoleWeb = (domanda: string) => domanda.length <= 200 && /^(per favore,? |puoi )?(cerca|cercami|cercare) (sul|nel) web( [\p{L}\p{M}\p{N}'’%€+/-]*[\p{L}\p{N}][\p{L}\p{M}\p{N}'’%€+/-]*)+ ?\??$/iu.test(domanda);

/** I comandi interni dell'app cominciano così: scritti da fuori, o verso fuori, sono testo qualunque. */
const innocuo = (t: string) => t.replace(/<{3,}(?=[A-Za-z])/g, '‹‹‹');
/** I messaggi degli strumenti del programma si saltano. Le sue istruzioni restano a parte: non devono finire nelle parole da cercare. */
export function leggiRichiesta(c: any): { messaggi: Messaggio[]; istruzioni: string; flusso: boolean; uso: boolean } {
  if (!c || typeof c !== 'object' || !Array.isArray(c.messages) || !c.messages.length || c.messages.length > 500) throw formato();
  if (c.model !== undefined && c.model !== MODELLO_API) throw new ErroreApi(404, 'model_not_found', `Il modello da usare è «${MODELLO_API}».`);
  const messaggi: Messaggio[] = [], sistema: string[] = [];
  for (const m of c.messages) {
    if (m?.role === 'system' || m?.role === 'developer') { sistema.push(testoDi(m.content)); continue; }
    if (m?.role !== 'user' && m?.role !== 'assistant') continue;
    const testo = testoDi(m.content).trim(), ultimo = messaggi.at(-1);
    if (!testo) continue;
    if (ultimo && ultimo.ruolo === m.role) ultimo.testo += `\n\n${testo}`; else messaggi.push({ ruolo: m.role, testo });
  }
  if (messaggi.at(-1)?.ruolo !== 'user') throw formato('L’ultimo messaggio deve essere una domanda.');
  if (messaggi.at(-1)!.testo.length > MESSAGGIO_MAX) throw new ErroreApi(413, 'context_length_exceeded', `La domanda è troppo lunga: massimo ${MESSAGGIO_MAX.toLocaleString('it-IT')} caratteri.`);
  // Tagliarle di nascosto cambierebbe la risposta senza che nessuno lo sappia.
  const istruzioni = sistema.filter((x) => x.trim()).join('\n');
  if (istruzioni.length > ISTRUZIONI_MAX) throw new ErroreApi(413, 'context_length_exceeded', `Le istruzioni del programma sono troppo lunghe: massimo ${ISTRUZIONI_MAX.toLocaleString('it-IT', { useGrouping: 'always' } as Intl.NumberFormatOptions)} caratteri in tutto.`);
  const recenti = messaggi.slice(-TURNI); while (recenti[0].ruolo !== 'user') recenti.shift();
  return { messaggi: recenti.map((m) => ({ ...m, testo: innocuo(m.testo) })), istruzioni: innocuo(istruzioni), flusso: c.stream === true, uso: c.stream_options?.include_usage === true };
}

/**
 * Il testo esce solo quando chi trasporta la risposta lo chiede, una volta sola. Poi, prima di chiudere, il server dice di aver finito: così chi annulla
 * sa che è già uscito. Se nessuno lo preleva in tempo, o chi l'aveva chiesto se ne va, il testo si butta e anche questo si dice.
 */
function corpoNelTurno(testo: string, turno: Turno, fine: () => Promise<void>): ReadableStream<Uint8Array> {
  let attesa: ReturnType<typeof setTimeout> | undefined;
  return new ReadableStream<Uint8Array>({
    start(c) { attesa = setTimeout(() => { turno.butta(); c.error(new TurnoScaduto()); void fine(); }, Math.max(1, turno.resta)); },
    async pull(c) {
      clearTimeout(attesa);
      try { turno.prendi(); } catch (e) { c.error(e); await fine(); return; }
      c.enqueue(new TextEncoder().encode(testo));
      await fine();
      try { c.close(); } catch { /* chi leggeva se n'è già andato */ }
    },
    async cancel() { clearTimeout(attesa); turno.butta(); await fine(); },
  }, { highWaterMark: 0 });
}

/** Il formato di OpenAI, intero o a pezzi. Il testo arriva in un pezzo solo: prima di consegnarlo Gian AI lo controlla. */
export function consegna(turno: Turno, fine: () => Promise<void>, scritto: string, r: { messaggi: Messaggio[]; flusso: boolean; uso: boolean }, id = crypto.randomUUID(), adesso = Date.now()): Response {
  const testo = innocuo(scritto), base = { id: `chatcmpl-${id}`, created: Math.floor(adesso / 1_000), model: MODELLO_API };
  // Una stima: le AI sono diverse e ognuna conta a modo suo.
  const stima = (n: number) => Math.ceil(n / 4), dentro = stima(r.messaggi.reduce((n, m) => n + m.testo.length, 0)), fuori = stima(testo.length), usage = { prompt_tokens: dentro, completion_tokens: fuori, total_tokens: dentro + fuori };
  const manda = (corpo: string, tipo: string) => { if (turno.resta <= 0) throw new ErroreApi(503, 'esaurito', 'La risposta è arrivata troppo tardi per consegnarla. Riprova.'); return new Response(corpoNelTurno(corpo, turno, fine), { headers: { 'content-type': tipo } }); };
  if (!r.flusso) return manda(JSON.stringify({ ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: testo }, finish_reason: 'stop' }], usage }), 'application/json');
  const pezzi = [{ choices: [{ index: 0, delta: { role: 'assistant', content: testo }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }, ...(r.uso ? [{ choices: [], usage }] : [])];
  return manda(`${pezzi.map((p) => `data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', ...p })}\n\n`).join('')}data: [DONE]\n\n`, 'text/event-stream; charset=utf-8');
}

/** Come `rotta`, con gli errori scritti come li capiscono gli altri programmi. Nei registri mai chiavi o testi. */
export const rottaApi = (gestore: (req: Request) => Promise<Response>) => async (req: Request): Promise<Response> => {
  let r: Response;
  try { r = await gestore(req); } catch (e) {
    const err = e instanceof ErroreApi ? e : new ErroreApi(500, 'server_error', 'Qualcosa non ha funzionato. Riprova.');
    if (!(e instanceof ErroreApi)) console.error('[api esterna] errore imprevisto', e instanceof Error ? e.name : typeof e);
    r = Response.json({ error: { message: err.message, type: err.stato === 429 ? 'rate_limit_error' : err.stato >= 500 ? 'server_error' : 'invalid_request_error', param: null, code: err.codice } }, { status: err.stato });
  }
  r.headers.set('cache-control', 'no-store');
  return r;
};
