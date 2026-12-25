import { ErroreApi, autentica, leggiJson, rotta } from '@/server/contesto';
import { apriPullRequest, valida } from '@/server/scrittura';

/** Applica una modifica già mostrata e approvata. Nessuna AI chiama questa rotta: solo il tasto Approva. */
export const POST = rotta(async (req) => {
  if (!(await autentica(req)).proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  const c = await leggiJson(req, 300_000);
  const titolo = typeof c?.titolo === 'string' ? c.titolo.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  if (typeof c?.repo !== 'string' || !titolo) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  return Response.json(await apriPullRequest(c.repo, titolo, valida(c.modifiche)));
});
