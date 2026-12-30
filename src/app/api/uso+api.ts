import { ErroreApi, autentica, conTurno, leggiConsenso, ricercheDi, rotta, statoModelli, statisticheOggi } from '@/server/contesto';
import { leggiTavily } from '@/server/monitor';
import { contaUso } from '@/server/uso';

/** Quanta capacità gratuita resta davvero oggi. Contatori interni e, se abilitata, la lettura del piano Tavily. */
export const GET = rotta(async (req) => {
  const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return conTurno(u.id, async () => {
    // [Codex] Una lettura in più solo dopo la migrazione. Nessun invio alle AI.
    const attivo = process.env.MONITOR_0018 === 'applicata';
    const risultati = await Promise.allSettled([statoModelli(), ricercheDi(u.id), leggiConsenso(u.id), attivo ? statisticheOggi() : null]);
    const [righe, cercate, permessi] = risultati;
    if (righe.status !== 'fulfilled' || !Array.isArray(righe.value) || cercate.status !== 'fulfilled' || permessi.status !== 'fulfilled')
      throw new ErroreApi(503, 'contatori', 'Servizio momentaneamente non disponibile.');
    const dati = risultati[3];
    const misure = dati.status === 'fulfilled' && Array.isArray(dati.value) ? dati.value : null;
    const uso = contaUso(righe.value, cercate.value, permessi.value);
    // 1 autenticazione + apertura + 4 letture + metadati + consegna + fine = 9.
    const tavily = process.env.LEGGI_USO_TAVILY === 'attivo' && process.env.TAVILY_KEY && uso.web.some(m => m.id === 'web-tavily' && !m.pausa)
      ? await leggiTavily(process.env.TAVILY_KEY) : undefined;
    return Response.json({ ...uso, attivo, misure, tavily }, { headers: { 'cache-control': 'no-store' } });
  });
});
