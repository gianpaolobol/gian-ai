// Uso intensivo con servizi finti: nessuna quota vera consumata. Imita i guasti del microfono visti su iPhone.
// Uso: node tests/e2e/stress.mjs [--senza-build]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { server, stato } from './finto.mjs';

const pubbliche = { EXPO_PUBLIC_SUPABASE_URL: 'http://localhost:9999', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_prova' };
const data = new Date().toISOString().slice(0, 10);
const env = { ...process.env, ...pubbliche, EXPO_OFFLINE: '1', CI: '1', SUPABASE_SECRET_KEY: 'sb_secret_prova', GROQ_API_KEY: 'g', OPENROUTER_APIKEY: 'o', PROPRIETARIO_EMAIL: 'prova@esempio.it', FORNITORI_GRATUITI_VERIFICATI: `groq:${data},openrouter:${data}` };
if (!process.argv.includes('--senza-build')) execFileSync('npx', ['expo', 'export', '--platform', 'web'], { env, stdio: 'ignore' });
const URL_APP = 'http://localhost:8098';
await new Promise((r) => server.listen(9999, r));
const app = spawn('npx', ['expo', 'serve', '--port', '8098'], { env: { ...env, NODE_OPTIONS: `--import ${new URL('./dirotta.mjs', import.meta.url)}` }, stdio: 'ignore', detached: true });
for (let i = 0; i < 60 && !(await fetch(URL_APP).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 500));

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, locale: 'it-IT', permissions: ['microphone'] });
await ctx.addInitScript(() => {
  speechSynthesis.speak = (u) => setTimeout(() => u.onend?.(new Event('end')), 30);
  const m = window.mic = { richieste: 0, tracce: [], contesti: [], sordo: false, accese: () => m.tracce.filter((t) => t.readyState === 'live').length };
  const vera = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { m.richieste++; const s = await vera(c); m.tracce.push(...s.getTracks()); return s; };
  const Vero = window.AudioContext;
  // «Interrotto» come su iPhone dopo una telefonata o il passaggio a un'altra app: non misura e non riparte.
  window.AudioContext = class extends Vero {
    constructor(...a) { super(...a); m.contesti.push(this); if (m.sordo) super.suspend(); }
    get state() { return m.sordo ? 'interrupted' : super.state; }
    resume() { return m.sordo ? Promise.reject(new Error('interrotto')) : super.resume(); }
  };
  m.assorda = async () => { for (const c of m.contesti) if (c.state !== 'closed') await c.suspend(); m.sordo = true; };
});
const p = await ctx.newPage(); p.setDefaultTimeout(9_000);
const errori = []; p.on('pageerror', (e) => errori.push(e.message));
const premi = (n) => p.getByRole('button', { name: n, exact: true }).click();
const esiti = [];
const prova = async (nome, f) => {
  const t = Date.now();
  try { const nota = await f(); esiti.push(true); console.log(`ok   ${nome}${nota ? ` — ${nota}` : ''} (${Date.now() - t} ms)`); }
  catch (e) { esiti.push(false); console.log(`GUASTO  ${nome}: ${String(e.message).split('\n')[0].slice(0, 200)}`); }
};
const casella = p.getByLabel('Messaggio'), detta = p.getByRole('button', { name: 'Registra la voce' }), ascolta = p.getByRole('status', { name: 'Ti ascolto' });
const pulita = async (via = 'chat') => { await p.goto(`${URL_APP}/${via}`); if (via === 'chat') await detta.waitFor(); };
const accese = () => p.evaluate(() => window.mic.accese());
const dettaUna = async (ms = 700) => {
  await casella.fill(''); await detta.click(); await ascolta.waitFor(); await p.waitForTimeout(ms);
  await premi('Ferma la registrazione'); await p.waitForFunction(() => document.querySelector('[aria-label=Messaggio]')?.value.startsWith('Che tempo fa'), null, { timeout: 6_000 });
};
try {
  stato.account['prova@esempio.it'] = { password: 'una-password-lunga', confermato: true };
  await p.goto(`${URL_APP}/accesso`); await p.getByLabel('Email', { exact: true }).fill('prova@esempio.it'); await p.getByLabel('Password', { exact: true }).fill('una-password-lunga'); await premi('Entra'); await casella.waitFor();

  await prova('30 dettature di fila', async () => {
    await pulita();
    for (let i = 0; i < 30; i++) await dettaUna();
    const r = await p.evaluate(() => window.mic.richieste); assert.equal(await accese(), 0, 'microfono rimasto acceso'); assert(r <= 30, `${r} richieste di microfono per 30 dettature`); return `${r} richieste`;
  });
  await prova('dettatura con il misuratore del volume fermo', async () => { await pulita(); await dettaUna(); await p.evaluate(() => window.mic.assorda()); for (let i = 0; i < 3; i++) await dettaUna(); });
  await prova('microfono interrotto dal telefono mentre si detta', async () => {
    await pulita(); await detta.click(); await ascolta.waitFor(); await p.waitForTimeout(1000);
    await p.evaluate(() => { for (const t of window.mic.tracce) { t.stop(); t.dispatchEvent(new Event('ended')); } });
    await p.waitForTimeout(600); const fermo = p.getByRole('button', { name: 'Ferma la registrazione' }); if (await fermo.count()) await fermo.click();
    await p.waitForFunction(() => document.querySelector('[aria-label=Messaggio]')?.value.startsWith('Che tempo fa'), null, { timeout: 6_000 });
    await dettaUna();
  });
  await prova('20 dettature annullate subito o cambiando chat', async () => {
    await pulita();
    for (let i = 0; i < 20; i++) {
      await detta.click(); if (i % 2) await ascolta.waitFor();
      await premi('Nuova chat'); await ascolta.waitFor({ state: 'detached' }); await detta.waitFor();
    }
    await p.waitForTimeout(700); assert.equal(await accese(), 0, 'microfono rimasto acceso'); await dettaUna();
  });
  await prova('uscita dalla conversazione a voce mentre ascolta', async () => {
    await pulita(); await premi('Conversazione a voce'); await p.waitForURL('**/voce');
    await p.getByRole('button', { name: 'Tocca la sfera e parla' }).click(); await p.getByText('Ti ascolto').waitFor();
    await premi('Torna alla chat'); await detta.waitFor(); await p.waitForTimeout(700);
    assert.equal(await accese(), 0, 'microfono rimasto acceso'); await dettaUna();
  });
  await prova('conversazione a voce, 12 domande di fila', async () => {
    await pulita('voce'); await p.getByRole('button', { name: 'Tocca la sfera e parla' }).click();
    for (let i = 0; i < 12; i++) {
      const prima = stato.chiamate.filter((c) => c === 'whisper').length;
      await p.getByText('Ti ascolto').waitFor(); await p.waitForTimeout(700); await p.getByRole('button', { name: /Ti ascolto/ }).click();
      for (let k = 0; k < 40 && stato.chiamate.filter((c) => c === 'whisper').length === prima; k++) await p.waitForTimeout(100);
    }
    await p.getByText('Ti ascolto').waitFor(); await premi('Torna alla chat'); await p.waitForTimeout(700); assert.equal(await accese(), 0, 'microfono rimasto acceso');
  });
  await prova('invio premuto più volte: una domanda sola', async () => {
    await pulita(); const prima = stato.messaggi.length; await casella.fill('Doppio tocco');
    await p.evaluate(() => { const b = document.querySelector('[aria-label=Invia]'); b.click(); b.click(); b.click(); });
    await p.waitForTimeout(3_500); assert.equal(stato.messaggi.slice(prima).filter((m) => m.testo === 'Doppio tocco').length, 1);
  });
  await prova('chat lunga: 40 domande di fila', async () => {
    await pulita(); const prima = stato.messaggi.length;
    for (let i = 0; i < 40; i++) { await casella.fill(`Domanda numero ${i}`); await premi('Invia'); await p.getByRole('button', { name: 'Interrompi' }).waitFor(); await p.getByRole('button', { name: 'Interrompi' }).waitFor({ state: 'detached' }); }
    assert.equal(stato.messaggi.length - prima, 80);
    const t = Date.now(); await casella.fill('x'.repeat(4_000)); assert(Date.now() - t < 1_500, 'casella lenta'); return '80 messaggi salvati';
  });
  await prova('15 cambi di chat mentre l’AI risponde', async () => {
    await pulita();
    for (let i = 0; i < 15; i++) { await casella.fill(`Volante ${i}`); await premi('Invia'); await p.waitForTimeout(120); await premi('Nuova chat'); }
    await p.waitForTimeout(2_000); assert.equal(await p.getByText(/Volante/).count(), 0, 'risposta finita nella chat sbagliata');
  });
  await prova('rete assente e ritorno', async () => {
    await pulita(); await ctx.setOffline(true); await casella.fill('Senza rete'); await premi('Invia'); await p.getByText('Connessione assente').waitFor();
    await detta.click(); await ascolta.waitFor(); await p.waitForTimeout(900); await premi('Ferma la registrazione'); await p.getByRole('button', { name: 'Riprova a trascrivere' }).waitFor();
    await ctx.setOffline(false); await premi('Riprova a trascrivere'); await p.waitForFunction(() => document.querySelector('[aria-label=Messaggio]')?.value.startsWith('Che tempo fa'));
  });
  await prova('server: 60 richieste insieme', async () => {
    const auth = await p.evaluate(() => Object.entries(localStorage).map(([, v]) => { try { return JSON.parse(v).access_token; } catch { return null; } }).find(Boolean));
    assert(auth, 'sessione non trovata');
    const r = await Promise.all(Array.from({ length: 60 }, (_, i) => fetch(`${URL_APP}/api/chat`, { method: 'POST', headers: { authorization: `Bearer ${auth}`, 'content-type': 'application/json' }, body: JSON.stringify({ messaggi: [{ ruolo: 'user', testo: `Prova ${i}` }], web: false, riservata: false }) }).then((x) => x.status)));
    assert(r.every((x) => x === 200), `stati: ${[...new Set(r)]}`);
  });
  await prova('nessun errore nella pagina', async () => assert.deepEqual([...new Set(errori)], []));
} catch (e) { esiti.push(false); console.log('INTERROTTA', e.message.slice(0, 300)); await p.screenshot({ path: 'dist/stress.png' }).catch(() => {}); }
finally { await browser.close(); server.close(); try { process.kill(-app.pid); } catch { /* già chiusa */ } }
console.log(`\n${esiti.filter(Boolean).length} superate su ${esiti.length}`);
process.exit(esiti.every(Boolean) ? 0 : 1);
