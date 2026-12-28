// @vitest-environment node
/**
 * API40D-1, 2, 4 e API40E-1, 3, 4 su PostgreSQL vero, con sessioni indipendenti e tempo vero: la rotta parla con il database attraverso otto
 * connessioni, chi annulla, crea o elimina ne usa altre, un'altra ancora osserva soltanto. Le quote sono quelle vere e non si azzerano mai.
 * Le AI e Auth sono finti. Gira dentro `npm run test:sql`, sul database temporaneo.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/chat/completions+api';
import { VERSIONE } from '@/lib/consenso';
import { eliminaUtente } from '@/server/contesto';
import { improntaChiave, nuovaChiave } from '@/server/esterna';
import { MODELLI } from '@/server/modelli';
import { osservaUscite } from './aiuti/mondo-api';
import { PG, Sessione } from './aiuti/psql';

const V = new Date().toISOString().slice(0, 10), pausa = (ms: number) => new Promise((r) => setTimeout(r, ms)), caso = (max: number) => Math.random() * max;
let gruppo: Sessione[] = [], altre: Sessione[] = [], occhio: Sessione, giro = 0;
/** Cosa è successo e quando, visto da fuori. `uscite`: il testo ha lasciato il nostro codice. */
type Domanda = { n: number; invii: number[]; uscite: number[]; richieste: number; turno: string; si: boolean; stato: number };
type Chiave = { chiave: string; impronta: string; utente: string; id: string; confermata: number; chiesta: number };
const domande = new Map<number, Domanda>(), daTurno = new Map<string, number>(); let ritardo = () => 0, attesaAi = () => 0, dopo: (nome: string, a: any, corpo: any) => Promise<void> | void = () => {}, auth: (id: string) => Promise<Response> = async () => Response.json({}), prossima = 0;
beforeAll(async () => {
  if (!PG) return; gruppo = [...Array(8)].map(() => new Sessione()); altre = [...Array(4)].map(() => new Sessione()); occhio = new Sessione();
  await gruppo[0].sql('update impostazioni set attivo=true, max_richieste_giorno=1000000, max_richieste_minuto_utente=100000, richieste=0'); await gruppo[0].sql('update piani set secondi_giorno=1000000');
});
afterAll(() => { for (const s of [...gruppo, ...altre, ...(occhio ? [occhio] : [])]) s.chiudi(); });
beforeEach(() => {
  ritardo = () => 0; attesaAi = () => 0; dopo = () => {}; auth = async () => Response.json({}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.unstubAllGlobals();
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  // La risposta ripete il numero della domanda: così ogni uscita si attribuisce a chi l'ha chiesta.
  osservaUscite((t) => { const n = Number(/numero (\d+)/.exec(t)?.[1] ?? -1); domande.get(n)?.uscite.push(performance.now()); });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (url.includes('/admin/users/')) return auth(url.split('/').at(-1)!);
    const a = JSON.parse(String(init.body)), nome = url.split('/').at(-1)!;
    if (url.startsWith('http://db')) {
      const d = domande.get(daTurno.get(a.p_turno) ?? -1) ?? (nome === 'apri_chiave' ? domande.get(Number(a.p_argomento === undefined ? -1 : inApertura.shift())) : undefined); if (nome === 'apri_chiave' && d) { daTurno.set(a.p_turno, d.n); d.turno = a.p_turno; }
      if (d) d.richieste++; await pausa(ritardo()); const { stato, corpo } = await gruppo[giro++ % gruppo.length].rpc(nome, a); if (nome === 'chiudi_api' && corpo === true && d) d.si = true;
      // La transazione è finita, la risposta è ancora in viaggio.
      await dopo(nome, a, corpo); await pausa(ritardo()); return Response.json(corpo, { status: stato });
    }
    const n = Number(/numero (\d+)/.exec(String(init.body))![1]), d = domande.get(n)!; d.richieste++; d.invii.push(performance.now());
    await new Promise<void>((si, no) => { const t = setTimeout(si, attesaAi()); init.signal!.addEventListener('abort', () => { clearTimeout(t); no(new Error('fermo')); }); });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'P', url: 'https://esempio.it/p', content: `Testo della pagina trovata, numero ${n}.` }] });
    return Math.random() < 0.2 ? Response.json({}, { status: 500 }) : Response.json({ choices: [{ message: { content: `Ti consiglio poche righe cortesi per il collega numero ${n}, con un ringraziamento sincero e un saluto.` }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
/** Le aperture arrivano nell'ordine in cui le domande sono partite: la rotta calcola l'impronta e poi chiama subito. Vale una alla volta. */
const inApertura: number[] = [];
let fila = Promise.resolve();
async function persona(): Promise<string> {
  const id = crypto.randomUUID(), m = `u${++prossima}@prova.it`; await altre[0].sql(`insert into auth.users values ('${id}','${m}')`); await altre[0].sql(`insert into inviti (email,proprietario) values ('${m}',true)`); await altre[0].sql(`insert into consensi (utente,permessi,versione) values ('${id}','{groq,cloudflare,web}',${VERSIONE})`); return id;
}
async function crea(utente: string, s = altre[0]): Promise<Chiave | string> {
  const chiave = nuovaChiave(), impronta = await improntaChiave(chiave), { corpo } = await s.rpc('crea_chiave', { p_utente: utente, p_nome: 'x', p_impronta: impronta, p_coda: 'abcd', p_ricordi: false, p_web: true });
  return corpo === 'ok' ? { chiave, impronta, utente, id: await s.sql(`select id from chiavi_api where impronta='${impronta}'`), confermata: Infinity, chiesta: Infinity } : String(corpo);
}
async function chiedi(k: Chiave, stream = false, cerca = false): Promise<{ d: Domanda; r: Response }> {
  const d: Domanda = { n: ++prossima, invii: [], uscite: [], richieste: 0, turno: '', si: false, stato: 0 }; domande.set(d.n, d);
  // L'apertura si riconosce perché ne parte una sola alla volta.
  const prima = fila; let libera!: () => void; fila = new Promise((r) => { libera = r; }); await prima; inApertura.push(d.n);
  const p = POST(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: cerca ? `Cerca sul web il prezzo del burro numero ${d.n}` : `Scrivimi una frase gentile per il collega numero ${d.n}` }], stream }), headers: { authorization: `Bearer ${k.chiave}`, 'x-real-ip': `h${d.n}` } }));
  while (inApertura.includes(d.n)) await pausa(1); libera(); const r = await p; d.stato = r.status; return { d, r };
}
const annulla = async (k: Chiave, s = altre[1]) => String((await s.rpc('annulla_chiave', { p_utente: k.utente, p_id: k.id })).corpo);
async function annullaFino(k: Chiave, s = altre[1]) { k.chiesta = performance.now(); for (;;) { const v = await annulla(k, s); if (v === 'confermata') break; expect(v).toBe('attesa'); await pausa(20); } k.confermata = performance.now(); }
const consumati = async () => Object.fromEntries((await occhio.sql(`select modello||' '||richieste_giorno from uso_modelli where modello not like 'fornitore:%'`)).split('\n').filter(Boolean).map((x) => [x.split(' ')[0], Number(x.split(' ')[1])]));

