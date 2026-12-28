import type { AbilitaScelta, Voce } from './abilita';
import { DI_PARTENZA, NESSUNO, PERMESSI, VERSIONE, type Consenso } from '@/lib/consenso';
import type { Ricordo } from '@/lib/ricordi-formato';
import { type Classifica, type Esito } from './apprendimento';
import type { Argomento } from './argomenti';
import type { Pause, Quote } from './orchestratore';
import { CONSEGNA, Turno } from './turno';
import { Revocata, type EsitoPrenotazione, type Ricerca } from './ricerca';

/** Errore con messaggio sicuro da mostrare all'utente. */
export class ErroreApi extends Error {
  constructor(readonly stato: number, readonly codice: string, messaggio: string) {
    super(messaggio);
  }
}

const config = () => {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const pubblica = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const segreta = process.env.SUPABASE_SECRET_KEY;
  if (!url || !pubblica || !segreta) throw new ErroreApi(503, 'non_configurato', 'Il server non è ancora configurato.');
  return { url: url.replace(/\/$/, ''), pubblica, segreta };
};

export type Utente = { id: string; email: string; proprietario: boolean };

export async function autentica(req: Request): Promise<Utente> {
  const { url, pubblica } = config();
  const token = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!token) throw new ErroreApi(401, 'accesso', 'Accedi per continuare.');
  const r = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: pubblica, authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!r.ok) throw new ErroreApi(401, 'accesso', 'La sessione è scaduta: accedi di nuovo.');
  const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null };
  if (!u.id || !u.email || !u.email_confirmed_at) throw new ErroreApi(403, 'email', 'Conferma prima il tuo indirizzo email.');
  const email = u.email.toLowerCase();
  const proprietario = email === process.env.PROPRIETARIO_EMAIL?.trim().toLowerCase();
  return { id: u.id, email, proprietario };
}

/** Legge con l'accesso dell'utente: è il database a garantire che veda solo i propri. `null` = memoria non raggiunta. */
export async function leggiRicordi(req: Request): Promise<Ricordo[] | null> {
  const { url, pubblica } = config();
  try {
    const r = await fetch(`${url}/rest/v1/ricordi?select=id,tipo,testo&order=aggiornato_il.desc,id.desc&limit=500`, {
      headers: { apikey: pubblica, authorization: req.headers.get('authorization') ?? '' },
      signal: AbortSignal.timeout(5_000),
    });
    const v = r.ok ? await r.json() : null;
    return Array.isArray(v) ? v : null;
  } catch { return null; }
}

function comeServer(percorso: string, init: RequestInit = {}, altre: Record<string, string> = {}) {
  const { url, segreta } = config();
  return fetch(`${url}${percorso}`, {
    ...init,
    headers: { apikey: segreta, authorization: `Bearer ${segreta}`, 'content-type': 'application/json', ...altre },
    signal: AbortSignal.timeout(8_000),
  });
}

async function rpc<T>(nome: string, argomenti: Record<string, unknown>): Promise<T> {
  const r = await comeServer(`/rest/v1/rpc/${nome}`, { method: 'POST', body: JSON.stringify(argomenti) });
  // Se i contatori non rispondono ci si ferma: senza contatori non c'è garanzia sui costi.
  if (!r.ok) throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
  const t = await r.text();
  return (t ? JSON.parse(t) : null) as T;
}

const RIFIUTI: Record<string, [number, string]> = {
  non_invitato: [403, 'Gian AI è su invito: questo indirizzo non è abilitato. Chiedi a chi te ne ha parlato.'],
  spento: [503, 'Gian AI è temporaneamente in pausa.'],
  limite_minuto: [429, 'Troppe richieste ravvicinate: riprova tra un minuto.'],
  limite_giorno: [429, 'Hai raggiunto il limite di oggi. Si azzera a mezzanotte.'],
  limite_globale: [429, 'La capacità gratuita di oggi è finita per tutti. Si azzera a mezzanotte.'],
};

