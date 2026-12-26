import { chiama } from './api';
import { perScultura } from './allegati';
import { attendi, db } from './immagini';
import type { Rapporto, EsitoScultura } from '@/server/scultura';
import type { Allegato, Opera } from './opere';

export type Dettaglio = 'bozza' | 'normale' | 'fine';
export type Ordine = { altezza: number; dettaglio: Dettaglio; seme: number };

const TRE_D = /\b(3 ?d|tridimensional\w*|tutto tondo|scultura|statua|statuetta)\b/i;
/** Questi lavori li fa già l'app sul dispositivo, senza mandare la foto a nessuno. */
const ALTRO = /\b(litofani\w*|(basso|alto)?rilievo|contorn\w*|sagom\w*|silhouette|logo|scritt[ae]|portachiav\w*|estru\w+|targ(a|he|hett\w*)|vettorial\w*|dxf|dwg|svg|piant[ae]|planimetri\w*|timbro|formin\w*|scatol\w*|incastr\w*|for[oi]|openscad)\b/i;
const NON = /\b(come (si|faccio|posso|funziona)|cos['’]è|spieg\w+|descriv\w+|cerca\w*|trova\w*|dimmi|quanto|perch[eé]|puoi dirmi)\b/i;
const misura = (t: string): number | null => { const m = /(\d+(?:[.,]\d+)?)\s*(mm|cm|millimetri|centimetri)\b/i.exec(t); if (!m) return null; const v = Number(m[1].replace(',', '.')) * (/^m/i.test(m[2]) ? 1 : 10); return Math.min(1_000, Math.max(5, Math.round(v * 10) / 10)); };
const blocco = (titolo: string, o: Ordine) => `<<<SCULTURA ${titolo}\naltezza ${o.altezza}\ndettaglio ${o.dettaglio}\nvariante ${o.seme}\n<<<FINE`;

/** «Fai il modello 3D di questa foto»: lo riconosce la struttura, senza chiamare un'AI. Null = non è questo. */
export function comandoScultura(testo: string, a: Allegato | null): string | null {
  const t = testo.trim(); if (a?.tipo !== 'immagine' || t.length > 300 || !TRE_D.test(t) || ALTRO.test(t) || NON.test(t)) return null;
  const nome = a.nome.replace(/\.\w+$/, '').replace(/[<>\n]/g, ' ').slice(0, 50), h = misura(t);
  return `Posso ricavare dalla foto un oggetto 3D intero. ${h ? '' : 'Non mi hai dato l’altezza: ho messo 100 mm, cambiala qui sotto. '}Il retro non si vede nella foto, quindi lo immagina il modello.\n\n${blocco(nome, { altezza: h ?? 100, dettaglio: 'normale', seme: 1 })}`;
}
export function leggiOrdine(corpo: string): Ordine {
  const v = (k: string) => new RegExp(`^${k} (\\S+)$`, 'm').exec(corpo)?.[1], a = Number(v('altezza')), d = v('dettaglio'), s = Number(v('variante'));
  return { altezza: a >= 5 && a <= 1_000 ? a : 100, dettaglio: d === 'bozza' || d === 'fine' ? d : 'normale', seme: Number.isInteger(s) && s >= 0 && s < 1e9 ? s : 1 };
}
export const altezzaDa = (t: string) => { const v = Number(t.replace(',', '.').trim()); return t.trim() && v >= 5 && v <= 1_000 ? v : null; };

/** Ciò che resta sul dispositivo: il codice del lavoro in corso, poi il modello finito. */
type Lavoro = { codice: string; quando: number; ordine: Ordine; maglia?: Uint8Array; rapporto?: Rapporto; /** Il modello di prima: torna al suo posto se quello nuovo non riesce. */ prima?: Lavoro };
const chiaveDi = (a: Allegato, o: Opera) => `scultura-${a.id}-${o.corpo.replace(/\W+/g, '-')}`;
const memoria = new Map<string, Lavoro>();
export async function ritrovaScultura(a: Allegato, o: Opera): Promise<Lavoro | null> {
  const k = chiaveDi(a, o), m = memoria.get(k); if (m) return m; const d = await db(); if (!d) return null;
  try { const v = await attendi<Lavoro>(d.transaction('immagini').objectStore('immagini').get(k)); if (v) memoria.set(k, v); return v ?? null; } catch { return null; }
}
async function conserva(k: string, v: Lavoro | null) {
  if (v) memoria.set(k, v); else memoria.delete(k); const d = await db(); if (!d) return;
  try { const s = d.transaction('immagini', 'readwrite').objectStore('immagini'); if (v) s.put(v, k); else s.delete(k); await attendi(s.count()); } catch { /* resta fino alla chiusura */ }
}
const nuovoCodice = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, '0')).join('');
const pausa = (ms: number, segnale: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); segnale.addEventListener('abort', () => { clearTimeout(t); ok(); }, { once: true }); });
const invia = (corpo: object, signal: AbortSignal) => chiama('scultura', { body: JSON.stringify(corpo), signal, attesa: 90_000 });