it.skipIf(!PG)('due sessioni e una barriera: il sì è già scritto, la risposta non è ancora arrivata', async () => {
  for (const passo of ['prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api']) for (const stream of [false, true]) {
    const k = await crea(await persona()) as Chiave; const visti: string[] = [];
    dopo = async (n) => { if (n !== passo || visti.length) return; visti.push(await annulla(k)); for (const q of ["interval '11 minutes'", "interval '90 days'", "interval '-5 days'"]) { await altre[2].sql(`update turni_api set visto_il=clock_timestamp()-${q} where utente='${k.utente}'`); visti.push(await annulla(k)); } };
    const { d, r } = await chiedi(k, stream, passo === 'prenota_ricerca_chiave'); await r.text();
    // Un orologio del database avanti di minuti o mesi non conferma nulla: conferma solo il server, quando ha finito.
    expect(visti, passo).toEqual(['attesa', 'muta', 'muta', 'attesa']); expect(d.uscite.length, passo).toBe(passo === 'chiudi_api' ? 1 : 0); if (passo !== 'chiudi_api') expect(r.status).toBe(401); expect(await annulla(k), passo).toBe('confermata'); expect(d.richieste).toBeLessThanOrEqual(10);
  }
}, 60_000);

it.skipIf(!PG)('stesse persone, più chiavi, quote vere: dopo la conferma non esce nulla e ogni conto torna, domanda per domanda', async () => {
  ritardo = () => (Math.random() < 0.2 ? caso(300) : caso(15)); attesaAi = () => (Math.random() < 0.05 ? 3_000 : caso(250));
  const P = 6, persone = await Promise.all([...Array(P)].map(persona)), prima = await consumati(), guai: string[] = [], tutte: { k: Chiave; d: Domanda }[] = []; let annullate = 0; const concessi: Record<string, number> = {};
  dopo = (n, _, v) => { const id = n === 'prenota_modello_chiave' && v && v !== 'annullata' ? v : n === 'prenota_ricerca_chiave' ? v?.id : null; if (id) concessi[id] = (concessi[id] ?? 0) + 1; };
  // Chi guarda non tocca nulla: legge soltanto quanti turni sono aperti, mentre tutto il resto si muove.
  let guarda = true, letture = 0; const osserva = (async () => { while (guarda) { const x = await occhio.sql(`select count(*) from chiavi_api k where k.annullata_il is not null and not exists (select 1 from turni_api t where t.chiave=k.id and not t.finito) and k.annullata_il < clock_timestamp() - interval '5 seconds'`); if (x !== '0') guai.push('annullata da tempo, senza turni e non confermata'); letture++; await pausa(25); } })();
  await Promise.all(persone.map(async (u, i) => {
    for (let g = 0; g < 4; g++) { const chiavi = (await Promise.all([crea(u, altre[i % 4]), crea(u, altre[(i + 1) % 4])])) as Chiave[]; expect(chiavi.every((k) => typeof k === 'object')).toBe(true);
      await Promise.all([...chiavi.map(async (k) => { await pausa(caso(1_800)); annullate++; await annullaFino(k, altre[(i + 2) % 4]); }), ...[...Array(5)].map(async (_, j) => { await pausa(caso(250)); const k = chiavi[j % 2], { d, r } = await chiedi(k, j % 2 === 0, j === 3); tutte.push({ k, d }); if (j === 4) { await pausa(caso(600)); if (Math.random() < 0.5) { await r.body?.cancel(); return; } } await r.text().catch(() => ''); })]); }
  })); guarda = false; await osserva;
  for (const { k, d } of tutte) {
    if (d.invii.some((x) => x > k.confermata)) guai.push(`${d.n}: invio dopo la conferma`); if (d.uscite.some((x) => x > k.confermata)) guai.push(`${d.n}: consegna dopo la conferma`);
    if (d.invii.filter((x) => x > k.chiesta).length > 1) guai.push(`${d.n}: più di un invio dopo la richiesta`); if (d.uscite.length > 1 || (d.uscite.length && !d.si)) guai.push(`${d.n}: consegna senza un sì`); if (d.richieste > 10) guai.push(`${d.n}: ${d.richieste} richieste`);
  }
  // Ogni turno accanto alla sua domanda e alla sua riga dell'uso, anche se la riga mancasse.
  const righe = (await occhio.sql(`select concat_ws(' ',t.id,t.utente,t.secondi,t.chiuso,t.finito,coalesce(u.secondi,-1)) from turni_api t left join uso_giornaliero u on u.utente=t.utente and u.giorno=t.giorno where t.utente in (${persone.map((x) => `'${x}'`).join(',')})`)).split('\n').filter(Boolean).map((x) => x.split(' '));
  for (const u of persone) { const mie = righe.filter((r) => r[1] === u), attesi = mie.reduce((n, r) => n + (domande.get(daTurno.get(r[0])!)!.si ? 30 : 0), 0); if (mie.some((r) => r[3] !== 't' || r[4] !== 't')) guai.push('turno rimasto aperto'); if (mie.some((r) => Number(r[5]) !== attesi)) guai.push(`conti: attesi ${attesi}, trovati ${mie[0]?.[5]}`); }
  if (righe.length !== tutte.filter((x) => x.d.richieste > 1).length) guai.push(`turni ${righe.length}, domande entrate ${tutte.filter((x) => x.d.richieste > 1).length}`);
  // Le quote: ciò che il database ha contato è ciò che ha concesso, e nessun modello supera il suo limite.
  const ora = await consumati(); for (const [id, n] of Object.entries(ora)) { if (n - (prima[id] ?? 0) !== (concessi[id] ?? 0)) guai.push(`quota ${id}: contate ${n - (prima[id] ?? 0)}, concesse ${concessi[id] ?? 0}`); const m = MODELLI.find((x) => x.id === id); if (m && n > m.giorno) guai.push(`quota ${id} superata: ${n} su ${m.giorno}`); }
  const c = (f: (d: Domanda) => boolean) => tutte.filter((x) => f(x.d)).length;
  process.stderr.write(`\nPostgreSQL, ${P} persone, ${annullate} chiavi annullate, ${tutte.length} domande: uscite ${c((d) => d.uscite.length > 0)}, fermate 401 ${c((d) => d.stato === 401)}, quote finite 503 ${c((d) => d.stato === 503)}, invii ${tutte.reduce((n, x) => n + x.d.invii.length, 0)}, massimo ${Math.max(...tutte.map((x) => x.d.richieste))} richieste, ${letture} letture dell'osservatore, guai ${guai.length}\n`);
  expect(guai).toEqual([]); expect(c((d) => d.uscite.length > 0)).toBeGreaterThan(5); expect(c((d) => d.stato === 401)).toBeGreaterThan(10);
}, 180_000);

