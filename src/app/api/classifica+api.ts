import { stima, unisci } from '@/server/apprendimento';
import { ARGOMENTI, type Argomento } from '@/server/argomenti';
import { ErroreApi, autentica, leggiClassifica, rotta } from '@/server/contesto';
import { ESAME } from '@/server/esame';
import { MODELLI, fornitoreAttivo } from '@/server/modelli';

/** Cosa ha imparato l'orchestratore: per ogni argomento le AI attive, dalla migliore. Solo punteggi, nessun testo. */
export const GET = rotta(async (req) => {
  if (!(await autentica(req)).proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  const usate = await leggiClassifica(), tutte = unisci(usate, ESAME);
  const ai = MODELLI.filter((m, i) => fornitoreAttivo(m.fornitore) && MODELLI.findIndex((x) => x.etichetta === m.etichetta && fornitoreAttivo(x.fornitore)) === i);
  return Response.json({
    valutate: usate.filter((p) => p.argomento === '*').reduce((t, p) => t + p.volte, 0),
    argomenti: (Object.keys(ARGOMENTI) as Argomento[]).map((a) => ({
      nome: ARGOMENTI[a],
      valutate: usate.filter((p) => p.argomento === a).reduce((t, p) => t + p.volte, 0),
      ai: ai.map((m) => ({ nome: m.etichetta, voto: Math.round(stima(m, a, tutte).media * 100) / 10 })).sort((x, y) => y.voto - x.voto),
    })),
  });
});