/** Il giorno dei conti, quello di Roma. */
export const giornoRoma = (quando = Date.now()) => new Date(quando).toLocaleDateString('en-CA', { timeZone: 'Europe/Rome' });
/** Il giorno in cui è caduta una prenotazione. Null = proprio a mezzanotte, non si può sapere: allora non si restituisce nulla, per non toccare il conto sbagliato. Un consumo in più si segna comunque. */
const giornoFra = (prima: number) => { const a = giornoRoma(prima - 2_000); return a === giornoRoma(Date.now() + 2_000) ? a : null; };
/** Restituisce il giorno della prenotazione: serve a `correggiUso`. */
export async function prenotaUso(utente: string, secondi: number): Promise<string | null> {
  const prima = Date.now();
  accetta(await rpc<string>('prenota_uso', { p_utente: utente, p_secondi: secondi }));
  return giornoFra(prima);
}
function accetta(esito: string): void {
  if (esito === 'ok') return;
  const [stato, messaggio] = RIFIUTI[esito] ?? [503, 'Servizio momentaneamente non disponibile.'];
  throw new ErroreApi(stato, esito, messaggio);
}

/**
 * Prenota l'uso e legge ciò che l'orchestratore ha imparato, in una sola richiesta.
 * Senza la migrazione 0005 torna a prenotare e basta: la chat funziona come prima, `classifica` è null.
 */
export async function iniziaChat(utente: string, secondi: number, argomento: Argomento, esiti: Esito[], testo: string | null = null): Promise<{ classifica: Classifica | null; richieste: number; abilita: AbilitaScelta[]; consenso: Consenso; giorno: string | null }> {
  const prima = Date.now(), base = { p_utente: utente, p_secondi: secondi, p_argomento: argomento, p_esiti: esiti }, chiedi = (c: object) => comeServer('/rest/v1/rpc/inizia_chat', { method: 'POST', body: JSON.stringify(c) });
  let r = await chiedi(testo ? { ...base, p_testo: testo } : base), richieste = 1;
  // Senza la migrazione 0006 le abilità mancano e il resto funziona.
  if (r.status === 404 && testo) { r = await chiedi(base); richieste++; }
  if (r.status === 404) { const giorno = await prenotaUso(utente, secondi); return { classifica: null, richieste: richieste + 1, abilita: [], consenso: NESSUNO, giorno }; }
  if (!r.ok) throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
  const v = (await r.json().catch(() => null)) as { esito?: string; classifica?: Classifica; abilita?: AbilitaScelta[]; consenso?: unknown } | null;
  accetta(v?.esito ?? '');
  return { classifica: Array.isArray(v?.classifica) ? v.classifica : [], richieste, abilita: Array.isArray(v?.abilita) ? v.abilita : [], consenso: capisciConsenso(v?.consenso), giorno: giornoFra(prima) };
}
/**
 * `{}` = la persona non ha mai scelto: vale ciò che è acceso di partenza. Una scelta scritta con questa versione vale alla lettera.
 * Con una versione precedente si riparte dall'inizio, tenendo solo il sì a Gemini. Risposta mancante o illeggibile = nessun permesso.
 */
function capisciConsenso(v: any): Consenso {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return NESSUNO;
  if (!Object.keys(v).length) return DI_PARTENZA;
  if (!Array.isArray(v.permessi) || !Number.isInteger(v.versione) || v.versione > VERSIONE) return NESSUNO;
  const scelti = PERMESSI.filter((x) => v.permessi.includes(x));
  return v.versione === VERSIONE ? scelti : PERMESSI.filter((x) => DI_PARTENZA.includes(x) || (v.versione === 2 && scelti.includes(x)));
}
export const leggiConsenso = async (utente: string) => capisciConsenso(await rpc('leggi_consenso', { p_utente: utente }));
/** Aggiunge e toglie nella stessa transazione. La prima scelta scrive anche tutto ciò che era acceso di partenza: togliere una voce non spegne le altre. */
export const cambiaConsenso = async (utente: string, concedi: string[], togli: string[]) => {
  const v = await rpc<any>('leggi_consenso', { p_utente: utente }), base = v?.versione === VERSIONE ? [] : capisciConsenso(v);
  const comune = { p_utente: utente, p_togli: togli, p_versione: VERSIONE };
  // Con la 0010 il punto di partenza si applica dentro la transazione: due tasti insieme non riaccendono una voce spenta.
  const r = await comeServer('/rest/v1/rpc/cambia_consenso', { method: 'POST', body: JSON.stringify({ ...comune, p_concedi: concedi, p_base: base }) });
  if (r.ok) return capisciConsenso(await r.json());
  if (r.status !== 404) throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
  return capisciConsenso(await rpc('cambia_consenso', { ...comune, p_concedi: [...new Set([...base, ...concedi])] }));
};
export const registraEsiti = async (esiti: Esito[]): Promise<void> => { await rpc('registra_esiti', { p_esiti: esiti }); };
export const prossimaAbilita = (utente: string, elenco: { id: string; manifesto: string }[], forza: string | null) =>
  rpc<{ id?: string; vista: string; voci: number; restano: number }>('prossima_abilita', { p_utente: utente, p_elenco: elenco, p_forza: forza });
