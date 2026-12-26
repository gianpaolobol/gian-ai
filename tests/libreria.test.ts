import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Modulo from 'manifold-3d';
import { beforeAll, expect, it } from 'vitest';
import { costruisci } from '@/solido/costruisci';
import { finisci, stl } from '@/solido/esporta';
import { ELENCO } from '@/solido/libreria';
import { erroreModello } from '@/solido/prova';
import { scrittaDa } from '@/solido/scritta';

let K: any, scritta: any;
beforeAll(async () => { K = await Modulo(); K.setup(); const b = readFileSync('node_modules/@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'); scritta = scrittaDa(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); mkdirSync('dist/prove/pezzi', { recursive: true }); });
const fa = (s: string) => finisci(costruisci(s, K, scritta));
// Pezzo, ingombro atteso, quanti corpi separati.
it.each<[string, (number | null)[], number]>([
  ['piastra(60,30,4,3,4,[[8,15],[52,15]]);', [60, 30, 4], 1], ['targhetta("Laboratorio", 9, viti=true);', [null, 19, 4.2], 1], ['portachiavi("GIAN");', [null, 20, 4.2], 1],
  ['ingranaggio(20, 2, 8, 5);', [44, 44, 8], 1], ['ingranaggio(denti=13, diametro=30, spessore=5, foro=4);', [null, null, 5], 1], ['ingranaggio(60, 1, 5, 8);', [62, 62, 5], 1], ['scatola(80,50,30);', [80, 110, 30], 2], ['scatola(40,40,20,coperchio=false);', [40, 40, 20], 1],
  ['gancio();', [40, 70, 20], 1], ['staffa();', [40, 40, 20], 1], ['supporto_telefono();', [null, null, 70], 1], ['vaso();', [null, null, 120], 1], ['vaso(60, 40, 40, lobi=5, torsione=0);', [null, null, 60], 1], ['manopola();', [30, 30, 16], 1], ['distanziale(10,4,12);', [10, 10, 12], 1], ['cubo_tondo([30,20,10],4);', [30, 20, 10], 1],
])('%s', (s, mm, pezzi) => {
  const r = fa(s), m = r.misure; writeFileSync(`dist/prove/pezzi/${s.replace(/\W+/g, '_').slice(0, 40)}.stl`, stl(r.maglia));
  [m.x, m.y, m.z].forEach((x, i) => { if (mm[i] !== null) expect(Math.abs(x - mm[i]!)).toBeLessThan(0.6); }); expect(m.pezzi).toBe(pezzi); expect(m.cm3).toBeGreaterThan(0.1); expect(erroreModello(s)).toBeNull();
});
it('due ingranaggi si ingranano senza toccarsi', () => {
  const s = (g: number) => `intersection(){ ingranaggio(20,2,8,5); translate([50,0,0]) rotate(${g}) ingranaggio(30,2,8,5); }`;
  // Interasse 50 = 2·(20+30)/2. Il secondo si gira di mezzo passo: dente contro vuoto.
  let sovrapposti = 0; try { sovrapposti = fa(s(6)).misure.cm3 * 1000; } catch { /* vuoto: non si toccano */ } expect(sovrapposti).toBeLessThan(0.5); expect(fa(s(0)).misure.cm3 * 1000).toBeGreaterThan(5);
});
it('le scatole si chiudono: il bordo del coperchio entra con il gioco previsto', () => {
  let tocca = 0; try { tocca = fa('intersection(){ scatola(80,50,30,coperchio=false); translate([0,50,32]) rotate([180,0,0]) coperchio(80,50); }').misure.cm3 * 1000; } catch { /* non si toccano */ } expect(tocca).toBeLessThan(1);
});
it('l’elenco dato alle AI cita solo pezzi che esistono', () => { for (const [, n] of ELENCO.matchAll(/^(\w+)\(/gm)) expect(erroreModello(n === 'foro_vite' ? 'cube(1);' : n === 'cubo_tondo' ? 'cubo_tondo([9,9,9],1);' : `${n}();`)).toBeNull(); });
it('la prova a vuoto trova gli errori prima di consegnare', () => {
  expect(erroreModello('cube([a,1,1]);')).toBe('Riga 1: «a» non ha un valore'); expect(erroreModello('ingranaggio(5);')).toMatch(/almeno 8 denti/); expect(erroreModello('let(a=3, b=4); cube([a,b,1]);')).toBeNull(); expect(erroreModello('module cubo_tondo(){ cube(1); } cubo_tondo();')).toBeNull(); expect(erroreModello('for(i=[0:19999]) for(j=[0:19999]) cube(1);')).toMatch(/complesso/);
});
