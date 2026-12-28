import { ErroreApi, annullaChiave, autentica, creaChiave, elencaChiavi, leggiJson, ripetiFini, rotta } from '@/server/contesto';
import { API_AL_GIORNO, improntaChiave, nienteAltriSiti, nuovaChiave } from '@/server/esterna';

async function soloProprietario(req: Request) { const u = await autentica(req); if (!u.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.'); return u; }
const elenco = async (utente: string) => ({ ...(await elencaChiavi(utente)), massimo: API_AL_GIORNO });

/** Le chiavi con cui altri programmi usano Gian AI. La chiave intera esce una volta sola, da qui, quando nasce. */
export const GET = rotta(async (req) => { const u = await soloProprietario(req); await ripetiFini(u.id); return Response.json(await elenco(u.id)); });
export const POST = rotta(async (req) => {
  const u = await soloProprietario(req), c = await leggiJson(req, 1_000), nome = typeof c?.nome === 'string' ? c.nome.replace(/\s+/g, ' ').trim() : '';
  if (!nome || nome.length > 40) throw new ErroreApi(400, 'formato', 'Scrivi il nome del programma, al massimo 40 caratteri.');
  const chiave = nuovaChiave(), esito = await creaChiave(u.id, nome, await improntaChiave(chiave), chiave.slice(-4), c.ricordi === true, c.web === true);
  if (esito === 'eliminazione') throw new ErroreApi(409, 'eliminazione', 'Hai chiesto di eliminare l’account e non è ancora concluso: non si possono creare chiavi.');
  if (esito === 'troppe') throw new ErroreApi(409, 'troppe', 'Hai già cinque chiavi. Annullane una.');
  if (esito !== 'ok') throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return Response.json({ chiave, ...(await elenco(u.id)) });
});
/** 'attesa': è già ferma, ma un server sta finendo ciò che aveva cominciato: l'app richiama. 'muta': quel server tace, e non diventa mai una conferma da sola. */
export const DELETE = rotta(async (req) => {
  const u = await soloProprietario(req), id = (await leggiJson(req, 1_000))?.id;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  await ripetiFini(u.id);
  const stato = await annullaChiave(u.id, id);
  return Response.json({ stato, ...(await elenco(u.id)) });
});
export const OPTIONS = nienteAltriSiti;