export const salvaAbilita = (p: { id: string; nome: string; per_tutti: boolean; con_nomi: boolean; istruzioni: string; quando: string[]; firma: string; voci: Voce[] }) => rpc<null>('salva_abilita', { p });
export const trattieniAbilita = (id: string, nome: string, vista: string, motivo: string) => rpc<null>('trattieni_abilita', { p_id: id, p_nome: nome, p_vista: vista, p_motivo: motivo });
export const elencaAbilita = () => rpc<{ id: string; nome: string; attiva: boolean; motivo: string; aggiornata: string | null; controllata: string | null; voci: number }[]>('elenca_abilita', {});
/** Null = contrassegno già usato o giudice occupato. */
export const prenotaGiudizio = (impronta: string, candidati: { id: string; fornitore: string; minuto: number; giorno: number }[]) =>
  rpc<string | null>('prenota_giudizio', { p_impronta: impronta, p_candidati: candidati });
/** Le chiavi per gli altri programmi: qui passa solo l'impronta. Serve la migrazione 0011. */
export async function chiaveAperta(turno: Turno, impronta: string, massimo: number, secondi: number, argomento: Argomento): Promise<{ utente: string; ricordi: Ricordo[] | null; web: boolean; classifica: Classifica; consenso: Consenso } | 'limite' | null> {
  const v = await turno.chiedi(() => rpc<{ utente?: string; ricordi?: Ricordo[] | null; web?: boolean; limite?: boolean; esito?: string; classifica?: Classifica; consenso?: unknown } | null>('apri_chiave', { p_turno: turno.id, p_impronta: impronta, p_massimo: massimo, p_secondi: secondi, p_argomento: argomento }), (x) => x?.esito === 'ok');
  if (v?.limite) return 'limite';
  if (!v) return null;
  accetta(v.esito ?? '');
  if (!v.utente) return null;
  return { utente: v.utente, ricordi: Array.isArray(v.ricordi) ? v.ricordi : null, web: v.web === true, classifica: Array.isArray(v.classifica) ? v.classifica : [], consenso: capisciConsenso(v.consenso) };
}
const solo = (x: { id: string; fornitore: string; minuto: number; giorno: number }[]) => x.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto, giorno }));
/**
 * I contatori visti da un programma. Prima di ogni AI e di ogni motore di ricerca si rilegge la chiave, nello stesso passo
 * della prenotazione: un sì, un invio. `pausa` non fa richieste: le pause arrivano al database con `chiudiApi`, così il conto delle richieste esterne resta uno solo.
 */
export const quotePer = (turno: Turno, daScrivere: Pause): Quote => ({
  prenota: async (candidati, pause) => {
    const id = await turno.chiedi(() => rpc<string | null>('prenota_modello_chiave', { p_turno: turno.id, p_candidati: solo(candidati), p_pause: pause }), (x) => Boolean(x) && x !== 'annullata');
    if (id === 'annullata') throw new Revocata();
    return id;
  },
  pausa: async (pause) => { Object.assign(daScrivere, pause); },
});
export const ricercaConChiave = (turno: Turno, utente: string): Ricerca => ({
  ...ricercaPer(utente, false),
  prenota: async (motori, pause, _, prima) => {
    const r = await turno.chiedi(() => rpc<EsitoPrenotazione & { annullata?: boolean }>('prenota_ricerca_chiave', { p_turno: turno.id, p_prima: prima, p_candidati: solo(motori), p_pause: pause }), (x) => Boolean(x?.id) && !x.annullata);
    if (r?.annullata) throw new Revocata();
    return r;
  },
});
/**
 * L'ultimo controllo, riuscita o no la domanda: scrive le pause, rilegge la chiave e, se la risposta non può uscire, restituisce i secondi.
 * Falso = non si consegna e il turno è finito. Vero = si può consegnare, poi si chiama `fineTurno`. Un errore vale come falso, ma il turno va finito.
 */
export const chiudiApi = async (turno: Turno, pause: Pause, consegna: boolean) =>
  (await turno.chiedi(() => rpc<boolean>('chiudi_api', { p_turno: turno.id, p_pause: pause, p_consegna: consegna }), (x) => x === true, CONSEGNA)) === true;
