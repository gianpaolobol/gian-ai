import { ErroreApi, autentica, quote, rotta, statoModelli } from '@/server/contesto';
import { FORNITORI, MODELLI, fornitoreAttivo, type NomeFornitore } from '@/server/modelli';
import { Esaurito, rispondi } from '@/server/orchestratore';

/**
 * Collaudo riservato al proprietario: una domanda vera per ogni fornitore attivo.
 * Mostra solo esiti, mai chiavi. Consuma una richiesta gratuita per fornitore.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');

  const fornitori = await Promise.all((Object.keys(FORNITORI) as NomeFornitore[]).map(async (n) => {
    const chiave = Boolean(process.env[FORNITORI[n].chiave]);
    if (!fornitoreAttivo(n)) return { fornitore: FORNITORI[n].nome, chiave, esito: chiave ? 'account gratuito da confermare' : 'chiave assente' };
    const inizio = Date.now();
    try {
      const primo = MODELLI.find((m) => m.fornitore === n)!;
      const r = await rispondi([{ ruolo: 'user', testo: 'Rispondi solo: ok' }], quote, {
        proprietario: true, consensoDati: true, scelto: primo.id,
        env: { ...process.env, FORNITORI_GRATUITI_VERIFICATI: n },
      });
      return { fornitore: FORNITORI[n].nome, chiave, esito: 'funziona', modello: r.modello, ms: Date.now() - inizio };
    } catch (e) {
      return { fornitore: FORNITORI[n].nome, chiave, esito: e instanceof Esaurito ? 'non risponde o quota esaurita' : 'errore dei contatori' };
    }
  }));

  let openrouterMaiPagato: boolean | null = null;
  if (process.env.OPENROUTER_API_KEY) {
    const r = await fetch(`${FORNITORI.openrouter.base}/key`, {
      headers: { authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` }, signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    const d = r?.ok ? await r.json().catch(() => null) : null;
    openrouterMaiPagato = d?.data?.is_free_tier ?? null;
  }
  return Response.json({ fornitori, openrouterMaiPagato, modelli: await statoModelli() });
});
