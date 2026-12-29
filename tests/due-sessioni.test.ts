// @vitest-environment node
/**
 * API40D-1, 2, 4 e API40E-1, 3, 4 su PostgreSQL vero, con sessioni indipendenti e tempo vero: la rotta parla con il database attraverso otto
 * connessioni, chi annulla, crea o elimina ne usa altre, un'altra ancora osserva soltanto. Le quote sono quelle vere e non si azzerano mai.
 * Le AI e Auth sono finti. Gira dentro `npm run test:sql`, sul database temporaneo.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/chat/completions+api';
import { VERSIONE } from '@/lib/consenso';
import { chiaveAperta, conTurno, consegnaApp, eliminaUtente, fineTurno, iniziaChat } from '@/server/contesto';
import { Turno, azzeraFerme, ferma } from '@/server/turno';
import { improntaChiave, nuovaChiave } from '@/server/esterna';
import { MODELLI } from '@/server/modelli';
import { osservaUscite } from './aiuti/mondo-api';
import { PG, Sessione } from './aiuti/psql';

const V = new Date().toISOString().slice(0, 10), pausa = (ms: number) => new Promise((r) => setTimeout(r, ms)), caso = (max: number) => Math.random() * max;
let gruppo: Sessione[] = [], altre: Sessione[] = [], occhio: Sessione, giro = 0;
/** Cosa è successo e quando, visto da fuori. `uscite`: il testo ha lasciato il nostro codice. */
type Domanda = { n: number; invii: number[]; uscite: number[]; richieste: number; turno: string; si: boolean; stato: number; /** Ogni sì del database: quando era stato chiesto. */ concessi: number[] };
type Chiave = { chiave: string; impronta: string; utente: string; id: string; confermata: number; chiesta: number; /** Il database ha registrato l'annullamento: da qui nessun nuovo sì, da nessuna copia. */ registrata: number };
const domande = new Map<number, Domanda>(), daTurno = new Map<string, number>(); let ritardo = () => 0, attesaAi = () => 0, dopo: (nome: string, a: any, corpo: any) => Promise<void> | void = () => {}, auth: (id: string) => Promise<Response> = async () => Response.json({}), prossima = 0;
beforeAll(async () => {
  if (!PG) return; gruppo = [...Array(8)].map(() => new Sessione()); altre = [...Array(4)].map(() => new Sessione()); occhio = new Sessione();
  await gruppo[0].sql('update impostazioni set attivo=true, max_richieste_giorno=1000000, max_richieste_minuto_utente=100000, richieste=0'); await gruppo[0].sql('update piani set secondi_giorno=1000000');
});
afterAll(() => { for (const s of [...gruppo, ...altre, ...(occhio ? [occhio] : [])]) s.chiudi(); });
let guastoAi: () => boolean;
beforeEach(() => {
  guastoAi = () => Math.random() < 0.2;
  azzeraFerme(); vi.spyOn(console, 'info').mockImplementation(() => {});
  ritardo = () => 0; attesaAi = () => 0; dopo = () => {}; auth = async () => Response.json({}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.unstubAllGlobals();
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  // La risposta ripete il numero della domanda: così ogni uscita si attribuisce a chi l'ha chiesta.
  osservaUscite((t) => { const p = /persona (\S+)/.exec(t)?.[1]; if (p) { chat.set(p, [...(chat.get(p) ?? []), performance.now()]); return; } const n = Number(/numero (\d+)/.exec(t)?.[1] ?? -1); domande.get(n)?.uscite.push(performance.now()); });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url.includes('/admin/users/')) return auth(url.split('/').at(-1)!);
    const a = JSON.parse(String(init.body)), nome = url.split('/').at(-1)!;
    if (url.startsWith('http://db')) {
      const d = domande.get(daTurno.get(a.p_turno) ?? -1) ?? (nome === 'apri_chiave' ? domande.get(Number(a.p_argomento === undefined ? -1 : inApertura.shift())) : undefined); if (nome === 'apri_chiave' && d) { daTurno.set(a.p_turno, d.n); d.turno = a.p_turno; }
      if (d) d.richieste++; const quando = performance.now(); await pausa(ritardo()); const decide = /^(apri_chiave|chiudi_api|prenota_(modello|ricerca)_chiave)$/.test(nome);
      const { stato, corpo, poi } = await gruppo[giro++ % gruppo.length].rpc(nome, a, decide ? `select exists(select 1 from turni_api t join chiavi_api k on k.id=t.chiave where t.id='${a.p_turno}' and k.annullata_il is not null)` : undefined);
      // Il confine esatto: nella transazione che dice sì, l'annullamento non è registrato. Non dipende da quando la risposta torna.
      if (decide) { decisi++; const si = nome === 'chiudi_api' ? corpo === true : nome === 'apri_chiave' ? corpo?.esito === 'ok' : nome === 'prenota_ricerca_chiave' ? Boolean(corpo?.id) : corpo && corpo !== 'annullata'; if (si && poi !== 'f') oltre.push(`${nome} dopo la registrazione`); if (poi === 't') negati++; }
      if (d && (nome === 'chiudi_api' ? corpo === true : /^prenota_(modello|ricerca)_chiave$/.test(nome) && corpo && corpo !== 'annullata' && !corpo.annullata)) d.concessi.push(quando); if (nome === 'chiudi_api' && corpo === true && d) d.si = true;
      // La transazione è finita, la risposta è ancora in viaggio.
      await dopo(nome, a, corpo); await pausa(ritardo()); return Response.json(corpo, { status: stato });
    }
    const n = Number(/numero (\d+)/.exec(String(init.body))![1]), d = domande.get(n)!; d.richieste++; d.invii.push(performance.now());
    await new Promise<void>((si, no) => { const t = setTimeout(si, attesaAi()); init.signal!.addEventListener('abort', () => { clearTimeout(t); no(new Error('fermo')); }); });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'P', url: 'https://esempio.it/p', content: `Testo della pagina trovata, numero ${n}.` }] });
    return guastoAi() ? Response.json({}, { status: 500 }) : Response.json({ choices: [{ message: { content: `Ti consiglio poche righe cortesi per il collega numero ${n}, con un ringraziamento sincero e un saluto.` }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
/** Decisioni guardate dentro la loro transazione, quelle trovate con la chiave già annullata, e i sì che non dovevano esserci. */
let decisi = 0, negati = 0; const oltre: string[] = [];
/** Le risposte della chat dell'app uscite, per persona. */
const chat = new Map<string, number[]>();
/** Le aperture arrivano nell'ordine in cui le domande sono partite: la rotta calcola l'impronta e poi chiama subito. Vale una alla volta. */
const inApertura: number[] = [];
let fila = Promise.resolve();
async function persona(): Promise<string> {
  const id = crypto.randomUUID(), m = `u${++prossima}@prova.it`; await altre[0].sql(`insert into auth.users values ('${id}','${m}')`); await altre[0].sql(`insert into inviti (email,proprietario) values ('${m}',true)`); await altre[0].sql(`insert into consensi (utente,permessi,versione) values ('${id}','{groq,cloudflare,web}',${VERSIONE})`); return id;
}
async function crea(utente: string, s = altre[0]): Promise<Chiave | string> {
  const chiave = nuovaChiave(), impronta = await improntaChiave(chiave), { corpo } = await s.rpc('crea_chiave', { p_utente: utente, p_nome: 'x', p_impronta: impronta, p_coda: 'abcd', p_ricordi: false, p_web: true });
  return corpo === 'ok' ? { chiave, impronta, utente, id: await s.sql(`select id from chiavi_api where impronta='${impronta}'`), confermata: Infinity, chiesta: Infinity, registrata: Infinity } : String(corpo);
}
async function chiedi(k: Chiave, stream = false, cerca = false): Promise<{ d: Domanda; r: Response }> {
  const d: Domanda = { n: ++prossima, invii: [], uscite: [], richieste: 0, turno: '', si: false, stato: 0, concessi: [] }; domande.set(d.n, d);
  // L'apertura si riconosce perché ne parte una sola alla volta.
  const prima = fila; let libera!: () => void; fila = new Promise((r) => { libera = r; }); await prima; inApertura.push(d.n);
  const p = POST(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: cerca ? `Cerca sul web il prezzo del burro numero ${d.n}` : `Scrivimi una frase gentile per il collega numero ${d.n}` }], stream }), headers: { authorization: `Bearer ${k.chiave}`, 'x-real-ip': `h${d.n}` } }));
  while (inApertura.includes(d.n)) await pausa(1); libera(); const r = await p; d.stato = r.status; return { d, r };
}
const annulla = async (k: Chiave, s = altre[1]) => String((await s.rpc('annulla_chiave', { p_utente: k.utente, p_id: k.id })).corpo);
async function annullaFino(k: Chiave, s = altre[1]) { k.chiesta = performance.now(); for (;;) { const v = await annulla(k, s); k.registrata = Math.min(k.registrata, performance.now()); if (v === 'confermata') break; expect(v).toBe('attesa'); await pausa(20); } k.confermata = performance.now(); }
const consumati = async () => Object.fromEntries((await occhio.sql(`select modello||' '||richieste_giorno from uso_modelli where modello not like 'fornitore:%'`)).split('\n').filter(Boolean).map((x) => [x.split(' ')[0], Number(x.split(' ')[1])]));

