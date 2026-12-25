/**
 * Elenco chiuso dei modelli gratuiti. Nessun modello fuori da qui può essere chiamato.
 * Per cambiare fornitore o modello si modifica solo questo file.
 *
 * Limiti verificati il 24/12/2026:
 * - Groq: 10 richieste/minuto e 100/giorno per modello (console.groq.com/docs/rate-limits)
 * - OpenRouter gratuito: 20/minuto, 50/giorno in tutto (openrouter.ai/docs/api/reference/limits),
 *   perciò la somma dei suoi modelli qui sotto resta sotto 20 e 50.
 * - Gemini non pubblica un numero fisso: valori prudenziali.
 * - Mistral: dal piano Free l'API non è più compresa (HTTP 402, verificato il 25/12/2026).
 */
export type NomeFornitore = 'groq' | 'gemini' | 'openrouter' | 'mistral';
export type Attitudine = 'ragionamento' | 'codice' | 'veloce' | 'scrittura';

export type Fornitore = {
  nome: string;
  base: string;
  chiave: string;
  /** I messaggi possono essere usati per addestrare: serve il consenso dell'utente. */
  usaDati: boolean;
  /** Utilizzabile solo dall'account del proprietario. */
  soloProprietario: boolean;
  /** Se presente il fornitore resta spento, qualunque sia la configurazione. */
  sospeso?: string;
};

export type Modello = {
  id: string;
  fornitore: NomeFornitore;
  modello: string;
  etichetta: string;
  attitudini: Attitudine[];
  minuto: number;
  giorno: number;
  /** Come per il fornitore: questo modello impara dai messaggi, serve il consenso. */
  usaDati?: boolean;
  parametri?: Record<string, unknown>;
};

export const FORNITORI: Record<NomeFornitore, Fornitore> = {
  groq: { nome: 'Groq', base: 'https://api.groq.com/openai/v1', chiave: 'GROQ_API_KEY', usaDati: false, soloProprietario: false },
  openrouter: { nome: 'OpenRouter', base: 'https://openrouter.ai/api/v1', chiave: 'OPENROUTER_APIKEY', usaDati: false, soloProprietario: false },
  mistral: { nome: 'Mistral', base: 'https://api.mistral.ai/v1', chiave: 'MISTRAL_API_KEY', usaDati: true, soloProprietario: false, sospeso: 'richiede il pagamento a consumo' },
  // I termini Gemini vietano la quota gratuita nelle app offerte a utenti SEE, Svizzera e Regno Unito.
  gemini: { nome: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', chiave: 'GEMINI_API_KEY', usaDati: true, soloProprietario: true },
};

/** Solo fornitori che non conservano i messaggi per addestrare. */
const SENZA_RACCOLTA = { provider: { data_collection: 'deny' } };

export const MODELLI: Modello[] = [
  { id: 'groq-120b', fornitore: 'groq', modello: 'openai/gpt-oss-120b', etichetta: 'GPT-OSS 120B', attitudini: ['ragionamento', 'codice', 'scrittura'], minuto: 10, giorno: 100, parametri: { reasoning_effort: 'low' } },
  { id: 'groq-qwen', fornitore: 'groq', modello: 'qwen/qwen3.8-27b', etichetta: 'Qwen 3.8 27B', attitudini: ['codice', 'scrittura', 'ragionamento'], minuto: 10, giorno: 100, parametri: { reasoning_format: 'hidden' } },
  { id: 'groq-20b', fornitore: 'groq', modello: 'openai/gpt-oss-20b', etichetta: 'GPT-OSS 20B', attitudini: ['veloce'], minuto: 10, giorno: 100, parametri: { reasoning_effort: 'low' } },
  { id: 'gemini-flash', fornitore: 'gemini', modello: 'gemini-3.8-flash', etichetta: 'Gemini 3.8 Flash', attitudini: ['ragionamento', 'scrittura', 'codice'], minuto: 5, giorno: 20 },
  { id: 'gemini-lite', fornitore: 'gemini', modello: 'gemini-3.5-flash-lite', etichetta: 'Gemini 3.5 Flash-Lite', attitudini: ['veloce'], minuto: 5, giorno: 50 },
  { id: 'mistral-small', fornitore: 'mistral', modello: 'mistral-small-latest', etichetta: 'Mistral Small', attitudini: ['scrittura', 'veloce'], minuto: 20, giorno: 100 },
  { id: 'or-nemotron', fornitore: 'openrouter', modello: 'nvidia/nemotron-3-ultra-550b-a55b:free', etichetta: 'Nemotron 3 Ultra', attitudini: ['ragionamento'], minuto: 4, giorno: 12, usaDati: true },
  { id: 'or-glm', fornitore: 'openrouter', modello: 'z-ai/glm-5.3:free', etichetta: 'GLM 5.3', attitudini: ['codice'], minuto: 4, giorno: 12, parametri: SENZA_RACCOLTA },
  { id: 'or-gemma', fornitore: 'openrouter', modello: 'google/gemma-4-31b-it:free', etichetta: 'Gemma 4 31B', attitudini: ['scrittura'], minuto: 4, giorno: 12, parametri: SENZA_RACCOLTA },
  { id: 'openrouter-free', fornitore: 'openrouter', modello: 'openrouter/free', etichetta: 'OpenRouter Free', attitudini: [], minuto: 4, giorno: 12, parametri: SENZA_RACCOLTA },
];

export const TRASCRIZIONE = { id: 'groq-whisper', fornitore: 'groq' as const, modello: 'whisper-large-v3-turbo', minuto: 10, giorno: 100 };

/** Seconda barriera, indipendente dall'elenco: OpenRouter solo in forma gratuita. */
export function gratuito(m: Modello): boolean {
  return m.fornitore !== 'openrouter' || m.modello === 'openrouter/free' || m.modello.endsWith(':free');
}

/** La verifica del proprietario vale 30 giorni, poi va ripetuta. */
const GIORNI_VERIFICA = 30;

/**
 * Un fornitore è attivo solo con la chiave E con una verifica recente dell'account gratuito.
 * FORNITORI_GRATUITI_VERIFICATI=groq:2026-12-24,mistral:2026-12-24
 * Data assente, non valida, futura o scaduta = spento.
 */
export function fornitoreAttivo(n: NomeFornitore, env: Record<string, string | undefined> = process.env): boolean {
  if (FORNITORI[n].sospeso || !env[FORNITORI[n].chiave]) return false;
  for (const voce of (env.FORNITORI_GRATUITI_VERIFICATI ?? '').split(',')) {
    const [nome, data] = voce.trim().toLowerCase().split(':');
    if (nome !== n || !/^\d{4}-\d{2}-\d{2}$/.test(data ?? '')) continue;
    const giorni = (Date.now() - Date.parse(`${data}T00:00:00Z`)) / 86_400_000;
    // un giorno di tolleranza per il fuso orario
    return giorni >= -1 && giorni <= GIORNI_VERIFICA;
  }
  return false;
}
