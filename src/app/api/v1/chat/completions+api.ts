import { NESSUNO } from '@/lib/consenso';
import { unisci } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, correggiUso, iniziaChat, leggiJson, quote, registraEsiti, ricercaPer } from '@/server/contesto';
import { qualcunoPuo } from '@/server/destinatari';
import { ESAME } from '@/server/esame';
import { consegna, entra, leggiRichiesta, rottaApi } from '@/server/esterna';
import { Esaurito, rispondi } from '@/server/orchestratore';

const SECONDI_MESSAGGIO = 30;

/** La stessa intelligenza della chat, solo testo. Un programma può mandare pezzi di altre conversazioni: mai a chi addestra sui messaggi. */
export const POST = rottaApi(async (req) => {
  const chi = await entra(req), r = leggiRichiesta(await leggiJson(req, 1_000_000));
  const tipo = riconosci(r.messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo));
  // Senza testo la funzione non porta i dati delle altre app.
  const { classifica, consenso: scelto, richieste } = await iniziaChat(chi.utente, SECONDI_MESSAGGIO, tipo.argomento, []), consenso = scelto.filter((x) => x !== 'gemini');
  const indietro = (pause = {}) => correggiUso(chi.utente, -SECONDI_MESSAGGIO, pause).catch(() => null);
  try {
    if (!qualcunoPuo({ proprietario: true, consenso: consenso.length ? consenso : NESSUNO, chiuso: Boolean(chi.ricordi?.length), soloMemoria: true })) throw new ErroreApi(403, 'permission_denied', 'Hai spento i permessi per i dati riservati: riaccendili in Gian AI, Impostazioni, oppure usa una chiave senza ricordi.');
    const v = await rispondi(r.messaggi, quote, {
      proprietario: true, consenso, esterna: { istruzioni: r.istruzioni },
      ricordi: chi.ricordi ?? undefined, riservata: false, soloMemoria: true,
      // 10 meno chiave, prenotazione e correzione finale.
      esterne: 7 - (richieste - 1),
      impara: classifica ? { ...tipo, classifica: unisci(classifica, ESAME), registra: registraEsiti, rileggi: true } : undefined,
      ricerca: ricercaPer(chi.utente, false),
    });
    if (v.chiediWeb) throw new ErroreApi(403, 'permission_denied', 'Per rispondere servirebbe cercare sul web, ma il permesso è spento in Gian AI, Impostazioni.');
    return consegna(v.testo, r);
  } catch (e) {
    await indietro(e instanceof Esaurito ? e.pause : {});
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'Le AI gratuite sono tutte occupate o esaurite. Riprova tra qualche minuto.');
    throw e;
  }
});
