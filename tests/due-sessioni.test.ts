// @vitest-environment node
/**
 * API40D-1, 2 e 4 su PostgreSQL vero, con più sessioni indipendenti e il tempo vero: la rotta parla con il database attraverso otto connessioni,
 * chi annulla ne usa altre, le risposte arrivano in ritardo. Conta una cosa sola: dopo la conferma non esce nulla. Le AI sono finte.
 * Gira dentro `npm run test:sql`, sul database temporaneo.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/chat/completions+api';
import { VERSIONE } from '@/lib/consenso';
import { improntaChiave, nuovaChiave } from '@/server/esterna';
import { PG, Sessione } from './aiuti/psql';

const V = new Date().toISOString().slice(0, 10), pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));
let gruppo: Sessione[] = [], altre: Sessione[] = [], giro = 0;
type Storia = { chiave: string; utente: string; id: string; invii: number[]; richieste: number; conferma: number; chiesta: number; ritardi: () => number; ai: () => number };
const storie = new Map<number, Storia>(), daChiave = new Map<string, number>(), daTurno = new Map<string, number>();
beforeAll(async () => {
  if (!PG) return; gruppo = [...Array(8)].map(() => new Sessione()); altre = [...Array(4)].map(() => new Sessione());
  await gruppo[0].sql('update impostazioni set attivo=true, max_richieste_giorno=1000000, max_richieste_minuto_utente=1000, richieste=0');
});
afterAll(() => { for (const s of [...gruppo, ...altre]) s.chiudi(); });
beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const [k, v] of Object.entries({ EXPO_PUBLIC_SUPABASE_URL: 'http://db', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'p', SUPABASE_SECRET_KEY: 's', GROQ_API_KEY: 'g', CLOUDFLARE_TOKEN: 'c', CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), TAVILY_KEY: 't', DESTINATARI_RISERVATI: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data', 'tavily'].map((x) => `${x}:${V}`).join(',') })) vi.stubEnv(k, v);
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const a = JSON.parse(String(init.body)), nome = url.split('/').at(-1)!;
    if (url.startsWith('http://db')) {
      const n = daChiave.get(a.p_impronta) ?? daTurno.get(a.p_turno), st = storie.get(n!); if (st) { st.richieste++; await pausa(st.ritardi()); }
      const { stato, corpo } = await gruppo[giro++ % gruppo.length].rpc(nome, a); if (corpo?.turno) daTurno.set(corpo.turno, n!);
      // La transazione è finita, la risposta è ancora in viaggio.
      if (st) await pausa(st.ritardi()); return Response.json(corpo, { status: stato });
    }
    const n = Number(/numero (\d+)/.exec(String(init.body))![1]), st = storie.get(n)!; st.richieste++; st.invii.push(performance.now());
    await new Promise<void>((si, no) => { const t = setTimeout(si, st.ai()); init.signal!.addEventListener('abort', () => { clearTimeout(t); no(new Error('fermo')); }); });
    if (url.includes('tavily')) return Response.json({ results: [{ title: 'P', url: 'https://esempio.it/p', content: 'Testo della pagina trovata.' }] });
    return Math.random() < 0.3 ? Response.json({}, { status: 500 }) : Response.json({ choices: [{ message: { content: 'Ti consiglio di scrivere poche righe cortesi, con un ringraziamento sincero e un saluto.' }, finish_reason: 'stop' }] }, { headers: { 'x-ratelimit-limit-requests': '100' } });
  });
});
async function nasce(n: number, ritardi = () => 0, ai = () => 0): Promise<Storia> {
  const chiave = nuovaChiave(), impronta = await improntaChiave(chiave), utente = crypto.randomUUID(), s = altre[n % 4];
  await s.sql(`insert into auth.users values ('${utente}','u${n}@prova.it')`); await s.sql(`insert into inviti (email,proprietario) values ('u${n}@prova.it',true)`); await s.sql(`insert into consensi (utente,permessi,versione) values ('${utente}','{groq,cloudflare,web}',${VERSIONE})`);
  expect((await s.rpc('crea_chiave', { p_utente: utente, p_nome: 'x', p_impronta: impronta, p_coda: 'abcd', p_ricordi: false, p_web: true })).corpo).toBe('ok');
  const st: Storia = { chiave, utente, id: await s.sql(`select id from chiavi_api where impronta='${impronta}'`), invii: [], richieste: 0, conferma: Infinity, chiesta: Infinity, ritardi, ai }; storie.set(n, st); daChiave.set(impronta, n); return st;
}
const chiedi = (n: number, stream: boolean, cerca = false) => POST(new Request('http://app/', { method: 'POST', body: JSON.stringify({ messages: [{ role: 'user', content: cerca ? `Cerca sul web il prezzo del burro numero ${n}` : `Scrivimi una frase gentile per il collega numero ${n}` }], stream }), headers: { authorization: `Bearer ${storie.get(n)!.chiave}`, 'x-real-ip': `h${n}` } }));
const annulla = async (n: number) => Number((await altre[n % 4].rpc('annulla_chiave', { p_utente: storie.get(n)!.utente, p_id: storie.get(n)!.id })).corpo);
async function annullaFino(n: number) { const st = storie.get(n)!; st.chiesta = performance.now(); while (await annulla(n)) await pausa(100); st.conferma = performance.now(); }

it.skipIf(!PG)('due sessioni e una barriera: il sì è già scritto, la risposta non è ancora arrivata', async () => {
  for (const passo of ['prenota_modello_chiave', 'prenota_ricerca_chiave', 'chiudi_api']) for (const stream of [false, true]) {
    const n = 900_000 + storie.size; await nasce(n); const vero = globalThis.fetch; let attesa = -1, invii = -1;
    vi.stubGlobal('fetch', async (u: string, i: RequestInit) => { const r = await vero(u, i); if (u.endsWith(passo) && attesa < 0) { attesa = await annulla(n); invii = storie.get(n)!.invii.length; } return r; });
    const r = await chiedi(n, stream, passo === 'prenota_ricerca_chiave'), t = await r.text(); vi.stubGlobal('fetch', vero);
    // Non confermato finché l'invio o la consegna possono ancora avvenire. L'invio autorizzato è uno solo.
    expect(attesa, passo).toBeGreaterThan(0); expect(storie.get(n)!.invii.length - invii, passo).toBe(passo === 'chiudi_api' ? 0 : 1); expect(t.includes('cortesi'), passo).toBe(passo === 'chiudi_api' && r.status === 200);
    if (passo !== 'chiudi_api') { expect(r.status).toBe(401); expect(await annulla(n)).toBe(0); }
  }
}, 60_000);

it.skipIf(!PG)('duecento domande insieme, annullate a caso: dopo la conferma nessun invio e nessuna consegna', async () => {
  const caso = (max: number) => Math.random() * max, N = 200, guai: string[] = []; let uscite = 0, vietate = 0, dopoRichiesta = 0, massimo = 0; await Promise.all([...Array(N)].map((_, n) => nasce(n, () => (Math.random() < 0.3 ? caso(700) : caso(30)), () => (Math.random() < 0.05 ? 60_000 : caso(500)))));
  // Le quote gratuite sono poche: qui si azzerano, altrimenti dopo trenta domande non risponderebbe più nessuno.
  const libera = setInterval(() => { altre[0].sql('update uso_modelli set richieste_giorno=0, richieste_minuto=0, pausa_fino=null').catch(() => {}); }, 40);
  await Promise.all([...Array(N)].map(async (_, n) => {
    const st = storie.get(n)!, fine = n % 5 ? pausa(caso(3_000)).then(() => annullaFino(n)) : null, r = await chiedi(n, n % 2 === 0, n % 3 === 0); if (n % 4 === 1) await pausa(caso(16_000));
    const primaDiLeggere = performance.now(), t = await r.text().catch(() => ''), testo = t.includes('cortesi'); await fine;
    if (testo) uscite++; else vietate++; massimo = Math.max(massimo, st.richieste); dopoRichiesta += st.invii.filter((x) => x > st.chiesta).length;
    if (st.invii.some((x) => x > st.conferma)) guai.push(`${n}: invio ${st.invii.map((x) => Math.round(x - st.conferma))} ms dopo la conferma`);
    if (testo && primaDiLeggere > st.conferma) guai.push(`${n}: consegna dopo la conferma`); if (st.richieste > 10) guai.push(`${n}: ${st.richieste} richieste`);
  })); clearInterval(libera);
  // I conti tornano: 30 secondi a chi ha avuto risposta (o poteva averla), zero agli altri.
  const [aperti, strani] = (await gruppo[0].sql(`select count(*) filter (where not chiuso)||' '||count(*) filter (where chiuso and u.secondi not in (0,30)) from turni_api t join uso_giornaliero u on u.utente=t.utente and u.giorno=t.giorno`)).split(' ').map(Number);
  process.stderr.write(`\nPostgreSQL, ${N} domande insieme: consegnate ${uscite}, fermate ${vietate}, invii già autorizzati usciti fra richiesta e conferma ${dopoRichiesta}, massimo ${massimo} richieste, guai ${guai.length}\n`);
  expect(guai).toEqual([]); expect(uscite).toBeGreaterThan(20); expect(vietate).toBeGreaterThan(20); expect([aperti, strani]).toEqual([0, 0]);
}, 180_000);
