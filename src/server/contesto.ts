import type { AbilitaScelta, Voce } from './abilita';
import { DI_PARTENZA, NESSUNO, PERMESSI, VERSIONE, type Consenso } from '@/lib/consenso';
import { uuid } from '@/lib/uuid';
import { intera } from './insieme';
import type { Ricordo } from '@/lib/ricordi-formato';
import { type Classifica, type Esito } from './apprendimento';
import type { Argomento } from './argomenti';
import type { Pause, Quote } from './orchestratore';
import { CONSEGNA, Turno, corpoNelTurno, ferma, registrata } from './turno';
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
  const signal = AbortSignal.timeout(8_000), r = await intera(await fetch(`${url}/auth/v1/user`, { headers: { apikey: pubblica, authorization: `Bearer ${token}` }, signal }), signal);
  if (!r.ok) throw new ErroreApi(401, 'accesso', 'La sessione è scaduta: accedi di nuovo.');
  const u = (await r.json()) as { id?: string; email?: string; email_confirmed_at?: string | null };
  const id = uuid(u.id); if (!id) throw new ErroreApi(401, 'accesso', 'La sessione non è valida: accedi di nuovo.');
  if (!u.email || !u.email_confirmed_at) throw new ErroreApi(403, 'email', 'Conferma prima il tuo indirizzo email.');
  const email = u.email.toLowerCase();
  const proprietario = email === process.env.PROPRIETARIO_EMAIL?.trim().toLowerCase();
  return { id, email, proprietario };
}

/** Legge con l'accesso dell'utente: è il database a garantire che veda solo i propri. `null` = memoria non raggiunta. */
export async function leggiRicordi(req: Request): Promise<Ricordo[] | null> {
  const { url, pubblica } = config();
  try {
    const signal = AbortSignal.timeout(5_000), r = await intera(await fetch(`${url}/rest/v1/ricordi?select=id,tipo,testo&order=aggiornato_il.desc,id.desc&limit=500`, {
      headers: { apikey: pubblica, authorization: req.headers.get('authorization') ?? '' }, signal,
    }), signal);
    const v = r.ok ? await r.json() : null;
    return Array.isArray(v) ? v : null;
  } catch { return null; }
}

/** Risposte del database, buone o cattive: tornano solo con il corpo già letto o annullato. Così nessuna è ancora in viaggio quando il turno finisce. */
async function comeServer(percorso: string, init: RequestInit = {}, altre: Record<string, string> = {}, attesa = 8_000) {
  const { url, segreta } = config(), signal = AbortSignal.timeout(attesa);
  return intera(await fetch(`${url}${percorso}`, {
    ...init,
    headers: { apikey: segreta, authorization: `Bearer ${segreta}`, 'content-type': 'application/json', ...altre },
    signal,
  }), signal);
}

async function rpc<T>(nome: string, argomenti: Record<string, unknown>): Promise<T> {
  // Un silenzio vale come un errore: chi chiama sa solo che non lo sa.
  const r = await comeServer(`/rest/v1/rpc/${nome}`, { method: 'POST', body: JSON.stringify(argomenti) }).catch(() => null);
  // Se i contatori non rispondono ci si ferma: senza contatori non c'è garanzia sui costi.
  if (!r?.ok) throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
  // Un corpo vuoto non è un `null` detto dal database: resta `undefined`, e chi aspetta una decisione lo tratta come un errore.
  // Un corpo interrotto o che non si legge è un errore subito: il passo può essere stato eseguito.
  try { const t = await r.text(); return (t === '' ? undefined : JSON.parse(t)) as T; } catch { throw incerto(); }
}
/** Non si sa che cosa abbia fatto il database. Chi aveva un turno lo finisce comunque. */
const incerto = () => new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');

const RIFIUTI: Record<string, [number, string]> = {
  riservato: [403, 'Solo il proprietario può approvare questa modifica.'],
  proposta: [409, 'Questa proposta non è più nella tua cronologia o è cambiata. Rifai la domanda.'],
  non_invitato: [403, 'Gian AI è su invito: questo indirizzo non è abilitato. Chiedi a chi te ne ha parlato.'],
  spento: [503, 'Gian AI è temporaneamente in pausa.'],
  limite_minuto: [429, 'Troppe richieste ravvicinate: riprova tra un minuto.'],
  limite_giorno: [429, 'Hai raggiunto il limite di oggi. Si azzera a mezzanotte.'],
  eliminazione: [409, 'Hai chiesto di eliminare l’account e non è ancora concluso. Riprova a eliminarlo.'],
  limite_globale: [429, 'La capacità gratuita di oggi è finita per tutti. Si azzera a mezzanotte.'],
};