/** L'ultima richiesta di una domanda. Prima questo server smette davvero, poi lo dice. Se non arriva, chi annulla resta in attesa: mai una conferma falsa. */
export async function fineTurno(turno: Turno): Promise<void> {
  turno.butta();
  await rpc('fine_turno', { p_turno: turno.id }).catch(() => console.warn('[api esterna] fine non registrata'));
}
export const chiaveEsiste = (impronta: string) => rpc<boolean>('chiave_esiste', { p_impronta: impronta });
export const creaChiave = (utente: string, nome: string, impronta: string, coda: string, ricordi: boolean, web: boolean) => rpc<string>('crea_chiave', { p_utente: utente, p_nome: nome, p_impronta: impronta, p_coda: coda, p_ricordi: ricordi, p_web: web });
export const elencaChiavi = (utente: string) => rpc<{ chiavi: object[]; oggi: number }>('elenca_chiavi', { p_utente: utente });
export type StatoAnnullo = 'confermata' | 'attesa' | 'muta';
/** Una risposta vuota, strana o di una funzione che manca non è mai una conferma. */
const leggiStato = (v: unknown): StatoAnnullo => { if (v === 'confermata' || v === 'attesa' || v === 'muta') return v; throw new ErroreApi(503, 'contatori', 'Annullamento non confermato. Riprova.'); };
/** 'confermata' = ogni server ha detto di aver finito: non esce più nulla. 'attesa' = si richiama. 'muta' = un server non risponde: non si può sapere. */
export const annullaChiave = async (utente: string, id: string) => leggiStato(await rpc('annulla_chiave', { p_utente: utente, p_id: id }));
export const leggiClassifica = () => rpc<(Classifica[number] & { volte: number })[]>('leggi_classifica', { p_argomento: null });
export const segretoServer = () => config().segreta;

/**
 * I secondi tornano nel giorno in cui erano stati prenotati, anche se nel frattempo è passata la mezzanotte. Una richiesta sola in ogni caso.
 * Lontano da mezzanotte si usa la funzione di sempre, che non chiede la migrazione 0011.
 */
export const correggiUso = (utente: string, delta: number, pause: Pause, giorno: string | null) =>
  giorno && giorno === giornoRoma() && giorno === giornoRoma(Date.now() + 60_000)
    ? rpc<null>('correggi_uso', { p_utente: utente, p_delta: Math.round(delta), p_pause: pause })
    : rpc<null>('restituisci_uso', { p_utente: utente, p_delta: giorno || delta > 0 ? Math.round(delta) : 0, p_pause: pause, p_giorno: giorno ?? giornoRoma() });

export const quote: Quote = {
  prenota: (candidati, pause) => rpc<string | null>('prenota_modello', {
    p_candidati: candidati.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto, giorno })), p_pause: pause,
  }),
  pausa: async (pause) => { await rpc('metti_in_pausa', { p_pause: pause }); },
};

/** 'nuovo' e 'riprova' = tocca a questa richiesta spedire. 'attendi' = sta spedendo un'altra. 'gia' = il motore ce l'ha. Serve la migrazione 0008: senza, nessuna foto parte. */
export async function prenotaScultura(utente: string, codice: string, impronta: string, secondi: number, c: { id: string; fornitore: string; minuto: number; giorno: number }): Promise<'nuovo' | 'riprova' | 'attendi' | 'gia'> {
  const esito = await rpc<string>('prenota_scultura', { p_utente: utente, p_codice: codice, p_impronta: impronta, p_secondi: secondi, p_candidato: { id: c.id, fornitore: c.fornitore, minuto: c.minuto, giorno: c.giorno } });
  if (esito === 'nuovo' || esito === 'gia' || esito === 'riprova' || esito === 'attendi') return esito;
  if (esito === 'diverso') throw new ErroreApi(409, 'diverso', 'Questo lavoro era per un’altra foto o altre misure. Riprova.');
  if (esito === 'esaurito') throw new ErroreApi(429, 'esaurito', 'Per ora i modelli 3D da foto sono finiti. Riprova più tardi.');
  accetta(esito === 'ok' ? '' : esito); throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
}
export const segnaScultura = (utente: string, codice: string, esito: 'avviato' | 'ignoto' | 'rifiutato', secondi: number) => rpc<null>('segna_scultura', { p_utente: utente, p_codice: codice, p_esito: esito, p_secondi: secondi });

