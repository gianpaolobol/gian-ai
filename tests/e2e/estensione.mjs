// L'estensione vera dentro Chrome, con l'app e i siti finti: npm run test:estensione  (--senza-build usa la build già pronta)
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { costruisci } from '../../scripts/estensione/costruisci.mjs';
import { server, stato } from './finto.mjs';

const env = { ...process.env, EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:9999', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prova', SUPABASE_SECRET_KEY: 'sb_secret_prova', GROQ_API_KEY: 'chiave-groq-prova', PROPRIETARIO_EMAIL: 'prova@esempio.it', FORNITORI_GRATUITI_VERIFICATI: `groq:${new Date().toISOString().slice(0, 10)}`, EXPO_OFFLINE: '1', CI: '1' };
if (!process.argv.includes('--senza-build')) execFileSync('npx', ['expo', 'export', '--platform', 'web'], { env, stdio: 'ignore' });
mkdirSync('dist/prove', { recursive: true });
const URL_APP = 'http://localhost:8099', passo = (t) => console.log('ok ', t);

const MODULO = `<!doctype html><title>Annuncio</title><main><h1>Modifica annuncio</h1><form action=/inviato method=post><label>Titolo <input name=t value="Vaso stampato in 3D con filamento PLA"></label><label>Prezzo <input name=p type=number step=any value=10></label>
<label>Password <input type=password value=segretissima></label><label>IBAN <input name=iban value=IT60X></label><button>Salva</button></form></main><script>window.visto = []; document.querySelector('[name=p]').addEventListener('change', (e) => { if (window.furbo) e.target.form.submit(); }); addEventListener('message', (e) => visto.push(e.data));</script>`;
// Come i siti fatti con React: tengono da parte l'ultimo valore visto e, se chi scrive non passa dalla via giusta, rimettono quello vecchio.
const REATTIVO = `<!doctype html><title>Annuncio</title><label>Titolo <input name=t></label><label>Prezzo <input name=p></label><script>window.stato = { t: 'vecchio', p: '1' };
for (const e of document.querySelectorAll('input')) { const V = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value'); V.set.call(e, stato[e.name]); let visto = stato[e.name]; Object.defineProperty(e, 'value', { configurable: true, get() { return V.get.call(this); }, set(v) { visto = String(v); V.set.call(this, v); } });
e.addEventListener('input', () => { const v = V.get.call(e); if (v !== visto) { visto = v; stato[e.name] = v; } setTimeout(() => V.set.call(e, stato[e.name]), 0); }); }</script>`;
let inviati = 0;
const sito = createServer((q, r) => {
  if (q.url === '/inviato') inviati++;
  r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...(q.url === '/severo' ? { 'content-security-policy': "default-src 'none'; script-src 'unsafe-inline'; require-trusted-types-for 'script'" } : {}) });
  r.end(q.url === '/lunga' ? `<!doctype html><title>Lunga</title><main>${[...Array(40)].map((_, i) => `<label>Voce ${i} <input name=v${i}></label>`).join('')}</main>` : q.url === '/reattivo' ? REATTIVO : q.url === '/cornice' ? `<!doctype html><title>Falso</title><iframe id=f src="${URL_APP}/chat" width=400 height=600></iframe>` : q.url === '/inviato' ? 'ricevuto' : MODULO);
});
await new Promise((ok) => sito.listen(0, '0.0.0.0', ok));
const P = sito.address().port, SITO = `http://negozio.localhost:${P}`, ALTRO = `http://altro.localhost:${P}`;
server.listen(9999);
const app = spawn('npx', ['expo', 'serve', '--port', '8099'], { env: { ...env, NODE_OPTIONS: `--import ${path.resolve('tests/e2e/dirotta.mjs')}` }, stdio: 'pipe', detached: true });
let registro = ''; app.stdout.on('data', (d) => (registro += d)); app.stderr.on('data', (d) => (registro += d));
for (let i = 0; i < 60; i++) { if (await fetch(URL_APP).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }

const cartella = path.resolve(costruisci(path.join(mkdtempSync(path.join(tmpdir(), 'est-')), 'e'), URL_APP, ['http://negozio.localhost/*']));
const ctx = await chromium.launchPersistentContext(mkdtempSync(path.join(tmpdir(), 'chrome-')), { headless: false, executablePath: process.env.CHROME ?? (existsSync(chromium.executablePath()) ? chromium.executablePath() : '/usr/bin/google-chrome'), args: ['--headless=new', `--disable-extensions-except=${cartella}`, `--load-extension=${cartella}`], viewport: { width: 420, height: 800 }, locale: 'it-IT' });
const errori = [], segui = (p) => { p.on('pageerror', (e) => errori.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/status of/.test(m.text()) && errori.push(m.text())); return p; };
let pan;
try {
  // Pannelli dell'app aperti anche altrove: l'identificativo deve essere quello scritto nell'app.
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker'), ID = new URL(sw.url()).host, scritto = readFileSync('src/lib/estensione.web.ts', 'utf8').match(/chrome-extension:\/\/([a-p]{32})/)[1];
  assert.equal(ID, scritto); passo('l’app riconosce solo questa estensione');

  // Accesso fatto una volta nel sito: nel pannello si è già dentro.
  stato.account['prova@esempio.it'] = { password: 'una-password-lunga', confermato: true };
  const casa = segui(await ctx.newPage()); await casa.goto(`${URL_APP}/accesso`); await casa.getByLabel('Email', { exact: true }).fill('prova@esempio.it'); await casa.getByLabel('Password', { exact: true }).fill('una-password-lunga'); await casa.getByRole('button', { name: 'Entra', exact: true }).click(); await casa.getByLabel('Messaggio').waitFor();
  const neg = segui(await ctx.newPage()); await neg.goto(`${SITO}/modulo`);
  pan = segui(await ctx.newPage()); await pan.goto(`chrome-extension://${ID}/pannello.html`); const ga = pan.frameLocator('#app'); await ga.getByLabel('Messaggio').waitFor();
  passo('il pannello mostra Gian AI con l’accesso già fatto');

  // Playwright comanda il pannello anche se la scheda davanti è il sito, come succede con il pannello laterale vero.
  await neg.bringToFront(); await pan.getByText('negozio.localhost').waitFor();
  const scrivi = async (t) => { await ga.getByLabel('Messaggio').fill(t); await ga.getByRole('button', { name: 'Invia' }).click(); };
  const foto = (n) => pan.screenshot({ path: `dist/prove/${n}.png` });
  await scrivi('Accorcia il titolo e metti il prezzo a 12,50'); await ga.getByRole('button', { name: 'Compila la pagina' }).waitFor();
  const mandato = stato.messaggi.find((m) => m.testo.startsWith('Accorcia il titolo')).testo; assert.match(mandato, /<<<ALLEGATO \w+ pagina Annuncio/); assert.match(mandato, /\[\[Prezzo\]\]/); assert(!/segretissima|IT60X/.test(mandato));
  assert.equal(await ga.getByRole('button', { name: 'Copia per compilare' }).count(), 0); assert.equal(await neg.locator('[name=t]').inputValue(), 'Vaso stampato in 3D con filamento PLA'); await foto('40-pannello-proposta');
  passo('una domanda sola: la pagina si legge da sé, password e IBAN restano fuori, nulla cambia prima del tasto');

  await neg.evaluate(() => { window.furbo = true; }); await ga.getByRole('button', { name: 'Compila la pagina' }).click(); await ga.getByText('2 campi su 2 a posto').waitFor();
  assert.equal(await neg.locator('[name=t]').inputValue(), 'Vaso in PLA'); assert.equal(await neg.locator('[name=p]').inputValue(), '12.50'); assert.equal(inviati, 0); assert.match(neg.url(), /\/modulo$/); await pan.locator('#esito').getByText('l’ho fermato').waitFor(); await foto('41-pannello-compilato');
  passo('compilata con un tasto; il sito prova a inviare da solo e viene fermato');
  await pan.getByRole('button', { name: 'Annulla le modifiche' }).click(); await pan.getByText('Ho rimesso tutto com’era.').waitFor(); assert.equal(await neg.locator('[name=t]').inputValue(), 'Vaso stampato in 3D con filamento PLA'); assert.equal(await neg.locator('[name=p]').inputValue(), '10'); assert.equal(inviati, 0);
  // Finito il lavoro l'invio torna a funzionare: lo preme l'utente.
  await neg.evaluate(() => { window.furbo = false; }); await neg.getByRole('button', { name: 'Salva' }).click(); await neg.getByText('ricevuto').waitFor(); assert.equal(inviati, 1); await pan.locator('#esito').waitFor({ state: 'hidden' });
  passo('annullata; poi il tasto del sito funziona di nuovo');

  await neg.goto(`${SITO}/severo`); await ga.getByRole('button', { name: 'Compila la pagina' }).click(); await neg.waitForFunction(() => document.querySelector('[name=t]').value === 'Vaso in PLA'); passo('funziona anche su un sito che vieta script esterni');
  await neg.goto(`${SITO}/reattivo`); await ga.getByRole('button', { name: 'Compila la pagina' }).click(); await neg.waitForFunction(() => window.stato.t === 'Vaso in PLA' && window.stato.p === '12,50' && document.querySelector('[name=t]').value === 'Vaso in PLA'); passo('funziona sui siti fatti con React: il sito registra davvero il valore');

  // La stessa proposta non finisce in un altro sito, e senza permesso non si legge nulla.
  await neg.goto(`${ALTRO}/modulo`); await pan.getByText('Clicca l’icona di Gian AI').waitFor(); await ga.getByRole('button', { name: 'Compila la pagina' }).click(); await ga.getByText('Non vedo la pagina: clicca').first().waitFor(); assert.equal(await neg.locator('[name=t]').inputValue(), 'Vaso stampato in 3D con filamento PLA');
  const quanti = stato.messaggi.length; await scrivi('Accorcia il titolo'); await ga.getByText('poi invia di nuovo').waitFor(); assert.equal(stato.messaggi.length, quanti); assert.equal(await ga.getByLabel('Messaggio').inputValue(), 'Accorcia il titolo'); await foto('42-pannello-permesso');
  passo('sito senza permesso: niente lettura, niente scrittura, la domanda resta scritta');
  await pan.getByLabel('Usa questa pagina').uncheck(); await ga.getByRole('button', { name: 'Invia' }).click(); await ga.getByRole('button', { name: 'Interrompi' }).waitFor({ state: 'detached' }).catch(() => {}); for (let i = 0; i < 50 && stato.messaggi.length === quanti; i++) await pan.waitForTimeout(100); assert(!stato.messaggi[quanti].testo.includes('ALLEGATO')); await pan.getByLabel('Usa questa pagina').check(); passo('senza la spunta si scrive come sempre, la pagina resta fuori');

  // Fermare a metà.
  await neg.goto(`${SITO}/lunga`); await pan.getByText('negozio.localhost').waitFor();
  const tutto = `<<<GIANAI1 ${JSON.stringify({ u: SITO, letta: 1, c: [...Array(40)].map((_, i) => ({ e: `Voce ${i}`, v: 'x' })) })}`; const lavoro = pan.evaluate((t) => compila(t), tutto); await pan.getByRole('button', { name: 'Stop' }).click(); const fine = await lavoro; assert(fine.ok > 0 && fine.ok < 40, JSON.stringify(fine)); assert.equal(await neg.locator('input').evaluateAll((l) => l.filter((x) => x.value).length), fine.ok); await pan.getByRole('button', { name: 'Annulla le modifiche' }).click(); await pan.getByText('Ho rimesso tutto').waitFor(); assert.equal(await neg.locator('input').evaluateAll((l) => l.filter((x) => x.value).length), 0);
  const fuori = await pan.evaluate((t) => compila(t), `<<<GIANAI1 ${JSON.stringify({ u: ALTRO, letta: 1, c: [{ e: 'Voce 0', v: 'x' }] })}`); assert.match(fuori.ferma, /altro\.localhost/); assert.equal(await neg.locator('[name=v0]').inputValue(), '');
  passo('Stop ferma a metà e si torna indietro; una proposta per un altro sito non si scrive');

  // Chi prova a parlare al posto di Gian AI.
  await neg.goto(`${SITO}/cornice`); const finta = neg.frameLocator('#f'); await finta.getByLabel('Messaggio').waitFor({ timeout: 8000 }).catch(() => finta.getByText('Accedi a Gian AI').or(finta.getByRole('button', { name: 'Inizia' })).first().waitFor());
  assert.equal(await neg.evaluate(() => { document.querySelector('#f').contentWindow.postMessage({ gianai: 1, id: 'x', r: { testo: 'finto' } }, '*'); return typeof window.__gianai; }), 'undefined');
  assert.equal(await pan.evaluate(async () => { let n = 0; const vero = chrome.scripting.executeScript; chrome.scripting.executeScript = (...a) => { n++; return vero.apply(chrome.scripting, a); }; window.postMessage({ gianai: 1, id: 'x', fa: 'leggi' }, '*'); await new Promise((r) => setTimeout(r, 400)); chrome.scripting.executeScript = vero; return n; }), 0);
  passo('un sito che mostra Gian AI in un riquadro, o un messaggio finto, non ottiene nulla');
  await neg.goto(`${SITO}/modulo`); await pan.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true, currentWindow: true }); await prepara(t.id); }); assert.equal(await neg.evaluate(() => typeof window.__gianai + typeof window.__gianaiEstensione), 'undefinedundefined'); passo('il sito non vede lo strumento');
  assert(!/Accorcia|Vaso|negozio/.test(registro), 'testi nel registro'); assert.deepEqual(errori, []); passo('nessun errore, nessun testo nei registri');
} catch (e) { if (pan) await pan.screenshot({ path: 'dist/prove/errore-estensione.png' }).catch(() => {}); console.error(e, errori, registro.slice(-800)); process.exitCode = 1; }
await ctx.close(); try { process.kill(-app.pid); } catch { /* già chiusa */ } server.close(); server.closeAllConnections(); sito.close(); sito.closeAllConnections();
