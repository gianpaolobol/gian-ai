// Percorso completo in Chrome sulla build web: npm run test:e2e
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { server, stato } from './finto.mjs';

const pubbliche = { EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:9999', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prova' };
const segreti = { SUPABASE_SECRET_KEY: 'sb_secret_prova', GROQ_API_KEY: 'chiave-groq-prova', MISTRAL_API_KEY: 'chiave-mistral-prova', FORNITORI_GRATUITI_VERIFICATI: ['groq', 'mistral'].map((n) => `${n}:${new Date().toISOString().slice(0, 10)}`).join(',') };
const env = { ...process.env, ...pubbliche, ...segreti, EXPO_OFFLINE: '1', CI: '1' };
if (!process.argv.includes('--senza-build')) execFileSync('npx', ['expo', 'export', '--platform', 'web'], { env, stdio: 'ignore' });

// Nessun segreto e nessun codice server nei file scaricati dal browser
for (const f of readdirSync('dist/client', { recursive: true, withFileTypes: true })) {
  if (!f.isFile() || !/\.(js|html|json|map)$/.test(f.name)) continue;
  const t = readFileSync(path.join(f.parentPath, f.name), 'utf8');
  for (const s of [...Object.values(segreti), 'GROQ_API_KEY', 'SUPABASE_SECRET_KEY', 'api.groq.com']) assert(!t.includes(s), `${s} in ${f.name}`);
}

