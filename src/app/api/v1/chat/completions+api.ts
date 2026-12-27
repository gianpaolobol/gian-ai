import { unisci } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, chiaveEsiste, correggiUso, iniziaChat, leggiJson, quotePer, registraEsiti, ricercaPer } from '@/server/contesto';
import { qualcunoPuo } from '@/server/destinatari';
import { ESAME } from '@/server/esame';
import { consegna, entra, leggiRichiesta, nienteAltriSiti, presenta, rottaApi, vuoleWeb } from '@/server/esterna';
import { Esaurito, rispondi } from '@/server/orchestratore';

const SECONDI_MESSAGGIO = 30;

/**
 * La stessa intelligenza della chat, solo testo. Un programma può mandare pezzi di altre conversazioni o di documenti e qui non si può sapere:
 * tutto vale come riservato, anche con una chiave senza ricordi. Quindi solo chi la persona ha permesso per nome, mai chi addestra sui messaggi,
 * nessuna rilettura presso altri e il web solo se l'ultima domanda è un ordine di cercare (`vuoleWeb`).
 */
export const POST = rottaApi(async (req) => {
  // Prima si controlla la richiesta, poi si apre la chiave: una domanda scritta male non consuma nulla.
  const impronta = await presenta(req), r = leggiRichiesta(await leggiJson(req, 1_000_000)), chi = await entra(impronta);
  const tipo = riconosci(r.messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo));
  // Senza testo la funzione non porta i dati delle altre app.
  const { classifica, consenso: scelto, richieste } = await iniziaChat(chi.utente, SECONDI_MESSAGGIO, tipo.argomento, []), consenso = scelto.filter((x) => x !== 'gemini');
  const indietro = (pause = {}) => correggiUso(chi.utente, -SECONDI_MESSAGGIO, pause).catch(() => null);
  try {
    if (!qualcunoPuo({ proprietario: false, consenso, chiuso: true, soloMemoria: false })) throw new ErroreApi(403, 'permission_denied', 'Hai spento i permessi per i dati riservati, e ciò che arriva da un programma vale come riservato: riaccendili in Gian AI, Impostazioni.');
    const v = await rispondi(r.messaggi, quotePer(impronta), {
      // La chiave è del proprietario, ma le eccezioni decise per la sua chat non valgono per testi mandati da un programma.
      proprietario: false, consenso, esterna: { istruzioni: r.istruzioni },
      ricordi: chi.ricordi ?? undefined, riservata: true, soloMemoria: false, soloSeChiesta: true, soloUltima: true,
      // 10 meno chiave, prenotazione, correzione o pausa finale e controllo della chiave prima di consegnare.
      esterne: 6 - (richieste - 1),
      impara: classifica ? { ...tipo, classifica: unisci(classifica, ESAME), registra: registraEsiti, rileggi: true } : undefined,
      ricerca: vuoleWeb(r.messaggi.at(-1)!.testo) ? ricercaPer(chi.utente, false) : undefined,
    });
    if (v.chiediWeb) throw new ErroreApi(403, 'permission_denied', 'Per rispondere servirebbe cercare sul web, ma il permesso è spento in Gian AI, Impostazioni.');
    // Annullata mentre l'AI scriveva: la risposta non esce.
    if (!(await chiaveEsiste(impronta))) throw new ErroreApi(401, 'invalid_api_key', 'Chiave di Gian AI non valida o annullata.');
    return consegna(v.testo, r);
  } catch (e) {
    await indietro(e instanceof Esaurito ? e.pause : {});
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'Le AI gratuite sono tutte occupate o esaurite. Riprova tra qualche minuto.');
    throw e;
  }
});
export const OPTIONS = nienteAltriSiti;
