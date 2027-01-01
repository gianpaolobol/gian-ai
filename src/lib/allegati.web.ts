import { chiaveLocale, identita, verifica } from '@/lib/identita';
import type { Pixel } from '@/vettori/ricalco';
import { attendi, db } from './immagini';
import type { Allegato, TipoAllegato } from './opere';

export const disponibile = true;
export type Conservato = { nome: string; tipo: TipoAllegato; dati: Uint8Array };
/** I file restano solo su questo dispositivo. Al server vanno la scheda e, per le immagini, una copia ridotta da mostrare all'AI. */
const memoria = new Map<string, Conservato>(), MASSIMO = 25, PESO = 30 * 1024 * 1024;
const tipoDi = (nome: string, mime: string): TipoAllegato | null => (/\.(dwg|dxf|svg)$/i.test(nome) ? 'disegno' : /\.(stl|3mf)$/i.test(nome) ? 'solido' : /^image\//.test(mime) || /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(nome) ? 'immagine' : null);

export async function ritrovaAllegato(id: string): Promise<Conservato | null> {
  id = chiaveLocale(id);
  const pronto = memoria.get(id); if (pronto) return pronto; const d = await db(); if (!d) return null;
  try { const v = await attendi<Conservato>(d.transaction('allegati').objectStore('allegati').get(id)); if (v) memoria.set(id, v); return v ?? null; } catch { return null; }
}
async function conserva(id: string, v: Conservato) {
  id = chiaveLocale(id);
  memoria.set(id, v); const d = await db(); if (!d) return;
  try { const s = d.transaction('allegati', 'readwrite').objectStore('allegati'); s.put(v, id); const tutti = (await attendi(s.getAllKeys())) as string[] | null; if (tutti && tutti.length > MASSIMO) for (const x of [...tutti].sort().slice(0, tutti.length - MASSIMO)) if (x !== id) s.delete(x); } catch { /* resta fino alla chiusura */ }
}
/** Apre la scelta del file. Null = annullato. */
export const scegliFile = () => new Promise<File | null>((ok) => {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,.dwg,.dxf,.svg,.stl,.3mf,.pdf,.docx,.xlsx,.srt,.vtt'; i.style.display = 'none'; i.setAttribute('aria-label', 'File da allegare'); document.body.append(i);
  const fine = (f: File | null) => { i.remove(); ok(f); }; i.onchange = () => fine(i.files?.[0] ?? null); i.oncancel = () => fine(null); i.click();
});
async function quadro(dati: Uint8Array, lato: number): Promise<HTMLCanvasElement> {
  const b = new Blob([dati as BlobPart]), i = await createImageBitmap(b, { imageOrientation: 'from-image' }).catch(() => new Promise<HTMLImageElement>((ok, ko) => { const u = URL.createObjectURL(b), im = new Image(); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => { URL.revokeObjectURL(u); ko(new Error('Questa immagine non si apre. Prova in JPG o PNG.')); }; im.src = u; }));
  const w = 'naturalWidth' in i ? i.naturalWidth : i.width, h = 'naturalHeight' in i ? i.naturalHeight : i.height, k = Math.min(1, lato / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const g = c.getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; g.drawImage(i as CanvasImageSource, 0, 0, c.width, c.height); if ('close' in i) i.close(); return c;
}
export async function pixel(dati: Uint8Array, lato: number): Promise<Pixel> { const c = await quadro(dati, lato); return { dati: c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data, l: c.width, h: c.height }; }
/** Copia per l'AI: bianca sotto, senza dati nascosti della foto (posizione compresa). */
const copie = new Map<string, string>();
/** Sempre la stessa copia finché l'app è aperta: Safari può cambiare qualche punto a ogni lettura, e il permesso vale per una copia precisa. */
export async function perAI(id: string): Promise<string | null> { const k = chiaveLocale(id), c = copie.get(k) ?? (await copiaPerAI(id)); if (c) copie.set(k, c); return c; }
async function copiaPerAI(id: string): Promise<string | null> { const f = await ritrovaAllegato(id); if (f?.tipo !== 'immagine') return null; const c = await quadro(f.dati, 1_024), b = document.createElement('canvas'); b.width = c.width; b.height = c.height; const g = b.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, b.width, b.height); g.drawImage(c, 0, 0); return b.toDataURL('image/jpeg', 0.85); }

/** Copia per il motore 3D: senza dati nascosti della foto, con la trasparenza se c'è perché dice già qual è l'oggetto. */
export async function perScultura(id: string): Promise<string | null> {
  const f = await ritrovaAllegato(id); if (f?.tipo !== 'immagine') return null; const c = await quadro(f.dati, 1_280), d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let vuoti = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 16) vuoti++;
  return vuoti > d.length / 400 ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
}

const n = (x: number) => String(Number(x.toFixed(2)));
/** Legge il file, lo descrive in poche righe e lo conserva qui. */
export async function allega(file: File): Promise<Allegato> {
  const chi = identita();
  if (/\.(srt|vtt)$/i.test(file.name)) {
    if (file.size > 2_000_000) throw new Error('Scegli sottotitoli fino a 2 MB.');
    const { sottotitoli } = await import('@/documenti/sottotitoli');
    const dati = await file.arrayBuffer();
    verifica(chi);
    const scheda = sottotitoli(new TextDecoder('utf-8', { fatal: true }).decode(dati));
    return { tipo: 'lettura', nome: file.name, id: crypto.randomUUID().replace(/-/g, ''), scheda };
  }
  if (/\.(pdf|docx|xlsx)$/i.test(file.name)) {
    if (file.size > 12_000_000) throw new Error('Scegli un documento fino a 12 MB.');
    const { leggiPdf, office } = await import('@/documenti/lettura');
    const dati = new Uint8Array(await file.arrayBuffer());
    const scheda = /\.pdf$/i.test(file.name) ? await leggiPdf(dati) : office(dati, /\.docx$/i.test(file.name));
    return { tipo: 'lettura', nome: file.name, id: crypto.randomUUID().replace(/-/g, ''), scheda };
  }
  const tipo = tipoDi(file.name, file.type); if (!tipo) throw new Error('Per ora si allegano SRT, VTT, PDF, DOCX, XLSX, immagini, DWG, DXF, SVG, STL e 3MF.'); if (file.size > PESO) throw new Error('Il file è troppo grande: massimo 30 MB.');
  let dati = new Uint8Array(await file.arrayBuffer()), scheda = '';
  if (tipo === 'immagine') { const c = await quadro(dati, 1_800); dati = new Uint8Array(await (await new Promise<Blob>((ok, ko) => c.toBlob((b) => (b ? ok(b) : ko(new Error('Questa immagine non si apre.'))), 'image/png'))).arrayBuffer()); scheda = `Immagine ${c.width} x ${c.height} pixel.`; }
  else if (tipo === 'disegno') { const [{ apriDisegno }, { scheda: descrivi }] = await Promise.all([import('@/vettori/nucleo'), import('@/vettori/cad')]); scheda = descrivi(await apriDisegno(file.name, dati), file.name); }
  else { const [{ maglia }, { misureDi }] = await Promise.all([import('@/solido/nucleo'), import('@/solido/importa')]), m = maglia(file.name, dati), q = misureDi(m); scheda = `Modello 3D ${/3mf$/i.test(file.name) ? '3MF' : 'STL'}: ${q.map(n).join(' x ')} mm (x, y, z), ${m.triangoli.length / 3} triangoli.`; }
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); verifica(chi); await conserva(id, { nome: file.name, tipo, dati }); return { id, tipo, nome: file.name, scheda };
}
