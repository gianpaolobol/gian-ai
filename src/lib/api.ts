import { VERSIONE, type Permesso } from './consenso';
import { fetch as fetchExpo } from 'expo/fetch';
import { Platform } from 'react-native';
import type { Modifica } from './modifiche';
import type { RicordoProposto } from './ricordi-formato';
import { supabase } from './supabase';

const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/** Oltre il tempo massimo del server, che è 50 secondi per la chat. */
const SCADENZA_MS = 75_000;

export class ErroreRete extends Error {
  constructor(messaggio: string, readonly codice = 'rete') { super(messaggio); }
}

export async function chiama(percorso: string, init: { method?: string; body?: string | Blob | Uint8Array<ArrayBuffer>; tipo?: string; signal?: AbortSignal; /** Per ciò che può durare di più, come una registrazione lunga. */ attesa?: number } = {}): Promise<Response> {
  const { data } = await supabase().auth.getSession();
  // Una rete che non risponde non deve lasciare lo schermo in attesa per sempre.
  const limite = new AbortController();
  const interrompi = () => limite.abort();
  if (init.signal?.aborted) interrompi();
  init.signal?.addEventListener('abort', interrompi);
  const scadenza = setTimeout(interrompi, init.attesa ?? SCADENZA_MS);
  let r: Response;
  try {
    r = (await (Platform.OS === 'web' ? fetch : (fetchExpo as unknown as typeof fetch))(`${base}/api/${percorso}`, {
      method: init.method ?? 'POST',
      body: init.body as BodyInit | undefined,
      signal: limite.signal,
      headers: {
        authorization: `Bearer ${data.session?.access_token ?? ''}`,
        ...(init.body ? { 'content-type': init.tipo ?? 'application/json' } : {}),
      },
    })) as Response;
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new ErroreRete(limite.signal.aborted ? 'La risposta non arriva. Controlla la rete e riprova.' : 'Connessione assente. Controlla la rete e riprova.');
  } finally { clearTimeout(scadenza); }
  if (!r.ok) {
    const e = (await r.json().catch(() => null)) as { errore?: string; codice?: string } | null;
    throw new ErroreRete(e?.errore ?? 'Il server non risponde. Riprova.', e?.codice);
  }
  return r;
}

export type Messaggio = { ruolo: 'user' | 'assistant'; testo: string; modello?: string | null; /** Firma del server sulla provenienza della risposta: si conserva e si rimanda così com'è. */ prova?: string | null };
/** Segna le risposte nate da GitHub. La conversazione che ne contiene una non va mai a chi addestra sui messaggi. */
export const SEGNO_GITHUB = 'GitHub: ';
/** Segna le risposte che hanno usato la memoria, o che la riguardano: valgono le stesse regole. */
export const SEGNO_MEMORIA = 'Memoria';
/** Segna le risposte nate dai dati di un'altra app: anche quelle restano lontane da chi addestra. */
export const SEGNO_ABILITA = 'App: ';
export type Risposta = { /** Le app da cui vengono i dati usati. */ abilita?: string[]; testo: string; modello: string; fornitore: string; id: string; web?: boolean; memoria?: number; memoriaPersa?: boolean; prova?: string; /** La foto non è partita: serve il tasto. */ chiediFoto?: boolean; /** Permesso firmato, quando l'app ha chiesto quello. */ permesso?: string; /** Manca un sì della persona: per i dati riservati o per cercare sul web. */ chiediConsenso?: 'dati' | 'web'; ricordi?: RicordoProposto[]; /** Permesso di far valutare questa risposta, una volta sola. */ giudizio?: string };
/** L'etichetta salvata con la risposta. I segni di riservatezza stanno prima dei nomi lunghi, che possono essere tagliati. */
export const etichetta = (r: Risposta, repo?: string | null) =>
  [r.modello, r.fornitore, r.web && 'Web', r.memoria ? SEGNO_MEMORIA : r.memoriaPersa && 'senza memoria', r.abilita?.length && `${SEGNO_ABILITA}${r.abilita.join(', ')}`, repo && `${SEGNO_GITHUB}${nomeRepo(repo)}`].filter(Boolean).join(' · ').slice(0, 80);

export async function chiedi(messaggi: Messaggio[], o: { modello?: string; vocale?: boolean; fonti?: string; memoria?: boolean; rifai?: boolean; /** Etichetta della risposta che si sta rifacendo. */ precedente?: string; /** Copia ridotta dell'immagine allegata, da far vedere all'AI. */ immagine?: string; /** Permesso firmato per una foto. */ guarda?: string; /** Impronta della foto per cui si chiede il permesso. */ permetti?: string; signal?: AbortSignal }): Promise<Risposta> {
  const { signal, ...resto } = o;
  // Si taglia sempre dopo una risposta: la sua prova dice al server cosa c'era prima.
  let da = Math.max(0, messaggi.length - 40); while (da > 0 && da < messaggi.length - 1 && messaggi[da - 1].ruolo !== 'assistant') da++;
  const seme = da > 0 ? messaggi[da - 1].prova ?? '' : undefined;
  const recenti = messaggi.slice(da).map(({ ruolo, testo, prova }) => ({ ruolo, testo, ...(prova ? { prova } : {}) }));
  // L'etichetta è salvata con la risposta: vale anche dopo la riapertura, senza più la repo collegata o con un'altra AI.
  const daGithub = Boolean(o.fonti) || messaggi.some((m) => m.modello?.includes(SEGNO_GITHUB));
  const riservata = daGithub || messaggi.some((m) => m.modello?.includes(SEGNO_MEMORIA) || m.modello?.includes(SEGNO_ABILITA));
  const r: Risposta = await (await chiama('chat', { body: JSON.stringify({ messaggi: recenti, seme, ...resto, riservata, web: !daGithub }), signal })).json();
  // In disparte: se non riesce non cambia nulla per chi sta leggendo.
  if (r.giudizio && !signal?.aborted) chiama('giudica', { body: JSON.stringify({ giudizio: r.giudizio, domanda: recenti.at(-1)?.testo, risposta: r.testo }) }).catch(() => {});
  return r;
}

