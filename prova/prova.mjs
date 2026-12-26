import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
createServer((q, r) => { r.setHeader('content-type', q.url === '/m.js' ? 'text/javascript' : 'text/html'); r.end(q.url === '/m.js' ? readFileSync('prova/m.js') : '<!doctype html><script src="/m.js"></script>'); }).listen(8123);
const b = await chromium.launch({ executablePath: process.env.CHROME }), p = await b.newPage(); await p.goto('http://localhost:8123/');
const giri = [
  ['bologna', 'Bologna', 'piedi', ['Piazza Maggiore', 'Porta Saragozza', 'Arco del Meloncello', 'Santuario di San Luca', 'Parco Talon, Casalecchio di Reno', 'Piazza Maggiore']],
  ['appennino', 'Lizzano in Belvedere, Bologna', 'piedi', ['Chiesa di Lizzano in Belvedere', 'Vidiciatico', 'La Cà', 'Rifugio Cavone', 'Corno alle Scale']],
  ['savigno', 'Savigno, Valsamoggia, Bologna', 'bici', ['Piazza XV Agosto', 'Via Marconi', 'Tolè', 'Cereglio', 'Bar Inesistente Zibaldone']],
  ['tenerife', 'Adeje, Tenerife', 'auto', ['Playa Paraíso', 'Puerto de la Cruz', 'Teide', 'Los Gigantes']],
  ['firenze', 'Firenze', 'piedi', ['Ponte Vecchio', 'Piazzale Michelangelo', 'San Miniato al Monte', 'Via XX Settembre']],
  ['italia', 'Italia', 'auto', ['Bologna', 'Arezzo', 'Roma']],
  ['cusco', 'Machu Picchu, Perù', 'nessuno', ['Machu Picchu']],
];
const esito = [];
for (const [n, zona, mezzo, tappe] of giri) {
  const r = await p.evaluate(async ([zona, mezzo, tappe]) => {
    const t0 = performance.now(), c = await M.centroDi(zona), l = []; for (const t of tappe) { try { l.push(await M.trovaLuogo(t, zona, c, l.filter(Boolean).at(-1)?.punto ?? null)); } catch (e) { l.push(null); } }
    const punti = l.filter(Boolean).map((x) => x.punto); let v = null, e = ''; try { v = await M.calcolaPercorso(punti, mezzo); } catch (x) { e = String(x.message); }
    const foto = {}; for (const vista of ['mappa', 'sentieri', 'satellite']) try { const u = await M.immagine(punti, v?.linea ?? [], vista); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); foto[vista] = btoa(s); } catch (x) { foto[vista] = 'ERRORE ' + x.message; }
    return { c, l, e, secondi: Math.round((performance.now() - t0) / 1000), v: v && { metri: v.metri, secondi: v.secondi, tratti: v.tratti, salita: v.salita, discesa: v.discesa, punti: v.linea.length }, foto };
  }, [zona, mezzo, tappe]);
  for (const [k, d] of Object.entries(r.foto)) if (!d.startsWith('ERRORE')) writeFileSync(`prova/${n}-${k}.jpg`, Buffer.from(d, 'base64')); else esito.push(`${n} ${k} ${d}`);
  esito.push(JSON.stringify({ n, ...r, foto: undefined, l: r.l.map((x, i) => [tappe[i], x?.nome ?? 'NON TROVATO', x?.punto]) }, null, 1));
}
writeFileSync('prova/esito.txt', esito.join('\n')); await b.close(); process.exit(0);
