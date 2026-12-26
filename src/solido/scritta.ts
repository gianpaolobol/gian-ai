import { parse } from 'opentype.js';
import type { Scritta } from './costruisci';

/** Trasforma le lettere di un carattere TrueType in contorni da estrudere. */
export function scrittaDa(carattere: ArrayBuffer): Scritta {
  const f = parse(carattere);
  return (testo, corpo) => {
    // Come OpenSCAD: `size` è circa l'altezza di una maiuscola, non il corpo tipografico.
    const em = corpo * 1.39, contorni: [number, number][][] = [];
    let c: [number, number][] = [], x = 0, y = 0;
    const curva = (n: number, p: (t: number) => [number, number]) => { for (let i = 1; i <= n; i++) c.push(p(i / n)); };
    for (const k of f.getPath(testo, 0, 0, em).commands as any[]) {
      if (k.type === 'M') { if (c.length > 2) contorni.push(c); c = [[k.x, -k.y]]; }
      else if (k.type === 'L') c.push([k.x, -k.y]);
      else if (k.type === 'Q') { const [a, b] = [x, y]; curva(6, (t) => [(1 - t) ** 2 * a + 2 * t * (1 - t) * k.x1 + t * t * k.x, -((1 - t) ** 2 * b + 2 * t * (1 - t) * k.y1 + t * t * k.y)]); }
      else if (k.type === 'C') { const [a, b] = [x, y]; curva(8, (t) => [(1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * k.x1 + 3 * t * t * (1 - t) * k.x2 + t ** 3 * k.x, -((1 - t) ** 3 * b + 3 * t * (1 - t) ** 2 * k.y1 + 3 * t * t * (1 - t) * k.y2 + t ** 3 * k.y)]); }
      else if (k.type === 'Z') { if (c.length > 2) contorni.push(c); c = []; }
      if (k.x !== undefined) { x = k.x; y = k.y; }
    }
    if (c.length > 2) contorni.push(c);
    return { contorni, larghezza: f.getAdvanceWidth(testo, em) };
  };
}