it.skipIf(!PG)('due sessioni e una barriera: il sì è già scritto, la risposta non è ancora arrivata', async () => {
  // Qui si verifica la consegna già autorizzata. Con soli 500 il turno sarebbe già finito.
  guastoAi = () => false;
  for (const passo of ['prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api']) for (const stream of [false, true]) {
    const k = await crea(await persona()) as Chiave; const visti: string[] = [];
    dopo = async (n) => { if (n !== passo || visti.length) return; visti.push(await annulla(k)); for (const q of ["interval '11 minutes'", "interval '90 days'", "interval '-5 days'"]) { await altre[2].sql(`update turni_api set visto_il=clock_timestamp()-${q} where utente='${k.utente}'`); visti.push(await annulla(k)); } };
    const { d, r } = await chiedi(k, stream, passo === 'prenota_ricerca_chiave'); await r.text();
    // Un orologio del database avanti di minuti o mesi non conferma nulla: conferma solo il server, quando ha finito.
    if (passo === 'chiudi_api') expect(d.si).toBe(true);
    expect(visti, passo).toEqual(['attesa', 'muta', 'muta', 'attesa']); expect(d.uscite.length, passo).toBe(passo === 'chiudi_api' ? 1 : 0); if (passo !== 'chiudi_api') expect(r.status).toBe(401); expect(await annulla(k), passo).toBe('confermata'); expect(d.richieste).toBeLessThanOrEqual(10);
  }
}, 60_000);

