import { FORMATO, leggiFasi, type Avanza } from './flusso';
import { identita, verifica } from './identita';
import { VERSIONE, type Permesso } from './consenso';
import { fetch as fetchExpo } from 'expo/fetch';
import { Platform } from 'react-native';
import { NON_PARTITA } from './eliminazione';
import type { Modifica } from './modifiche';
import type { RicordoProposto } from './ricordi-formato';
import { supabase } from './supabase';

const base = Platform.OS === 'web' ? '' : (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/$/, '');

/** Oltre il tempo massimo del server, che è 50 secondi per la chat. */
const SCADENZA_MS = 75_000;

export class ErroreRete extends Error {
  constructor(messaggio: string, readonly codice = 'rete') { super(messaggio); }
}

/** Una richiesta che vale solo per quella persona e finché la vuole. `fermata` la blocca prima che parta; una già partita non si richiama. */
export type SoloDi = { utente: string; fermata: AbortSignal; /** Chiamata un attimo prima dell'invio. */ partita: () => void };
export async function chiama(percorso: string, init: { avanza?: Avanza; method?: string; body?: string | Blob | Uint8Array<ArrayBuffer>; tipo?: string; signal?: AbortSignal; /** Per ciò che può durare di più, come una registrazione lunga. */ attesa?: number; solo?: SoloDi } = {}): Promise<Response> {
  const chi = identita();
  const lettura = await supabase().auth.getSession();
  let data = lettura.data;
  // [Codex] Sul web l'evento di rientro può precedere la visibilità della
  // sessione nella scheda. Rileggi solo lo stato locale, prima di ogni invio.
  if (Platform.OS === 'web' && percorso === 'account' && init.method === 'GET' &&
      !init.solo && chi.id && !chi.signal.aborted && !lettura.error && !data.session) {
    await new Promise(resolve => setTimeout(resolve, 50));
    verifica(chi);
    data = (await supabase().auth.getSession()).data;
  }
  if (init.solo) {
    // Fra qui e l'invio non si aspetta più nulla: né «Annulla» né un altro accesso possono infilarsi in mezzo.
    if (chi.signal.aborted || init.solo.fermata.aborted || data.session?.user.id !== init.solo.utente) throw new ErroreRete('Non ho mandato nulla.', NON_PARTITA);
    init.solo.partita();
  }
  if (chi.id !== undefined) verifica(chi, data.session?.user.id ?? null);
  // Una rete che non risponde non deve lasciare lo schermo in attesa per sempre.
  const limite = new AbortController();
  const interrompi = () => limite.abort();
  chi.signal.addEventListener('abort', interrompi);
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
        ...(init.avanza ? { accept: FORMATO } : {}),
        authorization: `Bearer ${data.session?.access_token ?? ''}`,
        ...(init.body ? { 'content-type': init.tipo ?? 'application/json' } : {}),
      },
    })) as Response;
    if (init.avanza) r = await leggiFasi(r, init.avanza);
  } catch (e) {
    if (init.signal?.aborted) throw e;
    throw new ErroreRete(limite.signal.aborted ? 'La risposta non arriva. Controlla la rete e riprova.' : 'Connessione assente. Controlla la rete e riprova.');
  } finally { clearTimeout(scadenza); chi.signal.removeEventListener('abort', interrompi); }
  verifica(chi);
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

export async function chiedi(messaggi: Messaggio[], o: { avanza?: Avanza; modello?: string; vocale?: boolean; fonti?: string; memoria?: boolean; rifai?: boolean; /** Etichetta della risposta che si sta rifacendo. */ precedente?: string; /** Copia ridotta dell'immagine allegata, da far vedere all'AI. */ immagine?: string; /** Permesso firmato per una foto. */ guarda?: string; /** Impronta della foto per cui si chiede il permesso. */ permetti?: string; signal?: AbortSignal }): Promise<Risposta> {
  const { signal, avanza, ...resto } = o;
  const chi = identita();
  // Si taglia sempre dopo una risposta: la sua prova dice al server cosa c'era prima.
  let da = Math.max(0, messaggi.length - 40); while (da > 0 && da < messaggi.length - 1 && messaggi[da - 1].ruolo !== 'assistant') da++;
  const seme = da > 0 ? messaggi[da - 1].prova ?? '' : undefined;
  const recenti = messaggi.slice(da).map(({ ruolo, testo, prova }) => ({ ruolo, testo, ...(prova ? { prova } : {}) }));
  // L'etichetta è salvata con la risposta: vale anche dopo la riapertura, senza più la repo collegata o con un'altra AI.
  const daGithub = Boolean(o.fonti) || messaggi.some((m) => m.modello?.includes(SEGNO_GITHUB));
  const riservata = daGithub || messaggi.some((m) => m.modello?.includes(SEGNO_MEMORIA) || m.modello?.includes(SEGNO_ABILITA));
  const r = await leggiSubito<Risposta>(await chiama('chat', { avanza: Platform.OS === 'web' ? avanza : undefined, body: JSON.stringify({ messaggi: recenti, seme, ...resto, riservata, web: true, github: daGithub }), signal }));
  // In disparte: se non riesce non cambia nulla per chi sta leggendo.
  verifica(chi);
  if (r.giudizio && !signal?.aborted) chiama('giudica', { body: JSON.stringify({ giudizio: r.giudizio, domanda: recenti.at(-1)?.testo, risposta: r.testo }) }).catch(() => {});
  return r;
}

