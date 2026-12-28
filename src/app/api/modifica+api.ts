import { ErroreApi, autentica, conTurno, leggiJson, rotta, segretoServer } from '@/server/contesto';
import { apriPullRequest, controlla, valida, type Controllata } from '@/server/scrittura';
import { apriTappa, chiudiTappa, improntaDi } from '@/server/tappa';

/**
 * Applica una modifica già mostrata e approvata. Nessuna AI chiama questa rotta: solo il tasto Approva.
 * Due richieste dell'app: la prima controlla tutto e non scrive nulla, la seconda, con `continua`, scrive. Insieme non starebbero in dieci richieste esterne.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req); if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  const c = await leggiJson(req, 300_000);
  const titolo = typeof c?.titolo === 'string' ? c.titolo.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  if (typeof c?.repo !== 'string' || !titolo) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  const modifiche = valida(c.modifiche), scopo = `modifica|${await improntaDi([c.repo, titolo, modifiche])}`;
  if (c.continua === undefined) return conTurno(utente.id, async () => Response.json({ continua: await chiudiTappa(segretoServer(), scopo, utente.id, await controlla(c.repo, modifiche)) }));
  const t = await apriTappa<Controllata>(segretoServer(), scopo, utente.id, c.continua);
  if (!t) throw new ErroreApi(409, 'modifica', 'Il controllo è scaduto. Nulla è stato modificato: premi di nuovo Approva.');
  return conTurno(utente.id, async () => Response.json(await apriPullRequest(t, titolo, modifiche)));
});