it.skipIf(!PG)('stesse persone, più chiavi, quote vere: dopo la conferma non esce nulla e ogni conto torna, domanda per domanda', async () => {
  ritardo = () => (Math.random() < 0.2 ? caso(300) : caso(15)); attesaAi = () => (Math.random() < 0.05 ? 3_000 : caso(250));
  const P = 6, persone = await Promise.all([...Array(P)].map(persona)), prima = await consumati(), guai: string[] = [], tutte: { k: Chiave; d: Domanda }[] = []; let annullate = 0; const concessi: Record<string, number> = {};
  dopo = (n, _, v) => { const id = n === 'prenota_modello_chiave' && v && v !== 'annullata' ? v : n === 'prenota_ricerca_chiave' ? v?.id : null; if (id) concessi[id] = (concessi[id] ?? 0) + 1; };
  // I ritardi casuali non garantiscono un minimo di richieste fermate.
  // Due turni per persona con revoca fra apertura e prima prenotazione,
  // poi tutte le 120 domande con gli stessi ritardi e guasti di prima.
  const contaConcessi = dopo, ritardoCasuale = ritardo;
  ritardo = () => 0;
  for (const u of persone) for (const stream of [false, true]) {
    const k = await crea(u) as Chiave;
    dopo = async (n, a, v) => {
      await contaConcessi(n, a, v);
      if (n !== 'apri_chiave') return;
      expect(v?.esito).toBe('ok');
      k.chiesta = performance.now();
      expect(await annulla(k)).toBe('attesa');
      k.registrata = performance.now();
    };
    const { d, r } = await chiedi(k, stream);
    await r.text();
    expect(r.status).toBe(401);
    expect(d.invii).toEqual([]);
    expect(d.uscite).toEqual([]);
    expect(await annulla(k)).toBe('confermata');
    k.confermata = performance.now();
    annullate++;
    tutte.push({ k, d });
  }
  dopo = contaConcessi;
  ritardo = ritardoCasuale;
  // Chi guarda non tocca nulla: legge soltanto quanti turni sono aperti, mentre tutto il resto si muove.
  let guarda = true, letture = 0; const osserva = (async () => { while (guarda) { const x = await occhio.sql(`select count(*) from chiavi_api k where k.annullata_il is not null and not exists (select 1 from turni_api t where t.chiave=k.id and not t.finito) and k.annullata_il < clock_timestamp() - interval '5 seconds'`); if (x !== '0') guai.push('annullata da tempo, senza turni e non confermata'); letture++; await pausa(25); } })();
  await Promise.all(persone.map(async (u, i) => {
    for (let g = 0; g < 4; g++) { const chiavi = (await Promise.all([crea(u, altre[i % 4]), crea(u, altre[(i + 1) % 4])])) as Chiave[]; expect(chiavi.every((k) => typeof k === 'object')).toBe(true);
      await Promise.all([...chiavi.map(async (k) => { await pausa(caso(1_800)); annullate++; await annullaFino(k, altre[(i + 2) % 4]); }), ...[...Array(5)].map(async (_, j) => { await pausa(caso(250)); const k = chiavi[j % 2], { d, r } = await chiedi(k, j % 2 === 0, j === 3); tutte.push({ k, d }); if (j === 4) { await pausa(caso(600)); if (Math.random() < 0.5) { await r.body?.cancel(); return; } } await r.text().catch(() => ''); })]); }
  })); guarda = false; await osserva;
  for (const { k, d } of tutte) {
    if (d.invii.some((x) => x > k.confermata)) guai.push(`${d.n}: invio dopo la conferma`); if (d.uscite.some((x) => x > k.confermata)) guai.push(`${d.n}: consegna dopo la conferma`);
    if ([...d.invii, ...d.uscite].filter((x) => x > k.registrata).length > 1) guai.push(`${d.n}: più di una uscita, fra invii e consegna, dopo l’annullamento`); if (d.concessi.some((x) => x > k.registrata)) guai.push(`${d.n}: autorizzata dopo l’annullamento`); if (d.invii.length + d.uscite.length > d.concessi.length) guai.push(`${d.n}: più uscite che sì`); if (d.uscite.length > 1 || (d.uscite.length && !d.si)) guai.push(`${d.n}: consegna senza un sì`); if (d.richieste > 10) guai.push(`${d.n}: ${d.richieste} richieste`);
  }
  // Ogni turno accanto alla sua domanda e alla sua riga dell'uso, anche se la riga mancasse.
  const righe = (await occhio.sql(`select concat_ws(' ',t.id,t.utente,t.secondi,t.chiuso,t.finito,coalesce(u.secondi,-1)) from turni_api t left join uso_giornaliero u on u.utente=t.utente and u.giorno=t.giorno where t.utente in (${persone.map((x) => `'${x}'`).join(',')})`)).split('\n').filter(Boolean).map((x) => x.split(' '));
  for (const u of persone) { const mie = righe.filter((r) => r[1] === u), attesi = mie.reduce((n, r) => n + (domande.get(daTurno.get(r[0])!)!.si ? 30 : 0), 0); if (mie.some((r) => r[3] !== 't' || r[4] !== 't')) guai.push('turno rimasto aperto'); if (mie.some((r) => Number(r[5]) !== attesi)) guai.push(`conti: attesi ${attesi}, trovati ${mie[0]?.[5]}`); }
  if (righe.length !== tutte.filter((x) => x.d.richieste > 1).length) guai.push(`turni ${righe.length}, domande entrate ${tutte.filter((x) => x.d.richieste > 1).length}`);
  // Le quote: ciò che il database ha contato è ciò che ha concesso, e nessun modello supera il suo limite.
  const ora = await consumati(); for (const [id, n] of Object.entries(ora)) { if (n - (prima[id] ?? 0) !== (concessi[id] ?? 0)) guai.push(`quota ${id}: contate ${n - (prima[id] ?? 0)}, concesse ${concessi[id] ?? 0}`); const m = MODELLI.find((x) => x.id === id); if (m && n > m.giorno) guai.push(`quota ${id} superata: ${n} su ${m.giorno}`); }
  const c = (f: (d: Domanda) => boolean) => tutte.filter((x) => f(x.d)).length;
  // Fra il tasto e la registrazione: il confine accettato da Gian. Si conta e si mostra, non si nasconde.
  const inMezzo = tutte.reduce((n, { k, d }) => n + d.concessi.filter((x) => x > k.chiesta && x <= k.registrata).length, 0); guai.push(...oltre);
  process.stderr.write(`\nPostgreSQL, istante della decisione: ${decisi} decisioni, ${negati} con la chiave già annullata, sì oltre il confine ${oltre.length}; sì chiesti fra il tasto e la registrazione ${inMezzo}\n`);
  process.stderr.write(`\nPostgreSQL, ${P} persone, ${annullate} chiavi annullate, ${tutte.length} domande: uscite ${c((d) => d.uscite.length > 0)}, fermate 401 ${c((d) => d.stato === 401)}, quote finite 503 ${c((d) => d.stato === 503)}, invii ${tutte.reduce((n, x) => n + x.d.invii.length, 0)}, massimo ${Math.max(...tutte.map((x) => x.d.richieste))} richieste, ${letture} letture dell'osservatore, guai ${guai.length}\n`);
  expect(guai).toEqual([]); expect(c((d) => d.uscite.length > 0)).toBeGreaterThan(5); expect(c((d) => d.stato === 401)).toBeGreaterThan(10); expect(negati).toBeGreaterThan(5);
}, 180_000);

