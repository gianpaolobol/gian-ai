import { useEffect, useRef } from 'react';
import { ingombro, type Segno } from '@/vettori/cad';
import { colori } from '@/lib/tema';

/** Il disegno come in un CAD: fondo scuro, si sposta col dito e si ingrandisce con due. */
export function Vista2D({ segni, nome }: { segni: Segno[]; nome: string }) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = tela.current!, g = c.getContext('2d'), b = ingombro(segni); if (!g || !b) return;
    // Il blu puro sul nero non si legge: si schiarisce solo a schermo.
    const chiaro = (h: string) => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), l = 0.299 * v[0] + 0.587 * v[1] + 0.114 * v[2]; return l > 70 ? h : `rgb(${v.map((x) => Math.round(x + (255 - x) * 0.45)).join(',')})`; };
    const tinte = new Map<string, string>(), tinta = (h: string) => tinte.get(h) ?? tinte.set(h, chiaro(h)).get(h)!;
    let zoom = 1, sx = 0, sy = 0, chiesto = 0; const cx = (b[0][0] + b[1][0]) / 2, cy = (b[0][1] + b[1][1]) / 2, L = b[1][0] - b[0][0] || 1, H = b[1][1] - b[0][1] || 1;
    const disegna = () => {
      chiesto = 0; const d = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * d), h = Math.round(c.clientHeight * d); if (!w || !h) return; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      const k = Math.min((w - 24 * d) / L, (h - 24 * d) / H) * zoom, X = (x: number) => w / 2 + (x - cx) * k + sx * d, Y = (y: number) => h / 2 - (y - cy) * k + sy * d;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
      for (const s of segni) {
        if (s.t === 'linea') { g.beginPath(); for (const p of [s.p, ...(s.buchi ?? [])]) { p.forEach((q, i) => (i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1])))); if (s.chiusa) g.closePath(); } if (s.pieno) { g.fillStyle = tinta(s.colore); g.globalAlpha = 0.75; g.fill('evenodd'); g.globalAlpha = 1; } else { g.strokeStyle = tinta(s.colore); g.lineWidth = d * Math.max(0.8, Math.min(2.6, s.spessore * 5)); g.stroke(); } continue; }
        const corpo = s.h * k * 1.38; if (corpo < 2.5 * d) continue; const r = s.s.split('\n');
        g.save(); g.translate(X(s.o[0]), Y(s.o[1])); g.rotate(-s.ang); g.font = `${corpo}px sans-serif`; g.fillStyle = tinta(s.colore); g.textAlign = s.ax === 0.5 ? 'center' : s.ax ? 'right' : 'left'; r.forEach((t, i) => g.fillText(t, 0, s.h * k * (s.ay + (i - (r.length - 1) * (1 - s.ay)) * 1.6))); g.restore();
      }
    };
    const chiedi = () => { chiesto ||= requestAnimationFrame(disegna); };
    const verso = (f: number, px: number, py: number) => { const n = Math.min(200, Math.max(0.5, zoom * f)), r = n / zoom, q = c.getBoundingClientRect(), x = px - q.left - q.width / 2, y = py - q.top - q.height / 2; sx = x - (x - sx) * r; sy = y - (y - sy) * r; zoom = n; };
    const dita = new Map<number, [number, number]>(); let aperte = 0;
    const giu = (e: PointerEvent) => { c.setPointerCapture(e.pointerId); dita.set(e.pointerId, [e.clientX, e.clientY]); aperte = 0; };
    const muovi = (e: PointerEvent) => { const prima = dita.get(e.pointerId); if (!prima) return; dita.set(e.pointerId, [e.clientX, e.clientY]); const [p, q] = [...dita.values()]; if (q) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]); if (aperte) verso(l / aperte, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); aperte = l; } else { sx += e.clientX - prima[0]; sy += e.clientY - prima[1]; } chiedi(); };
    const su = (e: PointerEvent) => { dita.delete(e.pointerId); aperte = 0; }, ruota = (e: WheelEvent) => { e.preventDefault(); verso(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY); chiedi(); }, intero = () => { zoom = 1; sx = sy = 0; chiedi(); };
    const eventi = [['pointerdown', giu], ['pointermove', muovi], ['pointerup', su], ['pointercancel', su], ['wheel', ruota], ['dblclick', intero]] as const;
    for (const [n, f] of eventi) c.addEventListener(n, f as EventListener, { passive: false }); const oss = new ResizeObserver(chiedi); oss.observe(c); disegna();
    return () => { oss.disconnect(); cancelAnimationFrame(chiesto); for (const [n, f] of eventi) c.removeEventListener(n, f as EventListener); };
  }, [segni]);
  return <canvas ref={tela} role="img" aria-label={`Disegno ${nome}: trascina per spostarlo, due tocchi per vederlo intero`} style={{ width: '100%', height: 300, borderRadius: 12, background: colori.nero, touchAction: 'none', cursor: 'grab', display: 'block' }} />;
}
