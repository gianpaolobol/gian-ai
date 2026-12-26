import 'leaflet/dist/leaflet.css';
import type * as Leaflet from 'leaflet';
import { useEffect, useRef, useState } from 'react';
import { colori } from '@/lib/tema';
import { STRADE, aereaDi, fondoDi, type Fondo } from '@/mappe/fondi';
import type { PropsCartina } from './Cartina';

const disco = (n: number) => `<div style="width:28px;height:28px;border-radius:14px;box-sizing:border-box;border:2px solid #fff;background:${colori.superficie};color:#fff;font:600 14px/24px sans-serif;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.5)">${n}</div>`;

export function Cartina({ punti, nomi, linea, vista, segna, onSposta }: PropsCartina) {
  const cella = useRef<HTMLDivElement>(null), azione = useRef(onSposta), tocco = useRef(segna);
  const [mappa, setMappa] = useState<{ L: typeof Leaflet; m: Leaflet.Map } | null>(null);
  useEffect(() => { azione.current = onSposta; tocco.current = segna; });

  useEffect(() => {
    let vivo = true, m: Leaflet.Map | null = null, oss: ResizeObserver | null = null;
    // Leaflet vuole una finestra: si carica solo qui, mai mentre si prepara la pagina.
    import('leaflet').then((modulo) => {
      const L = ((modulo as any).default ?? modulo) as typeof Leaflet;
      if (!vivo || !cella.current) return;
      m = L.map(cella.current, { zoomSnap: 0.5, attributionControl: true }).setView([42.5, 12.5], 5);
      m.attributionControl.setPrefix(false);
      L.control.scale({ imperial: false }).addTo(m);
      m.on('click', (e) => { if (tocco.current !== null) azione.current(tocco.current, [e.latlng.lat, e.latlng.lng]); });
      oss = new ResizeObserver(() => m?.invalidateSize());
      oss.observe(cella.current);
      setMappa({ L, m });
    }).catch(() => {});
    return () => { vivo = false; oss?.disconnect(); m?.remove(); };
  }, []);

  // Sfondo. Dall'alto, da vicino, si aggiunge la fotografia aerea della zona che si sta guardando.
  useEffect(() => {
    if (!mappa) return;
    const { L, m } = mappa;
    const strato = (f: Fondo, sopra: boolean) => {
      const s = L.tileLayer('', { maxZoom: 20, maxNativeZoom: f.massimo, minZoom: sopra ? f.minimo : 0, attribution: f.firma, crossOrigin: 'anonymous', className: '' });
      s.getTileUrl = (c) => f.url(c.z, c.x, c.y);
      return s;
    };
    const base = strato(fondoDi(vista), false).addTo(m);
    if (vista !== 'satellite') return () => { base.remove(); };
    // Il percorso viene comunque da OpenStreetMap: la firma resta anche sulle fotografie.
    m.attributionControl.addAttribution(STRADE.firma);
    let foto: Leaflet.TileLayer | null = null, quale: Fondo | null = null;
    const aggiorna = () => {
      const c = m.getCenter(), f = aereaDi([c.lat, c.lng]);
      if (f === quale) return;
      foto?.remove(); quale = f; foto = f ? strato(f, true).addTo(m) : null;
    };
    aggiorna();
    m.on('moveend', aggiorna);
    return () => { m.off('moveend', aggiorna); foto?.remove(); base.remove(); m.attributionControl.removeAttribution(STRADE.firma); };
  }, [mappa, vista]);

  const forma = punti.map((p) => p?.join()).join('|');
  useEffect(() => {
    if (!mappa) return;
    const { L, m } = mappa, gruppo = L.layerGroup().addTo(m);
    if (linea.length) {
      L.polyline(linea, { color: '#fff', weight: 8, opacity: 0.9, interactive: false }).addTo(gruppo);
      L.polyline(linea, { color: '#E0109F', weight: 4.5, interactive: false }).addTo(gruppo);
    }
    punti.forEach((p, i) => {
      if (!p) return;
      const s = L.marker(p, { draggable: true, icon: L.divIcon({ html: disco(i + 1), className: '', iconSize: [28, 28] }), alt: `${i + 1}. ${nomi[i]}`, zIndexOffset: (punti.length - i) * 10 }).addTo(gruppo);
      // Testo, mai HTML: il nome arriva da fuori.
      const nome = document.createElement('span');
      nome.textContent = `${i + 1}. ${nomi[i]}`;
      s.bindTooltip(nome, { direction: 'top', offset: [0, -14] });
      s.on('dragend', () => { const q = s.getLatLng(); azione.current(i, [q.lat, q.lng]); });
    });
    return () => { gruppo.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappa, forma, linea, nomi.join('|')]);

  // Si inquadra tutto quando cambiano le tappe trovate, non quando se ne sposta una col dito.
  const quante = punti.filter(Boolean).length;
  useEffect(() => {
    if (!mappa || !quante) return;
    const tutti = [...linea, ...punti.filter((p) => p !== null)];
    mappa.m.fitBounds(mappa.L.latLngBounds(tutti), { padding: [30, 30], maxZoom: quante === 1 ? 16 : 17, animate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappa, quante, Boolean(linea.length)]);

  return <div ref={cella} role="region" aria-label="Mappa" style={{ width: '100%', height: 360, borderRadius: 12, overflow: 'hidden', background: '#dcdcdc', isolation: 'isolate', cursor: segna !== null ? 'crosshair' : undefined }} />;
}
