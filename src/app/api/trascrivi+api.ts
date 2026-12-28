import { AUDIO_MAX } from '@/lib/limiti';
import { ErroreApi, autentica, correggiUso, leggiConsenso, leggiCorpo, leggiRicordi, prenotaUso, quote, rotta } from '@/server/contesto';
import { puoRispondere, puoTrascrivere } from '@/server/destinatari';
import { redigi } from '@/server/invio';
import { rilevaCosto } from '@/server/costi';
import { FORNITORI, TRASCRIZIONI, fornitoreAttivo } from '@/server/modelli';
import { attesaDa, type Pause } from '@/server/orchestratore';
import { nomiDaRicordi, ripulisci, suggerimento, type Segmento } from '@/server/trascrizione';

const STIMA = 15;
const TIPI: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/ogg': 'ogg' };

/**
 * Riceve l'audio come corpo binario e restituisce il testo.
 * La registrazione completa viene inviata a Groq; Gian AI non la conserva (docs/PRIVACY.md).
 * Serve il permesso «voce», controllato prima di leggere l'audio. I nomi propri dei ricordi partono solo se la memoria è accesa e Groq può
 * ricevere dati riservati: sono due permessi diversi. Senza il secondo si trascrive lo stesso, senza nomi.
 * Richieste esterne nel caso peggiore: accesso, permessi, ricordi, uso, due prenotazioni, due trascrizioni, un blocco, correzione = 10 su 10.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const estensione = TIPI[(req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()];
  if (!estensione) throw new ErroreApi(415, 'formato', 'Formato audio non supportato.');
  if (!fornitoreAttivo('groq')) throw new ErroreApi(503, 'esaurito', 'La trascrizione vocale non è attiva.');
  const consenso = await leggiConsenso(utente.id);
  if (!puoTrascrivere(consenso)) throw new ErroreApi(403, 'consenso_voce', 'Per dettare serve il tuo permesso. La registrazione non è stata mandata a nessuno.');
  const audio = await leggiCorpo(req, AUDIO_MAX);
  if (audio.byteLength < 1_000) throw new ErroreApi(400, 'vuoto', 'Non ho sentito nulla. Riprova.');

  const conMemoria = new URL(req.url).searchParams.get('memoria') === '1' && puoRispondere('groq', { proprietario: utente.proprietario, consenso, chiuso: true });
  const [ricordi, giorno] = await Promise.all([conMemoria ? leggiRicordi(req) : null, prenotaUso(utente.id, STIMA)]);
  const spunto = redigi(suggerimento(nomiDaRicordi(ricordi ?? [])));
  let addebito = 0;
  const pause: Pause = {};
  try {
    let restano = TRASCRIZIONI, provato = false;
    while (restano.length) {
      const id = await quote.prenota(restano, pause);
      const scelto = restano.find((m) => m.id === id);
      if (!scelto) break;
      provato = true;
      restano = restano.filter((m) => m !== scelto);
      const modulo = new FormData();
      modulo.append('file', new Blob([audio]), `domanda.${estensione}`);
      modulo.append('model', scelto.modello);
      modulo.append('language', 'it');
      modulo.append('prompt', spunto);
      modulo.append('response_format', 'verbose_json');
      modulo.append('temperature', '0');
      const r = await fetch(`${FORNITORI.groq.base}/audio/transcriptions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: modulo,
        signal: AbortSignal.timeout(audio.byteLength > 1_000_000 ? 70_000 : 20_000),
      }).catch(() => null);
      const esito = (await r?.json().catch(() => null)) as { text?: string; duration?: number; segments?: Segmento[] } | null;
      if (r && (await rilevaCosto('groq', r, esito, quote))) {
        throw new ErroreApi(503, 'esaurito', 'La trascrizione vocale non è attiva. Puoi continuare a scrivere.');
      }
      if (!r?.ok || !esito) {
        if (r?.status === 429) pause[scelto.id] = attesaDa(r);
        continue;
      }
      addebito = Math.max(1, Math.ceil(esito.duration ?? STIMA));
      const testo = ripulisci(esito.text ?? '', esito.segments, spunto);
      if (!testo) throw new ErroreApi(422, 'vuoto', 'Non ho sentito nulla. Riprova.');
      return Response.json({ testo });
    }
    if (!provato) throw new ErroreApi(503, 'esaurito', 'La trascrizione gratuita di oggi è finita. Puoi continuare a scrivere.');
    throw new ErroreApi(503, 'trascrizione', 'Trascrizione non riuscita. Riprova o scrivi la domanda.');
  } finally {
    await correggiUso(utente.id, addebito - STIMA, pause, giorno).catch(() => null);
  }
});
