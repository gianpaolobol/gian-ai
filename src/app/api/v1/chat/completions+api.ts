import { unisci } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, chiudiApi, iniziaChat, leggiJson, quotePer, registraEsiti, ricercaConChiave } from '@/server/contesto';
import { contoGratuito, contoRecente } from '@/server/costi';
import { puoRispondere, qualcunoPuo } from '@/server/destinatari';
import { ESAME } from '@/server/esame';
import { consegna, entra, leggiRichiesta, nienteAltriSiti, presenta, rottaApi, vuoleWeb } from '@/server/esterna';
import { FORNITORI, fornitoreAttivo } from '@/server/modelli';
import { Esaurito, rispondi, type Pause } from '@/server/orchestratore';
import { Revocata } from '@/server/ricerca';

const SECONDI_MESSAGGIO = 30;
const ANNULLATA = () => new ErroreApi(401, 'invalid_api_key', 'Chiave di Gian AI non valida o annullata.');

/**
 * La stessa intelligenza della chat, solo testo. Un programma può mandare pezzi di altre conversazioni o di documenti e qui non si può sapere:
 * tutto vale come riservato, anche con una chiave senza ricordi. Quindi solo chi la persona ha permesso per nome, mai chi addestra sui messaggi,
 * nessuna rilettura presso altri e il web solo con una chiave che può usarlo e una domanda che è un ordine di cercare (`vuoleWeb`).
 *
 * Il conto delle dieci richieste esterne: `entra` 1, `iniziaChat` 1 o più, controllo del conto OpenRouter 0 o 1, `rispondi` ciò che resta, `chiudiApi` 1.
 * Dopo `chiudiApi` non ne parte nessuna: per questo una sola chiusura fa tutto, anche quando va male.
 */
export const POST = rottaApi(async (req) => {
  // Prima si controlla la richiesta, poi si apre la chiave: una domanda scritta male non consuma nulla.
  const impronta = await presenta(req), r = leggiRichiesta(await leggiJson(req, 1_000_000)), chi = await entra(impronta);
  const tipo = riconosci(r.messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo)), ordine = vuoleWeb(r.messaggi.at(-1)!.testo);
  // Senza testo la funzione non porta i dati delle altre app.
  const { classifica, consenso: scelto, richieste } = await iniziaChat(chi.utente, SECONDI_MESSAGGIO, tipo.argomento, []), consenso = scelto.filter((x) => x !== 'gemini');
  const pause: Pause = {}, perimetro = { proprietario: false, consenso, chiuso: true, soloMemoria: false };
  let testo: string;
  try {
    if (!qualcunoPuo(perimetro)) throw new ErroreApi(403, 'permission_denied', 'Hai spento i permessi per i dati riservati, e ciò che arriva da un programma vale come riservato: riaccendili in Gian AI, Impostazioni.');
    let esterne = 10 - 1 - richieste - 1, env: Record<string, string | undefined> = process.env;
    // Il conto di OpenRouter si controlla qui, prima di prenotare: più tardi cadrebbe fra il controllo della chiave e l'invio della domanda.
    if (fornitoreAttivo('openrouter') && puoRispondere('openrouter', perimetro) && !contoRecente(env)) { esterne--; if (!(await contoGratuito('openrouter', env, fetch))) env = { ...env, [FORNITORI.openrouter.chiave]: '' }; }
    const v = await rispondi(r.messaggi, quotePer(impronta, pause), {
      // La chiave è del proprietario, ma le eccezioni decise per la sua chat non valgono per testi mandati da un programma.
      proprietario: false, consenso, env, esterne, esterna: { istruzioni: r.istruzioni, web: chi.web, ordine },
      ricordi: chi.ricordi ?? undefined, riservata: true, soloMemoria: false, soloSeChiesta: true, soloUltima: true,
      impara: classifica ? { ...tipo, classifica: unisci(classifica, ESAME), registra: registraEsiti, rileggi: true } : undefined,
      ricerca: ordine && chi.web ? ricercaConChiave(impronta, chi.utente) : undefined,
    });
    if (v.chiediWeb) throw new ErroreApi(403, 'permission_denied', 'Per rispondere servirebbe cercare sul web, ma il permesso è spento in Gian AI, Impostazioni.');
    testo = v.testo;
  } catch (e) {
    if (e instanceof Esaurito) Object.assign(pause, e.pause);
    // Se nemmeno questa riesce il credito può restare consumato: si segnala, senza altri tentativi.
    await chiudiApi(impronta, chi.utente, -SECONDI_MESSAGGIO, pause, false).catch(() => console.warn('[api esterna] chiusura non riuscita'));
    if (e instanceof Revocata) throw ANNULLATA();
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'Le AI gratuite sono tutte occupate o esaurite. Riprova tra qualche minuto.');
    throw e;
  }
  // Annullata mentre l'AI scriveva: la risposta non esce.
  if (!(await chiudiApi(impronta, chi.utente, -SECONDI_MESSAGGIO, pause, true))) throw ANNULLATA();
  return consegna(testo, r);
});
export const OPTIONS = nienteAltriSiti;