/**
 * Apre il turno insieme alla prenotazione. Chi elimina l'account aspetta che finisca, e il database sa in quale giorno restituire i secondi.
 * Se la funzione non c'è (404: manca la migrazione 0011, o il database non la vede) non si comincia: senza turno un account eliminato non fermerebbe nulla. Se la risposta si perde il turno può essere nato, o nascere fra poco:
 * si dice subito che è finito, e un'apertura in ritardo non apre più. `esito` conosce la forma di quella funzione e solo quella.
 */
async function apri<T>(turno: Turno, nome: string, a: { p_utente: string } & Record<string, unknown>, secondi: number, esito: (v: unknown) => string | null): Promise<T> {
  // Nell'app le richieste non passano tutte dal turno: qui non si sa quante ne restano, quindi alla fine non si ripete.
  turno.richieste = 10; turno.utente = a.p_utente;
  // Serve a ritrovare nei registri di Expo la richiesta di un turno rimasto aperto (docs/RILASCIO.md). È un numero a caso: non dice nulla della persona.
  console.info(`[turno] ${turno.id}`);
  try {
    const r = await comeServer(`/rest/v1/rpc/${nome}`, { method: 'POST', body: JSON.stringify({ ...a, p_turno: turno.id }) });
    if (r.status === 404) console.warn(`[turno] ${nome} non c’è: va eseguita la migrazione 0011`);
    // Solo un sì o un rifiuto che conosciamo dicono se il turno è nato. Tutto il resto è come una risposta persa.
    if (r.ok) { const v = await r.json(), e = esito(v); if (e !== null) { if (e !== 'ok') turno.concludi(); accetta(e); return v as T; } }
  } catch (e) { if (e instanceof ErroreApi) { turno.concludi(); throw e; } }
  // Siamo all'inizio: al massimo quattro richieste fatte.
  turno.richieste = 4;
  await fineTurno(turno, -secondi);
  throw incerto();
}
/** Un rifiuto non apre nessun turno. */
export const prenotaUso = async (utente: string, secondi: number, turno: Turno): Promise<void> => { await apri(turno, 'prenota_uso', { p_utente: utente, p_secondi: secondi }, secondi, daStringa(USO)); };
/**
 * Le risposte che ogni funzione può dare, e nessun'altra. Un rifiuto è solo un rifiuto: se porta con sé anche ciò che accompagna un sì, il passo può
 * essere stato registrato e la risposta si è guastata per strada. Un sì con campi non suoi vale altrettanto poco. Chi cambia la SQL cambia anche qui.
 */
const LAVORO = ['rinunciato', 'eliminazione', 'non_invitato'], USO = [...LAVORO, 'spento', 'limite_minuto', 'limite_giorno', 'limite_globale'];
const daStringa = (no: string[]) => (v: unknown) => (typeof v === 'string' && (v === 'ok' || no.includes(v)) ? v : null);
const daOggetto = (campi: string[]) => (v: unknown) => {
  if (!oggetto(v) || typeof v.esito !== 'string') return null;
  if (v.esito === 'ok') return Object.keys(v).every((k) => k === 'esito' || campi.includes(k)) ? 'ok' : null;
  return soltanto(v, 'esito') && USO.includes(v.esito) ? v.esito : null;
};
const INIZIO = ['classifica', 'consenso', 'abilita'], esitoChat = daOggetto(INIZIO), esitoChiave = daOggetto([...INIZIO, 'utente', 'chiave', 'web', 'ricordi', 'prova']);
const oggetto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function accetta(esito: string): void {
  if (esito === 'ok') return;
  const [stato, messaggio] = RIFIUTI[esito] ?? [503, 'Servizio momentaneamente non disponibile.'];
  throw new ErroreApi(stato, esito, messaggio);
}

/** Una voce guasta si scarta qui: più avanti farebbe cadere la rotta con il turno già aperto (rilievo di Dot sulla PR 47). */
const abilitaValide = (v: unknown): AbilitaScelta[] => (Array.isArray(v) ? v : []).filter((x): x is AbilitaScelta => oggetto(x) && typeof x.id === 'string' && typeof x.nome === 'string' && Array.isArray(x.voci))
  .map((x) => ({ ...x, voci: x.voci.filter((y: unknown) => oggetto(y) && typeof y.titolo === 'string' && typeof y.testo === 'string') }));