it.skipIf(!PG)('K2 la revoca fra due prenotazioni vale anche a turno aperto', async () => {
  const u = await persona(), k = await crea(u);
  if (typeof k === 'string') throw new Error(k);
  const t = crypto.randomUUID(), s = altre[0];
  const aperto = await s.rpc('apri_chiave', { p_turno: t, p_impronta: k.impronta, p_massimo: 100, p_secondi: 1, p_argomento: 'cultura' });
  expect(aperto.corpo.esito).toBe('ok');
  const a = { p_consenso: ['groq', 'web'], p_candidati: [{ id: 'k2', fornitore: 'k2', minuto: 10, giorno: 10 }], p_pause: {} };
  const perApp = { ...a, p_utente: u }, perChiave = { ...a, p_turno: t };
  try {
    expect((await s.rpc('prenota_modello_chiave', perChiave)).corpo).toBe('k2');
    await altre[1].sql(`select cambia_consenso('${u}','{}','{web}',${VERSIONE},'{}')`);
    expect((await s.rpc('prenota_modello_chiave', perChiave)).corpo).toBe('annullata');
    expect((await s.rpc('prenota_ricerca_chiave', { ...perChiave, p_prima: true })).corpo).toEqual({ annullata: true });
    expect((await s.rpc('prenota_modello', perApp)).corpo).toBeNull();
    expect((await s.rpc('prenota_ricerca', { ...perApp, p_impronta: null, p_prima: true })).corpo).toEqual({});
    expect((await s.rpc('prenota_giudizio', { p_utente: u, p_impronta: 'k2', p_candidati: a.p_candidati, p_consenso: a.p_consenso })).corpo).toBeNull();
    expect((await s.rpc('prenota_modello', { ...perApp, p_consenso: ['groq'] })).corpo).toBe('k2');
  } finally { await s.rpc('fine_turno', { p_turno: t }); }
});