export type ModelloDisponibile = { id: string; etichetta: string; fornitore: string; attitudini: string[] };
export type Account = { /** Ciò a cui la persona ha detto sì, letto dal server. */ permessi: string[]; proprietario: boolean; vocePersonale: boolean; github: boolean; /** Oggetti 3D interi da una foto. */ scultura?: boolean; modelli: ModelloDisponibile[] };
export const leggiAccount = async (): Promise<Account> =>
  (await chiama('account', { method: 'GET' })).json();

export const leggiPermessi = async (): Promise<string[]> => (await (await chiama('consenso', { method: 'GET' })).json()).permessi;
export const cambiaPermessi = async (c: { concedi?: Permesso[]; togli?: Permesso[] }): Promise<string[]> => (await (await chiama('consenso', { body: JSON.stringify({ ...c, versione: VERSIONE }) })).json()).permessi;

/**
 * Il testo è completo prima che la risposta si chiuda: il server la tiene aperta finché il database non sa che è uscita. Qui si legge appena c'è tutto, e il
 * resto si aspetta in disparte: non si interrompe mai, o il server crederebbe che nessuno l'abbia letta.
 */
export async function leggiSubito<T>(r: Response): Promise<T> {
  const lettore = r.body?.getReader?.(); if (!lettore) return r.json();
  const d = new TextDecoder(); let t = '';
  for (;;) {
    const { done, value } = await lettore.read();
    t += value ? d.decode(value, { stream: true }) : ''; if (done) return JSON.parse(t + d.decode()) as T;
    if (/[}\]]\s*$/.test(t.slice(-8))) try { const v = JSON.parse(t) as T; void (async () => { while (!(await lettore.read()).done); })().catch(() => {}); return v; } catch { /* manca ancora una parte */ }
  }
}
/** Ciò che non sta in dieci richieste del server si fa in due: la prima risponde `continua`, da riportare tale e quale. */
async function aTappe<T>(percorso: string, corpo: object, signal?: AbortSignal): Promise<T> {
  const chi = identita();
  const manda = async (c: object) => leggiSubito<any>(await chiama(percorso, { body: JSON.stringify(c), signal })), r = await manda(corpo);
  verifica(chi);
  return typeof r?.continua === 'string' ? manda({ ...corpo, continua: r.continua }) : r;
}

export type AbilitaApp = { id: string; nome: string; attiva: boolean; motivo: string; aggiornata: string | null; controllata: string | null; voci: number };
let giro: Promise<string> | null = null;
/** Rilegge dalle altre app ciò che è cambiato. Il server dà un'abilità diversa a ogni richiesta: dopo la prima, che dice quante ne restano, vanno insieme. */
export const aggiornaAbilita = (forza?: string | true): Promise<string> => (giro = !forza && giro ? giro : (async () => {
  const chi = identita();
  type Esito = { restano: number; errore?: string };
  const una = (): Promise<Esito> => aTappe('abilita', typeof forza === 'string' ? { forza } : {});
  let r = await una();
  for (let fatte = 1; r.restano > 0 && !r.errore && typeof forza !== 'string' && fatte < 40;) {
    verifica(chi);
    const insieme = Math.min(r.restano, 4), v = await Promise.all(Array.from({ length: insieme }, una)); fatte += insieme;
    r = v.find((x) => x.errore) ?? v.reduce((a, b) => (b.restano < a.restano ? b : a));
  }
  return r.errore ?? '';
})().catch((e) => { giro = null; if (forza) throw e; return ''; }));