/** Prenota l'uso, apre il turno e legge ciò che l'orchestratore ha imparato, in una sola richiesta. */
export async function iniziaChat(utente: string, secondi: number, argomento: Argomento, esiti: Esito[], testo: string | null, turno: Turno): Promise<{ classifica: Classifica; abilita: AbilitaScelta[]; consenso: Consenso }> {
  const v = await apri<Record<string, unknown>>(turno, 'inizia_chat', { p_utente: utente, p_secondi: secondi, p_argomento: argomento, p_esiti: esiti, p_testo: testo }, secondi, esitoChat);
  return { classifica: Array.isArray(v.classifica) ? v.classifica : [], abilita: abilitaValide(v.abilita), consenso: capisciConsenso(v.consenso) };
}
/**
 * Il turno di una rotta che non prenota l'uso ma spedisce, scrive o consegna: GitHub, modelli 3D, giudizi, abilità, inviti. Senza, un account eliminato
 * nel frattempo non fermerebbe nulla. Costa due delle dieci richieste, apertura e fine. Prima dell'apertura non si fa altro che `autentica`.
 */
export async function conTurno(utente: string, lavoro: () => Promise<Response>, proposta?: { p_messaggio: number; p_impronta: string }): Promise<Response> {
  const turno = new Turno();
  await apri(turno, 'apri_lavoro', { p_utente: utente, ...proposta }, 0, daStringa(proposta ? [...LAVORO, 'proposta', 'riservato'] : LAVORO));
  try { return await consegnaApp(turno, await lavoro()); } catch (e) { await fineTurno(turno); throw e; }
}
/** La risposta di una rotta dell'app, consegnata dentro il suo turno: `delta` e `pause` partono con la fine, dopo che è uscita. */
export async function consegnaApp(turno: Turno, r: Response, delta = 0, pause: Pause = {}): Promise<Response> {
  const corpo = new Uint8Array(await r.arrayBuffer());
  await turno.chiedi(async () => true, Boolean, CONSEGNA);
  return new Response(corpoNelTurno(corpo, turno, () => fineTurno(turno, delta, pause)), { status: r.status, headers: r.headers });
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
export const prenotaGiudizio = async (impronta: string, candidati: { id: string; fornitore: string; minuto: number; giorno: number }[], verifica?: { p_utente: string; p_consenso: Consenso }) =>
  unoDi(await rpc<unknown>('prenota_giudizio', { ...verifica, p_impronta: impronta, p_candidati: candidati }), candidati);
/** Le chiavi per gli altri programmi: qui passa solo l'impronta. Serve la migrazione 0011. */
export async function chiaveAperta(turno: Turno, impronta: string, massimo: number, secondi: number, argomento: Argomento): Promise<{ utente: string; ricordi: Ricordo[] | null; web: boolean; classifica: Classifica; consenso: Consenso } | 'limite' | null> {
  console.info(`[turno] ${turno.id}`);
  const v = await turno.chiedi(() => rpc<unknown>('apri_chiave', { p_versione: 2, p_turno: turno.id, p_impronta: impronta, p_massimo: massimo, p_secondi: secondi, p_argomento: argomento }), (x) => esitoChiave(x) === 'ok');
  // Tre risposte dicono che nessun turno è nato: null (chiave sconosciuta o annullata), il tetto da solo, un rifiuto che conosciamo. Una che non si capisce no: chi chiama lo finisce.
  if (v === null) { turno.concludi(); return null; }
  if (!oggetto(v)) throw incerto();
  if (soltanto(v, 'limite') && v.limite === true) { turno.concludi(); return 'limite'; }
  const e = esitoChiave(v); if (e === null) throw incerto();
  if (e !== 'ok') { turno.concludi(); accetta(e); }
  // Senza sapere di chi è e con quale chiave, un annullamento già arrivato a questo server non la fermerebbe: non è un sì.
  // Non basta che siano scritti bene: la prova li lega a questo turno e alla chiave presentata. Una risposta scambiata, anche in parte, non è un sì.
  const chi = uuid(v.utente), chiave = uuid(v.chiave);
  const r = v.ricordi, c = v.consenso;
  if (!chi || !chiave || typeof v.web !== 'boolean' || !oggetto(c)) throw incerto();
  if (Object.keys(c).length && (!Number.isInteger(c.versione) || !Array.isArray(c.permessi)
    || c.permessi.some(x => typeof x !== 'string'))) throw incerto();
  if (r !== null && (!Array.isArray(r) || !r.every(x => oggetto(x) && Number.isSafeInteger(x.id)
    && (x.tipo === 'regola' || x.tipo === 'fatto') && typeof x.testo === 'string'))) throw incerto();
  const campi = ['v2', turno.id, impronta, chi, chiave, String(v.web), String(r !== null),
    c.versione === undefined ? null : String(c.versione), JSON.stringify(c.permessi ?? []),
    ...(r ?? []).map((x: Ricordo) => JSON.stringify([String(x.id), x.tipo, x.testo]))];
  if (v.prova !== await provaDi(campi)) throw incerto();
  turno.utente = chi; turno.di = [chi, chiave];
  // L'annullamento è già arrivato a questo server: la domanda nuova non comincia, anche se il database ha detto sì prima di saperlo.
  if (turno.fermato) { await fineTurno(turno, -secondi); return null; }
  return { utente: chi, ricordi: Array.isArray(v.ricordi) ? v.ricordi : null, web: v.web === true, classifica: Array.isArray(v.classifica) ? v.classifica : [], consenso: capisciConsenso(v.consenso) };
}
/** La stessa somma di `apri_chiave` nella 0015: chi cambia una cambia l'altra. */
const provaDi = async (x: (string | null)[]) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(x))))].map((b) => b.toString(16).padStart(2, '0')).join('');
const soltanto = (v: object, k: string) => Object.keys(v).length === 1 && Object.hasOwn(v, k);
/** Null = nessuno libero. Altrimenti uno di quelli chiesti: qualunque altra cosa non è una prenotazione. */
function unoDi(v: unknown, candidati: { id: string }[]): string | null { if (v === null || candidati.some((c) => c.id === v)) return v as string | null; throw incerto(); }
const solo = (x: { id: string; fornitore: string; minuto: number; giorno: number }[]) => x.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto, giorno }));
/**
 * I contatori visti da un programma. Prima di ogni AI e di ogni motore di ricerca si rilegge la chiave, nello stesso passo
 * della prenotazione: un sì, un invio. `pausa` non fa richieste: le pause arrivano al database con `chiudiApi`, così il conto delle richieste esterne resta uno solo.
 */
