// Supabase intero e isolato (PostgreSQL, Auth, API vere), app vera in due copie, AI finte. Solo dati inventati, nessuna chiave reale.
// Gira nel workflow «Prova Supabase». Serve: supabase già acceso, `vecchia/` con la versione online di oggi (facoltativa).
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';

const stato = Object.fromEntries(readFileSync(process.env.STATO_SUPABASE, 'utf8').split('\n').map((r) => /^(\w+)="?(.*?)"?$/.exec(r)).filter(Boolean).map((m) => [m[1], m[2]]));
const API = stato.API_URL.replace('127.0.0.1', 'localhost'), PUBBLICA = stato.PUBLISHABLE_KEY || stato.ANON_KEY, SEGRETA = stato.SECRET_KEY || stato.SERVICE_ROLE_KEY;
assert(/^http:\/\/localhost:/.test(API) && /@(127\.0\.0\.1|localhost):/.test(stato.DB_URL), 'si prova solo su un Supabase locale');
const sql = (q) => execFileSync('psql', [stato.DB_URL, '-v', 'ON_ERROR_STOP=1', '-qAt'], { input: q, encoding: 'utf8' }).trim();
const file = (f) => readFileSync(`server/supabase/${f}`, 'utf8'), pausa = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const passo = (t) => { n++; console.log('ok ', t); };

// AI finte: rispondono dopo `attesa`, e contano. Ogni altro indirizzo è un errore.
let attesa = 0, stato402 = false; const chieste = [];
createServer(async (req, res) => {
  const p = []; for await (const x of req) p.push(x); const corpo = Buffer.concat(p).toString(); chieste.push({ via: req.url, corpo });
  const dai = (v, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(v)); };
  if (stato402) return dai({ error: { message: 'payment required' } }, 402);
  if (!/completions$|\/run\//.test(req.url)) return dai({}, 404);
  await pausa(attesa); dai({ choices: [{ message: { content: 'Ti consiglio poche righe cortesi, con un ringraziamento sincero e un saluto.' }, finish_reason: 'stop' }] });
}).listen(9999);

