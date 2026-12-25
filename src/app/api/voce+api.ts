import { ErroreApi, autentica, leggiJson, prenotaUso, rotta } from '@/server/contesto';

/**
 * Voce personale (OpenVoice V2 sul computer del proprietario).
 * Solo il proprietario può generarla: è la sua voce. Gli altri usano la voce del dispositivo.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'voce_riservata', 'La voce personale è riservata al proprietario.');
  const { VOCE_URL: indirizzo, VOCE_TOKEN: token } = process.env;
  if (!indirizzo?.startsWith('https://') || !token) throw new ErroreApi(503, 'voce_spenta', 'La voce personale non è collegata.');
  const testo = (await leggiJson(req, 10_000))?.testo;
  if (typeof testo !== 'string' || !testo.trim() || testo.length > 1_200) throw new ErroreApi(400, 'formato', 'Testo non valido.');

  await prenotaUso(utente.id, Math.max(1, Math.ceil(testo.length / 15)));
  const r = await fetch(`${indirizzo.replace(/\/$/, '')}/sintesi`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ testo }),
    signal: AbortSignal.timeout(40_000),
  }).catch(() => null);
  if (!r?.ok) throw new ErroreApi(503, 'voce_spenta', 'La voce personale non risponde.');
  return new Response(await r.arrayBuffer(), { headers: { 'content-type': 'audio/wav', 'x-voce-sintetica': 'si' } });
});