export const quotePer = (turno: Turno, daScrivere: Pause, consenso: Consenso): Quote => ({
  prenota: async (candidati, pause) => {
    const id = await turno.chiedi(() => rpc<string | null>('prenota_modello_chiave', { p_consenso: consenso, p_turno: turno.id, p_candidati: solo(candidati), p_pause: pause }), (x) => candidati.some((c) => c.id === x));
    if (id === 'annullata' || turno.fermato) throw new Revocata();
    return unoDi(id, candidati);
  },
  pausa: async (pause) => { Object.assign(daScrivere, pause); },
});
export const ricercaConChiave = (turno: Turno, utente: string, consenso: Consenso): Ricerca => ({
  ...ricercaPer(utente, false), severa: true,
  prenota: async (motori, pause, _, prima) => {
    const motore = (x: unknown): x is { id: string } => oggetto(x) && soltanto(x, 'id') && motori.some((m) => m.id === x.id);
    const r = await turno.chiedi(() => rpc<unknown>('prenota_ricerca_chiave', { p_consenso: consenso, p_turno: turno.id, p_prima: prima, p_candidati: solo(motori), p_pause: pause }), motore);
    if (turno.fermato) throw new Revocata();
    // Quattro risposte e nessun'altra. Una ricerca conservata qui non è prevista: per un programma non si riusa nulla.
    if (motore(r)) return r;
    if (oggetto(r)) { if (soltanto(r, 'annullata') && r.annullata === true) throw new Revocata(); if (soltanto(r, 'limite') && r.limite === true) return { limite: true }; if (!Object.keys(r).length) return {}; }
    throw incerto();
  },
});
/**
 * L'ultimo controllo, riuscita o no la domanda: scrive le pause, rilegge la chiave e, se la risposta non può uscire, restituisce i secondi.
 * Solo un vero o un falso detti dal database chiudono qualcosa: una risposta vuota o strana è un errore, e il turno va finito.
 * Falso = non si consegna e il turno è finito. Vero = si può consegnare, poi si chiama `fineTurno`. Un errore vale come falso, ma il turno va finito.
 * Un sì arrivato dopo che qui era giunto un annullamento non si usa: il turno va finito restituendo i secondi.
 */
