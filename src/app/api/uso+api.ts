import { ErroreApi, autentica, leggiConsenso, ricercheDi, rotta, statoModelli } from '@/server/contesto';
import { contaUso } from '@/server/uso';

/** Quanta capacità gratuita resta davvero oggi. Solo contatori nostri: nessuna richiesta alle AI. */
export const GET = rotta(async (req) => {
  const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  const [righe, cercate, permessi] = await Promise.all([statoModelli(), ricercheDi(u.id), leggiConsenso(u.id)]);
  if (!righe) throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
  return Response.json(contaUso(righe, cercate, permessi));
});
