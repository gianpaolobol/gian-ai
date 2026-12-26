import { TUTTI } from '../aiuti/consenso';
/** Creazioni con le AI e i generatori veri. Solo a mano (.eas/workflows/creazioni.yml): circa 16 richieste gratuite alle AI e 3 immagini. */
import { readFileSync } from 'node:fs';
import Modulo from 'manifold-3d';
import { it } from 'vitest';
import { excel, leggiFogli } from '@/documenti/excel';
import { word } from '@/documenti/word';
import { leggiOpere } from '@/lib/opere';
import { capacitaDi } from '@/server/capacita';
import { GENERATORI, leggiImmagine, richiesta } from '@/server/immagini';
import { baseDi } from '@/server/modelli';
import { rispondi, type Quote } from '@/server/orchestratore';
import { costruisci } from '@/solido/costruisci';
import { finisci } from '@/solido/esporta';
import { scrittaDa } from '@/solido/scritta';

const libera: Quote = { prenota: async (c) => c[0]?.id ?? null, pausa: async () => {} }, dormi = (ms: number) => new Promise((f) => setTimeout(f, ms));
const DOMANDE = [
  'Crea un modello 3D di un portachiavi rettangolare con la scritta GIAN in rilievo e un foro',
  'Mi serve un gancio da parete da stampare in 3D, con due fori per viti da 4 mm, che regga una giacca',
  'Genera un STL di un ingranaggio con 20 denti, foro da 5 mm, spesso 8 mm',
  'Crea un modello 3D di una scatola 80x50x30 mm con coperchio a incastro, i due pezzi affiancati',
  'Disegna in 3D un vaso a spirale alto 120 mm',
  'Preparami un foglio Excel con il computo di una tinteggiatura: 3 stanze, metri quadri, prezzo al mq, importi e totale con IVA al 22%. Dati di esempio',
  'Crea un documento Word con una lettera di sollecito per una fattura non pagata',
];
it('creazioni', async () => {
  const K = await Modulo(); K.setup(); const b = readFileSync('node_modules/@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'), scritta = scrittaDa(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), esce: string[] = [];
  for (const scelto of [undefined, 'cloudflare-gemma']) for (const q of DOMANDE) {
    try {
      const t0 = Date.now(), r = await rispondi([{ ruolo: 'user', testo: q }], libera, { proprietario: true, consenso: TUTTI, env: process.env, scelto, totaleMs: 90_000, attesaMs: 45_000 }), o = leggiOpere(r.testo).opere[0];
      let esito = o ? `${o.tipo} «${o.titolo}»${o.incompleta ? ' INCOMPLETO' : ''} ${o.corpo.length} caratteri` : 'NESSUN BLOCCO';
      if (o?.tipo === 'solido') try { const m = finisci(costruisci(o.corpo, K, scritta)).misure; esito += ` | ok ${m.x.toFixed(1)}x${m.y.toFixed(1)}x${m.z.toFixed(1)} pezzi ${m.pezzi} sbalzi ${m.sbalzi} ${m.grammi.toFixed(1)} g`; } catch (e) { esito += ` | ERRORE ${(e as Error).message}`; }
      if (o?.tipo === 'foglio') { excel(o.corpo, o.titolo); esito += ` | ${leggiFogli(o.corpo).map((f) => `${f.nome} ${f.righe.length} righe ${f.righe.flat().filter((c) => c?.f).length} formule`).join('; ')}`; }
      if (o?.tipo === 'documento') esito += ` | ${word(o.corpo, o.titolo).length} byte`;
      esce.push(`${capacitaDi([q])} ${r.modello} ${Date.now() - t0}ms «${q.slice(0, 40)}» → ${esito}`); if (!o) esce.push(`   GREZZO ${r.testo.replace(/\n/g, ' ⏎ ').slice(0, 700)}`); if (o && (/ERRORE|INCOMPLETO/.test(esito) || o.tipo !== 'documento')) esce.push(`   ${o.corpo.replace(/\n/g, ' ⏎ ').slice(0, 700)}`);
    } catch (e) { esce.push(`${scelto ?? 'automatica'} «${q.slice(0, 40)}» → FALLITA ${(e as Error).message}`); }
    await dormi(22_000);
  }
  for (const g of GENERATORI) {
    const { body, headers } = richiesta(g.modello, 'A cozy 3D printing workshop in Bologna, wooden shelves with colourful printed objects, warm evening light, photo', 'quadrata', 7), t0 = Date.now();
    const r = await fetch(`${baseDi('cloudflare', process.env)!.replace(/\/v1$/, '/run')}/${g.modello}`, { method: 'POST', body, headers: { ...headers, authorization: `Bearer ${process.env.CLOUDFLARE_TOKEN}` } }), c = await r.json().catch(() => null) as any, i = leggiImmagine(c);
    esce.push(`IMMAGINE ${g.id} HTTP ${r.status} ${Date.now() - t0}ms ${i ? `${i.tipo} ${Math.round(i.dati.length * 0.75 / 1024)} KB` : JSON.stringify(c?.errors ?? null).slice(0, 200)}`);
  }
  console.log(`\n===== CREAZIONI =====\n${esce.join('\n')}\n=====================`);
}, 1_500_000);