export async function chiudiApi(turno: Turno, pause: Pause, consegna: boolean): Promise<boolean> {
  const si = await turno.chiedi(() => rpc<unknown>('chiudi_api', { p_turno: turno.id, p_pause: pause, p_consegna: consegna && !turno.fermato }), (x) => x === true, CONSEGNA);
  if (si === false) { turno.concludi(); return false; }
  if (si !== true || !consegna) throw incerto();
  if (turno.fermato) throw new Revocata();
  return true;
}
/** Ciò che questo server ha finito senza riuscire a dirlo. Lo sa solo lui: lo ripete quando qualcuno guarda le chiavi o elimina l'account. */
const nonDetti = new Map<string, { utente: string; delta: number | null; pause: Pause }>();
const di = async (id: string, delta: number | null, pause: Pause) => { await rpc('fine_turno', { p_turno: id, p_delta: delta === null ? null : Math.round(delta), p_pause: pause }); nonDetti.delete(id); };
export const statisticheOggi = () => rpc<import('./monitor').Statistica[]>('misure_oggi', {});
/**
 * L'ultima richiesta di una domanda. Prima questo server smette davvero, poi lo dice. Se non arriva si ripete una volta, se c'è ancora spazio nelle dieci
 * richieste, e poi alla prima occasione: intanto chi annulla resta in attesa, mai una conferma falsa. `delta` corregge i secondi nel giorno della prenotazione.
 */
export const fineTurno = (turno: Turno, delta: number | null = null, pause: Pause = {}): Promise<void> => (turno.fine ??= finisci(turno, delta, pause));
async function finisci(turno: Turno, delta: number | null, pause: Pause): Promise<void> {
  turno.butta();
  try {
    nonDetti.set(turno.id, { utente: turno.utente, delta, pause }); if (nonDetti.size > 200) nonDetti.delete(nonDetti.keys().next().value!);
    turno.richieste++;
    // [Codex] Prima la chiusura ordinaria. Un retry usa lo spazio residuo al posto del monitor.
    try { await di(turno.id, delta, pause); }
    catch {
      if (turno.richieste < 10) {
        turno.richieste++;
        try { await di(turno.id, delta, pause); return; } catch { /* recupero con ripetiFini */ }
      }
      console.warn(`[turno] ${turno.id}: fine non registrata`);
      return;
    }
    if (turno.spazioMisure && turno.misure.length && turno.richieste < 10) {
      turno.richieste++;
      await comeServer('/rest/v1/rpc/registra_misure', { method: 'POST',
        body: JSON.stringify({ p_turno: turno.id, p_misure: turno.misure }) }, {}, 800).catch(() => {});
    }
  } finally { turno.concludi(); }
}
/** Quelle di una persona, e quelle di cui non si era ancora saputo di chi fossero. Al massimo due per volta: chi chiama ha poche richieste. */
export async function ripetiFini(utente: string): Promise<boolean> {
  let dette = false;
  for (const [id, x] of [...nonDetti].filter(([, x]) => !x.utente || x.utente === utente).slice(-2)) await di(id, x.delta, x.pause).then(() => { dette = true; }, () => null);
  return dette;
}
/** Solo un vero e un falso rispondono: il resto non dice nulla della chiave. */
export async function chiaveEsiste(impronta: string): Promise<boolean> { const v = await rpc<unknown>('chiave_esiste', { p_impronta: impronta }); if (typeof v !== 'boolean') throw incerto(); return v; }
export async function creaChiave(utente: string, nome: string, impronta: string, coda: string, ricordi: boolean, web: boolean): Promise<'ok' | 'riservato' | 'eliminazione' | 'troppe'> {
  const v = await rpc<unknown>('crea_chiave', { p_utente: utente, p_nome: nome, p_impronta: impronta, p_coda: coda, p_ricordi: ricordi, p_web: web });
  if (v !== 'ok' && v !== 'riservato' && v !== 'eliminazione' && v !== 'troppe') throw incerto();
  return v;
}
export async function elencaChiavi(utente: string): Promise<{ chiavi: object[]; oggi: number }> {
  const v = await rpc<{ chiavi: object[]; oggi: number } | null>('elenca_chiavi', { p_utente: utente });
  // Un elenco che non si legge non è un elenco vuoto: sembrerebbe che le chiavi non ci siano più.
  if (!Array.isArray(v?.chiavi)) throw incerto();
  return v;
}
export type StatoAnnullo = 'confermata' | 'attesa' | 'muta';
/** Una risposta vuota, strana o di una funzione che manca non è mai una conferma. */
const leggiStato = (v: unknown): StatoAnnullo => { if (v === 'confermata' || v === 'attesa' || v === 'muta') return v; throw new ErroreApi(503, 'contatori', 'Annullamento non confermato. Riprova.'); };
/** 'confermata' = ogni server ha detto di aver finito: non esce più nulla. 'attesa' = si richiama. 'muta' = un server non risponde: non si può sapere. */
export async function annullaChiave(utente: string, id: string): Promise<StatoAnnullo> {
  // Da questo istante, prima ancora che il database lo sappia, questo server non usa più nessun sì per quella chiave.
  ferma(id);
  const chiedi = async () => leggiStato(await rpc('annulla_chiave', { p_utente: utente, p_id: id }));
  let stato = await chiedi();
  registrata(id);
  // Prima si registra l'annullamento, poi si recupera ciò che non si era riusciti a dire: mai il contrario, o nel frattempo entrerebbe una domanda nuova.
  if (stato !== 'confermata' && (await ripetiFini(utente))) stato = await chiedi();
  return stato;
}
export const leggiClassifica = () => rpc<(Classifica[number] & { volte: number })[]>('leggi_classifica', { p_argomento: null });
export const segretoServer = () => config().segreta;

