import { DELICATI, riconosci } from '@/server/argomenti';
import type { Ricordo } from './ricordi-formato';

/**
 * L'AI installata sul computer di chi scrive (Strata con Qwen4). La pagina le parla direttamente: domande, ricordi e risposte
 * non passano dal nostro server e non si salvano online. Se non risponde lo si dice: mai un'AI online al suo posto.
 * Porta dell'app Strata per computer: `PREFERRED_PORT` in app/desktop/src-tauri/src/main.rs. L'indirizzo è fisso apposta.
 */
export const INDIRIZZO = 'http://127.0.0.1:47831/v1';
const DOVE = 'gian-ai-locale';
/** Un minuto anche per il controllo: Chrome la prima volta si ferma finché non si preme Consenti. */
const ATTESA_MS = 180_000, CONTROLLO_MS = 60_000, CONTESTO = 12_000, MEMORIA = 2_500;

/** Accesa e con la sua chiave solo su questo dispositivo. */
export type Scelta = { accesa: boolean; chiave: string };
export function leggiScelta(): Scelta {
  try { const v = JSON.parse(globalThis.localStorage?.getItem(DOVE) ?? '{}'); return { accesa: v.accesa === true, chiave: typeof v.chiave === 'string' ? v.chiave : '' }; } catch { return { accesa: false, chiave: '' }; }
}
export function salvaScelta(s: Scelta): boolean { try { globalThis.localStorage.setItem(DOVE, JSON.stringify({ accesa: s.accesa, chiave: s.chiave.trim() })); return true; } catch { return false; } }
/** All'uscita dall'account: chi usa dopo lo stesso browser non la trova. */
export const dimenticaLocale = () => { try { globalThis.localStorage?.removeItem(DOVE); } catch { /* non c'è */ } };

export class ErroreLocale extends Error {}
const NON_RISPONDE = 'Strata non risponde. Aprila su questo computer e, se il browser chiede di accedere alla rete locale, consenti. La domanda non è andata a nessun’altra AI.';

async function chiama(percorso: string, chiave: string, corpo?: object, signal?: AbortSignal): Promise<any> {
  const limite = new AbortController(), ferma = () => limite.abort();
  if (signal?.aborted) ferma();
  signal?.addEventListener('abort', ferma);
  const tempo = setTimeout(ferma, corpo ? ATTESA_MS : CONTROLLO_MS);
  try {
    const r = await fetch(`${INDIRIZZO}${percorso}`, {
      method: corpo ? 'POST' : 'GET', body: corpo && JSON.stringify(corpo), signal: limite.signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(chiave ? { authorization: `Bearer ${chiave}` } : {}) },
    });
    if (r.status === 401 || r.status === 403) throw new ErroreLocale(chiave ? 'Strata rifiuta la chiave. Ricopiala da Strata, pagina Serving, in Impostazioni.' : 'Strata accetta un sito solo con una chiave. Creala in Strata, pagina Serving, e incollala in Impostazioni.');
    const v = await r.json().catch(() => null);
    if (!r.ok || !v) throw new ErroreLocale(`Strata ha dato un errore (${r.status}). Controlla che il modello sia caricato e riprova.`);
    return v;
  } catch (e) {
    if (e instanceof ErroreLocale || signal?.aborted) throw e;
    throw new ErroreLocale(limite.signal.aborted && corpo ? 'La risposta non arriva da tre minuti. Riprova con una domanda più breve.' : NON_RISPONDE);
  } finally { clearTimeout(tempo); signal?.removeEventListener('abort', ferma); }
}

/** Il modello caricato adesso, o un errore che dice cosa fare. */
export async function modelloLocale(chiave: string, signal?: AbortSignal): Promise<{ id: string; nome: string }> {
  const v = await chiama('/models', chiave, undefined, signal), pronto = (Array.isArray(v.data) ? v.data : []).find((m: any) => typeof m?.id === 'string' && (m.status?.value ?? 'loaded') === 'loaded');
  if (!pronto) throw new ErroreLocale('Strata è aperta ma non ha un modello caricato. Caricalo nella pagina Models e riprova.');
  return { id: pronto.id, nome: typeof pronto.meta?.label === 'string' ? pronto.meta.label.slice(0, 60) : pronto.id.slice(0, 60) };
}