it.skipIf(!PG)('eliminazione dell’account mentre altri creano chiavi e fanno domande', async () => {
  const guai: string[] = []; let eliminati = 0, rimandati = 0, respinte = 0, create = 0, tardive = 0, inviate = 0, lavorate = 0, fermate = 0; attesaAi = () => caso(60);
  // Chi decide è il database, nell'istante in cui la chiave nasce: l'ora in cui la risposta torna qui dipende da quanto è carico il computer.
  await altre[0].sql(`create table if not exists prova_nate (utente uuid); create or replace function prova_nata() returns trigger language plpgsql as $f$ begin if exists (select 1 from public.eliminazioni_account where utente = new.utente) or not exists (select 1 from auth.users where id = new.utente) then insert into public.prova_nate values (new.utente); end if; return new; end $f$; drop trigger if exists prova_nata on chiavi_api; create trigger prova_nata after insert on chiavi_api for each row execute function prova_nata(); alter function prova_nata() security definer`);
  await Promise.all([...Array(12)].map(async (_, i) => {
    const u = await persona(), chiavi: Chiave[] = [await crea(u) as Chiave], mie: Domanda[] = []; let fine = Infinity, avviata = Infinity, vai = true;
    const nasci = async () => { while (vai) { const k = await crea(u, altre[i % 4]).catch(() => 'errore'); if (typeof k === 'object') { create++; chiavi.push(k); if (performance.now() > fine) tardive++; } else if (k === 'eliminazione') respinte++; await pausa(caso(25)); } };
    const usa = async () => { while (vai) { const { d, r } = await chiedi(chiavi[Math.floor(caso(chiavi.length))], Math.random() < 0.5); mie.push(d); await pausa(caso(80)); await r.text().catch(() => ''); } };
    // La chat dell'app, con le funzioni vere della rotta: apre il turno, risponde, consegna.
    const chatta = async () => { while (vai) { const t = new Turno(); try { if (Math.random() < 0.5) { await (await conTurno(u, async () => { await pausa(caso(60)); return new Response(`persona ${u}`); })).text(); lavorate++; } else { await iniziaChat(u, 30, 'cultura', [], null, t); await pausa(caso(60)); await (await consegnaApp(t, new Response(`persona ${u}`))).text(); } inviate++; } catch { fermate++; } await pausa(caso(80)); } };
    const lavori = [nasci(), usa(), usa(), chatta()]; await pausa(caso(400));
    for (let t = 0; t < 200; t++) { const e = await eliminaDi(u, async () => { avviata = performance.now(); await pausa(caso(200)); await altre[3].sql(`delete from auth.users where id='${u}'`); return Response.json({}); }); if (!e) { fine = performance.now(); eliminati++; break; } rimandati++; await pausa(15); }
    await pausa(300); vai = false; await Promise.all(lavori); if (fine === Infinity) guai.push('mai eliminato');
    if ((chat.get(u) ?? []).some((x) => x > avviata)) guai.push('chat consegnata mentre Auth eliminava');
    for (const d of mie) { if (d.invii.some((x) => x > avviata)) guai.push('invio mentre Auth eliminava'); if (d.uscite.some((x) => x > avviata)) guai.push('consegna mentre Auth eliminava'); }
  }));
  if (await occhio.sql('select count(*) from prova_nate') !== '0') guai.push('chiave nata dopo');
  await altre[0].sql('drop trigger prova_nata on chiavi_api; drop function prova_nata(); drop table prova_nate');
  const resti = await occhio.sql(`select (select count(*) from eliminazioni_account e where not exists (select 1 from auth.users u where u.id=e.utente))`);
  process.stderr.write(`\nPostgreSQL, eliminazioni: ${eliminati} su 12, rimandate ${rimandati}, chiavi create ${create} (${tardive} con la risposta tornata dopo), respinte ${respinte}, risposte dell’app ${inviate} di cui senza uso ${lavorate}, rifiutate ${fermate}, guai ${guai.length}\n`);
  expect(guai).toEqual([]); expect(eliminati).toBe(12); expect(respinte).toBeGreaterThan(5); expect(inviate).toBeGreaterThan(10); expect(lavorate).toBeGreaterThan(5); expect(resti).toBe('0');
}, 120_000);
const cancella = new Map<string, () => Promise<Response>>();
/** Vero = rimandata o non riuscita. */
async function eliminaDi(u: string, come: () => Promise<Response>): Promise<boolean> { cancella.set(u, come); auth = (id) => cancella.get(id)!(); return eliminaUtente(u).then(() => false, () => true); }

