import { GIUDICE, PESI, domandaAlGiudice, leggiGiudizio, verifica } from '@/server/apprendimento';
import { NESSUNO } from '@/lib/consenso';
import { autentica, conTurno, leggiConsenso, leggiJson, prenotaGiudizio, quote, registraEsiti, rotta, segretoServer, type Utente } from '@/server/contesto';
import { rilevaCosto } from '@/server/costi';
import { FORNITORI, MODELLI, baseDi, fornitoreAttivo, type NomeFornitore } from '@/server/modelli';
import { puoRileggere } from '@/server/destinatari';
import { corpoSicuro } from '@/server/invio';

/** Richieste al giorno del giudice per valutare: il resto serve alle chat. */
const GIUDIZI_AL_GIORNO = 30;
const niente = () => Response.json({ ok: false });

/** Valuta una risposta appena data. Non mostra il voto a nessuno e non conserva i testi. Al massimo 9 richieste esterne, turno compreso. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const c = await leggiJson(req, 100_000);
  if (typeof c?.giudizio !== 'string' || typeof c.domanda !== 'string' || typeof c.risposta !== 'string') return niente();
  const vero = await verifica(segretoServer(), c.giudizio, utente.id, c.domanda, c.risposta);
  if (!vero) return niente();
  return conTurno(utente.id, () => valuta(utente, vero, c.domanda, c.risposta));
});
async function valuta(utente: Utente, vero: NonNullable<Awaited<ReturnType<typeof verifica>>>, domanda: string, risposta: string): Promise<Response> {
  // Già riletta prima di consegnarla: qui si registra il voto, senza chiedere altro a nessuna AI.
  if (vero.esiti.length) {
    // Il contrassegno vale una volta sola anche così: il nome finto occupa solo una riga dei contatori.
    if (!(await prenotaGiudizio(vero.impronta, [{ id: 'rilettura', fornitore: 'interno', minuto: 10_000, giorno: 1_000_000 }]))) return niente();
    await registraEsiti(vero.esiti);
    return Response.json({ ok: true });
  }
  // Contenuto riservato: il permesso si rilegge adesso, potrebbe essere stato tolto.
  const chiuso = vero.chiuso !== false, consenso = chiuso && vero.presso ? await leggiConsenso(utente.id).catch(() => NESSUNO) : NESSUNO;
  const giudici = MODELLI.filter((m) => m.etichetta === GIUDICE && fornitoreAttivo(m.fornitore) && (!vero.presso || m.fornitore === vero.presso)
    // La regola si applica adesso, non quando il permesso è stato dato: se nel frattempo è cambiata vale quella nuova.
    && puoRileggere(m.fornitore, (vero.presso || m.fornitore) as NomeFornitore, { proprietario: utente.proprietario, consenso, chiuso }));
  if (vero.ia === GIUDICE || !giudici.length) return niente();
  const id = await prenotaGiudizio(vero.impronta, giudici.map(({ id, fornitore, minuto, giorno }) => ({ id, fornitore, minuto: Math.min(minuto, 5), giorno: Math.min(giorno, GIUDIZI_AL_GIORNO) })), { p_utente: utente.id, p_consenso: consenso });
  const m = giudici.find((x) => x.id === id);
  if (!m) return niente();
  let r: Response, corpo: any;
  try {
    r = await fetch(`${baseDi(m.fornitore, process.env)}/chat/completions`, {
      method: 'POST', signal: AbortSignal.timeout(30_000),
      headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env[FORNITORI[m.fornitore].chiave]}` },
      body: corpoSicuro({ model: m.modello, messages: domandaAlGiudice(domanda, risposta), temperature: 0, [m.fornitore === 'groq' ? 'max_completion_tokens' : 'max_tokens']: 1_200, ...m.parametri }),
    });
    corpo = await r.json().catch(() => null);
  } catch { console.warn(`[giudice] ${m.id}: nessuna risposta`); return niente(); }
  if (await rilevaCosto(m.fornitore, r, corpo, quote)) return niente();
  const g = r.ok ? leggiGiudizio(String(corpo?.choices?.[0]?.message?.content ?? '')) : null;
  if (!g) { console.warn(`[giudice] ${m.id}: ${r.ok ? 'voto illeggibile' : `HTTP ${r.status}`}`); return niente(); }
  // Se il giudice riconosce un argomento diverso vale il suo: ha letto anche la risposta.
  await registraEsiti([{ argomento: g.argomento ?? vero.argomento, ia: vero.ia, voto: g.voto, peso: PESI.giudice }]);
  return Response.json({ ok: true });
}
