import { intera } from './insieme';
import { FORNITORI, type NomeFornitore } from './modelli';
import type { Quote } from './orchestratore';

/**
 * Barriera unica contro i costi per chat, trascrizione e collaudo. Nell'ordine:
 * 1. `fornitoreAttivo`: verifica del proprietario presente e non scaduta;
 * 2. `quote.prenota`: circuito del fornitore chiuso e quota disponibile, nello stesso passo del database;
 * 3. `contoGratuito`: metadati dell'account, dove esistono;
 * 4. `rilevaCosto` sulla risposta: se c'è un costo la si scarta e si blocca il fornitore per tutti.
 * Stato ignoto, scaduto o dubbio = nessuna richiesta.
 */
type Env = Record<string, string | undefined>;

const BLOCCO = 3650 * 86_400;
const VALIDITA_CONTROLLO = 10 * 60_000;
/** Oltre questa soglia di richieste al giorno l'account Groq non è quello gratuito. */
const MAX_RPD_GRATUITO = 15_000;
/** SambaNova gratuito dà 20 richieste al giorno per modello: di più vuol dire che al conto è collegato un pagamento. */
const MAX_GIORNO_SAMBANOVA = 20;
export const circuito = (n: NomeFornitore) => `fornitore:${n}`;

/** L'ultimo sì, con l'istante in cui era stato chiesto, su due orologi: uno può saltare, l'altro no. `smentite` cresce a ogni esito diverso da un sì chiaro. */
let conferma: { chiave: string; quando: number; mono: number } | null = null, smentite = 0;
export const azzeraControlli = () => { conferma = null; };
/** Un no, un errore, un silenzio o una risposta strana tolgono il sì di prima, e tolgono valore ai sì chiesti prima che arrivano dopo. */
const smentisci = () => { conferma = null; smentite++; };

/**
 * Controllo sui metadati dell'account, senza inferenza e senza costo.
 * Solo OpenRouter lo offre: `is_free_tier` è vero se non sono mai stati acquistati crediti.
 * Per gli altri vale la verifica datata del proprietario.
 * `ferma` riceve una pausa da scrivere nel database quando il conto risulta a pagamento (`is_free_tier` falso, o un 402): le altre copie del server possono
 * avere ancora un sì in memoria. Un errore o un silenzio non dicono nulla sul conto: tolgono il sì solo qui.
 */
export async function contoGratuito(n: NomeFornitore, env: Env, chiama: typeof fetch, margine = 0, ferma?: (pause: Record<string, number>) => void): Promise<boolean> {
  if (n !== 'openrouter') return true;
  const chiave = env[FORNITORI.openrouter.chiave] ?? '';
  if (contoRecente(env, margine)) return true;
  const quando = Date.now(), mono = performance.now(), visto = smentite;
  let gratis: unknown;
  try {
    const signal = AbortSignal.timeout(5_000), r = await intera(await chiama(`${FORNITORI.openrouter.base}/key`, { headers: { authorization: `Bearer ${chiave}` }, signal }), signal);
    gratis = r.status === 402 ? false : r.ok ? ((await r.json()) as { data?: { is_free_tier?: unknown } } | null)?.data?.is_free_tier : undefined;
  } catch { gratis = undefined; }
  if (gratis !== true) { smentisci(); if (gratis === false) ferma?.({ [circuito(n)]: VALIDITA_CONTROLLO / 1_000 }); return false; }
  // Mentre questo sì era in viaggio un altro controllo ha detto altro: non si sa quale sia il più recente per chi risponde, quindi non vale.
  if (visto !== smentite) return false;
  if (conferma?.chiave !== chiave || conferma.mono < mono) conferma = { chiave, quando, mono };
  // Il sì vale da quando è stato chiesto: se è arrivato troppo tardi, o l'orologio è saltato nel frattempo, è già scaduto.
  return contoRecente(env, margine);
}

/** Il conto è già stato controllato da poco, e il controllo varrà ancora per `margine`: `contoGratuito` non farà nessuna richiesta. Un orologio tornato indietro non vale. */
export function contoRecente(env: Env, margine = 0): boolean {
  if (!conferma || conferma.chiave !== (env[FORNITORI.openrouter.chiave] ?? '')) return false;
  const passati = Date.now() - conferma.quando;
  return passati >= 0 && Math.max(passati, performance.now() - conferma.mono) + margine < VALIDITA_CONTROLLO;
}

/** Se la risposta segnala un conto a pagamento blocca il fornitore: chi chiama deve scartarla. */
export async function rilevaCosto(n: NomeFornitore, r: Response, corpo: any, quote: Quote): Promise<boolean> {
  const costo = Number(corpo?.usage?.cost ?? 0) > 0;
  const limite = n === 'groq' && Number(r.headers.get('x-ratelimit-limit-requests') ?? 0) > MAX_RPD_GRATUITO
    || n === 'sambanova' && Number(r.headers.get('x-ratelimit-limit-requests-day') ?? 0) > MAX_GIORNO_SAMBANOVA;
  if (!costo && !limite && r.status !== 402) return false;
  if (n === 'openrouter') smentisci();
  console.warn(`[costi] ${n}: BLOCCATO, il conto non risulta gratuito`);
  await quote.pausa({ [circuito(n)]: BLOCCO });
  return true;
}
