// [Codex] Prove del simulatore, senza chiavi e senza rete.
import { expect, it } from 'vitest';
import { contatori, valutaTurno } from './confronto/turni.mjs';
const web = { id: 'web-groq', fornitore: 'groq', giorno: 30, minuto: 1 };
const chat = { ...web, id: 'groq-120b', minuto: 10 };
it('non restituisce la quota al cambio del minuto di calendario', () => {
  const scegli = contatori(2);
  expect(scegli([web], {}, 59_999)).toBe(web.id);
  expect(scegli([web], {}, 60_001)).toBeNull();
  expect(scegli([web], {}, 119_999)).toBe(web.id);
});
it('mantiene la pausa maggiore alla chiusura e la applica ai due ruoli', () => {
  const scegli = contatori(2);
  scegli([], { 'web-groq': 90 }, 0);
  scegli([], { 'web-groq': 1 }, 1000);
  expect(scegli([chat, web], {}, 89_999)).toBeNull();
  expect(scegli([chat], {}, 90_000)).toBe(chat.id);
  expect(scegli([web], {'fornitore:groq':5}, 95_000)).toBeNull();
});
it('divide le richieste senza aprire modelli non previsti', () => {
  const scegli = contatori(2);
  const c = { ...chat, id:'gemini-lite', fornitore:'gemini' };
  for (let i=0;i<8;i++) expect(scegli([c], {}, i*61_000)).toBe(c.id);
  expect(scegli([c,{...c,id:'altro'}],{},900_000)).toBeNull();
});
it.each([401,402,403,429,432,433])('ferma anche se la risposta finale è 200 dopo %i', codice => {
  expect(valutaTurno(200,[['groq.com','m',codice,100]],'ok')).toEqual({ arresto:true, degradato:true, completo:true });
});
it('separa indisponibilità, risposta locale e testo vuoto', () => {
  expect(valutaTurno(200,[['s','m',503,12]],'ok')).toEqual({arresto:false,degradato:true,completo:true});
  expect(valutaTurno(200,[['s','TimeoutError',100]],'ok').degradato).toBe(true);
  expect(valutaTurno(200,[['s','TimeoutError',429]],'ok').arresto).toBe(false);
  expect(valutaTurno(200,[],'ok').degradato).toBe(false);
  expect(valutaTurno(200,[],'  ').completo).toBe(false);
});

import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

it.each([200, 429, 503])('il raccoglitore gestisce HTTP %i nel primo turno', stato => {
  const d = mkdtempSync(join(tmpdir(), 'gian-confronto-'));
  try {
    const f = join(d, 'finto.mjs'), pre = join(d, 'pre.mjs'), out = join(d, 'esiti.json');
    // [Codex] Nessun invio, neppure se il raccoglitore cambia URL.
    writeFileSync(pre, `globalThis.fetch = async () => new Response(null, {status:${stato}});
      globalThis.setTimeout = cb => cb();`);
    writeFileSync(f, `export async function POST(req) {
      const n = (await req.json()).messaggi.length;
      if (n === 1) await fetch('https://api.groq.com/finto');
      return Response.json({testo:'ok'});
    }`);
    const r = spawnSync(process.execPath, ['--import',pre,'tests/confronto/raccogli.mjs',out,'a='+f,'b='+f],
      {env:{NODE_ENV:'test',SOLO:'tv-secondo'},timeout:5000});
    expect(r.status).toBe(stato === 429 ? 1 : 0);
    const [e] = JSON.parse(readFileSync(out,'utf8'));
    expect(e.confrontabile).toBe(stato === 200);
    expect(e.risposte.a.turni).toHaveLength(stato === 429 ? 1 : 2);
    expect(Boolean(e.risposte.b)).toBe(stato !== 429);
  } finally { rmSync(d, {recursive:true,force:true}); }
});

// [Codex] Rilievi di Dot. Orologio e rete simulati anche nel processo figlio.
it.each(['503', '429', 'vuoto', 'eccezione', 'singola', 'inesistente', 'ripetuta', 'ok'])('controlla la rotta e il campione: %s', caso => {
  const d = mkdtempSync(join(tmpdir(), 'gian-rotta-'));
  try {
    const f = join(d, 'finto.mjs'), pre = join(d, 'pre.mjs'), out = join(d, 'esiti.json');
    writeFileSync(pre, `let t = 0;
      Date.now = () => t;
      globalThis.fetch = async () => { console.log('INVIO',t); t += 7; return Response.json({}); };
      globalThis.setTimeout = (cb,ms) => { t += ms; cb(); };`);
    writeFileSync(f, `export async function POST() {
      await fetch('https://api.groq.com/finto');
      if ('${caso}' === 'eccezione') throw Error('errore simulato');
      return Response.json({ testo: '${caso}' === 'vuoto' ? '  ' : 'ok' }, {status: Number('${caso}') || 200});
    }`);
    const extra = caso === 'inesistente' ? ',inesistente' : caso === 'ripetuta' ? ',tv-secondo' : '';
    const args = ['--import',pre,'tests/confronto/raccogli.mjs',out,'a='+f];
    if (caso !== 'singola') args.push('b='+f);
    const r = spawnSync(process.execPath, args, {env:{NODE_ENV:'test',SOLO:'tv-secondo'+extra},timeout:5000,encoding:'utf8'});
    expect(r.status).toBe(['singola','ok'].includes(caso) ? 0 : 1);
    const invii = r.stdout.match(/INVIO \d+/g) ?? [];
    if (extra) { expect(invii).toEqual([]); return; }
    const [e] = JSON.parse(readFileSync(out,'utf8'));
    expect(e.confrontabile).toBe(caso === 'ok');
    expect(r.stdout).toContain('richiesti 1 eseguiti 1 confrontabili '+Number(caso === 'ok'));
    if (caso === 'ok') expect(invii).toEqual(['INVIO 0','INVIO 61007','INVIO 122014','INVIO 183021']);
    else if (caso !== 'singola') {
      expect(invii).toEqual(['INVIO 0']);
      expect(e.risposte.a.turni).toEqual([expect.objectContaining({ ms:7, completo:false, arresto:caso === '429' })]);
    }
  } finally { rmSync(d, {recursive:true,force:true}); }
});
