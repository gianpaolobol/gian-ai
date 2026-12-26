import { PERMESSI, VERSIONE } from '@/lib/consenso';
import { ErroreApi, autentica, cambiaConsenso, leggiConsenso, leggiJson, rotta } from '@/server/contesto';

const elenco = (v: unknown): string[] | null => (v === undefined ? [] : Array.isArray(v) && v.length <= PERMESSI.length && v.every((x) => (PERMESSI as readonly string[]).includes(x)) ? v : null);

/** Permessi della persona, uno per destinatario o uso. Si danno solo per il testo mostrato adesso; si tolgono sempre. */
export const GET = rotta(async (req) => Response.json({ permessi: await leggiConsenso((await autentica(req)).id) }));
export const POST = rotta(async (req) => {
  const utente = await autentica(req), c = await leggiJson(req, 1_000), concedi = elenco(c?.concedi), togli = elenco(c?.togli);
  if (!concedi || !togli || !(concedi.length + togli.length) || (concedi.length && c.versione !== VERSIONE)) throw new ErroreApi(400, 'formato', 'Ricarica la pagina e riprova.');
  if (concedi.includes('gemini') && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return Response.json({ permessi: await cambiaConsenso(utente.id, concedi, togli) });
});
