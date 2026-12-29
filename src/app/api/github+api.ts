import { esigiGithub } from '@/server/connettore';
import { ErroreApi, autentica, conTurno, leggiJson, rotta } from '@/server/contesto';
import { elencaRepo, leggiFile, leggiStoria, riassumiRepo } from '@/server/github';
import { redigi } from '@/server/invio';

async function soloProprietario(req: Request) {
  const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  esigiGithub();
  return u.id;
}

/** Elenco dei repository leggibili. */
export const GET = rotta(async (req) => {
  return conTurno(await soloProprietario(req), async () => Response.json({ repo: await elencaRepo() }));
});

/**
 * Legge le parti di un repository utili alla domanda; `*` dà l'elenco di tutti. Non chiama nessuna AI.
 * Con `parte: 'storia'` dà gli ultimi commit e le PR aperte: l'app chiede file e storia insieme, così nessuno aspetta l'altro.
 */
export const POST = rotta(async (req) => {
  const chi = await soloProprietario(req);
  const c = await leggiJson(req, 60_000);
  if (typeof c?.repo !== 'string' || typeof c?.domanda !== 'string') throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  return conTurno(chi, async () => Response.json(c.repo === '*' ? await riassumiRepo(c.domanda.slice(-4_000)) : c.parte === 'storia' ? await leggiStoria(c.repo) : await leggiFile(c.repo, redigi(c.domanda).slice(0, 4_000))));
});