export type ModelloDisponibile = { id: string; etichetta: string; fornitore: string; attitudini: string[] };
export type Account = { /** Ciò a cui la persona ha detto sì, letto dal server. */ permessi: string[]; proprietario: boolean; vocePersonale: boolean; github: boolean; /** Oggetti 3D interi da una foto. */ scultura?: boolean; modelli: ModelloDisponibile[] };
export const leggiAccount = async (): Promise<Account> =>
  (await chiama('account', { method: 'GET' })).json();

export const leggiPermessi = async (): Promise<string[]> => (await (await chiama('consenso', { method: 'GET' })).json()).permessi;
export const cambiaPermessi = async (c: { concedi?: Permesso[]; togli?: Permesso[] }): Promise<string[]> => (await (await chiama('consenso', { body: JSON.stringify({ ...c, versione: VERSIONE }) })).json()).permessi;

/** Ciò che non sta in dieci richieste del server si fa in due: la prima risponde `continua`, da riportare tale e quale. */
async function aTappe<T>(percorso: string, corpo: object, signal?: AbortSignal): Promise<T> {
  const manda = async (c: object) => (await chiama(percorso, { body: JSON.stringify(c), signal })).json(), r = await manda(corpo);
  return typeof r?.continua === 'string' ? manda({ ...corpo, continua: r.continua }) : r;
}

export type AbilitaApp = { id: string; nome: string; attiva: boolean; motivo: string; aggiornata: string | null; controllata: string | null; voci: number };
let giro: Promise<string> | null = null;
/** Rilegge dalle altre app ciò che è cambiato, un'abilità per volta. Una volta sola per apertura, salvo richiesta. Non disturba mai chi scrive. */
export const aggiornaAbilita = (forza?: string | true): Promise<string> => (giro = !forza && giro ? giro : (async () => {
  for (let i = 0; i < 40; i++) {
    const r: { restano: number; errore?: string } = await aTappe('abilita', typeof forza === 'string' ? { forza } : {});
    if (r.errore) return r.errore; if (!r.restano || typeof forza === 'string') break;
  }
  return '';
})().catch((e) => { giro = null; if (forza) throw e; return ''; }));

export type Repo = { nome: string; privato: boolean; descrizione: string; aggiornato: string };
/** Valore che indica l'elenco di tutti i repository. */
export const TUTTI = '*';
export const elencaRepo = async (): Promise<Repo[]> => (await (await chiama('github', { method: 'GET' })).json()).repo;
export type Lettura = { fonti: string; file: string[] };
export const leggiGithub = async (repo: string, domanda: string, signal?: AbortSignal): Promise<Lettura> => aTappe('github', { repo, domanda }, signal);

/** Se la domanda parla di repo o GitHub sceglie quale leggere: quella nominata, altrimenti l'elenco. */
export function riconosciRepo(testo: string, repo: Repo[]): string | null {
  if (!/\b(repo|repos|repository|github)\b/i.test(testo)) return null;
  const piano = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const t = piano(testo);
  const nominate = repo.filter((r) => t.includes(piano(r.nome.split('/')[1])));
  return nominate.sort((a, b) => b.nome.length - a.nome.length)[0]?.nome ?? TUTTI;
}

let elenco: Repo[] | null = null;
export const repoDisponibili = async (): Promise<Repo[]> => (elenco ??= await elencaRepo());
/** Dopo aver creato una repo l'elenco va riletto. */
export const dimenticaRepo = () => { elenco = null; };
export const nomeRepo = (r: string) => (r === TUTTI ? 'tutte le repo' : r.split('/').at(-1)!);

/** Un solo punto di lettura per chat e voce: qualunque AI risponda riceve lo stesso testo, senza credenziali. */
export async function consultaGithub(messaggi: Messaggio[], attuale: string | null, signal?: AbortSignal): Promise<{ repo: string; lettura: Lettura } | null> {
  const domande = messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo);
  const ultima = domande.at(-1) ?? '';
  let repo = attuale;
  if (riconosciRepo(ultima, [])) {
    const nominata = riconosciRepo(ultima, await repoDisponibili());
    if (nominata && (nominata !== TUTTI || !repo)) repo = nominata;
  }
  return repo ? { repo, lettura: await leggiGithub(repo, domande.slice(-2).join('\n').slice(-4_000), signal) } : null;
}

/** Solo dopo l'approvazione dell'utente: apre una pull request, non tocca il ramo principale. */
export const inviaModifica = async (repo: string, titolo: string, modifiche: Modifica[]): Promise<{ numero: number; url: string }> => aTappe('modifica', { repo, titolo, modifiche });


/** Solo dopo l'approvazione dell'utente. */
export const creaRepo = async (nome: string, privata: boolean): Promise<{ nome: string; url: string }> => {
  const r = await (await chiama('cantiere', { body: JSON.stringify({ azione: 'crea', nome, privata }) })).json();
  dimenticaRepo();
  return r;
};
export const pubblicaRepo = async (repo: string): Promise<{ segno: string; sito: string }> => (await chiama('cantiere', { body: JSON.stringify({ azione: 'pubblica', repo }) })).json();
export type StatoPubblicazione = { fase: 'attesa' | 'fatta' | 'fallita'; url?: string };
export const statoPubblicazione = async (segno: string): Promise<StatoPubblicazione> => (await chiama('cantiere', { body: JSON.stringify({ azione: 'stato', segno }) })).json();
