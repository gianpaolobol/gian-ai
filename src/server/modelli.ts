/**
 * Elenco chiuso dei modelli gratuiti. Nessun modello fuori da qui può essere chiamato.
 * Per cambiare fornitore o modello si modifica solo questo file.
 *
 * Limiti verificati il 24/12/2026:
 * - Groq: 10 richieste/minuto e 100/giorno per modello (console.groq.com/docs/rate-limits).
 *   GPT-OSS 120B ne lascia 30 alla ricerca sul web (`ricerca.ts`), che usa lo stesso modello.
 * - OpenRouter gratuito: 20/minuto, 50/giorno in tutto (openrouter.ai/docs/api/reference/limits),
 *   perciò la somma dei suoi modelli qui sotto resta sotto 20 e 50.
 * - Provati il 25/12/2026 e lasciati fuori: Gemini 3.8 Flash (sovraccarico in tre prove su tre), Nemotron 3 Ultra
 *   (guasto presso il fornitore), GLM 5.3 e Gemma 4 gratuiti (sempre affollati). `openrouter/free` sceglie da sé chi è libero.
 * - Gemini non pubblica un numero fisso: valori prudenziali.
 * - Cloudflare Workers AI: 10.000 neuroni al giorno in tutto, azzerati a mezzanotte UTC; con il piano Free oltre la quota
 *   risponde con un errore, senza addebito, e non addestra sui messaggi (verificato il 25/12/2026). I tetti qui sotto stimano circa
 *   75 neuroni a risposta per GPT-OSS 120B, 38 per il 20B e 35 per Gemma 4.
 *   Provati e lasciati fuori: GLM 4.7 Flash (si ferma prima di rispondere ai calcoli) e Qwen3 30B (ritirato il 20/11/2026).
 * - SambaNova gratuito: 20 richieste/minuto e 20/giorno per modello, solo finché al conto non è collegato un pagamento
 *   (docs.sambanova.ai, 27/12/2026). La stessa pagina ammette quei modelli solo per valutazione: perciò solo il proprietario.
 * - Mistral: dal piano Free l'API non è più compresa (HTTP 402, verificato il 25/12/2026). Tolto su richiesta di Gian.
 */
export type NomeFornitore = 'groq' | 'gemini' | 'openrouter' | 'cloudflare' | 'sambanova';
export type Attitudine = 'ragionamento' | 'codice' | 'veloce' | 'scrittura';

export type Fornitore = {
  nome: string;
  base: string;
  chiave: string;
  /** Variabile con l'identificativo del conto, che entra nell'indirizzo al posto di `{conto}`. */
  conto?: string;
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
  parametri?: Record<string, unknown>;
  /** Riceve anche immagini. Groq conta 2.048 token a immagine (console.groq.com/docs/vision, 26/12/2026). */
  vede?: boolean;
  /** Circa 10 secondi a risposta e spesso occupato (esame del 26/12/2026): solo di riserva. */
  lento?: boolean;
};

export const FORNITORI: Record<NomeFornitore, Fornitore> = {
  groq: { nome: 'Groq', base: 'https://api.groq.com/openai/v1', chiave: 'GROQ_API_KEY', usaDati: false, soloProprietario: false },
  openrouter: { nome: 'OpenRouter', base: 'https://openrouter.ai/api/v1', chiave: 'OPENROUTER_APIKEY', usaDati: false, soloProprietario: false },
  cloudflare: { nome: 'Cloudflare', base: 'https://api.cloudflare.com/client/v4/accounts/{conto}/ai/v1', chiave: 'CLOUDFLARE_TOKEN', conto: 'CLOUDFLARE_ACCOUNT_ID', usaDati: false, soloProprietario: false },
  sambanova: { nome: 'SambaNova', base: 'https://api.sambanova.ai/v1', chiave: 'SAMBANOVA_KEY', usaDati: false, soloProprietario: true,
    // Condizioni SambaCloud 1.5(g) e modelli solo per valutazione: non si accende finché Gian non decide diversamente.
    sospeso: 'modelli solo per valutazione; vietato divulgare confronti senza consenso scritto' },
  // I termini Gemini vietano la quota gratuita nelle app offerte a utenti SEE, Svizzera e Regno Unito.
  gemini: { nome: 'Gemini', base: 'https://generativelanguage.googleapis.com/v1beta/openai', chiave: 'GEMINI_API_KEY', usaDati: true, soloProprietario: true },
};

/** Solo fornitori che non conservano i messaggi per addestrare. */
const SENZA_RACCOLTA = { provider: { data_collection: 'deny' } };

/** GPT-OSS 20B può anche cercare sul web: le 100 richieste gratuite al giorno sono le stesse, quindi ciò che va alla ricerca si toglie alla chat. */
export const WEB_20B = 30;
export const cerca20b = (env: Record<string, string | undefined> = process.env) => env.WEB_GROQ_20B === 'acceso';
/** Il tetto della chat, tolte le richieste riservate alla ricerca. */
export const perLaChat = (m: Modello, env?: Record<string, string | undefined>): Modello => (m.id === 'groq-20b' && cerca20b(env) ? { ...m, giorno: m.giorno - WEB_20B } : m);

