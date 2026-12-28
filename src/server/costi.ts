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

let ultimoControllo: { chiave: string; quando: number } | null = null;
export const azzeraControlli = () => { ultimoControllo = null; };

/**
 * Controllo sui metadati dell'account, senza inferenza e senza costo.
 * Solo OpenRouter lo offre: `is_free_tier` è vero se non sono mai stati acquistati crediti.
 * Per gli altri vale la verifica datata del proprietario.
 */
export async function contoGratuito(n: NomeFornitore, env: Env, chiama: typeof fetch, margine = 0): Promise<boolean> {
  if (n !== 'openrouter') return true;
  const chiave = env[FORNITORI.openrouter.chiave] ?? '';
  if (contoRecente(env, margine)) return true;
  try {
    const r = await chiama(`${FORNITORI.openrouter.base}/key`, { headers: { authorization: `Bearer ${chiave}` }, signal: AbortSignal.timeout(5_000) });
    const corpo = r.ok ? ((await r.json()) as { data?: { is_free_tier?: boolean } }) : null;
    if (corpo?.data?.is_free_tier !== true) return false;
    ultimoControllo = { chiave, quando: Date.now() };
    return true;
  } catch { return false; }
}

/** Il conto è già stato controllato da poco, e il controllo varrà ancora per `margine`: `contoGratuito` non farà nessuna richiesta. Un orologio tornato indietro non vale. */
export function contoRecente(env: Env, margine = 0): boolean {
  const passati = ultimoControllo?.chiave === (env[FORNITORI.openrouter.chiave] ?? '') ? Date.now() - ultimoControllo.quando : NaN;
  return passati >= 0 && passati + margine < VALIDITA_CONTROLLO;
}

/** Se la risposta segnala un conto a pagamento blocca il fornitore: chi chiama deve scartarla. */
export async function rilevaCosto(n: NomeFornitore, r: Response, corpo: any, quote: Quote): Promise<boolean> {
  const costo = Number(corpo?.usage?.cost ?? 0) > 0;
  const limite = n === 'groq' && Number(r.headers.get('x-ratelimit-limit-requests') ?? 0) > MAX_RPD_GRATUITO
    || n === 'sambanova' && Number(r.headers.get('x-ratelimit-limit-requests-day') ?? 0) > MAX_GIORNO_SAMBANOVA;
  if (!costo && !limite && r.status !== 402) return false;
  console.warn(`[costi] ${n}: BLOCCATO, il conto non risulta gratuito`);
  await quote.pausa({ [circuito(n)]: BLOCCO });
  return true;
}