mkdirSync('dist/prove', { recursive: true });
server.listen(9999);
const app = spawn('npx', ['expo', 'serve', '--port', '8099'], { env: { ...env, NODE_OPTIONS: `--import ${path.resolve('tests/e2e/dirotta.mjs')}` }, stdio: 'pipe', detached: true });
let registro = ''; app.stdout.on('data', (d) => (registro += d)); app.stderr.on('data', (d) => (registro += d));
const URL_APP = 'http://localhost:8099';
for (let i = 0; i < 60; i++) { if (await fetch(URL_APP).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, locale: 'it-IT', permissions: ['microphone'] });
const p = await ctx.newPage();
const errori = []; p.on('pageerror', (e) => errori.push(e.message)); p.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
const foto = (n) => p.screenshot({ path: `dist/prove/${n}.png` });
const passo = (t) => console.log('ok ', t);
try {
  for (const via of ['chat', 'trascrivi', 'voce', 'diagnosi']) assert.equal((await fetch(`${URL_APP}/api/${via}`, { method: 'POST', body: '{}' })).status, 401);
  passo('API chiuse senza accesso');

  await p.goto(URL_APP); await p.getByRole('button', { name: 'Inizia' }).waitFor(); await p.waitForTimeout(400); await foto('1-benvenuto');
  await p.getByRole('button', { name: 'Inizia' }).click();
  await p.getByLabel('Email').fill('prova@esempio.it'); await foto('2-accesso');
  await p.getByRole('button', { name: 'Invia codice' }).click();
  await p.getByLabel('Codice').fill('000000'); await p.getByRole('button', { name: 'Entra' }).click();
  await p.getByText('Codice errato o scaduto').waitFor(); await foto('3-codice');
  await p.getByLabel('Codice').fill('123456'); await p.getByRole('button', { name: 'Entra' }).click();
  await p.getByText('Da dove partiamo?').waitFor(); await p.waitForTimeout(500); await foto('4-chat-vuota');
  passo('accesso con codice');

  await p.getByLabel('Messaggio').fill('Scrivi una mail di sollecito gentile e valuta il tono');
  await p.getByRole('button', { name: 'Invia' }).click();
  await p.getByRole('button', { name: 'Interrompi' }).waitFor(); await p.waitForTimeout(300); await foto('5-attesa');
  await p.getByText('Qwen 3.8 27B · Groq').waitFor(); await p.waitForTimeout(400); await foto('6-risposta');
  assert.deepEqual(stato.chiamate, ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b']); assert.equal(stato.pause['groq-120b'], 90);
  passo('429 sul primo modello, risponde il secondo');

  await p.reload(); await p.getByLabel('Apri cronologia').click(); await p.getByText('Scrivi una mail di sollecito').first().waitFor(); await p.waitForTimeout(350); await foto('7-cronologia');
  await p.getByRole('button', { name: 'Scrivi una mail di sollecito gentile e valuta il tono', exact: true }).click(); await p.getByText('Qwen 3.8 27B · Groq').waitFor();
  passo('cronologia ritrovata dopo il ricaricamento');

  await p.getByRole('button', { name: /^Modello:/ }).click(); await p.getByText('GPT-OSS 20B').waitFor(); assert.equal(await p.getByText('Mistral Small').count(), 0); await p.waitForTimeout(350); await foto('8-modelli');
  await p.getByLabel('Chiudi', { exact: true }).click({ position: { x: 100, y: 80 } });
  passo('senza consenso niente modelli che addestrano');

  stato.tuttiEsauriti = true; const prima = stato.uso;
  await p.getByLabel('Messaggio').fill('Ancora una'); await p.getByRole('button', { name: 'Invia' }).click();
  await p.getByText('tutti occupati o esauriti').waitFor(); await foto('9-esaurito'); assert.equal(stato.uso, prima);
  stato.tuttiEsauriti = false; stato.pause = {};
  await p.getByRole('button', { name: 'Riprova' }).click(); await p.getByText('tutti occupati').waitFor({ state: 'detached' }); await p.getByRole('button', { name: 'Parla con Gian AI' }).waitFor();
  passo('esaurimento spiegato, uso rimborsato, Riprova funziona');

  await p.getByRole('button', { name: 'Parla con Gian AI' }).click(); await p.getByText('Tocca la sfera e parla').waitFor(); await p.waitForTimeout(400); await foto('10-voce');
  await p.getByRole('button', { name: 'Tocca la sfera e parla' }).click(); await p.getByText('Ti ascolto').waitFor(); await p.waitForTimeout(900); await foto('11-ascolto');
  if (await p.getByRole('button', { name: /Ti ascolto/ }).count()) await p.getByRole('button', { name: /Ti ascolto/ }).click({ timeout: 2000 }).catch(() => {});
  await p.getByText('Di solito fa freddo').waitFor(); await foto('12-risposta-voce'); assert(stato.chiamate.includes('whisper'));
  passo('domanda a voce, trascrizione, risposta');

  await p.getByRole('button', { name: 'Torna alla chat' }).click(); await p.waitForURL('**/chat'); await p.getByRole('button', { name: 'Parla con Gian AI' }).waitFor();
  await p.goto(`${URL_APP}/impostazioni`); await p.getByText('piano Free').waitFor(); await foto('13-impostazioni');
  assert.equal(await p.getByText('Collaudo dei fornitori').count(), 0);
  await p.goto(`${URL_APP}/abbonamenti`); await p.getByText('Il tuo piano').waitFor(); await foto('14-piani');
  passo('impostazioni e piani');

  await p.setViewportSize({ width: 1280, height: 800 }); await p.goto(`${URL_APP}/chat`); await p.getByRole('button', { name: 'Scrivi una mail di sollecito gentile e valuta il tono', exact: true }).click(); await p.getByText('Qwen 3.8 27B · Groq').first().waitFor(); await p.waitForTimeout(500); await foto('15-computer');
  await p.goto(`${URL_APP}/impostazioni`); await p.getByRole('button', { name: 'Elimina account' }).click(); await p.getByRole('button', { name: 'Elimina definitivamente' }).click();
  await p.getByText('Accedi a Gian AI').waitFor(); assert(stato.eliminato);
  passo('eliminazione account');
  assert(!/sollecito|chiave-/.test(registro), 'testi o chiavi nel registro del server');
  const gravi = errori.filter((e) => !/status of (401|403|429|503)/.test(e)); if (gravi.length) console.log('errori console:', gravi);
  assert.equal(gravi.length, 0);
} catch (e) { await foto('errore'); console.error(e); console.error(errori, registro.slice(-1500)); process.exitCode = 1; }
await browser.close(); try { process.kill(-app.pid); } catch {} server.close(); server.closeAllConnections();
