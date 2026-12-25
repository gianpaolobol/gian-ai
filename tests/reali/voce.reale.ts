/** Confronto sulla trascrizione vera, con voce sintetica: impostazioni di prima e di adesso. Solo per il ramo di prova. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { rilevaCosto } from '@/server/costi';
import { TRASCRIZIONI, fornitoreAttivo } from '@/server/modelli';
import { nomiDaRicordi, ripulisci, suggerimento } from '@/server/trascrizione';

const spunto = suggerimento(nomiDaRicordi([{ id: 1, tipo: 'fatto', testo: 'usa Three.js, PHP, Supabase e GitHub' }, { id: 2, tipo: 'fatto', testo: 'stampa in PETG a Bologna' }]));
const righe: string[] = [];
async function prova(clip: string, modello: string, nuovo: boolean) {
  const m = new FormData();
  m.append('file', new Blob([new Uint8Array(readFileSync(`tests/reali/${clip}.ogg`))]), 'domanda.ogg');
  m.append('model', modello); m.append('response_format', 'verbose_json'); m.append('temperature', '0');
  if (nuovo) { m.append('language', 'it'); m.append('prompt', spunto); }
  const t = Date.now();
  const r = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` }, body: m });
  const c = await r.json() as any;
  expect(await rilevaCosto('groq', r, c, { prenota: async () => null, pausa: async () => {} })).toBe(false);
  const s = c.segments?.[0];
  righe.push(`${clip} | ${nuovo ? 'ADESSO' : 'PRIMA '} ${modello} HTTP ${r.status} ${Date.now() - t}ms lingua=${c.language} silenzio=${s?.no_speech_prob?.toFixed(2)} sicurezza=${s?.avg_logprob?.toFixed(2)} | ${r.ok ? `"${nuovo ? ripulisci(c.text, c.segments, spunto) : c.text}"` : JSON.stringify(c.error).slice(0, 200)}`);
}
it('voce', async () => {
  expect(fornitoreAttivo('groq')).toBe(true);
  for (const clip of ['voce-nomi', 'voce-rumore', 'voce-piano', 'voce-silenzio']) {
    await prova(clip, TRASCRIZIONI[1].modello, false);
    await prova(clip, TRASCRIZIONI[0].modello, true);
  }
  console.log(`\n===== ESITO =====\n${righe.join('\n')}\n=================`);
}, 120_000);