const oggi = new Date().toISOString().slice(0, 10);
const ambiente = { ...process.env, EXPO_PUBLIC_SUPABASE_URL: API, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBBLICA, SUPABASE_SECRET_KEY: SEGRETA, GROQ_API_KEY: 'finta', CLOUDFLARE_TOKEN: 'finta', CLOUDFLARE_ACCOUNT_ID: '0'.repeat(32), PROPRIETARIO_EMAIL: 'padrone@prova.it', EMAIL_AUTORIZZATE: '', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'cloudflare', 'cloudflare:data'].map((x) => `${x}:${oggi}`).join(','), EXPO_OFFLINE: '1', CI: '1', NODE_OPTIONS: `--import ${path.resolve('tests/e2e/dirotta.mjs')}` };
const processi = []; let registro = '';
async function avvia(cartella, porta) {
  const p = spawn('npx', ['expo', 'serve', '--port', String(porta)], { cwd: cartella, env: ambiente, stdio: 'pipe', detached: true }); processi.push(p);
  p.stdout.on('data', (d) => (registro += d)); p.stderr.on('data', (d) => (registro += d));
  for (let i = 0; i < 120; i++) { if (await fetch(`http://localhost:${porta}`).then((r) => r.ok, () => false)) return `http://localhost:${porta}`; await pausa(500); } throw new Error('app non partita');
}
const auth = async (via, corpo, token) => { const r = await fetch(`${API}/auth/v1/${via}`, { method: 'POST', headers: { apikey: PUBBLICA, 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(corpo) }); return { stato: r.status, ...(await r.json().catch(() => ({}))) }; };
const entra = async (email) => { const r = await auth('signup', { email, password: 'inventata-123' }); assert(r.access_token, `registrazione di ${email}: ${r.stato} ${r.msg ?? ''}`); return { email, id: r.user.id, token: r.access_token }; };
/** Come l'app: il database con il lasciapassare della persona. */
const db = async (chi, via, o = {}) => { const r = await fetch(`${API}/rest/v1/${via}`, { ...o, headers: { apikey: PUBBLICA, ...(chi ? { authorization: `Bearer ${chi.token}` } : {}), 'content-type': 'application/json', prefer: 'return=representation', ...o.headers }, body: o.corpo && JSON.stringify(o.corpo) }); return { stato: r.status, corpo: await r.json().catch(() => null) }; };
const app = async (base, chi, via, metodo = 'GET', corpo, signal) => { const r = await fetch(`${base}/api/${via}`, { method: metodo, signal, headers: { authorization: `Bearer ${chi.token ?? chi}`, 'content-type': 'application/json' }, body: corpo && JSON.stringify(corpo) }), t = await r.text(); let v = null; try { v = JSON.parse(t); } catch { /* a pezzi */ } return { stato: r.status, corpo: v, testo: t }; };
const chat = (base, chi, testo = 'Scrivimi una frase gentile per un collega', signal) => app(base, chi, 'chat', 'POST', { messaggi: [{ ruolo: 'user', testo }], memoria: false, web: false, riservata: false }, signal);
const aperti = () => Number(sql('select count(*) from turni_api where not finito'));
const finche = async (f, t, ms = 20_000) => { const da = Date.now(); while (!(await f())) { if (Date.now() - da > ms) throw new Error(`tempo scaduto: ${t}`); await pausa(100); } return Date.now() - da; };

try {
  // Il database com'è online oggi: dalla 0001 alla 0009, con lo stesso ruolo dell'SQL Editor.
  for (const f of readdirSync('server/supabase/migrations').sort().filter((x) => x < '0010')) sql(file(`migrations/${f}`));
  sql("insert into inviti (email, proprietario) values ('padrone@prova.it', true), ('ada@prova.it', false), ('bea@prova.it', false) on conflict (email) do update set proprietario = excluded.proprietario; update impostazioni set max_richieste_minuto_utente = 1000, max_richieste_giorno = 10000");
  const intruso = await auth('signup', { email: 'intruso@prova.it', password: 'inventata-123' }); assert(!intruso.access_token && intruso.stato >= 400, 'senza invito è entrato'); assert.equal(sql("select count(*) from auth.users where email = 'intruso@prova.it'"), '0');
  passo('Auth vera: senza invito l’account non nasce');
  const G = await entra('padrone@prova.it'), A = await entra('ada@prova.it'), B = await entra('bea@prova.it');
  const semina = async (chi) => { const c = (await db(chi, 'conversazioni', { method: 'POST', corpo: { titolo: `chat di ${chi.email}` } })).corpo[0]; await db(chi, 'messaggi', { method: 'POST', corpo: { conversazione: c.id, ruolo: 'user', testo: `segreto di ${chi.email}` } }); const r = await db(chi, 'ricordi', { method: 'POST', corpo: { testo: `ricordo di ${chi.email}` } }); assert.equal(r.stato, 201); return c.id; };
  const CA = await semina(A), CB = await semina(B); await semina(G);

  const vecchia = existsSync('vecchia/dist') ? await avvia('vecchia', 8097) : null;
  if (vecchia) { const r = await chat(vecchia, A); assert.equal(r.stato, 200, r.testo); passo('la versione online di oggi risponde, prima della migrazione'); }

  // Come in docs/RILASCIO.md: una transazione sola, poi la verifica. L'API non viene avvisata a mano.
  sql(`begin;\n${['rilascio/copia-0011.sql', ...readdirSync('server/supabase/migrations').sort().filter((x) => x >= '0010' && x < '0012').map((x) => `migrations/${x}`), 'rilascio/controllo-0011.sql'].map(file).join('\n')}\ncommit;`);
  const conServer = (via, corpo) => fetch(`${API}/rest/v1/rpc/${via}`, { method: 'POST', headers: { apikey: SEGRETA, 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  const ms = await finche(async () => { const r = await conServer('apri_lavoro', { p_utente: A.id, p_turno: crypto.randomUUID() }); return r.status === 200 && (await r.text()) === '"ok"'; }, 'l’API non vede apri_lavoro'); sql("delete from turni_api");
  const v = sql(file('rilascio/verifica-0011.sql')).split('\n').filter(Boolean); assert.equal(v.length, 5); assert(v.every((r) => r.endsWith('|t')), v.join(' / '));
  passo(`migrazione in una transazione, cinque righe vere, funzioni nuove visibili dall’API dopo ${ms} ms`);
  const c5 = await conServer('cambia_consenso', { p_utente: A.id, p_concedi: ['web'], p_togli: [], p_versione: 2, p_base: [] }), c4 = await conServer('cambia_consenso', { p_utente: A.id, p_concedi: ['voce'], p_togli: [], p_versione: 2 }); assert.deepEqual([c5.status, c4.status], [200, 200], `${await c5.text()} ${await c4.text()}`);
  passo('cambia_consenso: l’API distingue la firma nuova e quella vecchia');
  if (vecchia) { const r = await chat(vecchia, A); assert.equal(r.stato, 200, r.testo); passo('fra migrazione e pubblicazione la versione di oggi continua a rispondere'); }

  // Solo le firme disponibili nel ramo, dopo aver verificato la base 0011.
  const nuove = readdirSync('server/supabase/migrations').filter(x => /^001[456]_.*\.sql$/.test(x)).sort();
  for (const f of nuove) {
    sql(file('migrations/' + f));
    const [via, dati] = {
      '0014': ['apri_lavoro', { p_utente: A.id, p_turno: crypto.randomUUID(), p_messaggio: -1, p_impronta: 'test' }],
      '0015': ['apri_chiave', { p_turno: crypto.randomUUID(), p_impronta: '0'.repeat(64), p_massimo: 1, p_secondi: 1, p_argomento: 'cultura', p_versione: 2 }],
      '0016': ['prenota_modello', { p_utente: A.id, p_candidati: [], p_pause: {}, p_consenso: ['inesistente'] }],
    }[f.slice(0, 4)];
    await finche(async () => { const r = await conServer(via, dati); await r.text(); return r.ok; }, 'firma non disponibile ' + f);
  }

  // [Codex] Verifica il percorso usato dalle schede sulla vera API locale.
  sql(file('migrations/0017_progetti.sql'));
  await finche(async () => (await db(A, 'progetti?select=id')).stato === 200, 'schede non disponibili');
  const campi = 'select=id,nome,note,versione';
  const creata = await db(A, 'progetti?' + campi, { method: 'POST', corpo: { nome: 'Mobile', note: 'Prova' } });
  assert.equal(creata.stato, 201);
  const scheda = creata.corpo[0];
  assert.equal(scheda.versione, 1);
  const viaProgetto = 'progetti?' + campi + '&id=eq.' + scheda.id;
  assert.deepEqual((await db(B, viaProgetto)).corpo, []);
  const modifica = { method: 'PATCH', corpo: { note: 'Nuove misure' } };
  assert.deepEqual((await db(B, viaProgetto, modifica)).corpo, []);
  const esiti = await Promise.all([1, 2].map(() => db(A, viaProgetto + '&versione=eq.1', modifica)));
  assert.deepEqual(esiti.map(x => x.stato), [200, 200]);
  assert.deepEqual(esiti.flatMap(x => x.corpo).map(x => x.versione), [2]);
  assert.deepEqual((await db(A, viaProgetto + '&versione=eq.1', { method: 'DELETE' })).corpo, []);
  assert.equal((await db(A, viaProgetto + '&versione=eq.2', { method: 'DELETE' })).corpo.length, 1);
  sql(file('ritorno/0017.sql'));
  passo('progetti privati, una modifica su due concorrenti, eliminazione solo della versione attuale');

  // Due copie della versione nuova, sullo stesso database.
  const uno = await avvia('.', 8099), due = await avvia('.', 8098);
  for (const base of [uno, due]) for (const chi of [G, A, B]) { const r = await chat(base, chi); assert.equal(r.stato, 200, r.testo); }
  await finche(() => aperti() === 0, 'turni aperti'); passo('chat vera da due copie, per proprietario e due ospiti; turni tutti chiusi');
  for (const [chi, mia, altra] of [[A, CA, CB], [B, CB, CA]]) {
    for (const t of ['conversazioni', 'messaggi', 'ricordi']) { const r = await db(chi, `${t}?select=*`); assert.equal(r.stato, 200); assert(r.corpo.length > 0 && r.corpo.every((x) => x.utente === chi.id), t); }
    assert((await db(chi, 'messaggi', { method: 'POST', corpo: { conversazione: altra, ruolo: 'user', testo: 'x' } })).stato >= 400); assert.equal((await db(chi, `conversazioni?id=eq.${altra}`, { method: 'DELETE' })).corpo?.length ?? 0, 0);
    for (const t of ['chiavi_api', 'uso_api', 'turni_api', 'turni_rinunciati', 'eliminazioni_account', 'inviti', 'impostazioni']) for (const q of [chi, null]) assert((await db(q, `${t}?select=*`)).stato >= 400, t);
    for (const [f, a] of [['apri_lavoro', { p_utente: altra, p_turno: crypto.randomUUID() }], ['elenca_chiavi', { p_utente: G.id }], ['prepara_eliminazione', { p_utente: G.id, p_tentativo: crypto.randomUUID() }], ['fine_turno', { p_turno: crypto.randomUUID() }]]) assert((await db(chi, `rpc/${f}`, { method: 'POST', corpo: a })).stato >= 400, f);
    assert((await db(chi, 'messaggi?select=*', { headers: { 'accept-profile': 'riserva_0011' } })).stato >= 400);
    for (const [via, m, c] of [['chiavi', 'GET'], ['chiavi', 'POST', { nome: 'x' }], ['inviti', 'GET'], ['github', 'GET'], ['modifica', 'POST', { repo: 'gianpaolobol/x', modifiche: [], approvazione: 1 }], ['cantiere', 'POST', { azione: 'crea', nome: 'prova' }]]) assert.equal((await app(uno, chi, via, m, c)).stato, 403, via);
    void mia;
  }
  passo('due ospiti: ognuno vede e tocca solo il suo; tabelle, funzioni e rotte riservate chiuse');
  assert.equal((await app(uno, G, 'github')).stato, 503); passo('GitHub spento se l’interruttore manca');

  // Un programma: chiave creata su una copia, usata sull'altra, annullata mentre l'AI scrive.
  const programma = (base, chiave) => app(base, chiave, 'v1/chat/completions', 'POST', { messages: [{ role: 'user', content: 'Scrivimi una frase gentile per un collega' }] });
  assert.equal((await app(uno, G, 'consenso', 'POST', { concedi: ['groq', 'cloudflare'], versione: Number(/VERSIONE = (\d+)/.exec(readFileSync('src/lib/consenso.ts', 'utf8'))[1]) })).stato, 200);
  const nuova = await app(uno, G, 'chiavi', 'POST', { nome: 'prova' }); assert.equal(nuova.stato, 200, nuova.testo); const chiave = nuova.corpo.chiave, id = nuova.corpo.chiavi[0].id;
  { const r = await programma(due, chiave); assert.equal(r.stato, 200, r.testo); }
  attesa = 3_000; const corsa = programma(due, chiave); await finche(() => aperti() === 1, 'domanda non partita'); await pausa(700);
  let s = (await app(uno, G, 'chiavi', 'DELETE', { id })).corpo; assert.equal(s.stato, 'attesa'); assert.equal((await programma(due, chiave)).stato, 401);
  const interrotta = await corsa; assert.notEqual(interrotta.stato, 200, 'la risposta è uscita dopo l’annullamento'); await finche(async () => (s = (await app(uno, G, 'chiavi', 'DELETE', { id })).corpo).stato === 'confermata', 'annullamento');
  assert.equal((await programma(uno, chiave)).stato, 401); assert.equal(aperti(), 0); passo('chiave annullata da una copia mentre l’altra risponde: nulla esce, poi «annullata»');

  // L'app chiusa a metà risposta: il turno finisce lo stesso.
  const ferma = new AbortController(), persa = chat(uno, A, undefined, ferma.signal).catch(() => 'chiusa'); await finche(() => aperti() === 1, 'chat non partita'); ferma.abort(); assert.equal(await persa, 'chiusa'); await finche(() => aperti() === 0, 'turno rimasto aperto dopo la chiusura', 40_000); passo('app chiusa a metà: il turno si chiude da solo');

  // Account eliminato su una copia mentre l'altra risponde.
  const inCorso = chat(due, B); await finche(() => aperti() === 1, 'chat di B non partita'); let e; await finche(async () => (e = await app(uno, B, 'account', 'DELETE')).stato === 200, 'eliminazione', 40_000); await inCorso;
  assert.equal(sql(`select (select count(*) from auth.users where id='${B.id}') + (select count(*) from messaggi where utente='${B.id}') + (select count(*) from ricordi where utente='${B.id}') + (select count(*) from turni_api where utente='${B.id}')`), '0'); assert.notEqual((await chat(uno, B)).stato, 200); assert.equal((await db(A, 'ricordi?select=*')).corpo.length, 1);
  passo('account eliminato durante una risposta dell’altra copia: non resta nulla di suo, gli altri intatti');

  // Un fornitore che chiede soldi: ci si ferma, nessun altro indirizzo.
  attesa = 0; stato402 = true; const prima = chieste.length, r402 = await chat(uno, A); assert.notEqual(r402.stato, 200); assert(chieste.length > prima); stato402 = false; assert(!registro.includes('rete vietata')); passo('un fornitore che risponde «paga» non viene usato e non ne parte uno a pagamento');

  // La risposta «paga» ha messo in pausa i fornitori nel database, come deve: si toglie, e prima del ritorno si controlla che la versione di oggi risponda.
  assert(Number(sql('select count(*) from uso_modelli where pausa_fino > now()')) > 0); sql('update uso_modelli set pausa_fino = null');
  if (vecchia) { const r = await chat(vecchia, A); assert.equal(r.stato, 200, r.testo); }
  for (const f of nuove.reverse()) sql(file('ritorno/' + f.slice(0, 4) + '.sql'));
  for (const f of ['ritorno/0011.sql', 'ritorno/0010.sql']) sql(file(f)); if (vecchia) { let r; await finche(async () => (r = await chat(vecchia, A)).stato === 200, 'la versione vecchia dopo il ritorno').catch((x) => { throw new Error(`${x.message}: ${r?.stato} ${r?.testo}`); }); }
  passo('ritorno indietro' + (vecchia ? ': la versione di oggi risponde ancora' : '')); console.log(`${n} prove superate su un Supabase vero e isolato`);
} catch (e) { console.error(e); console.error(registro.replace(/sb_secret_\S+|eyJ\S+/g, '…').slice(-6_000)); process.exitCode = 1; } finally { for (const p of processi) try { process.kill(-p.pid); } catch { /* già fermo */ } setTimeout(() => process.exit(), 500); }
