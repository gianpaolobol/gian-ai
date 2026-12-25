import { autentica, eliminaUtente, rotta } from '@/server/contesto';
import { githubAttivo } from '@/server/github';
import { FORNITORI } from '@/server/modelli';
import { disponibili } from '@/server/orchestratore';

/** Modelli utilizzabili e funzioni disponibili per l'utente collegato. */
export const GET = rotta(async (req) => {
  const utente = await autentica(req);
  return Response.json({
    proprietario: utente.proprietario,
    vocePersonale: utente.proprietario && Boolean(process.env.VOCE_URL && process.env.VOCE_TOKEN),
    github: utente.proprietario && githubAttivo(),
    modelli: disponibili({ proprietario: utente.proprietario, consensoDati: utente.proprietario }).map((m) => ({ id: m.id, etichetta: m.etichetta, fornitore: FORNITORI[m.fornitore].nome, attitudini: m.attitudini })),
  });
});

/** Elimina l'account e, a cascata, chat e contatori. */
export const DELETE = rotta(async (req) => {
  const utente = await autentica(req);
  await eliminaUtente(utente.id);
  return Response.json({ ok: true });
});
