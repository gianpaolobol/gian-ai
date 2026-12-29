import { ErroreApi, autentica, conTurno, leggiConsenso, ricercheDi, rotta, statoModelli } from '@/server/contesto';
import { contaUso } from '@/server/uso';

/** Quanta capacità gratuita resta davvero oggi. Solo contatori nostri: nessuna richiesta alle AI. */
export const GET = rotta(async (req) => {
  const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return conTurno(u.id, async () => {
    const risultati = await Promise.allSettled([statoModelli(), ricercheDi(u.id), leggiConsenso(u.id)]);
    const [righe, cercate, permessi] = risultati;
    if (righe.status !== 'fulfilled' || !Array.isArray(righe.value) || cercate.status !== 'fulfilled' || permessi.status !== 'fulfilled')
      throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
    return Response.json(contaUso(righe.value, cercate.value, permessi.value), { headers: { 'cache-control': 'no-store' } });
  });
});
