import { identita, verifica, type Identita } from '@/lib/identita';
import type { Punto } from './formato';
import { aereaDi, fondoDi, type Fondo, type Vista } from './fondi';

const LATO = 1200, BORDO = 90, TESSERA = 256;
const proietta = ([lat, lon]: Punto, z: number): [number, number] => {
  const n = TESSERA * 2 ** z, r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n];
};
const carica = (chi: Identita, url: string) => new Promise<HTMLImageElement | null>((ok) => {
  verifica(chi);
  const i = new Image();
  const fine = (v: HTMLImageElement | null) => { chi.signal.removeEventListener('abort', ferma); ok(v); };
  const ferma = () => { i.removeAttribute('src'); fine(null); };
  chi.signal.addEventListener('abort', ferma);
  i.crossOrigin = 'anonymous'; i.onload = () => fine(i); i.onerror = () => fine(null); i.src = url;
});
const soloTesto = (html: string) => html.replace(/<[^>]+>/g, '').replace(' · correggi la mappa', '');

/** Il quadro più ravvicinato che contiene tutto il percorso, con lo sfondo adatto a quella distanza. */
export function inquadra(punti: Punto[], vista: Vista): { z: number; centro: [number, number]; fondo: Fondo } {
  const medio: Punto = [(Math.min(...punti.map((p) => p[0])) + Math.max(...punti.map((p) => p[0]))) / 2, (Math.min(...punti.map((p) => p[1])) + Math.max(...punti.map((p) => p[1]))) / 2];
  const base = fondoDi(vista), aerea = vista === 'satellite' ? aereaDi(medio) : null;
  let z = Math.min(17, aerea?.massimo ?? base.massimo);
  const misura = () => {
    const q = punti.map((p) => proietta(p, z)), xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
    return { largo: Math.max(...xs) - Math.min(...xs), alto: Math.max(...ys) - Math.min(...ys), centro: [(Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...ys) + Math.min(...ys)) / 2] as [number, number] };
  };
  while (z > 1 && Math.max(misura().largo, misura().alto) > LATO - 2 * BORDO) z--;
  return { z, centro: misura().centro, fondo: aerea && z >= (aerea.minimo ?? 0) ? aerea : base };
}

/** Un'immagine da mandare a chi viene in gita: al massimo 36 tessere, quasi tutte già viste sullo schermo. */
export async function immagine(tappe: { punto: Punto; numero: number }[], linea: Punto[], vista: Vista, chi = identita()): Promise<Uint8Array> {
  verifica(chi);
  const { z, centro, fondo } = inquadra([...linea, ...tappe.map((t) => t.punto)], vista);
  const tela = document.createElement('canvas');
  tela.width = tela.height = LATO;
  const g = tela.getContext('2d')!;
  g.fillStyle = '#dcdcdc'; g.fillRect(0, 0, LATO, LATO);
  const x0 = centro[0] - LATO / 2, y0 = centro[1] - LATO / 2, n = 2 ** z, lavori: (() => Promise<boolean>)[] = [];
  for (let x = Math.floor(x0 / TESSERA); x * TESSERA < x0 + LATO; x++) for (let y = Math.max(0, Math.floor(y0 / TESSERA)); y * TESSERA < y0 + LATO && y < n; y++) {
    lavori.push(async () => {
      const i = await carica(chi, fondo.url(z, ((x % n) + n) % n, y));
      if (i) g.drawImage(i, Math.round(x * TESSERA - x0), Math.round(y * TESSERA - y0));
      return Boolean(i);
    });
  }
  const esiti: boolean[] = [];
  while (lavori.length) {
    verifica(chi);
    esiti.push(...(await Promise.all(lavori.splice(0, 4).map((f) => f()))));
  }
  verifica(chi);
  if (!esiti.some(Boolean)) throw new Error('Lo sfondo della mappa ora non si carica. Riprova.');
  const qui = (p: Punto): [number, number] => { const [x, y] = proietta(p, z); return [x - x0, y - y0]; };
  if (linea.length) {
    g.lineJoin = g.lineCap = 'round';
    for (const [colore, spesso] of [['#ffffff', 11], ['#E0109F', 6]] as const) {
      g.beginPath(); linea.forEach((p, i) => (i ? g.lineTo(...qui(p)) : g.moveTo(...qui(p)))); g.strokeStyle = colore; g.lineWidth = spesso; g.stroke();
    }
  }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 24px sans-serif';
  // Al contrario: partenza e arrivo spesso coincidono e deve vedersi l'1.
  for (let i = tappe.length - 1; i >= 0; i--) {
    const [x, y] = qui(tappe[i].punto);
    g.beginPath(); g.arc(x, y, 20, 0, 7); g.fillStyle = '#0E0B0F'; g.fill(); g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.stroke();
    g.fillStyle = '#ffffff'; g.fillText(String(tappe[i].numero), x, y + 1);
  }
  const firma = soloTesto(fondo.firma) + (/OpenStreetMap/.test(fondo.firma) ? '' : ' · percorso © OpenStreetMap');
  g.font = '18px sans-serif'; g.textAlign = 'right';
  const largo = g.measureText(firma).width + 20;
  g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(LATO - largo, LATO - 32, largo, 32); g.fillStyle = '#222'; g.fillText(firma, LATO - 10, LATO - 15);
  const b = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/jpeg', 0.88));
  if (!b) throw new Error('Immagine non creata. Riprova.');
  return new Uint8Array(await b.arrayBuffer());
}
