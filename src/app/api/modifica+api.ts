import { esigiGithub } from '@/server/connettore';
import { ErroreApi, autentica, conTurno, leggiJson, rotta, segretoServer } from '@/server/contesto';
import { apriPullRequest, controlla, valida, type Controllata } from '@/server/scrittura';
import { apriTappa, chiudiTappa, improntaDi } from '@/server/tappa';

/** Il tempo di leggere la proposta. Si parte comunque dal commit controllato. */
const VALE = 600_000;

/**
 * Applica una modifica già mostrata e approvata. Nessuna AI chiama questa rotta: solo il tasto Approva.
 * Due richieste dell'app. La prima controlla tutto e non scrive nulla: parte da sola quando la proposta compare. La seconda, con `continua`, scrive, e
 * parte solo con il tasto. `approvazione` è il messaggio salvato in cronologia che contiene la proposta: la stessa approvazione apre una pull request sola, anche se arriva due volte, a due
 * server, dopo una risposta persa, una scadenza o la chat riaperta. Resta legata alla repo del primo controllo riuscito.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req); if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  esigiGithub();
  const c = await leggiJson(req, 300_000);
  if (typeof c?.repo !== 'string') throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  const { approvazione, letta } = c; if (!Number.isSafeInteger(approvazione) || approvazione < 1 || (letta !== undefined && !Number.isSafeInteger(letta))) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  const modifiche = valida(c.modifiche), scopo = `modifica|${await improntaDi([c.repo, modifiche, approvazione])}`;
  if (c.continua === undefined) return conTurno(utente.id, async () => Response.json({ continua: await chiudiTappa(segretoServer(), scopo, utente.id, await controlla(utente.id, c.repo, modifiche, approvazione, letta), Date.now(), VALE) }));
  const titolo = typeof c.titolo === 'string' ? c.titolo.replace(/\s+/g, ' ').trim().slice(0, 100) : '';
  if (!titolo) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  const t = await apriTappa<Controllata>(segretoServer(), scopo, utente.id, c.continua);
  if (!t) throw new ErroreApi(409, 'scaduta', 'Il controllo è scaduto: premi di nuovo Approva.');
  return conTurno(utente.id, async () => Response.json(await apriPullRequest(c.repo, t, titolo, modifiche)), {
    p_messaggio: approvazione, p_impronta: await improntaDi([c.repo, modifiche]),
  });
});
