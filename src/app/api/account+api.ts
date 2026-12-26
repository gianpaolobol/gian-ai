import { AUTORIZZATI } from '@/server/destinatari';
import { autentica, eliminaUtente, rotta } from '@/server/contesto';
import { githubAttivo } from '@/server/github';
import { sculturaAttiva } from '@/server/scultura';
import { disponibili, sceltePer } from '@/server/orchestratore';

/** Modelli utilizzabili e funzioni disponibili per l'utente collegato. */
export const GET = rotta(async (req) => {
  const utente = await autentica(req);
  return Response.json({
    proprietario: utente.proprietario,
    vocePersonale: utente.proprietario && Boolean(process.env.VOCE_URL && process.env.VOCE_TOKEN),
    scultura: utente.proprietario && sculturaAttiva(),
    github: utente.proprietario && githubAttivo(),
    modelli: sceltePer(disponibili({ proprietario: utente.proprietario, consenso: { destinatari: [...AUTORIZZATI], addestra: utente.proprietario ? ['gemini'] : [] } })),
  });
});

/** Elimina l'account e, a cascata, chat e contatori. */
export const DELETE = rotta(async (req) => {
  const utente = await autentica(req);
  await eliminaUtente(utente.id);
  return Response.json({ ok: true });
});