/** Ciò che il riconoscitore degli argomenti non coglie: la febbre detta con il solo numero, un malessere, qualcosa mangiato o preso. */
const CORPO = /\b(figli[oa]|bambin[oaie]|neonat[oa]|bimb[oa]|febbre|ha|ho)\b[^?.]*\b(3[789]|4[012])([.,]\d)?\b(?!\s*(ann|euro|€|km|kg|cm|mm|%|minut|giorn|ore))|\b(velenos|avvelen|intossic|commestibil|sviene|svenut|non respira|dolore al petto|suicid|incint)/i;
/** Salute, leggi e natura: nella prova ha dato risposte sbagliate e sicure di sé, quindi non le riceve. Conta anche la domanda di prima. */
export const delicata = (domande: string[]) => CORPO.test(domande.at(-1) ?? '') || DELICATI.has(riconosci(domande).argomento);

const radici = (t: string) => new Set((t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').match(/[a-z0-9]{4,}/g) ?? []).map((p) => p.slice(0, 5)));
/** Prima le regole, poi i ricordi più vicini alla domanda. Pochi: su un portatile leggere tanto testo costa secondi. */
export function ricordiUtili(tutti: Ricordo[], domanda: string): Ricordo[] {
  const cercate = radici(domanda), voto = (r: Ricordo) => (r.tipo === 'regola' ? 1_000 : 0) + [...radici(r.testo)].filter((x) => cercate.has(x)).length;
  let resto = MEMORIA;
  return tutti.map((r, i) => ({ r, i, v: voto(r) })).sort((a, b) => b.v - a.v || a.i - b.i).filter(({ r }) => { if (r.testo.length + 3 > resto) return false; resto -= r.testo.length + 3; return true; }).map((x) => x.r);
}

/** Nella prova del 27/12/2026 ha mescolato parole cinesi all'italiano. */
const ALTRE_LETTERE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}]/u;
export type Turno = { ruolo: 'user' | 'assistant'; testo: string };

export async function rispondiLocale(turni: Turno[], ricordi: Ricordo[], chiave: string, signal?: AbortSignal, adesso = new Date()): Promise<{ testo: string; modello: string }> {
  const m = await modelloLocale(chiave, signal), domanda = turni.at(-1)?.testo ?? '', utili = ricordiUtili(ricordi, domanda);
  // Si tengono gli ultimi turni che ci stanno, sempre a partire da una domanda.
  let da = turni.length - 1, usati = domanda.length;
  while (da > 0 && usati + turni[da - 1].testo.length <= CONTESTO) usati += turni[--da].testo.length;
  while (da < turni.length - 1 && turni[da].ruolo !== 'user') da++;
  const sistema = [
    `Ti chiami Gian AI. Rispondi solo in italiano corretto, senza parole di altre lingue, in modo breve e diretto. Nelle lettere usa sempre lo stesso registro, «tu» oppure «Lei». Oggi è ${adesso.toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Non hai internet: se serve un dato di oggi dillo e non inventare. Se non sei sicuro dillo. Non citare leggi, numeri o fonti che non conosci con certezza.`,
    utili.length ? `Cosa sai dell’utente. Le regole valgono sempre; i fatti si usano solo quando servono:\n${utili.map((r) => `- ${r.testo.replace(/\s+/g, ' ')}`).join('\n')}` : '',
  ].filter(Boolean).join('\n\n');
  const chiedi = async (temperature: number) => {
    const v = await chiama('/chat/completions', chiave, { model: m.id, messages: [{ role: 'system', content: sistema }, ...turni.slice(da).map((t) => ({ role: t.ruolo, content: t.testo }))], max_tokens: 2_000, temperature }, signal);
    const t = v.choices?.[0]?.message?.content; return { testo: typeof t === 'string' ? t.trim() : '', tagliata: v.choices?.[0]?.finish_reason === 'length' };
  };
  let r = await chiedi(0.3);
  if (!r.testo || (ALTRE_LETTERE.test(r.testo) && !turni.some((t) => t.ruolo === 'user' && ALTRE_LETTERE.test(t.testo)) && !/\b(traduc|tradur|cinese|giapponese|coreano|russo|arabo|ucraino)/i.test(domanda))) { const altra = await chiedi(0); if (altra.testo) r = altra; }
  if (!r.testo) throw new ErroreLocale('Il modello ha dato una risposta vuota. Riprova.');
  return { testo: r.tagliata ? `${r.testo}\n\n*La risposta si è fermata qui: era troppo lunga.*` : r.testo, modello: m.nome };
}