export class LavoroPerso extends Error {}
export type Passo = 'accensione' | 'invio' | 'lavoro' | 'ritiro';
/** Oltre questo tempo il motore ha già cancellato il lavoro. */
const SCADE = 55 * 60_000;
/** Tempi in un posto solo: le prove li accorciano. */
export const RITMO = { accensione: 12_000, accensioni: 50, esito: 4_000, esiti: 220 };

/** Avvia il lavoro, o riprende quello già partito, e torna con il modello. Chiudere l'app non lo ferma. */
export async function scolpisci(a: Allegato, o: Opera, ordine: Ordine | null, passo: (p: Passo) => void, signal: AbortSignal): Promise<Lavoro> {
  const k = chiaveDi(a, o); let l = ordine ? null : await ritrovaScultura(a, o);
  if (l?.maglia) return l;
  if (!l) {
    if (!ordine) throw new LavoroPerso('');
    passo('invio');
    const foto = await perScultura(a.id); if (!foto) throw new Error('Questa foto non è più su questo dispositivo.');
    const c = await ritrovaScultura(a, o), prima = c?.maglia ? c : c?.prima;
    l = { codice: nuovoCodice(), quando: Date.now(), ordine, prima: prima && { ...prima, prima: undefined } };
    for (let i = 0; ; i++) {
      const r = await (await invia({ azione: 'avvia', codice: l.codice, foto, altezza_mm: ordine.altezza, dettaglio: ordine.dettaglio, seme: ordine.seme }, signal)).json();
      if (r.stato !== 'accensione') break;
      if (i >= RITMO.accensioni) throw new Error('Il motore 3D ci mette troppo ad accendersi. Riprova più tardi.');
      passo('accensione'); await pausa(RITMO.accensione, signal); signal.throwIfAborted();
    }
    l.quando = Date.now(); await conserva(k, l);
  }
  passo('lavoro');
  for (let i = 0, muti = 0; i < RITMO.esiti; i++) {
    signal.throwIfAborted();
    let e: EsitoScultura | null = null;
    try { e = await (await invia({ azione: 'esito', codice: l.codice }, signal)).json(); muti = 0; }
    // Un attimo senza rete non fa perdere un lavoro che sta andando avanti da solo.
    catch (x) { if (signal.aborted) throw x; if (++muti >= 6) throw x; }
    if (e?.stato === 'pronto') {
      passo('ritiro');
      const maglia = new Uint8Array(await (await invia({ azione: 'ritira', codice: l.codice }, signal)).arrayBuffer());
      (await import('@/solido/scultura')).leggiMaglia(maglia);
      const fatto = { ...l, prima: undefined, maglia, rapporto: e.rapporto }; await conserva(k, fatto); return fatto;
    }
    if (e && e.stato !== 'lavoro' && !(e.stato === 'sconosciuto' && Date.now() - l.quando < 20_000)) {
      await conserva(k, l.prima ?? null);
      if (e.stato === 'sconosciuto') throw new LavoroPerso(Date.now() - l.quando > SCADE ? 'È passato troppo tempo e il modello è stato cancellato. Rifallo.' : 'Il motore si è riavviato e ha perso il lavoro. Riprova.');
      const m = e.messaggio ?? 'la generazione non è riuscita'; throw new Error(`${m[0].toUpperCase()}${m.slice(1)}.`);
    }
    await pausa(RITMO.esito, signal);
  }
  throw new Error('Ci sta mettendo troppo. Riapri questa chat fra qualche minuto: se finisce lo ritrovi qui.');
}