export const quote: Quote = {
  prenota: async (candidati, pause) => unoDi(await rpc<unknown>('prenota_modello', { p_candidati: solo(candidati), p_pause: pause }), candidati),
  pausa: async (pause) => { await rpc('metti_in_pausa', { p_pause: pause }); },
};

/** 'nuovo' e 'riprova' = tocca a questa richiesta spedire. 'attendi' = sta spedendo un'altra. 'gia' = il motore ce l'ha. Serve la migrazione 0008: senza, nessuna foto parte. */
export async function prenotaScultura(utente: string, codice: string, impronta: string, secondi: number, c: { id: string; fornitore: string; minuto: number; giorno: number }): Promise<{ turno: 'nuovo' | 'riprova'; tentativo: string } | { turno: 'attendi' | 'gia' }> {
  const esito = await rpc<string>('prenota_scultura', { p_utente: utente, p_codice: codice, p_impronta: impronta, p_secondi: secondi, p_candidato: { id: c.id, fornitore: c.fornitore, minuto: c.minuto, giorno: c.giorno } });
  if (esito === 'gia' || esito === 'attendi') return { turno: esito };
  // Chi spedisce porta il suo tentativo: senza, non è un sì.
  const [turno, suo] = typeof esito === 'string' ? esito.split(':') : [], tentativo = uuid(suo); if ((turno === 'nuovo' || turno === 'riprova') && tentativo) return { turno, tentativo };
  if (esito === 'diverso') throw new ErroreApi(409, 'diverso', 'Questo lavoro era per un’altra foto o altre misure. Riprova.');
  if (esito === 'esaurito') throw new ErroreApi(429, 'esaurito', 'Per ora i modelli 3D da foto sono finiti. Riprova più tardi.');
  accetta(esito === 'ok' ? '' : esito); throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
}
/** La seconda tappa di una ripresa può arrivare due volte: solo un sì chiaro del database fa spedire la foto. */
export const riprendiScultura = async (utente: string, codice: string, tentativo: string) => (await rpc<boolean>('riprendi_scultura', { p_utente: utente, p_codice: codice, p_tentativo: tentativo })) === true;
export const segnaScultura = (utente: string, codice: string, esito: 'avviato' | 'ignoto' | 'rifiutato', secondi: number, tentativo: string) => rpc<null>('segna_scultura', { p_utente: utente, p_codice: codice, p_esito: esito, p_secondi: secondi, p_tentativo: tentativo });

export const quoteConConsenso = (utente: string, consenso: Consenso): Quote => ({
  ...quote,
  prenota: async (candidati, pause) => unoDi(await rpc<unknown>('prenota_modello', {
    p_utente: utente, p_consenso: consenso, p_candidati: solo(candidati), p_pause: pause,
  }), candidati),
});

