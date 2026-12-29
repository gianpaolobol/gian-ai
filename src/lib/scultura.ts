import { chiaveLocale, identita, verifica } from '@/lib/identita';
import { chiama, ErroreRete } from './api';
import { perScultura } from './allegati';
import { attendi, db } from './immagini';
import type { Rapporto, EsitoScultura } from '@/server/scultura';
import type { Allegato, Opera } from './opere';
import type { Ordine } from './scultura-comando';

export { altezzaDa, comandoScultura, leggiOrdine, type Dettaglio, type Ordine } from './scultura-comando';

/** Ciò che resta sul dispositivo: il codice del lavoro in corso, poi il modello finito. */
type Lavoro = { codice: string; /** Dato dal server: lega il lavoro allo Space verificato. */ biglietto?: string; /** Codice già scelto, ma non si sa se il lavoro è partito. */ sospeso?: boolean; quando: number; ordine: Ordine; maglia?: Uint8Array; rapporto?: Rapporto; /** Il modello di prima: torna al suo posto se quello nuovo non riesce. */ prima?: Lavoro };
const chiaveDi = (a: Allegato, o: Opera) => chiaveLocale(`scultura-${a.id}-${o.corpo.replace(/\W+/g, '-')}`);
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
  const chi = identita();
  const k = chiaveDi(a, o); let l = ordine ? null : await ritrovaScultura(a, o);
  if (l?.maglia) return l;
  // Non si sa se era partito: non si finge che stia lavorando. Si mostra il modello di prima, o il riquadro per avviarlo.
  if (l?.sospeso) { if (l.prima) return l.prima; throw new LavoroPerso(''); }
  if (!l) {
    if (!ordine) throw new LavoroPerso('');
    passo('invio');
    const foto = await perScultura(a.id); if (!foto) throw new Error('Questa foto non è più su questo dispositivo.');
    const c = await ritrovaScultura(a, o), prima = c?.maglia ? c : c?.prima;
    // Stesso ordine rimasto in sospeso: stesso codice. Se la risposta si era persa per strada il motore riconosce il lavoro e non lo rifà.
    const uguale = c?.sospeso && Date.now() - c.quando < SCADE && JSON.stringify(c.ordine) === JSON.stringify(ordine);
    l = { codice: uguale ? c.codice : nuovoCodice(), sospeso: true, quando: Date.now(), ordine, prima: prima && { ...prima, prima: undefined } };
    await conserva(k, l);
    try {
      let continua: string | undefined;
      for (let i = 0; ; i++) {
        verifica(chi); const r = await (await invia({ azione: 'avvia', codice: l.codice, foto, altezza_mm: ordine.altezza, dettaglio: ordine.dettaglio, seme: ordine.seme, continua }, signal)).json(); continua = undefined;
        if (typeof r.continua === 'string' && i < RITMO.accensioni) { continua = r.continua; continue; }
        // Sta già spedendo un'altra scheda, o la spedizione di prima è incerta: si richiede con lo stesso codice.
        if (r.stato === 'attesa') { if (i >= RITMO.accensioni) throw new Error('Il motore 3D non conferma il lavoro. Riprova più tardi.'); await pausa(RITMO.esito, signal); signal.throwIfAborted(); continue; }
        if (r.stato !== 'accensione') { if (r.stato !== 'lavoro' || typeof r.biglietto !== 'string') throw new Error('Il motore 3D ha risposto in modo inatteso. Riprova.'); l.biglietto = r.biglietto; break; }
        if (i >= RITMO.accensioni) throw new Error('Il motore 3D ci mette troppo ad accendersi. Riprova più tardi.');
        passo('accensione'); await pausa(RITMO.accensione, signal); signal.throwIfAborted();
      }
    } catch (e) {
      // Il server ha risposto di no: il lavoro non è partito. Senza risposta, sua o del motore, resta in sospeso, con lo stesso codice.
      if (e instanceof ErroreRete && !['rete', 'motore'].includes(e.codice)) await conserva(k, l.prima ?? null);
      throw e;
    }
    l.sospeso = false; l.quando = Date.now(); await conserva(k, l);
  }
  passo('lavoro');
  for (let i = 0, muti = 0; i < RITMO.esiti; i++) {
    signal.throwIfAborted();
    verifica(chi);
    let e: EsitoScultura | null = null;
    try { e = await (await invia({ azione: 'esito', codice: l.codice, biglietto: l.biglietto }, signal)).json(); muti = 0; }
    // Un attimo senza rete non fa perdere un lavoro che sta andando avanti da solo.
    catch (x) { if (signal.aborted) throw x; if (++muti >= 6) throw x; }
    if (e?.stato === 'pronto') {
      passo('ritiro');
      const { leggiMaglia } = await import('@/solido/scultura');
      let maglia: Uint8Array | null = null;
      // Un file arrivato a metà si richiede: il lavoro è finito e resta lì, non si rifà.
      for (let prove = 0; !maglia; prove++) {
        verifica(chi);
        try { const m = new Uint8Array(await (await invia({ azione: 'ritira', codice: l.codice, biglietto: l.biglietto }, signal)).arrayBuffer()); leggiMaglia(m); maglia = m; }
        catch (x) { if (signal.aborted || prove >= 2) throw x; await pausa(RITMO.esito, signal); }
      }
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