it.skipIf(!PG)('eliminazione dell’account mentre altri creano chiavi e fanno domande', async () => {
  const guai: string[] = []; let eliminati = 0, rimandati = 0, respinte = 0, create = 0; attesaAi = () => caso(60);
  await Promise.all([...Array(12)].map(async (_, i) => {
    const u = await persona(), chiavi: Chiave[] = [await crea(u) as Chiave], mie: Domanda[] = []; let fine = Infinity, avviata = Infinity, vai = true;
    const nasci = async () => { while (vai) { const k = await crea(u, altre[i % 4]).catch(() => 'errore'); if (typeof k === 'object') { create++; chiavi.push(k); if (performance.now() > fine) guai.push('chiave nata dopo'); } else if (k === 'eliminazione') respinte++; await pausa(caso(25)); } };
    const usa = async () => { while (vai) { const { d, r } = await chiedi(chiavi[Math.floor(caso(chiavi.length))], Math.random() < 0.5); mie.push(d); await pausa(caso(80)); await r.text().catch(() => ''); } };
    const lavori = [nasci(), usa(), usa()]; await pausa(caso(400));
    for (let t = 0; t < 200; t++) { const e = await eliminaDi(u, async () => { avviata = performance.now(); await pausa(caso(200)); await altre[3].sql(`delete from auth.users where id='${u}'`); return Response.json({}); }); if (!e) { fine = performance.now(); eliminati++; break; } rimandati++; await pausa(15); }
    await pausa(300); vai = false; await Promise.all(lavori); if (fine === Infinity) guai.push('mai eliminato');
    for (const d of mie) { if (d.invii.some((x) => x > avviata)) guai.push('invio mentre Auth eliminava'); if (d.uscite.some((x) => x > avviata)) guai.push('consegna mentre Auth eliminava'); }
  }));
  const resti = await occhio.sql(`select (select count(*) from eliminazioni_account e where not exists (select 1 from auth.users u where u.id=e.utente))`);
  process.stderr.write(`\nPostgreSQL, eliminazioni: ${eliminati} su 12, rimandate ${rimandati}, chiavi create ${create}, respinte ${respinte}, guai ${guai.length}\n`);
  expect(guai).toEqual([]); expect(eliminati).toBe(12); expect(respinte).toBeGreaterThan(5); expect(resti).toBe('0');
}, 120_000);
const cancella = new Map<string, () => Promise<Response>>();
/** Vero = rimandata o non riuscita. */
async function eliminaDi(u: string, come: () => Promise<Response>): Promise<boolean> { cancella.set(u, come); auth = (id) => cancella.get(id)!(); return eliminaUtente(u).then(() => false, () => true); }
