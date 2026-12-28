import { ErroreApi, autentica, conTurno, leggiJson, rotta, segretoServer } from '@/server/contesto';
import { elencaRepo, esploraRepo, leggiFile, riassumiRepo, type Esplorata } from '@/server/github';
import { redigi } from '@/server/invio';
import { apriTappa, chiudiTappa, improntaDi } from '@/server/tappa';

async function soloProprietario(req: Request) {
  const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return u.id;
}

/** Elenco dei repository leggibili. */
export const GET = rotta(async (req) => {
  return conTurno(await soloProprietario(req), async () => Response.json({ repo: await elencaRepo() }));
});

/** Legge le parti di un repository utili alla domanda; `*` dà l'elenco di tutti. Non chiama nessuna AI. Prima si esplora, poi, con `continua`, si aprono i file. */
export const POST = rotta(async (req) => {
  const chi = await soloProprietario(req);
  const c = await leggiJson(req, 60_000);
  if (typeof c?.repo !== 'string' || typeof c?.domanda !== 'string') throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  const domanda = redigi(c.domanda).slice(0, 4_000), scopo = `github|${await improntaDi([c.repo, domanda])}`;
  if (c.continua !== undefined) {
    const t = await apriTappa<Esplorata>(segretoServer(), scopo, chi, c.continua);
    if (!t) throw new ErroreApi(409, 'github', 'La lettura è durata troppo. Riprova.');
    return conTurno(chi, async () => Response.json(await leggiFile(t, domanda)));
  }
  return conTurno(chi, async () => {
    const r = c.repo === '*' ? await riassumiRepo() : await esploraRepo(c.repo, domanda);
    return Response.json('scelti' in r ? { continua: await chiudiTappa(segretoServer(), scopo, chi, r) } : r);
  });
});
