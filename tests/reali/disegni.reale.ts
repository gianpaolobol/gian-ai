/** Disegni, ritocchi e immagini con le AI vere. Solo a mano (.eas/workflows/disegni.yml): circa 12 richieste gratuite. */
import { readFileSync } from 'node:fs';
import * as A from '@node-projects/acad-ts';
import Modulo from 'manifold-3d';
import { it } from 'vitest';
import { conAllegato, leggiOpere, type Allegato } from '@/lib/opere';
import { rispondi, type Quote } from '@/server/orchestratore';
import { costruisci } from '@/solido/costruisci';
import { finisci } from '@/solido/esporta';
import { applica, ingombro, nuovo, salva, scheda, segni } from '@/vettori/cad';
import { leggiDisegno } from '@/vettori/lingua';

const libera: Quote = { prenota: async (c) => c[0]?.id ?? null, pausa: async () => {} }, dormi = (ms: number) => new Promise((f) => setTimeout(f, ms)), url = (f: string) => `data:image/jpeg;base64,${readFileSync(`tests/reali/${f}`).toString('base64')}`;
const BASE = 'unita m\nlayer PARETI bianco\nmuro 0,0 8,0 8,6 0,6 0,0 0.30\nmuro 5,0 5,6 0.10\nporta 5,1.5 0.8 verso 6,1.5\nporta 2.5,0 0.9 verso 2.5,2\nambiente "Soggiorno" 2.5,3\nambiente "Camera" 6.5,3\nlayer ARREDI verde\nrettangolo 1,4.2 2 0.9\ncerchio 3.8,4.6 0.4\nlayer CARTIGLIO giallo\ntesto 0,-2 0.25 "Cliente: Rossi"\nquota 0,0 8,0 -1';
it('disegni', async () => {
  const K = await Modulo(); K.setup(); const m = { K: async () => K, ricalca: async () => ({ larghezza: 100, altezza: 50, forme: [{ p: [[0, 0], [100, 0], [100, 50]] as [number, number][], chiusa: true, colore: '#000000' }] }) }, esce: string[] = [];
  const casa = nuovo(A); await applica(A, casa, leggiDisegno(BASE), m); const file: Record<string, Allegato> = { casa: { id: 'c', tipo: 'disegno', nome: 'casa.dwg', scheda: scheda(casa, 'casa.dwg') }, logo: { id: 'l', tipo: 'immagine', nome: 'logo.jpg', scheda: 'Immagine 900 x 600 pixel.' }, pianta: { id: 'p', tipo: 'immagine', nome: 'pianta.jpg', scheda: 'Immagine 900 x 730 pixel.' } };
  const PROVE: [string, string?, string?][] = [
    ['Disegna la pianta di un bilocale di 50 mq con soggiorno, cucina, camera, bagno e disimpegno, quotata'], ['Disegna la pianta di un bilocale di 50 mq con soggiorno, cucina, camera, bagno e disimpegno, quotata', undefined, 'cloudflare-gemma'],
    ['Crea un DXF per taglio laser di una piastra 120x80 mm con angoli smussati, 4 fori da 6 mm a 10 mm dai bordi e la scritta GIAN incisa al centro'],
    ['Sposta il tavolo tondo di un metro a sinistra, colora di rosso le porte e cambia il cliente in Bianchi', 'casa'], ['Elimina gli arredi, specchia tutto e aggiungi una finestra larga 1.2 m nella parete della camera', 'casa', 'cloudflare-gemma'], ['Che cosa contiene questo disegno e quanto misura la camera?', 'casa'],
    ['Cosa vedi in questa immagine?', 'logo'], ['Vettorializza questo logo per il taglio, largo 200 mm', 'logo'], ['Ridisegna questa pianta in DWG pulita, con muri e ambienti', 'pianta'], ['Fammi un STL di questo logo in rilievo su una targa', 'logo'], ['Dalla foto fammi un bassorilievo da stampare in 3D largo 12 cm', 'logo', 'cloudflare-gemma'],
  ];
  for (const [q, f, scelto] of PROVE) {
    try {
      const a = f ? file[f] : null, t0 = Date.now(), r = await rispondi([{ ruolo: 'user', testo: conAllegato(q, a) }], libera, { proprietario: true, consensoDati: true, env: process.env, scelto, immagine: a?.tipo === 'immagine' ? url(a.nome) : undefined, totaleMs: 60_000, attesaMs: 40_000 }), o = leggiOpere(r.testo).opere[0];
      let esito = o ? `${o.tipo} «${o.titolo}»` : 'NESSUN BLOCCO';
      if (o && (o.tipo === 'disegno' || o.tipo === 'ritocco')) try { const d = nuovo(A); if (o.tipo === 'ritocco') await applica(A, d, leggiDisegno(BASE), m); const e = await applica(A, d, leggiDisegno(o.corpo), m), b = ingombro(segni(d))!; esito += ` | ok ${JSON.stringify(e)} ${(b[1][0] - b[0][0]).toFixed(1)}x${(b[1][1] - b[0][1]).toFixed(1)} dwg ${salva(A, d, 'dwg').byte.length}`; } catch (e) { esito += ` | ERRORE ${(e as Error).message}`; }
      if (o?.tipo === 'solido') try { const p: [number, number][][] = [[[-0.5, -0.3], [0.5, -0.3], [0.5, 0.3]]], g = { l: 20, h: 14, v: new Float32Array(280).fill(0.5), soggetto: new Uint8Array(280).fill(1) }, s = finisci(costruisci(o.corpo, K, (t, c) => ({ contorni: [[[0, 0], [t.length * c, 0], [t.length * c, c]]], larghezza: t.length * c }), undefined, { contorno: p, luce: g, profondita: g })).misure; esito += ` | ok ${s.x.toFixed(0)}x${s.y.toFixed(0)}x${s.z.toFixed(1)} pezzi ${s.pezzi}`; } catch (e) { esito += ` | ERRORE ${(e as Error).message}`; }
      esce.push(`# ${r.modello} ${Date.now() - t0}ms «${q.slice(0, 60)}» → ${esito}`, `   ${(o ? o.corpo : r.testo).replace(/\n/g, ' ⏎ ').slice(0, 1_400)}`);
    } catch (e) { esce.push(`# ${scelto ?? 'automatica'} «${q.slice(0, 60)}» → FALLITA ${(e as Error).message}`); }
    await dormi(14_000);
  }
  console.log(`\n===== DISEGNI =====\n${esce.join('\n')}\n===================`);
}, 900_000);
