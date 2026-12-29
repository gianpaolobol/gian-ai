// Uso intensivo con servizi finti: nessuna quota vera consumata. Imita i guasti del microfono visti su iPhone.
// Uso: node tests/e2e/stress.mjs [--senza-build]
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { chromium } from 'playwright-core';
import { server, stato } from './finto.mjs';
// Qui si prova altro: i permessi sono già dati.
stato.consenso.permessi = ['groq', 'cloudflare', 'openrouter', 'web', 'voce', 'foto', 'immagini'];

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
  // Safari su iPhone non corregge da solo i salti del contenuto: qui si spegne la correzione di Chrome per vederli.
  addEventListener('DOMContentLoaded', () => { const c = document.createElement('style'); c.textContent = '*{overflow-anchor:none!important}'; document.head.append(c); });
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
  if (process.env.SOLO && !new RegExp(process.env.SOLO).test(nome)) return;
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
    // L'ultimo testo può restare nella casella: conta solo ciò che è finito fra i messaggi.
    await p.waitForTimeout(2_000); assert.equal(await p.getByText(/Volante/).and(p.locator(':not(textarea)')).count(), 0, 'risposta finita nella chat sbagliata');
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
  await prova('dettatura di 9 minuti, poi fermata da sola a 10 senza perdere nulla', async () => {
    const q = await ctx.newPage(); q.setDefaultTimeout(9_000); await q.clock.install(); await q.goto(`${URL_APP}/chat`); await q.getByLabel('Messaggio').fill('Inizio.');
    await q.getByRole('button', { name: 'Registra la voce' }).click(); await q.getByRole('status', { name: 'Ti ascolto' }).waitFor(); await q.waitForTimeout(800);
    await q.clock.runFor(9 * 60_000); assert.equal(await q.getByRole('status', { name: 'Ti ascolto' }).count(), 1, 'fermata prima del tempo'); await q.clock.runFor(61_000);
    await q.getByText('Registrazione di 10 minuti').waitFor(); assert.match(await q.getByLabel('Messaggio').inputValue(), /^Inizio\. Che tempo fa/);
    await q.getByLabel('Messaggio').press('Control+End'); await q.getByLabel('Messaggio').pressSequentially(' e scrivo'); assert.match(await q.getByLabel('Messaggio').inputValue(), /e scrivo$/); await q.close();
  });
  await prova('testo lunghissimo: 36.000 caratteri si inviano, oltre lo dice e si può correggere', async () => {
    await pulita(); await casella.fill('a'.repeat(36_500)); await p.getByText('Il testo è troppo lungo').waitFor(); assert(await p.getByRole('button', { name: 'Invia', exact: true }).isDisabled());
    await casella.press('Control+End'); await casella.pressSequentially('zz'); assert((await casella.inputValue()).endsWith('zz'), 'la casella è bloccata');
    const testo = `${'parola '.repeat(5_140)}fine`.slice(0, 36_000); await casella.fill(testo); await premi('Invia'); await p.getByText('Tre passi').waitFor(); assert(stato.messaggi.some((m) => m.testo === testo.trim()), 'messaggio non salvato intero');
  });
  await prova('trascrizione che non arriva: si smette di aspettare e si riprova', async () => {
    await pulita(); await p.route('**/api/trascrivi*', () => {}); await detta.click(); await ascolta.waitFor(); await p.waitForTimeout(800); await premi('Ferma la registrazione');
    await premi('Smetti di aspettare la trascrizione'); await casella.fill('Scrivo intanto.'); await p.unroute('**/api/trascrivi*'); await premi('Riprova a trascrivere'); await p.waitForFunction(() => /^Scrivo intanto\. Che tempo fa/.test(document.querySelector('[aria-label=Messaggio]')?.value)); await premi('Nuova chat');
  });
  await prova('server: registrazioni fino a 12 MB', async () => {
    const auth = await p.evaluate(() => Object.entries(localStorage).map(([, v]) => { try { return JSON.parse(v).access_token; } catch { return null; } }).find(Boolean));
    const manda = async (n) => (await fetch(`${URL_APP}/api/trascrivi`, { method: 'POST', headers: { authorization: `Bearer ${auth}`, 'content-type': 'audio/mp4' }, body: new Uint8Array(n).fill(7) })).status;
    assert.deepEqual([await manda(4_800_000), await manda(11_900_000), await manda(12_500_000)], [200, 200, 413]);
  });
  // Risposte lunghissime, come quelle in cui Gian ha visto scatti e spostamenti, su un telefono quattro volte più lento di questo computer.
  const lunga = (n) => Array.from({ length: 70 }, (_, i) => i % 9 === 4 ? `| Voce | Valore |\n|---|---|\n${Array.from({ length: 6 }, (_, k) => `| riga ${k} | **${n}-${i}** |`).join('\n')}` : i % 9 === 7 ? `\`\`\`\nconst x${i} = ${n};\n\`\`\`` : i % 5 === 0 ? `## Titolo ${n}-${i}` : i % 5 === 1 ? `- punto **${i}** con del testo che continua per più di una riga sullo schermo\n- altro punto` : `Paragrafo ${n}-${i}. ${'Una frase di prova abbastanza lunga da andare a capo più volte. '.repeat(3)}`).join('\n\n');
  const apriLunga = async (quante) => {
    const id = crypto.randomUUID(), titolo = `Lunga ${id.slice(0, 6)}`; stato.conversazioni.push({ id, titolo });
    for (let i = 0; i < quante; i++) stato.messaggi.push({ id: 500_000 + stato.messaggi.length, conversazione: id, ruolo: 'user', testo: `Domanda ${i}` }, { id: 500_001 + stato.messaggi.length, conversazione: id, ruolo: 'assistant', testo: lunga(i), modello: 'GPT-OSS 20B · Groq' });
    await pulita(); await premi('Apri cronologia'); await p.getByRole('button', { name: titolo, exact: true }).click(); await p.getByText(`Paragrafo ${quante - 1}-69`).waitFor({ state: 'attached' }); await p.waitForTimeout(1_800);
  };
  const cdp = await ctx.newCDPSession(p);
  await p.exposeFunction('nulla', () => {}).catch(() => {});
  /** Segue un punto del testo mentre si scorre: se si muove più o meno del dito, la pagina ha dato uno scatto. */
  const scorri = (verso, passi) => p.evaluate(async ({ verso, passi }) => {
    const sotto = (e) => { for (; e; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 50) return e; return null; };
    const el = sotto(document.elementFromPoint(187, 350)), quadro = () => new Promise((r) => requestAnimationFrame(() => r(performance.now())));
    const testoIn = () => { for (const y of [350, 330, 380, 300, 420, 260]) { const e = document.elementFromPoint(187, y)?.closest('[dir=auto]'); if (e && el.contains(e)) return e; } return null; };
    let scatti = 0, peggiore = 0, vuoti = 0, lenti = 0, piuLento = 0, t = await quadro();
    for (let i = 0; i < passi; i++) {
      const e = testoIn(); if (!e) vuoti++;
      const prima = e?.getBoundingClientRect().top;
      el.scrollTop += verso * 160; const voluto = el.scrollTop, attesa = e?.getBoundingClientRect().top;
      for (let k = 0; k < 2; k++) { const n = await quadro(); if (n - t > 100) lenti++; piuLento = Math.max(piuLento, n - t); t = n; }
      if (!e?.isConnected) { if (e) scatti++; continue; }
      const salto = Math.abs(e.getBoundingClientRect().top - attesa); if (salto > 2 || Math.abs(el.scrollTop - voluto) > 2) { scatti++; peggiore = Math.max(peggiore, salto); }
      if (prima === undefined) continue;
    }
    return { scatti, peggiore: Math.round(peggiore), vuoti, lenti, piuLento: Math.round(piuLento), top: Math.round(el.scrollTop), alta: el.scrollHeight };
  }, { verso, passi });
  const fluida = (r) => { assert(!r.scatti && !r.vuoti && r.lenti <= 2, JSON.stringify(r)); return JSON.stringify(r); };
  await prova('scorrimento: risposte lunghissime, su e giù', async () => {
    await apriLunga(12); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    try { const su = await scorri(-1, 260), giu = await scorri(1, 260); fluida(su); return `su ${JSON.stringify(su)}, giù ${fluida(giu)}`; } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  });
  await prova('scorrimento: cambio di larghezza e ritorno', async () => {
    await apriLunga(4);
    const misure = () => p.evaluate(() => Array.from(document.querySelectorAll('[style*="content-visibility: auto"]'))
      .filter(e => e.style.containIntrinsicBlockSize)
      .map(e => [e.offsetWidth, e.offsetHeight, Math.round(parseFloat(e.style.containIntrinsicBlockSize.split(' ')[1]))]));
    const iniziali = await misure();
    assert.equal(iniziali.length, 4);
    try {
      for (const width of [620, 320, 375]) {
        await p.setViewportSize({ width, height: 812 });
        await p.waitForTimeout(900);
        const dopo = await misure();
        assert.equal(dopo.length, iniziali.length);
        for (const [i, [w, h, registrata]] of dopo.entries()) {
          assert(Math.abs(h - registrata) <= 1, JSON.stringify(dopo));
          if (width === 375) assert.deepEqual(dopo[i], iniziali[i]);
          else { assert.notEqual(w, iniziali[i][0]); assert.notEqual(h, iniziali[i][1]); }
        }
      }
      return fluida(await scorri(-1, 50));
    } finally { await p.setViewportSize({ width: 375, height: 812 }); }
  });
  await prova('scorrimento: chi legge non viene spostato', async () => {
    await apriLunga(4); await scorri(-1, 40);
    const dove = () => p.evaluate(() => { const e = document.elementFromPoint(187, 350)?.closest('[dir=auto]'); window.fermo ??= e; return Math.round(window.fermo.getBoundingClientRect().top); });
    await p.evaluate(() => { window.fermo = undefined; }); const prima = await dove();
    for (let i = 0; i < 12; i++) { await casella.fill(`bozza ${i}`); await p.waitForTimeout(80); } await casella.fill('');
    await p.setViewportSize({ width: 375, height: 760 }); await p.waitForTimeout(300); await p.setViewportSize({ width: 375, height: 812 }); await p.waitForTimeout(600);
    assert.equal(await dove(), prima, 'il testo si è mosso da solo');
  });
  await prova('scorrimento: la risposta arriva mentre si scorre', async () => {
    await pulita(); await casella.fill('Racconta una storia lunga'); await premi('Invia'); await p.getByText('INIZIO della storia').waitFor();
    // Il dito parte appena compare la risposta: da qui in poi comanda chi legge.
    await p.mouse.move(187, 350); for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 90); await p.waitForTimeout(30); }
    const dove = () => p.evaluate(() => { const e = document.elementFromPoint(187, 350)?.closest('[dir=auto]'); window.fermo2 ??= e; return Math.round(window.fermo2.getBoundingClientRect().top); });
    await p.waitForTimeout(250); const prima = await dove(); await p.waitForTimeout(1_800); assert(Math.abs((await dove()) - prima) <= 2, 'la pagina è tornata indietro da sola');
  });
  await prova('scorrimento: messaggi precedenti aggiunti senza saltare', async () => {
    await apriLunga(25); await p.getByText('Domanda 14').waitFor({ state: 'detached' }); await scorri(-1, 700); const tasto = p.getByRole('button', { name: 'Mostra i messaggi precedenti' }); await tasto.waitFor();
    const dove = () => p.evaluate(() => { const e = [...document.querySelectorAll('[dir=auto]')].find((x) => x.textContent === 'Domanda 15'); return Math.round(e.getBoundingClientRect().top); });
    const prima = await dove(); await tasto.click(); await p.getByText('Domanda 5', { exact: true }).waitFor({ state: 'attached' }); await p.waitForTimeout(500); const scarto = Math.abs((await dove()) - prima); assert(scarto <= 60, `saltato di ${scarto} px`); return `scarto ${scarto} px`;
  });
  await prova('scrittura veloce con una chat lunghissima aperta', async () => {
    await apriLunga(12); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    try { await casella.click(); const t = Date.now(); await p.keyboard.type('scrivo una frase di prova con calma'); await p.waitForFunction(() => document.querySelector('[aria-label=Messaggio]').value.endsWith('calma')); const ms = Math.round((Date.now() - t) / 35); assert(ms < 60, `${ms} ms a lettera`); return `${ms} ms a lettera`; } finally { await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); }
  });
  await prova('nessun errore nella pagina', async () => assert.deepEqual([...new Set(errori)], []));
} catch (e) { esiti.push(false); console.log('INTERROTTA', e.message.slice(0, 300)); await p.screenshot({ path: 'dist/stress.png' }).catch(() => {}); }
finally { await browser.close(); server.close(); try { process.kill(-app.pid); } catch { /* già chiusa */ } }
console.log(`\n${esiti.filter(Boolean).length} superate su ${esiti.length}`);
process.exit(esiti.every(Boolean) ? 0 : 1);
