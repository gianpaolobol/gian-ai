import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import Modulo from 'manifold-3d';
import { beforeAll, describe, expect, it } from 'vitest';
import { costruisci } from '@/solido/costruisci';
import { finisci, stl, tremf } from '@/solido/esporta';
import { scrittaDa } from '@/solido/scritta';

let K: any; let scritta: any;
beforeAll(async () => { K = await Modulo(); K.setup(); const b = readFileSync('node_modules/@expo-google-fonts/instrument-sans/600SemiBold/InstrumentSans_600SemiBold.ttf'); scritta = scrittaDa(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); });
const fa = (s: string) => finisci(costruisci(s, K, scritta));
const mm = (s: string) => { const m = fa(s).misure; return [m.x, m.y, m.z].map((x) => Math.round(x * 100) / 100); };
const cm3 = (s: string) => fa(s).misure.cm3 * 1000;
const errore = (s: string) => { try { fa(s); return ''; } catch (e) { return (e as Error).message; } };

describe('misure come in OpenSCAD', () => {
  it('forme di base', () => {
    expect(mm('cube([10,20,30]);')).toEqual([10, 20, 30]); expect(mm('cube(5, center=true);')).toEqual([5, 5, 5]); expect(mm('cylinder(h=10, d=20, $fn=100);')).toEqual([20, 20, 10]);
    expect(mm('cylinder(10, 5, 3, $fn=40);')).toEqual([10, 10, 10]); expect(cm3('cylinder(h=9, r1=0, r2=3, $fn=200);')).toBeCloseTo(Math.PI * 27, 0); expect(cm3('cylinder(h=10, r=5, $fn=300);')).toBeCloseTo(Math.PI * 250, 0);
    expect(cm3('sphere(d=20, $fn=120);')).toBeGreaterThan(4_150);
  });
  it('sottrazioni, unioni, spostamenti', () => {
    expect(cm3('difference(){ cube([20,20,10]); translate([5,5,-1]) cube([10,10,12]); }')).toBeCloseTo(3_000); expect(cm3('intersection(){ cube(10); translate([5,0,0]) cube(10); }')).toBeCloseTo(500);
    expect(mm('rotate([90,0,0]) cube([1,2,3]);')).toEqual([1, 3, 2]); expect(mm('rotate(90) cube([1,2,3]);')).toEqual([2, 1, 3]); expect(mm('rotate(a=90, v=[1,0,0]) cube([1,2,3]);')).toEqual([1, 3, 2]);
    expect(mm('hull(){ cube(1); translate([9,0,0]) cube(1); }')).toEqual([10, 1, 1]); expect(mm('minkowski(){ cube(10); cylinder(r=2,h=1,$fn=40); }')).toEqual([14, 14, 11]);
    expect(mm('mirror([1,0,0]) cube(3); translate([0,0,0]) cube(3);')).toEqual([6, 3, 3]); expect(mm('resize([0,0,50], auto=true) cube([1,2,5]);')).toEqual([10, 20, 50]);
  });
  it('da piano a solido', () => {
    expect(cm3('linear_extrude(10) square([4,5]);')).toBeCloseTo(200); expect(cm3('linear_extrude(height=10) difference(){ circle(10,$fn=200); circle(8,$fn=200); }')).toBeCloseTo(Math.PI * 360, -1);
    expect(mm('linear_extrude(5) offset(r=2) square(10);')).toEqual([14, 14, 5]); expect(cm3('linear_extrude(1) polygon([[0,0],[0,10],[10,0]]);')).toBeCloseTo(50); expect(cm3('linear_extrude(1) polygon([[0,0],[10,0],[10,10],[0,10],[2,2],[4,2],[4,4],[2,4]], [[0,1,2,3],[4,5,6,7]]);')).toBeCloseTo(96);
    expect(mm('rotate_extrude($fn=100) translate([10,0]) circle(2,$fn=40);')).toEqual([24, 24, 4]); expect(cm3('rotate_extrude(angle=90,$fn=200) square([10,1]);')).toBeCloseTo(Math.PI * 25, 0);
    expect(mm('linear_extrude(20, twist=90, scale=0.5) square(10, center=true);')[2]).toBe(20);
  });
  it('variabili, moduli, funzioni, cicli, figli', () => {
    expect(mm('module piede(h=5){ cube([2,2,h]); } for(i=[0:3]) translate([i*10,0,0]) piede(h=i+1);')).toEqual([32, 2, 4]);
    expect(mm('a=1; cube(a); a=7;')).toEqual([7, 7, 7]); expect(mm('function f(n)= n<=1 ? 1 : n*f(n-1); cube([f(4),1,1]);')).toEqual([24, 1, 1]);
    expect(mm('module due(){ children(0); translate([0,0,10]) children(1); } due(){ cube(1); cube(2); }')).toEqual([2, 2, 12]);
    expect(mm('p=[for(i=[0:90:270]) [10*cos(i),10*sin(i)]]; linear_extrude(2) polygon(p);')).toEqual([20, 20, 2]); expect(mm('for(p=[[0,0,0],[5,5,5]]) translate(p) cube(1);')).toEqual([6, 6, 6]);
    expect(mm('x=3; if(x>2 && x!=4) cube(x); else cube(1);')).toEqual([3, 3, 3]); expect(mm('*cube(50); %cube(60); cube(1);')).toEqual([1, 1, 1]); expect(mm('let(s=4) cube(s);')).toEqual([4, 4, 4]);
  });
  it('scritte con i buchi giusti', () => {
    const pieno = cm3('linear_extrude(1) text("I", size=10);'), o = fa('linear_extrude(1) text("O", size=10, halign="center", valign="center");').misure;
    expect(pieno).toBeGreaterThan(5); expect(o.y).toBeGreaterThan(9); expect(o.y).toBeLessThan(11.5); expect(o.cm3 * 1000).toBeLessThan(o.x * o.y * 0.6);
    expect(fa('difference(){ cube([60,20,3]); translate([30,10,2]) linear_extrude(2) text("Gian è qui", size=8, halign="center", valign="center"); }').misure.pezzi).toBe(1);
  });
});
describe('errori comprensibili', () => {
  it('dice cosa e dove', () => {
    expect(errore('cube(10);\ncubo(3);')).toBe('Riga 2: «cubo» non esiste in questo linguaggio'); expect(errore('cube(10')).toMatch(/manca/); expect(errore('difference(){ cube(1); cube(1);')).toMatch(/incompleto/);
    expect(errore('square(10);')).toMatch(/piatto/); expect(errore('cube([1,-2,3]);')).toMatch(/maggiore di zero/); expect(errore('include <x.scad>')).toMatch(/librerie/); expect(errore('')).toMatch(/vuoto/); expect(errore('difference(){cube(1);cube(2);}')).toMatch(/vuoto/);
  });
  it('si ferma sui modelli senza fine', () => {
    expect(errore('module a(){ a(); } a();')).toMatch(/senza fermarsi/); expect(errore('function f(x)=f(x+1); cube(f(1));')).toMatch(/senza fermarsi/); expect(errore('for(i=[0:1000000]) cube(1);')).toMatch(/troppi passi/);
  });
  it('non raggiunge nulla fuori dal modello', () => { expect(errore('cube(constructor("return process")());')).not.toBe(''); expect(errore('x = globalThis; cube(x.y);')).not.toBe(''); expect(errore('cube(toString(1));')).toMatch(/non esiste/); });
});
it('esporta file validi e segnala supporti e pezzi staccati', () => {
  const t = fa('translate([0,0,20]) cube([30,30,3]); cylinder(d=6,h=20,$fn=60); translate([50,0,0]) cube(5);'); expect(t.misure.sbalzi).toBe(true); expect(t.misure.pezzi).toBe(2); expect(fa('cube(10);').misure).toMatchObject({ sbalzi: false, pezzi: 1 });
  const g = fa('module dente(){ translate([18,-2,0]) cube([5,4,8]); } difference(){ union(){ cylinder(r=19,h=8,$fn=90); for(i=[0:17]) rotate(i*20) dente(); } translate([0,0,-1]) cylinder(d=5,h=10,$fn=40); }');
  mkdirSync('dist/prove', { recursive: true }); writeFileSync('dist/prove/ingranaggio.stl', stl(g.maglia)); writeFileSync('dist/prove/ingranaggio.3mf', tremf(g.maglia, 'Ingranaggio <1>')); expect(stl(g.maglia).length).toBe(84 + g.misure.triangoli * 50);
});
it('il motore pubblicato è lo stesso delle dipendenze', () => { for (const f of ['manifold.js', 'manifold.wasm']) expect(readFileSync(`public/motori/${f}`).equals(readFileSync(`node_modules/manifold-3d/${f}`))).toBe(true); });