it.skipIf(!PG)('server che tace: l’account non si elimina, e nulla esce dopo. Con la fine vera si elimina', async () => {
  // Le prove prima hanno consumato le quote vere del giorno.
  await altre[0].sql('delete from uso_modelli');
  for (const tipo of ['programma', 'sse', 'chat'] as const) {
    const u = await persona(); let aAuth = 0, r: Response; const via = () => eliminaUtente(u).then(() => 'ok', (e) => e.codice); auth = async () => { aAuth++; await altre[3].sql(`delete from auth.users where id='${u}'`); return Response.json({}); };
    if (tipo === 'chat') { const t = new Turno(); await iniziaChat(u, 30, 'cultura', [], null, t); r = await consegnaApp(t, new Response(`persona ${u}`)); } else for (;;) { r = (await chiedi(await crea(u) as Chiave, tipo === 'sse')).r; if (r.status === 200) break; await altre[2].sql(`delete from chiavi_api where utente='${u}'`); }
    expect(await via(), tipo).toBe('attesa'); await altre[2].sql(`update turni_api set visto_il=clock_timestamp()-interval '11 minutes' where utente='${u}'`); expect(await via(), tipo).toBe('muta'); await altre[2].sql(`update turni_api set visto_il=clock_timestamp()-interval '400 days' where utente='${u}'`); expect(await via(), tipo).toBe('muta');
    expect(aAuth, tipo).toBe(0); expect((await occhio.sql(`select count(*) from eliminazioni_account where utente='${u}'`)), tipo).toBe('0'); expect((await r!.text()).length, tipo).toBeGreaterThan(5); expect(await via(), tipo).toBe('ok'); expect(aAuth, tipo).toBe(1);
  }
}, 60_000);