export const ricercaPer = (utente: string, riusa: boolean, consenso?: Consenso): Ricerca => ({
  ambito: utente, riusa,
  autorizzaArchivio: async () => consenso !== undefined && await rpc<unknown>('consenso_ancora', {
    p_utente: utente, p_consenso: consenso,
  }) === true,
  prenota: (motori, pause, impronta, prima) => rpc<EsitoPrenotazione>('prenota_ricerca', { p_consenso: consenso,
    p_utente: utente, p_impronta: impronta, p_prima: prima, p_candidati: motori.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto, giorno })), p_pause: pause,
  }),
  salva: async (impronta, r) => { await rpc('salva_ricerca', { p_impronta: impronta, p_risposta: r }); },
});

export async function eliminaUtente(id: string): Promise<void> {
  // Prima si annullano le chiavi e si impedisce di crearne altre, nello stesso passo. Si va avanti solo se nessuna risposta può più uscire:
  // un'attesa, un silenzio, una risposta strana o una funzione che manca non bastano mai.
  ferma(id);
  const tentativo = crypto.randomUUID(), prepara = async () => leggiStato(await rpc('prepara_eliminazione', { p_utente: id, p_tentativo: tentativo }));
  let stato = await prepara();
  registrata(id);
  if (stato !== 'confermata' && (await ripetiFini(id))) stato = await prepara();
  if (stato === 'attesa') throw new ErroreApi(409, 'attesa', 'Una risposta sta ancora arrivando. Riprova fra qualche secondo.');
  if (stato === 'muta') throw new ErroreApi(409, 'muta', 'Non ho eliminato nulla: un server non ha confermato di aver finito una risposta, e potrebbe ancora consegnarla. Riprova più tardi. Se resta così serve una verifica di chi gestisce Gian AI.');
  const r = await comeServer(`/auth/v1/admin/users/${id}`, { method: 'DELETE' }).catch(() => null);
  if (r?.ok) return;
  // Un rifiuto certo libera l'account. Con un errore o un silenzio potrebbe essere stato eliminato o esserlo fra poco: l'impedimento resta, e si può ripetere.
  if (r && [400, 401, 403, 422, 429].includes(r.status)) await rpc('rinuncia_eliminazione', { p_tentativo: tentativo }).catch(() => null);
  throw new ErroreApi(502, 'eliminazione', 'Non è stato possibile eliminare l’account. Riprova.');
}

/**
 * A che cosa è legata l'approvazione di una proposta: repo (ID e proprietario), commit di partenza e ramo, scritti la prima volta e mai più cambiati.
 * `messaggio` è quello salvato in cronologia. Senza `dati` legge soltanto; con `dati` lega, ma se era già legata vale ciò che c'era. Null = non ancora legata.
 */
export async function legaApprovazione(utente: string, messaggio: number, impronta: string, repo: string, dati: object | null): Promise<Record<string, unknown> | null> {
  const v = await rpc<unknown>('approvazione_di', { p_utente: utente, p_messaggio: messaggio, p_impronta: impronta, p_repo: repo, p_dati: dati });
  if (!oggetto(v)) throw incerto();
  if (v.esito === 'assente' && soltanto(v, 'esito')) throw new ErroreApi(409, 'proposta', 'Questa proposta non è più nella tua cronologia: rifai la domanda.');
  if (v.esito === 'diversa' && soltanto(v, 'esito')) throw new ErroreApi(409, 'proposta', 'Questa proposta non è quella che avevo controllato: rifai la domanda.');
  if (v.esito === 'nuova' && soltanto(v, 'esito') && !dati) return null;
  if (v.esito === 'legata' && oggetto(v.dati)) return v.dati;
  throw incerto();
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

export async function ricercheDi(utente: string): Promise<number> {
  const oggi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(new Date());
  const r = await comeServer(`/rest/v1/uso_giornaliero?select=ricerche&utente=eq.${encodeURIComponent(utente)}&giorno=eq.${oggi}`);
  const righe = r.ok ? await r.json() : null;
  if (!Array.isArray(righe) || righe.length > 1 || (righe.length && (!Number.isSafeInteger(righe[0]?.ricerche) || righe[0].ricerche < 0))) throw incerto();
  return righe[0]?.ricerche ?? 0;
}