export const MODELLI: Modello[] = [
  { id: 'groq-120b', fornitore: 'groq', modello: 'openai/gpt-oss-120b', etichetta: 'GPT-OSS 120B', attitudini: ['ragionamento', 'codice', 'scrittura'], minuto: 10, giorno: 70, parametri: { reasoning_effort: 'low' } },
  { id: 'groq-qwen', fornitore: 'groq', modello: 'qwen/qwen3.8-27b', etichetta: 'Qwen 3.8 27B', attitudini: ['codice', 'scrittura', 'ragionamento'], minuto: 10, giorno: 100, parametri: { reasoning_format: 'hidden' }, vede: true },
  { id: 'groq-20b', fornitore: 'groq', modello: 'openai/gpt-oss-20b', etichetta: 'GPT-OSS 20B', attitudini: ['veloce'], minuto: 10, giorno: 100, parametri: { reasoning_effort: 'low' } },
  // Stessi modelli di Groq su un altro conto: entrano quando Groq è esaurito. Gemma solo di riserva; senza ragionamento passa da 5-15 secondi a meno di uno.
  { id: 'cloudflare-120b', fornitore: 'cloudflare', modello: '@cf/openai/gpt-oss-120b', etichetta: 'GPT-OSS 120B', attitudini: ['ragionamento', 'codice', 'scrittura'], minuto: 10, giorno: 40, parametri: { reasoning_effort: 'low' } },
  { id: 'cloudflare-20b', fornitore: 'cloudflare', modello: '@cf/openai/gpt-oss-20b', etichetta: 'GPT-OSS 20B', attitudini: ['veloce'], minuto: 10, giorno: 80, parametri: { reasoning_effort: 'low' } },
  { id: 'cloudflare-gemma', fornitore: 'cloudflare', modello: '@cf/google/gemma-4-26b-a4b-it', etichetta: 'Gemma 4 26B', attitudini: [], minuto: 10, giorno: 40, parametri: { chat_template_kwargs: { enable_thinking: false } }, vede: true },
  { id: 'gemini-lite', fornitore: 'gemini', modello: 'gemini-3.5-flash-lite', etichetta: 'Gemini 3.5 Flash-Lite', attitudini: ['veloce'], minuto: 5, giorno: 50 },
  { id: 'sambanova-120b', fornitore: 'sambanova', modello: 'gpt-oss-120b', etichetta: 'GPT-OSS 120B', attitudini: ['ragionamento', 'codice', 'scrittura'], minuto: 10, giorno: 19, parametri: { reasoning_effort: 'low' } },
  { id: 'sambanova-gemma', fornitore: 'sambanova', modello: 'gemma-4-31B-it', etichetta: 'Gemma 4 31B', attitudini: ['scrittura'], minuto: 10, giorno: 19 },
  { id: 'openrouter-free', fornitore: 'openrouter', modello: 'openrouter/free', etichetta: 'OpenRouter Free', attitudini: [], minuto: 15, giorno: 45, parametri: SENZA_RACCOLTA, lento: true },
];

/** In ordine: prima il più preciso (errori 10,3% contro 12% secondo Groq), poi quello veloce. Ognuno ha 100 richieste e 2 ore di audio al giorno. */
export const TRASCRIZIONI = [
  { id: 'groq-whisper-v3', fornitore: 'groq' as const, modello: 'whisper-large-v3', minuto: 10, giorno: 100 },
  { id: 'groq-whisper', fornitore: 'groq' as const, modello: 'whisper-large-v3-turbo', minuto: 10, giorno: 100 },
];

/** Seconda barriera, indipendente dall'elenco: OpenRouter solo in forma gratuita. */
export function gratuito(m: Modello): boolean {
  return m.fornitore !== 'openrouter' || m.modello === 'openrouter/free' || m.modello.endsWith(':free');
}

/** La verifica del proprietario vale 30 giorni, poi va ripetuta. */
const GIORNI_VERIFICA = 30;

/**
 * Un fornitore è attivo solo con la chiave E con una verifica recente dell'account gratuito.
 * FORNITORI_GRATUITI_VERIFICATI=groq:2026-12-24,tavily:2026-12-24
 * Data assente, non valida, futura o scaduta = spento.
 */
export function fornitoreAttivo(n: NomeFornitore, env: Record<string, string | undefined> = process.env): boolean {
  return !FORNITORI[n].sospeso && Boolean(env[FORNITORI[n].chiave]) && baseDi(n, env) !== null && fornitoreVerificato(n, env);
}

/** Indirizzo del fornitore. Null se manca o non è valido l'identificativo del conto. */
export function baseDi(n: NomeFornitore, env: Record<string, string | undefined>): string | null {
  const f = FORNITORI[n];
  if (!f.conto) return f.base;
  const conto = (env[f.conto] ?? '').trim();
  return /^[0-9a-f]{32}$/i.test(conto) ? f.base.replace('{conto}', conto) : null;
}

/** Solo la data: vale anche per i motori di ricerca, che non sono AI. */
export function fornitoreVerificato(n: string, env: Record<string, string | undefined>): boolean {
  for (const voce of (env.FORNITORI_GRATUITI_VERIFICATI ?? '').split(',')) {
    const [nome, data] = voce.trim().toLowerCase().split(':');
    if (nome !== n || !/^\d{4}-\d{2}-\d{2}$/.test(data ?? '')) continue;
    const giorni = (Date.now() - Date.parse(`${data}T00:00:00Z`)) / 86_400_000;
    // un giorno di tolleranza per il fuso orario
    return giorni >= -1 && giorni <= GIORNI_VERIFICA;
  }
  return false;
}
