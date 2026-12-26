import { DESTINATARI, VERSIONE } from '@/lib/consenso';
import { ErroreApi, autentica, leggiConsenso, leggiJson, rotta, salvaConsenso } from '@/server/contesto';

/** Dati riservati e destinatari: si legge, si dà e si toglie. Vale solo per il testo mostrato adesso. */
export const GET = rotta(async (req) => { const c = await leggiConsenso((await autentica(req)).id); return Response.json({ dato: c.destinatari.length > 0 }); });
export const POST = rotta(async (req) => {
  const utente = await autentica(req), c = await leggiJson(req, 1_000);
  if (typeof c?.dato !== 'boolean' || (c.dato && c.versione !== VERSIONE)) throw new ErroreApi(400, 'formato', 'Ricarica la pagina e riprova.');
  await salvaConsenso(utente.id, c.dato ? [...DESTINATARI] : [], VERSIONE);
  return Response.json({ dato: c.dato });
});
