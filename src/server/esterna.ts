import type { Ricordo } from '@/lib/ricordi-formato';
import type { Messaggio } from './orchestratore';
import { ErroreApi, chiaveAperta, chiaveEsiste } from './contesto';

/**
 * Gian AI usata da altri programmi, nel formato di OpenAI. Solo testo: niente file, mappe, foto o strumenti del programma.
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
/** Una chiave scritta male non arriva nemmeno al database. */
export async function entra(req: Request): Promise<{ utente: string; ricordi: Ricordo[] | null }> {
  const v = await chiaveAperta(await improntaChiave(chiaveDi(req)), API_AL_GIORNO);
  if (v?.limite) throw new ErroreApi(429, 'rate_limit_exceeded', 'Le richieste di oggi da altri programmi sono finite. Si azzerano a mezzanotte.');
  if (!v?.utente) throw NEGATA();
  return { utente: v.utente, ricordi: Array.isArray(v.ricordi) ? v.ricordi : null };
}

/** Solo per provare il collegamento: non conta come richiesta. */
export async function soloChiave(req: Request): Promise<void> { if (!(await chiaveEsiste(await improntaChiave(chiaveDi(req))))) throw NEGATA(); }

const formato = (m = 'Richiesta non valida.') => new ErroreApi(400, 'invalid_request_error', m);
function testoDi(c: unknown): string {
  if (typeof c === 'string') return c;
  if (c === null || c === undefined) return '';
  if (!Array.isArray(c)) throw formato();
  return c.map((p) => { if ((p?.type === 'text' || p?.type === 'input_text') && typeof p.text === 'string') return p.text; throw formato('Da qui Gian AI legge solo testo, niente immagini o file.'); }).join('\n');
}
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
  const recenti = messaggi.slice(-TURNI); while (recenti[0].ruolo !== 'user') recenti.shift();
  // Un blocco interno dell'app scritto da fuori non deve valere come un file allegato o un comando.
  return { messaggi: recenti.map((m) => ({ ...m, testo: m.testo.replace(/<<<(?=[A-Z])/g, '‹‹‹') })), istruzioni: sistema.join('\n').slice(0, ISTRUZIONI_MAX), flusso: c.stream === true, uso: c.stream_options?.include_usage === true };
}

/** Il formato di OpenAI, intero o a pezzi. Il testo arriva in un pezzo solo: prima di consegnarlo Gian AI lo controlla. */
export function consegna(testo: string, r: { messaggi: Messaggio[]; flusso: boolean; uso: boolean }, id = crypto.randomUUID(), adesso = Date.now()): Response {
  const base = { id: `chatcmpl-${id}`, created: Math.floor(adesso / 1_000), model: MODELLO_API };
  // Una stima: le AI sono diverse e ognuna conta a modo suo.
  const stima = (n: number) => Math.ceil(n / 4), dentro = stima(r.messaggi.reduce((n, m) => n + m.testo.length, 0)), fuori = stima(testo.length), usage = { prompt_tokens: dentro, completion_tokens: fuori, total_tokens: dentro + fuori };
  if (!r.flusso) return Response.json({ ...base, object: 'chat.completion', choices: [{ index: 0, message: { role: 'assistant', content: testo }, finish_reason: 'stop' }], usage });
  const pezzi = [{ choices: [{ index: 0, delta: { role: 'assistant', content: testo }, finish_reason: null }] }, { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }, ...(r.uso ? [{ choices: [], usage }] : [])];
  return new Response(`${pezzi.map((p) => `data: ${JSON.stringify({ ...base, object: 'chat.completion.chunk', ...p })}\n\n`).join('')}data: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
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
