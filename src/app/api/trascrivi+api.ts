import { ErroreApi, autentica, correggiUso, leggiCorpo, prenotaUso, quote, rotta } from '@/server/contesto';
import { rilevaCosto } from '@/server/costi';
import { FORNITORI, TRASCRIZIONE, fornitoreAttivo } from '@/server/modelli';
import { attesaDa, type Pause } from '@/server/orchestratore';

const STIMA = 15;
const TIPI: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/m4a': 'm4a', 'audio/x-m4a': 'm4a', 'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/ogg': 'ogg' };

/**
 * Riceve l'audio come corpo binario e restituisce il testo.
 * La registrazione completa viene inviata a Groq; Gian AI non la conserva (docs/PRIVACY.md).
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const estensione = TIPI[(req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()];
  if (!estensione) throw new ErroreApi(415, 'formato', 'Formato audio non supportato.');
  if (!fornitoreAttivo('groq')) throw new ErroreApi(503, 'esaurito', 'La trascrizione vocale non è attiva.');
  const audio = await leggiCorpo(req, 4_000_000);
  if (audio.byteLength < 1_000) throw new ErroreApi(400, 'vuoto', 'Non ho sentito nulla. Riprova.');

  await prenotaUso(utente.id, STIMA);
  let addebito = 0;
  const pause: Pause = {};
  try {
    if (!(await quote.prenota([TRASCRIZIONE], {}))) {
      throw new ErroreApi(503, 'esaurito', 'La trascrizione gratuita di oggi è finita. Puoi continuare a scrivere.');
    }
    const modulo = new FormData();
    modulo.append('file', new Blob([audio]), `domanda.${estensione}`);
    modulo.append('model', TRASCRIZIONE.modello);
    modulo.append('response_format', 'verbose_json');
    modulo.append('temperature', '0');
    const r = await fetch(`${FORNITORI.groq.base}/audio/transcriptions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: modulo,
      signal: AbortSignal.timeout(25_000),
    }).catch(() => null);
    const esito = (await r?.json().catch(() => null)) as { text?: string; duration?: number } | null;
    if (r && (await rilevaCosto('groq', r, esito, quote))) {
      throw new ErroreApi(503, 'esaurito', 'La trascrizione vocale non è attiva. Puoi continuare a scrivere.');
    }
    if (!r?.ok || !esito) {
      if (r?.status === 429) pause[TRASCRIZIONE.id] = attesaDa(r);
      throw new ErroreApi(503, 'trascrizione', 'Trascrizione non riuscita. Riprova o scrivi la domanda.');
    }
    addebito = Math.max(1, Math.ceil(esito.duration ?? STIMA));
    const testo = esito.text?.trim();
    if (!testo) throw new ErroreApi(422, 'vuoto', 'Non ho sentito nulla. Riprova.');
    return Response.json({ testo });
  } finally {
    await correggiUso(utente.id, addebito - STIMA, pause).catch(() => null);
  }
});