it.skipIf(!PG)('apertura e rinuncia dello stesso turno in gara su due sessioni: mai un turno orfano, mai un secondo addebitato', async () => {
  await altre[0].sql('delete from uso_modelli'); const u = await persona(), k = await crea(u) as Chiave; let prima = 0, dopoDi = 0; const guai: string[] = [];
  for (let i = 0; i < 120; i++) {
    const id = crypto.randomUUID(), apre: [string, Record<string, unknown>] = i % 2 ? ['apri_chiave', { p_turno: id, p_impronta: k.impronta, p_massimo: 100_000, p_secondi: 30, p_argomento: 'cultura' }] : ['inizia_chat', { p_utente: u, p_secondi: 30, p_argomento: 'cultura', p_esiti: [], p_testo: null, p_turno: id }];
    const attesa = caso(6) - 3; const [a] = await Promise.all([pausa(Math.max(0, attesa)).then(() => gruppo[0].rpc(...apre)), pausa(Math.max(0, -attesa)).then(() => gruppo[1].rpc('fine_turno', { p_turno: id }))]); if (a.corpo?.esito === 'ok') prima++; else if (a.corpo?.esito === 'rinunciato') dopoDi++; else guai.push(JSON.stringify(a));
  }
  expect(await occhio.sql(`select count(*) from turni_api where utente='${u}' and not finito`)).toBe('0'); expect(await occhio.sql(`select coalesce(sum(secondi),0) from uso_giornaliero where utente='${u}'`)).toBe('0'); expect(guai).toEqual([]); expect(prima).toBeGreaterThan(5); expect(dopoDi).toBeGreaterThan(5);
  // Dal server: l'apertura è ferma in viaggio, il server rinuncia, poi arriva.
  const t = new Turno(); dopo = () => { throw new Error('rete'); }; await expect(chiaveAperta(t, k.impronta, 100_000, 30, 'cultura')).rejects.toThrow(); dopo = () => {}; await fineTurno(t); expect(await annulla(k)).toBe('confermata');
  process.stderr.write(`\nPostgreSQL, apertura e rinuncia in gara: aperte e chiuse ${prima}, rifiutate ${dopoDi}\n`);
}, 60_000);

