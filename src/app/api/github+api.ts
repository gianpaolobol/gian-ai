import { ErroreApi, autentica, leggiJson, rotta } from '@/server/contesto';
import { elencaRepo, leggiRepo, riassumiRepo } from '@/server/github';
import { redigi } from '@/server/invio';

async function soloProprietario(req: Request) {
  if (!(await autentica(req)).proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
}

/** Elenco dei repository leggibili. */
export const GET = rotta(async (req) => {
  await soloProprietario(req);
  return Response.json({ repo: await elencaRepo() });
});

/** Legge le parti di un repository utili alla domanda; `*` dà l'elenco di tutti. Non chiama nessuna AI. */
export const POST = rotta(async (req) => {
  await soloProprietario(req);
  const c = await leggiJson(req, 60_000);
  if (typeof c?.repo !== 'string' || typeof c?.domanda !== 'string') throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  return Response.json(c.repo === '*' ? await riassumiRepo() : await leggiRepo(c.repo, redigi(c.domanda).slice(0, 4_000)));
});
