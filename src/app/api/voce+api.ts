import { intera } from '@/server/insieme';
import { ErroreApi, autentica, consegnaApp, fineTurno, leggiJson, prenotaUso, rotta } from '@/server/contesto';
import { Turno } from '@/server/turno';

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

  const turno = new Turno();
  await prenotaUso(utente.id, Math.max(1, Math.ceil(testo.length / 15)), turno).catch((e) => { turno.concludi(); throw e; });
  const signal = AbortSignal.timeout(40_000), r = await fetch(`${indirizzo.replace(/\/$/, '')}/sintesi`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ testo }),
    signal,
  }).then((x) => intera(x, signal)).catch(() => null);
  const audio = r?.ok ? await r.arrayBuffer().catch(() => null) : null;
  if (!audio) { await fineTurno(turno, 0); throw new ErroreApi(503, 'voce_spenta', 'La voce personale non risponde.'); }
  return consegnaApp(turno, new Response(audio, { headers: { 'content-type': 'audio/wav', 'x-voce-sintetica': 'si' } }));
});