it.skipIf(!PG)('annullamento arrivato al server e non ancora al database: una domanda nuova non comincia, una in corso conclude al massimo ciò che aveva già', async () => {
  const k = await crea(await persona()) as Chiave; ferma(k.id); const { d, r } = await chiedi(k); expect(r.status).toBe(401); expect(d.invii.length + d.uscite.length).toBe(0); azzeraFerme();
  await altre[0].sql('delete from uso_modelli'); attesaAi = () => 120; const p = chiedi(k); await pausa(60); ferma(k.id); const due = await p; expect(due.r.status).toBe(401); expect(due.d.uscite).toEqual([]); expect(due.d.invii.length).toBeLessThanOrEqual(1); expect(await annulla(k)).toBe('confermata');
  expect(await occhio.sql(`select coalesce(sum(secondi),0) from uso_giornaliero where utente='${k.utente}'`)).toBe('0');
}, 30_000);

it.skipIf(!PG)('se tutte le AI falliscono, la chiusura senza consegna consente subito la conferma', async () => {
  guastoAi = () => true;
  const k = await crea(await persona()) as Chiave;
  const chiusure: unknown[] = [];
  dopo = async (nome, a, corpo) => {
    if (nome === 'chiudi_api') chiusure.push([a.p_consegna, corpo, await annulla(k)]);
  };
  const { d, r } = await chiedi(k);
  await r.text();
  expect(d.invii.length).toBeGreaterThan(0);
  expect(r.status).toBe(503);
  expect(chiusure).toEqual([[false, false, 'confermata']]);
  expect(d.uscite).toHaveLength(0);
}, 60_000);

it.skipIf(!PG)('K3 PostgreSQL e server concordano su ricordi Unicode e permessi', async () => {
  const u = await persona(), k = await crea(u);
  if (typeof k === 'string') throw new Error(k);
  await altre[0].sql(`update chiavi_api set ricordi=true where utente='${u}'`);
  await altre[0].sql(`insert into ricordi(utente,tipo,testo) values ('${u}','fatto','Caffè | "blu" 🌊'), ('${u}','regola','Breve')`);
  const t = new Turno();
  try {
    const v = await chiaveAperta(t, k.impronta, 100, 1, 'cultura');
    if (!v || v === 'limite') throw new Error('apertura');
    expect(v.ricordi?.map(x => x.testo).sort()).toEqual(['Breve', 'Caffè | "blu" 🌊']);
    expect(v.consenso).toContain('groq');
  } finally { await fineTurno(t); }
});
