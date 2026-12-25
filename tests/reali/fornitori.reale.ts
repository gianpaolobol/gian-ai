/**
 * Prova con i fornitori veri: una domanda inventata a ogni modello, attraverso la stessa barriera dei costi dell'app.
 * Si avvia solo a mano da expo.dev (.eas/workflows/prova-fornitori.yml). Usa una o due richieste gratuite per modello.
 */
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it } from 'vitest';
import { azzeraControlli, contoGratuito, rilevaCosto } from '@/server/costi';
import { FORNITORI, MODELLI, TRASCRIZIONE, fornitoreAttivo } from '@/server/modelli';
import { rispondi, type Quote } from '@/server/orchestratore';

const env = process.env;
const righe: string[] = [];
const pulisci = (t: string) => t.replace(/[A-Za-z0-9_-]{20,}/g, '…').replace(/\s+/g, ' ').slice(0, 220);
const bloccati = new Set<string>();
const quota = (id: string): Quote => ({
  prenota: async (c) => c.find((x) => x.id === id && !bloccati.has(`fornitore:${x.fornitore}`))?.id ?? null,
  pausa: async (p) => { Object.keys(p).forEach((k) => bloccati.add(k)); },
});

describe('fornitori veri', () => {
  for (const m of MODELLI.filter((x) => !FORNITORI[x.fornitore].sospeso)) {
    it(m.id, async (ctx) => {
      azzeraControlli();
      expect(fornitoreAttivo(m.fornitore, env), 'chiave o verifica mancante').toBe(true);
      let dettaglio = '';
      const spia: typeof fetch = async (u, i) => {
        const r = await fetch(u, i);
        const corpo = await r.clone().json().catch(() => null) as any;
        if (String(u).endsWith('/chat/completions')) {
          const errore = r.ok ? null : corpo;
          dettaglio = `HTTP ${r.status} modello=${corpo?.model ?? '-'} costo=${corpo?.usage?.cost ?? 'n/d'} limite=${r.headers.get('x-ratelimit-limit-requests') ?? '-'} ${errore ? pulisci(JSON.stringify(errore)) : ''}`;
        } else dettaglio = `metadati HTTP ${r.status} is_free_tier=${corpo?.data?.is_free_tier}`;
        return r;
      };
      for (let tentativo = 1; ; tentativo++) {
        const inizio = Date.now();
        try {
          const r = await rispondi([{ ruolo: 'user', testo: 'Quanti metri sono un chilometro? Rispondi con una frase breve.' }], quota(m.id),
            { proprietario: true, consensoDati: true, env, fetch: spia, soltanto: m.id, attesaMs: 40_000 });
          righe.push(`FUNZIONA   ${m.id} ${Date.now() - inizio}ms ${dettaglio} risposta="${pulisci(r.testo)}"`);
          expect(r.testo).toMatch(/1[.,\s]?000|mille/i);
          return;
        } catch (e) {
          const affollato = /HTTP (429|503)/.test(dettaglio);
          if (affollato && tentativo < 3) { await new Promise((f) => setTimeout(f, 8_000)); continue; }
          righe.push(`${affollato ? 'AFFOLLATO ' : 'NON VA    '} ${m.id} ${Date.now() - inizio}ms ${dettaglio}`);
          // affollato non è un guasto dell'app: si segna come non provato
          if (affollato) return ctx.skip();
          throw e;
        }
      }
    }, 150_000);
  }

  // Candidati gratuiti che dichiarano di non addestrare: si guarda solo chi risponde.
  it('sonda', async () => {
    if (!(await contoGratuito('openrouter', env, fetch))) return;
    for (const model of (env.SONDA_MODELLI ?? '').split(',').filter((x) => x.endsWith(':free'))) {
      const r = await fetch(`${FORNITORI.openrouter.base}/chat/completions`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${env.OPENROUTER_APIKEY}` }, signal: AbortSignal.timeout(40_000),
        body: JSON.stringify({ model, provider: { data_collection: 'deny' }, max_tokens: 1500, messages: [{ role: 'user', content: 'Spiega in due frasi, in italiano, a cosa serve un parafulmine.' }] }),
      }).catch(() => null);
      const c = await r?.json().catch(() => null) as any;
      righe.push(`SONDA ${model} HTTP ${r?.status} costo=${c?.usage?.cost ?? 'n/d'} ${pulisci(c?.choices?.[0]?.message?.content ?? JSON.stringify(c?.error?.message ?? c))}`);
    }
  }, 250_000);

  it('trascrizione', async () => {
    expect(fornitoreAttivo('groq', env) && (await contoGratuito('groq', env, fetch))).toBe(true);
    const modulo = new FormData();
    // voce sintetica generica, creata per la prova
    modulo.append('file', new Blob([new Uint8Array(readFileSync('tests/reali/domanda.ogg'))]), 'domanda.ogg');
    modulo.append('model', TRASCRIZIONE.modello);
    modulo.append('response_format', 'verbose_json');
    const r = await fetch(`${FORNITORI.groq.base}/audio/transcriptions`, { method: 'POST', headers: { authorization: `Bearer ${env.GROQ_API_KEY}` }, body: modulo });
    const corpo = await r.json() as any;
    righe.push(`${r.ok ? 'FUNZIONA  ' : 'NON VA    '} ${TRASCRIZIONE.id} HTTP ${r.status} testo="${pulisci(corpo.text ?? JSON.stringify(corpo.error))}"`);
    expect(await rilevaCosto('groq', r, corpo, quota(''))).toBe(false);
    expect(corpo.text).toMatch(/chilometro/i);
  }, 60_000);

  afterAll(() => console.log(`\n===== ESITO =====\n${righe.join('\n')}\n=================`));
});