export type Repo = { nome: string; privato: boolean; descrizione: string; aggiornato: string };
/** Valore che indica l'elenco di tutti i repository. */
export const TUTTI = '*';
export const elencaRepo = async (): Promise<Repo[]> => (await (await chiama('github', { method: 'GET' })).json()).repo;
export type Lettura = { fonti: string; file: string[]; /** L'ID della repo letta. */ id?: number };
export const leggiGithub = async (repo: string, domanda: string, signal?: AbortSignal): Promise<Lettura> => {
  const parte = async <T>(corpo: object): Promise<T> => leggiSubito<T>(await chiama('github', { body: JSON.stringify({ repo, domanda, ...corpo }), signal }));
  if (repo === TUTTI) return parte({});
  // Due domande insieme: i file, e gli ultimi commit con le PR. Senza la seconda si risponde lo stesso, dicendolo.
  const [file, storia] = await Promise.all([parte<Lettura>({}), parte<{ fonti: string }>({ parte: 'storia' }).catch(() => ({ fonti: 'Ultimi commit e pull request: non disponibili.' }))]);
  return { ...file, fonti: `${file.fonti}\n\n${storia.fonti}` };
};

const NOMINA = /\b(apri|leggi|guarda|mostra(mi)?|aggiungi|togli|modifica|cambia|correggi|aggiorna|scrivi|crea|controlla|analizza|usa|cosa c|a che punto|stato|file|readme|cartell[ae]|codice)\b/;
/**
 * Con l'elenco aperto basta il nome, ma «facciamo un test senza aprire file» non sceglie la repo `test` (rilievo di Dot sulla PR 45). Una parola sola vale con un'azione
 * e senza articolo davanti; un rifiuto o due repo diverse non scelgono nulla, e l'AI chiede quale.
 */
function soloNome(t: string, trovate: { repo: string; nome: string }[]): string | null {
  const scelte = trovate;
  if (scelte.length !== 1 || /\b(non|senza|lascia stare|niente)\b/.test(t)) return null;
  const { repo, nome } = scelte[0];
  if (t === nome) return repo;
  return NOMINA.test(t) && !/\b(un|uno|una|il|lo|la|i|gli|le|l|del|dello|della|nel|al|questo|quel|ogni|altro|nuovo)$/.test(t.slice(0, t.indexOf(nome)).trim()) ? repo : null;
}

/** Se la domanda parla di repo o GitHub sceglie quale leggere: quella nominata, altrimenti l'elenco. */
export function riconosciRepo(testo: string, repo: Repo[], gia = false): string | null {
  // `gia` = nella chat è aperto l'elenco di tutte: lì basta il nome, senza la parola «repo».
  const detto = /\b(repo|repos|repository|github)\b/i.test(testo);
  if (!detto && !gia) return null;
  const piano = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  const t = piano(testo);
  // «Non aprire la repo test»: un rifiuto vale con e senza la parola «repo».
  if (/\b(non|senza|mai|evita di)\s+(\w+\s+){0,2}(apri|aprir|legg|guard|usa|tocc|modific|consult|mostr)\w*|\blascia stare\b/.test(t)) return null;
  // Si tolgono prima i nomi più lunghi: «orto e orto nuovo» sono due repo, «orto nuovo» una sola.
  let resto = t;
  const nominate = [...repo].sort((a, b) => b.nome.length - a.nome.length).filter((r) => { const n = piano(r.nome.split('/')[1]); if (!resto.includes(n)) return false; resto = resto.split(n).join(' | '); return true; });
  if (!detto) return soloNome(t, nominate.map((r) => ({ repo: r.nome, nome: piano(r.nome.split('/')[1]) })));
  return nominate.length === 1 ? nominate[0].nome : TUTTI;
}

let elenco: Promise<Repo[]> | null = null;
/** Si chiama anche in anticipo, appena si apre la chat: chi nomina una repo la trova già riconosciuta. Un errore non resta. */
export const repoDisponibili = (): Promise<Repo[]> => (elenco ??= elencaRepo().catch((e) => { elenco = null; throw e; }));
/** Dopo aver creato una repo l'elenco va riletto. */
export function azzeraRichieste() { giro = null; elenco = null; inviate.clear(); controllate.clear(); }
export const dimenticaRepo = () => { elenco = null; };
export const nomeRepo = (r: string) => (r === TUTTI ? 'tutte le repo' : r.split('/').at(-1)!);

