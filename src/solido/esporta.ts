import { strToU8, zipSync } from 'fflate';
import type { Manifold } from 'manifold-3d';

export type Maglia = { punti: Float32Array; triangoli: Uint32Array };
export type Misure = { x: number; y: number; z: number; cm3: number; grammi: number; pezzi: number; sbalzi: boolean; triangoli: number };
export type Solido = { maglia: Maglia; misure: Misure };

/** Appoggia il pezzo sul piatto, al centro, e lo misura. I millimetri sono quelli scritti nel modello. */
export function finisci(m: Manifold): Solido {
  const b = m.boundingBox(), posato = m.translate([-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]]), g = posato.getMesh();
  const n = g.numProp, punti = n === 3 ? g.vertProperties : new Float32Array((g.vertProperties.length / n) * 3).map((_, i) => g.vertProperties[Math.floor(i / 3) * n + (i % 3)]);
  const triangoli = g.triVerts, P = (i: number) => [punti[3 * i], punti[3 * i + 1], punti[3 * i + 2]];
  // Superfici rivolte in basso oltre 45 gradi e staccate dal piatto: lì servono supporti.
  let appese = 0;
  for (let t = 0; t < triangoli.length; t += 3) {
    const [p, q, r] = [P(triangoli[t]), P(triangoli[t + 1]), P(triangoli[t + 2])], u = q.map((x, i) => x - p[i]), v = r.map((x, i) => x - p[i]);
    const nz = u[0] * v[1] - u[1] * v[0], area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], nz);
    if (area > 0 && nz / area < -0.72 && Math.min(p[2], q[2], r[2]) > 0.05) appese += area / 2;
  }
  const cm3 = m.volume() / 1000;
  return {
    maglia: { punti, triangoli },
    misure: { x: b.max[0] - b.min[0], y: b.max[1] - b.min[1], z: b.max[2] - b.min[2], cm3, grammi: cm3 * 1.24, pezzi: m.decompose().length, sbalzi: appese > 25, triangoli: triangoli.length / 3 },
  };
}

export function stl({ punti, triangoli }: Maglia): Uint8Array {
  const n = triangoli.length / 3, v = new DataView(new ArrayBuffer(84 + n * 50));
  new Uint8Array(v.buffer).set(strToU8('Gian AI'));
  v.setUint32(80, n, true);
  for (let t = 0, o = 84; t < n; t++, o += 50) {
    const p = [0, 1, 2].map((k) => { const i = triangoli[3 * t + k] * 3; return [punti[i], punti[i + 1], punti[i + 2]]; }), u = p[1].map((x, i) => x - p[0][i]), w = p[2].map((x, i) => x - p[0][i]);
    const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...c) || 1;
    [...c.map((x) => x / l), ...p.flat()].forEach((x, i) => v.setFloat32(o + i * 4, x, true));
  }
  return new Uint8Array(v.buffer);
}

const xml = (t: string) => t.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** 3MF: porta con sé i millimetri, quindi il programma di stampa non deve indovinare la scala. */
export function tremf({ punti, triangoli }: Maglia, titolo: string): Uint8Array {
  const v: string[] = [], t: string[] = [], n = (x: number) => String(Math.round(x * 1e5) / 1e5);
  for (let i = 0; i < punti.length; i += 3) v.push(`<vertex x="${n(punti[i])}" y="${n(punti[i + 1])}" z="${n(punti[i + 2])}"/>`);
  for (let i = 0; i < triangoli.length; i += 3) t.push(`<triangle v1="${triangoli[i]}" v2="${triangoli[i + 1]}" v3="${triangoli[i + 2]}"/>`);
  const testa = '<?xml version="1.0" encoding="UTF-8"?>\n';
  return zipSync({
    '[Content_Types].xml': strToU8(`${testa}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`),
    '_rels/.rels': strToU8(`${testa}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`),
    '3D/3dmodel.model': strToU8(`${testa}<model unit="millimeter" xml:lang="it-IT" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${xml(titolo)}</metadata><metadata name="Application">Gian AI</metadata><resources><object id="1" type="model"><mesh><vertices>${v.join('')}</vertices><triangles>${t.join('')}</triangles></mesh></object></resources><build><item objectid="1"/></build></model>`),
  });
}
