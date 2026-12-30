import { unisci } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, chiudiApi, fineTurno, leggiJson, quotePer, registraEsiti, ricercaConChiave } from '@/server/contesto';
import { contoGratuito, contoRecente } from '@/server/costi';
import { puoRispondere, qualcunoPuo } from '@/server/destinatari';
import { ESAME } from '@/server/esame';
import { consegna, entra, leggiRichiesta, nienteAltriSiti, presenta, rottaApi, vuoleWeb } from '@/server/esterna';
import { FORNITORI, fornitoreAttivo } from '@/server/modelli';
import { Esaurito, rispondi, type Pause } from '@/server/orchestratore';
import { Revocata } from '@/server/ricerca';
import { Turno } from '@/server/turno';

const SECONDI_MESSAGGIO = 30;
/** Il controllo del conto di OpenRouter deve valere per tutta la domanda: `rispondi` si ferma dopo 50 secondi, più l'ultima attesa. */
const CONTO_VALIDO = 120_000;
const ANNULLATA = () => new ErroreApi(401, 'invalid_api_key', 'Chiave di Gian AI non valida o annullata.');

/**
 * La stessa intelligenza della chat, solo testo. Un programma può mandare pezzi di altre conversazioni o di documenti e qui non si può sapere:
 * tutto vale come riservato, anche con una chiave senza ricordi. Quindi solo chi la persona ha permesso per nome, mai chi addestra sui messaggi,
 * nessuna rilettura presso altri e il web solo con una chiave che può usarlo e una domanda che è un ordine di cercare (`vuoleWeb`).
 *
 * Ogni invio e la consegna passano dal turno (`turno.ts`): un sì, una volta sola. Il turno resta aperto finché questo server non dice di aver finito:
 * per questo un annullamento confermato vuol dire che non esce più nulla, qualunque ora segnino gli orologi.
 *
 * Il conto delle dieci richieste esterne: `entra` 1, controllo del conto OpenRouter 0 o 1, `rispondi` ciò che resta, `chiudiApi` 1, `fineTurno` 1.
 */
export const POST = rottaApi(async (req) => {
  // Prima si controlla la richiesta, poi si apre la chiave: una domanda scritta male non consuma nulla.
  const impronta = await presenta(req), r = leggiRichiesta(await leggiJson(req, 1_000_000));
  const tipo = riconosci(r.messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo)), ordine = vuoleWeb(r.messaggi.at(-1)!.testo);
  const turno = new Turno(), pause: Pause = {};
  const fine = (delta: number | null = null) => fineTurno(turno, delta);
  let chi: Awaited<ReturnType<typeof entra>>;
  // Con un rifiuto non è nato nessun turno. Con un errore non si sa: si chiude comunque.
  try { chi = await entra(turno, impronta, SECONDI_MESSAGGIO, tipo.argomento); } catch (e) { if (!(e instanceof ErroreApi) || e.codice === 'contatori') await fine(); else turno.concludi(); throw e; }
  let testo: string;
  try {
    const consenso = chi.consenso.filter((x) => x !== 'gemini'), perimetro = { proprietario: false, consenso, chiuso: true, soloMemoria: false };
    if (!qualcunoPuo(perimetro)) throw new ErroreApi(403, 'permission_denied', 'Hai spento i permessi per i dati riservati, e ciò che arriva da un programma vale come riservato: riaccendili in Gian AI, Impostazioni.');
    let esterne = 10 - 1 - 1 - 1, env: Record<string, string | undefined> = process.env;
    // Il conto di OpenRouter si controlla qui, prima di prenotare: più tardi cadrebbe fra il controllo della chiave e l'invio della domanda.
    if (fornitoreAttivo('openrouter') && puoRispondere('openrouter', perimetro) && !contoRecente(env, CONTO_VALIDO)) { esterne--; if (!(await contoGratuito('openrouter', env, turno.fetch, CONTO_VALIDO, (p) => Object.assign(pause, p)))) env = { ...env, [FORNITORI.openrouter.chiave]: '' }; }
    const v = await rispondi(r.messaggi, quotePer(turno, pause, chi.consenso), {
      fetch: turno.fetch,
      spazioMisure: () => { turno.spazioMisure = true; },
      misure: process.env.MONITOR_0018 === 'applicata' ? turno.misure : undefined,
      // La chiave è del proprietario, ma le eccezioni decise per la sua chat non valgono per testi mandati da un programma.
      proprietario: false, consenso, env, esterne, ultime: (p) => Object.assign(pause, p), esterna: { istruzioni: r.istruzioni, web: chi.web, ordine },
      ricordi: chi.ricordi ?? undefined, riservata: true, soloMemoria: false, soloSeChiesta: true, soloUltima: true,
      impara: { ...tipo, classifica: unisci(chi.classifica, ESAME), registra: (e) => { turno.richieste++; return registraEsiti(e); }, rileggi: true },
      ricerca: ordine && chi.web ? ricercaConChiave(turno, chi.utente, chi.consenso) : undefined,
    });
    if (v.chiediWeb) throw new ErroreApi(403, 'permission_denied', 'Per rispondere servirebbe cercare sul web, ma il permesso è spento in Gian AI, Impostazioni.');
    testo = v.testo;
  } catch (e) {
    if (e instanceof Esaurito) Object.assign(pause, e.pause);
    await chiudiApi(turno, pause, false).catch(() => { console.warn('[api esterna] chiusura non riuscita'); return fine(); });
    if (e instanceof Revocata) throw ANNULLATA();
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'Le AI gratuite sono tutte occupate o esaurite. Riprova tra qualche minuto.');
    throw e;
  }
  let si: boolean;
  // Se il sì si è perso, o è arrivato dopo un annullamento giunto qui, la risposta non esce: i secondi tornano.
  try { si = await chiudiApi(turno, pause, true); } catch (e) { await fine(-SECONDI_MESSAGGIO); if (e instanceof Revocata) throw ANNULLATA(); throw e; }
  // Annullata mentre l'AI scriveva: la risposta non esce, e il database sa già che il turno è finito.
  if (!si) throw ANNULLATA();
  // Pronta troppo tardi: non esce e non si addebita.
  try { return consegna(turno, () => fine(), testo, r); } catch (e) { await fine(-SECONDI_MESSAGGIO); throw e; }
});
export const OPTIONS = nienteAltriSiti;