export const ricercaPer = (utente: string, riusa: boolean): Ricerca => ({
  ambito: utente, riusa,
  prenota: (motori, pause, impronta, prima) => rpc<EsitoPrenotazione>('prenota_ricerca', {
    p_utente: utente, p_impronta: impronta, p_prima: prima, p_candidati: motori.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto, giorno })), p_pause: pause,
  }),
  salva: async (impronta, r) => { await rpc('salva_ricerca', { p_impronta: impronta, p_risposta: r }); },
});

export async function eliminaUtente(id: string): Promise<void> {
  // Prima si annullano le chiavi e si impedisce di crearne altre, nello stesso passo. Senza una risposta chiara del database non si elimina: anche se la funzione manca.
  const tentativo = crypto.randomUUID(), stato = leggiStato(await rpc('prepara_eliminazione', { p_utente: id, p_tentativo: tentativo }));
  if (stato === 'attesa') throw new ErroreApi(409, 'eliminazione', 'Un programma sta finendo una risposta. Le chiavi sono già ferme: riprova fra qualche secondo.');
  const r = await comeServer(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }).catch(() => null);
  if (r?.ok) return;
  // Un rifiuto certo libera l'account. Con un errore o un silenzio potrebbe essere stato eliminato o esserlo fra poco: l'impedimento resta, e si può ripetere.
  if (r && [400, 401, 403, 422, 429].includes(r.status)) await rpc('rinuncia_eliminazione', { p_tentativo: tentativo }).catch(() => null);
  throw new ErroreApi(502, 'eliminazione', 'Non è stato possibile eliminare l’account. Riprova.');
}

const erroreInviti = () => new ErroreApi(502, 'inviti', 'Elenco degli inviti non raggiungibile. Riprova.');
export async function elencaInviti(): Promise<string[]> {
  const r = await comeServer('/rest/v1/inviti?select=email&proprietario=is.false&order=creato_il.desc');
  if (!r.ok) throw erroreInviti();
  return ((await r.json()) as { email: string }[]).map((x) => x.email);
}
export async function aggiungiInvito(email: string): Promise<void> {
  const r = await comeServer('/rest/v1/inviti', { method: 'POST', body: JSON.stringify({ email }) });
  // 409: c'è già
  if (!r.ok && r.status !== 409) throw erroreInviti();
}
export async function togliInvito(email: string): Promise<void> {
  const r = await comeServer(`/rest/v1/inviti?proprietario=is.false&email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
  if (!r.ok) throw erroreInviti();
}

export async function statoModelli(): Promise<unknown> {
  const r = await comeServer('/rest/v1/uso_modelli?select=modello,giorno,richieste_giorno,pausa_fino');
  return r.ok ? r.json() : null;
}

/** Avvolge una rotta: errori previsti in chiaro, quelli imprevisti senza dettagli. */
export function rotta(gestore: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    try {
      const r = await gestore(req);
      r.headers.set('cache-control', 'no-store');
      return r;
    } catch (e) {
      const err = e instanceof ErroreApi ? e : new ErroreApi(500, 'imprevisto', 'Qualcosa non ha funzionato. Riprova.');
      if (!(e instanceof ErroreApi)) console.error('[api] errore imprevisto', e instanceof Error ? e.name : typeof e);
      return Response.json({ errore: err.message, codice: err.codice }, { status: err.stato, headers: { 'cache-control': 'no-store' } });
    }
  };
}

/** Legge il corpo fermandosi al limite, anche se content-length manca o mente. */
export async function leggiCorpo(req: Request, massimo: number): Promise<Uint8Array<ArrayBuffer>> {
  const troppo = () => new ErroreApi(413, 'dimensione', 'Il contenuto inviato è troppo grande.');
  if (Number(req.headers.get('content-length') ?? 0) > massimo) throw troppo();
  const lettore = req.body?.getReader();
  if (!lettore) return new Uint8Array();
  const parti: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    n += value.byteLength;
    if (n > massimo) { await lettore.cancel(); throw troppo(); }
    parti.push(value);
  }
  const tutto = new Uint8Array(n);
  let i = 0;
  for (const p of parti) { tutto.set(p, i); i += p.byteLength; }
  return tutto;
}

export async function leggiJson(req: Request, massimo: number): Promise<any> {
  try {
    return JSON.parse(new TextDecoder().decode(await leggiCorpo(req, massimo)));
  } catch (e) {
    if (e instanceof ErroreApi) throw e;
    throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  }
}
