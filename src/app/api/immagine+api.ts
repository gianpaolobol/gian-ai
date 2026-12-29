import { ErroreApi, autentica, consegnaApp, fineTurno, leggiConsenso, leggiJson, prenotaUso, quoteConConsenso, rotta } from '@/server/contesto';
import { rilevaCosto } from '@/server/costi';
import { puoDisegnare } from '@/server/destinatari';
import { redigi } from '@/server/invio';
import { GENERATORI, MISURE, leggiImmagine, richiesta, vietata } from '@/server/immagini';
import { FORNITORI, baseDi, fornitoreAttivo } from '@/server/modelli';
import { Turno } from '@/server/turno';
import type { Forma } from '@/lib/opere';

/** Come un messaggio scritto: metrica approvata da Gian il 24/12/2026. */
const SECONDI = 30;

/** Disegna un'immagine e la restituisce: non viene conservata. Al massimo 10 richieste esterne. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const c = await leggiJson(req, 10_000);
  const prompt = typeof c?.descrizione === 'string' ? redigi(c.descrizione).replace(/\s+/g, ' ').trim() : '';
  if (prompt.length < 3 || prompt.length > 2_000 || !Object.hasOwn(MISURE, c.forma)) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (vietata(prompt)) throw new ErroreApi(422, 'vietata', 'Questa immagine non si può creare.');
  const seme = Number.isInteger(c.seme) ? Math.abs(c.seme) % 2_147_483_647 : 1;
  // La descrizione può nascere da una chat riservata e qui non si vede: serve sempre il permesso.
  const consenso = await leggiConsenso(utente.id), quote = quoteConConsenso(utente.id, consenso);
  if (!puoDisegnare(consenso)) throw new ErroreApi(403, 'consenso_immagini', 'Per disegnare serve il tuo permesso. Non ho mandato nulla.');
  const turno = new Turno();
  await prenotaUso(utente.id, SECONDI, turno).catch((e) => { turno.concludi(); throw e; });
  let liberi = GENERATORI.filter((g) => fornitoreAttivo(g.fornitore)), pause: Record<string, number> = {};
  try {
    for (let giro = 0; giro < 2 && liberi.length; giro++) {
      const id = await quote.prenota(liberi as any, pause).catch(() => null), g = liberi.find((x) => x.id === id);
      pause = {};
      if (!g) break;
      liberi = liberi.filter((x) => x !== g);
      const { body, headers } = richiesta(g.modello, prompt, c.forma as Forma, seme);
      let r: Response, corpo: any;
      try {
        r = await fetch(`${baseDi(g.fornitore, process.env)!.replace(/\/v1$/, '/run')}/${g.modello}`, { method: 'POST', body, headers: { ...headers, authorization: `Bearer ${process.env[FORNITORI[g.fornitore].chiave]}` }, signal: AbortSignal.timeout(40_000) });
        corpo = await r.json().catch(() => null);
      } catch { console.warn(`[immagini] ${g.id}: nessuna risposta`); pause[g.id] = 60; continue; }
      if (await rilevaCosto(g.fornitore, r, corpo, quote)) break;
      const immagine = r.ok ? leggiImmagine(corpo) : null;
      if (immagine) return await consegnaApp(turno, Response.json({ ...immagine, autore: g.etichetta }), 0, pause);
      console.warn(`[immagini] ${g.id}: HTTP ${r.status}`);
      // 3030 = contenuto rifiutato dal filtro: riprovare altrove non avrebbe senso.
      if ([corpo?.errors].flat().some((e) => Number(e?.code) === 3030)) throw new ErroreApi(422, 'vietata', 'Questa immagine non si può creare.');
      pause[g.id] = r.status === 429 ? 3_600 : 120;
    }
    throw new ErroreApi(503, 'esaurito', 'Per ora le immagini gratuite sono finite o occupate. Riprova più tardi.');
  } catch (e) {
    // Qualunque sia il motivo, il turno finisce qui e i secondi tornano.
    await fineTurno(turno, -SECONDI, pause);
    throw e;
  }
});
