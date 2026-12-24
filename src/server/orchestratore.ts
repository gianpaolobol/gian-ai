import { FORNITORI, MODELLI, fornitoreAttivo, gratuito, type Attitudine, type Modello } from './modelli';

export type Messaggio = { ruolo: 'user' | 'assistant'; testo: string };
export type Quote = {
  prenota(id: string, minuto: number, giorno: number): Promise<boolean>;
  pausa(id: string, secondi: number): Promise<void>;
};
export type Opzioni = {
  proprietario: boolean;
  consensoDati: boolean;
  scelto?: string;
  vocale?: boolean;
  env?: Record<string, string | undefined>;
  fetch?: typeof fetch;
  attesaMs?: number;
  totaleMs?: number;
};
export type Risposta = { testo: string; modello: string; fornitore: string; id: string };

export class Esaurito extends Error {}

const GIORNO = 86_400;
const BLOCCO_COSTI = 3650 * GIORNO;
const CARATTERI_CONTESTO = 14_000; // circa 4.000 token: sotto gli 8.000/minuto di Groq insieme alla risposta
const TOKEN_RISPOSTA = 2_000;
/** Oltre questa soglia di richieste/giorno l'account Groq non è quello gratuito. */
const MAX_RPD_GRATUITO = 15_000;

export function classifica(testo: string, vocale = false): Attitudine {
  if (vocale) return 'veloce';
  if (/```|\b(codice|funzione|script|bug|typescript|javascript|python|php|sql|html|css|regex|api)\b/i.test(testo)) return 'codice';
  if (/\b(perch[eé]|confronta|analizza|calcola|dimostra|valuta|strategia|pro e contro|passo passo|normativa|progetta)\b/i.test(testo) || testo.length > 900) return 'ragionamento';
  if (/\b(scrivi|riscrivi|email|lettera|racconto|traduci|riassumi|post|titolo|articolo)\b/i.test(testo)) return 'scrittura';
  return testo.length < 160 ? 'veloce' : 'ragionamento';
}

export function disponibili(o: Opzioni): Modello[] {
  return MODELLI.filter((m) => {
    const f = FORNITORI[m.fornitore];
    return gratuito(m) && fornitoreAttivo(m.fornitore, o.env) && (!f.soloProprietario || o.proprietario) && (!f.usaDati || o.consensoDati);
  });
}

/** Ordine di tentativo: scelta dell'utente, poi attitudine più adatta, poi l'ordine dell'elenco. */
export function ordina(modelli: Modello[], tipo: Attitudine, scelto?: string): Modello[] {
  const peso = (m: Modello) => {
    if (m.id === scelto) return -1;
    const i = m.attitudini.indexOf(tipo);
    return i < 0 ? 10 : i;
  };
  return modelli.map((m, i) => ({ m, i })).sort((a, b) => peso(a.m) - peso(b.m) || a.i - b.i).map((x) => x.m);
}

export function taglia(messaggi: Messaggio[]): Messaggio[] {
  const esito: Messaggio[] = [];
  let resto = CARATTERI_CONTESTO;
  for (const m of [...messaggi].reverse()) {
    if (esito.length && m.testo.length > resto) break;
    esito.unshift({ ruolo: m.ruolo, testo: m.testo.slice(0, CARATTERI_CONTESTO) });
    resto -= m.testo.length;
  }
  while (esito.length > 1 && esito[0].ruolo === 'assistant') esito.shift();
  return esito;
}

export function attesaDa(r: Response): number {
  const v = r.headers.get('retry-after');
  if (!v) return 60;
  const n = Number(v);
  const s = Number.isFinite(n) ? n : (Date.parse(v) - Date.now()) / 1000;
  return Number.isFinite(s) ? Math.min(GIORNO, Math.max(1, Math.ceil(s))) : 60;
}

/** Vero se la risposta contiene un segnale di account a pagamento o di costo. */
export function sospettoCosto(m: Modello, r: Response, corpo: any): boolean {
  if (m.fornitore === 'openrouter' && Number(corpo?.usage?.cost ?? 0) > 0) return true;
  if (m.fornitore === 'groq' && Number(r.headers.get('x-ratelimit-limit-requests') ?? 0) > MAX_RPD_GRATUITO) return true;
  return false;
}

function istruzioni(vocale: boolean): string {
  const oggi = new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'full' });
  return [
    'Sei Gian AI, un assistente chiaro e concreto. Rispondi nella lingua dell’utente, di norma in italiano.',
    `Oggi è ${oggi}. Non hai accesso a internet: se un dato può essere cambiato o non lo sai, dillo.`,
    vocale
      ? 'La risposta verrà letta ad alta voce: massimo tre frasi brevi, niente elenchi, simboli, codice o markdown.'
      : 'Vai subito al punto. Usa elenchi e blocchi di codice solo quando servono.',
  ].join(' ');
}

/** Prova i modelli in ordine finché uno risponde. Non registra mai testi né chiavi. */
export async function rispondi(messaggi: Messaggio[], quote: Quote, o: Opzioni): Promise<Risposta> {
  const env = o.env ?? process.env;
  const chiama = o.fetch ?? fetch;
  const fine = Date.now() + (o.totaleMs ?? 50_000);
  const contesto = taglia(messaggi);
  const tipo = classifica(contesto.at(-1)?.testo ?? '', o.vocale);
  const esclusi = new Set<string>();

  for (const m of ordina(disponibili(o), tipo, o.scelto)) {
    if (esclusi.has(m.fornitore)) continue;
    const tempo = Math.min(o.attesaMs ?? 22_000, fine - Date.now());
    if (tempo < 1_000 && !o.attesaMs) break;
    if (!(await quote.prenota(m.id, m.minuto, m.giorno))) continue;

    const f = FORNITORI[m.fornitore];
    const segnala = (motivo: string) => console.warn(`[orchestratore] ${m.id}: ${motivo}`);
    /** Il problema riguarda l'account: si ferma tutto il fornitore. */
    const fermaFornitore = async (secondi: number) => {
      esclusi.add(m.fornitore);
      for (const x of MODELLI.filter((y) => y.fornitore === m.fornitore)) await quote.pausa(x.id, secondi);
    };

    let r: Response;
    let corpo: any;
    try {
      r = await chiama(`${f.base}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env[f.chiave]}` },
        body: JSON.stringify({
          model: m.modello,
          messages: [
            { role: 'system', content: istruzioni(Boolean(o.vocale)) },
            ...contesto.map((x) => ({ role: x.ruolo, content: x.testo })),
          ],
          [m.fornitore === 'groq' ? 'max_completion_tokens' : 'max_tokens']: TOKEN_RISPOSTA,
          ...m.parametri,
        }),
        signal: AbortSignal.timeout(tempo),
      });
      corpo = await r.json().catch(() => null);
    } catch {
      segnala('nessuna risposta');
      await quote.pausa(m.id, 30);
      continue;
    }

    if (sospettoCosto(m, r, corpo)) {
      segnala('BLOCCO COSTI: account non gratuito');
      await fermaFornitore(BLOCCO_COSTI);
    } else if (!r.ok) {
      segnala(`HTTP ${r.status}`);
      if (r.status === 429) await quote.pausa(m.id, attesaDa(r));
      else if (r.status === 402) await fermaFornitore(GIORNO);
      else if (r.status === 401 || r.status === 403) await fermaFornitore(3_600);
      else if (r.status === 404) await quote.pausa(m.id, GIORNO);
      else if (r.status >= 500) await quote.pausa(m.id, 30);
      continue;
    }

    const grezzo = corpo?.choices?.[0]?.message?.content;
    const testo = typeof grezzo === 'string' ? grezzo.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim() : '';
    if (testo) return { testo, modello: m.etichetta, fornitore: f.nome, id: m.id };
    segnala('risposta vuota');
  }
  throw new Esaurito();
}