/** Un solo punto di lettura per chat e voce: qualunque AI risponda riceve lo stesso testo, senza credenziali. */
export async function consultaGithub(messaggi: Messaggio[], attuale: string | null, signal?: AbortSignal): Promise<{ repo: string; lettura: Lettura } | null> {
  const domande = messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo);
  const ultima = domande.at(-1) ?? '';
  let repo = attuale;
  const daElenco = attuale === TUTTI;
  if (daElenco || riconosciRepo(ultima, [])) {
    const chi = identita();
    const nominata = riconosciRepo(ultima, await repoDisponibili(), daElenco);
    verifica(chi);
    if (nominata && (nominata !== TUTTI || !repo)) repo = nominata;
  }
  return repo ? { repo, lettura: await leggiGithub(repo, domande.slice(-2).join('\n').slice(-4_000), signal) } : null;
}

const chiaveModifica = (repo: string, modifiche: Modifica[], approvazione: number) => JSON.stringify([repo, modifiche, approvazione]);
const inviate = new Map<string, Promise<{ numero: number; url: string }>>();
/**
 * Solo dopo l'approvazione dell'utente: apre una pull request, non tocca il ramo principale. `approvazione` è il messaggio salvato che contiene la proposta:
 * resta lo stesso dopo una risposta persa, riaprendo la chat e da un'altra scheda, e due invii sono uno solo. Se non si sa com'è finita si rifà il controllo,
 * che per la stessa approvazione dà lo stesso ramo della stessa repo e ritrova la pull request già aperta. `letta` = l'ID della repo da cui è nata.
 */
export function inviaModifica(repo: string, titolo: string, modifiche: Modifica[], approvazione: number, letta?: number): Promise<{ numero: number; url: string }> {
  const k = chiaveModifica(repo, modifiche, approvazione), c = inviate.get(k); if (c) return c;
  const p = scriviModifica(k, repo, titolo, modifiche, approvazione, letta).finally(() => { if (inviate.get(k) === p) { inviate.delete(k); controllate.delete(k); } });
  inviate.set(k, p); return p;
}
async function scriviModifica(k: string, repo: string, titolo: string, modifiche: Modifica[], approvazione: number, letta?: number): Promise<{ numero: number; url: string }> {
  const chi = identita();
  for (let i = 0, rifatta = false; ; i++) {
    verifica(chi);
    const continua = await preparaModifica(repo, modifiche, approvazione, letta);
    verifica(chi);
    try { return await leggiSubito(await chiama('modifica', { body: JSON.stringify({ repo, titolo, modifiche, approvazione, continua }) })); }
    catch (e) {
      const { codice } = e as ErroreRete;
      // Un'altra scheda l'ha appena mandata: si richiede con lo stesso controllo finché la sua pull request compare.
      if (codice === 'in_corso' && i < 3) { await new Promise((r) => setTimeout(r, 2_000)); continue; }
      if (codice !== 'scaduta' || rifatta) throw e;
      rifatta = true; controllate.delete(k);
    }
  }
}
const controllate = new Map<string, { continua: Promise<string>; quando: number }>();
/** Il controllo di una modifica, che non scrive nulla. Parte quando la proposta compare: al tasto Approva resta solo da scrivere. */
export function preparaModifica(repo: string, modifiche: Modifica[], approvazione: number, letta?: number): Promise<string> {
  const k = chiaveModifica(repo, modifiche, approvazione), c = controllate.get(k);
  // Il server lo tiene valido dieci minuti.
  if (c && Date.now() - c.quando < 540_000) return c.continua;
  const continua = chiama('modifica', { body: JSON.stringify({ repo, modifiche, approvazione, letta }) }).then((r) => leggiSubito<{ continua: string }>(r)).then((v) => v.continua);
  controllate.set(k, { continua, quando: Date.now() }); continua.catch(() => controllate.delete(k));
  return continua;
}


/** Solo dopo l'approvazione dell'utente. */
export const creaRepo = async (nome: string, privata: boolean): Promise<{ nome: string; url: string }> => {
  const r = await (await chiama('cantiere', { body: JSON.stringify({ azione: 'crea', nome, privata }) })).json();
  dimenticaRepo();
  return r;
};
export const pubblicaRepo = async (repo: string): Promise<{ segno: string; sito: string }> => (await chiama('cantiere', { body: JSON.stringify({ azione: 'pubblica', repo }) })).json();
export type StatoPubblicazione = { fase: 'attesa' | 'fatta' | 'fallita'; url?: string };
export const statoPubblicazione = async (segno: string): Promise<StatoPubblicazione> => (await chiama('cantiere', { body: JSON.stringify({ azione: 'stato', segno }) })).json();
