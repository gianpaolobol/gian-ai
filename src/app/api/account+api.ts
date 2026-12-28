import { NESSUNO } from '@/lib/consenso';
import { autentica, eliminaUtente, leggiConsenso, ripetiFini, rotta } from '@/server/contesto';
import { githubAttivo } from '@/server/github';
import { sculturaAttiva } from '@/server/scultura';
import { disponibili, sceltePer } from '@/server/orchestratore';

/** Modelli utilizzabili e funzioni disponibili per l'utente collegato. */
export const GET = rotta(async (req) => {
  // Se i permessi non si leggono valgono come non dati: l'app li chiederà.
  const utente = await autentica(req), permessi = await leggiConsenso(utente.id).catch(() => NESSUNO);
  return Response.json({
    permessi,
    proprietario: utente.proprietario,
    vocePersonale: utente.proprietario && Boolean(process.env.VOCE_URL && process.env.VOCE_TOKEN),
    scultura: utente.proprietario && sculturaAttiva(),
    github: utente.proprietario && githubAttivo(),
    modelli: sceltePer(disponibili({ proprietario: utente.proprietario, consenso: permessi })),
  });
});

/** Elimina l'account e, a cascata, chat e contatori. */
export const DELETE = rotta(async (req) => {
  const utente = await autentica(req);
  await ripetiFini(utente.id);
  await eliminaUtente(utente.id);
  return Response.json({ ok: true });
});
