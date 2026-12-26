import { useEffect, useRef } from 'react';
import type { Maglia } from '@/solido/esporta';
import { colori } from '@/lib/tema';

const VERTICE = 'attribute vec3 p;attribute vec3 n;uniform mat4 m;uniform mat3 r;varying vec3 v;void main(){v=r*n;gl_Position=m*vec4(p,1.);}';
const COLORE = 'precision mediump float;varying vec3 v;void main(){vec3 n=normalize(v);float a=max(dot(n,normalize(vec3(.4,.7,.8))),0.);float b=max(dot(n,normalize(vec3(-.8,-.1,.4))),0.);gl_FragColor=vec4(vec3(1.,.42,.80)*(.16+.72*a)+vec3(.51,.92,1.)*.32*b,1.);}';

/** Il pezzo si gira col dito e si ingrandisce con due. Una faccia, una luce: gli spigoli si vedono come sono. */
export function Vista3D({ maglia, nome }: { maglia: Maglia; nome: string }) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = tela.current!, g = c.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
    if (!g) return;
    const { punti, triangoli } = maglia, P = new Float32Array(triangoli.length * 3), N = new Float32Array(P.length);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < punti.length; i++) { lo[i % 3] = Math.min(lo[i % 3], punti[i]); hi[i % 3] = Math.max(hi[i % 3], punti[i]); }
    const centro = lo.map((x, i) => (x + hi[i]) / 2), raggio = Math.hypot(...hi.map((x, i) => x - lo[i])) / 2 || 1;
    for (let t = 0; t < triangoli.length; t += 3) {
      const q = [0, 1, 2].map((k) => [0, 1, 2].map((a) => (punti[triangoli[t + k] * 3 + a] - centro[a]) / raggio)), u = q[1].map((x, a) => x - q[0][a]), w = q[2].map((x, a) => x - q[0][a]);
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (let k = 0; k < 3; k++) { P.set(q[k], (t + k) * 3); N.set(n, (t + k) * 3); }
    }
    const prog = g.createProgram()!;
    for (const [tipo, testo] of [[g.VERTEX_SHADER, VERTICE], [g.FRAGMENT_SHADER, COLORE]] as const) { const s = g.createShader(tipo)!; g.shaderSource(s, testo); g.compileShader(s); g.attachShader(prog, s); }
    g.linkProgram(prog); g.useProgram(prog); g.enable(g.DEPTH_TEST);
    for (const [nomeA, dati] of [['p', P], ['n', N]] as const) { g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, dati, g.STATIC_DRAW); const a = g.getAttribLocation(prog, nomeA); g.enableVertexAttribArray(a); g.vertexAttribPointer(a, 3, g.FLOAT, false, 0, 0); }
    const uM = g.getUniformLocation(prog, 'm'), uR = g.getUniformLocation(prog, 'r');
    let giro = -0.6, alza = -1.05, zoom = 1, chiesto = 0;
    const disegna = () => {
      chiesto = 0;
      const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      const [a, b, e, f] = [Math.cos(giro), Math.sin(giro), Math.cos(alza), Math.sin(alza)], r = [a, b * e, b * f, -b, a * e, a * f, 0, -f, e];
      const sx = w > h ? (0.92 * zoom * h) / w : 0.92 * zoom, sy = w > h ? 0.92 * zoom : (0.92 * zoom * w) / h;
      g.uniformMatrix3fv(uR, false, r);
      g.uniformMatrix4fv(uM, false, [r[0] * sx, r[1] * sy, -r[2] * 0.3, 0, r[3] * sx, r[4] * sy, -r[5] * 0.3, 0, r[6] * sx, r[7] * sy, -r[8] * 0.3, 0, 0, 0, 0, 1]);
      g.drawArrays(g.TRIANGLES, 0, triangoli.length);
    };
    const chiedi = () => { chiesto ||= requestAnimationFrame(disegna); };
    const dita = new Map<number, [number, number]>(); let aperte = 0;
    const giu = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); dita.set(e.pointerId, [e.clientX, e.clientY]); aperte = 0; };
    const muovi = (e: PointerEvent) => {
      const prima = dita.get(e.pointerId); if (!prima) return; dita.set(e.pointerId, [e.clientX, e.clientY]);
      if (dita.size === 2) { const [a, b] = [...dita.values()], l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (aperte) zoom = Math.min(6, Math.max(0.5, (zoom * l) / aperte)); aperte = l; }
      else { giro += (e.clientX - prima[0]) * 0.01; alza = Math.min(0, Math.max(-Math.PI, alza + (e.clientY - prima[1]) * 0.01)); }
      chiedi();
    };
    const su = (e: PointerEvent) => { dita.delete(e.pointerId); aperte = 0; };
    const ruota = (e: WheelEvent) => { e.preventDefault(); zoom = Math.min(6, Math.max(0.5, zoom * Math.exp(-e.deltaY * 0.0015))); chiedi(); };
    c.addEventListener('pointerdown', giu); c.addEventListener('pointermove', muovi); c.addEventListener('pointerup', su); c.addEventListener('pointercancel', su); c.addEventListener('wheel', ruota, { passive: false });
    const oss = new ResizeObserver(chiedi); oss.observe(c); disegna();
    // I telefoni concedono pochi disegni 3D insieme: si libera appena il pezzo esce di scena.
    return () => { oss.disconnect(); cancelAnimationFrame(chiesto); for (const [n, f] of [['pointerdown', giu], ['pointermove', muovi], ['pointerup', su], ['pointercancel', su], ['wheel', ruota]] as const) c.removeEventListener(n, f as EventListener); g.getExtension('WEBGL_lose_context')?.loseContext(); };
  }, [maglia]);
  return <canvas ref={tela} role="img" aria-label={`Anteprima di ${nome}: trascina per girarla`} style={{ width: '100%', height: 280, borderRadius: 12, background: colori.nero, touchAction: 'none', cursor: 'grab', display: 'block' }} />;
}
