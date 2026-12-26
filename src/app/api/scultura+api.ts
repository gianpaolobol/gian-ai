import { ErroreApi, annullaScultura, autentica, leggiJson, prenotaScultura, rotta, segretoServer } from '@/server/contesto';
import { CANDIDATO, CODICE, FOTO, avviaScultura, biglietto, esitoScultura, improntaLavoro, preparaMotore, pulisciFoto, ricontrolla, ritiraScultura, sculturaAttiva, valido, type Scelte } from '@/server/scultura';

/** Come un messaggio scritto e come un'immagine. */
const SECONDI = 30;

/** Avvia, segue e ritira un modello 3D da una foto. Solo il proprietario: i minuti gratuiti sono del suo conto. Al massimo 9 richieste esterne. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  if (!sculturaAttiva()) throw new ErroreApi(503, 'spento', 'Il motore 3D non è collegato.');
  const c = await leggiJson(req, 8_500_000), codice = c?.codice;
  const errato = () => new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (typeof codice !== 'string' || !CODICE.test(codice)) throw errato();
  if ((c.azione === 'esito' || c.azione === 'ritira') && !(await valido(segretoServer(), utente.id, codice, c.biglietto))) throw new ErroreApi(403, 'biglietto', 'Questo lavoro non è più collegato al motore 3D. Rifallo.');
  if (c.azione === 'esito' || c.azione === 'ritira') await ricontrolla();
  if (c.azione === 'esito') return Response.json(await esitoScultura(codice));
  if (c.azione === 'ritira') return ritiraScultura(codice);
  const altezza = c.altezza_mm, seme = c.seme;
  if (c.azione !== 'avvia' || typeof c.foto !== 'string' || c.foto.length > 8_000_000 || !FOTO.test(c.foto) || typeof altezza !== 'number' || !(altezza >= 5 && altezza <= 1_000) || !['bozza', 'normale', 'fine'].includes(c.dettaglio) || !Number.isInteger(seme) || seme < 0 || seme > 2_147_483_646) throw errato();
  const foto = pulisciFoto(c.foto); if (!foto) throw errato();
  // Prima si guarda il conto, poi si prenota: finché lo Space si accende non si consuma nulla.
  if ((await preparaMotore()) === 'accensione') return Response.json({ stato: 'accensione' });
  const scelte: Scelte = { altezza_mm: altezza, dettaglio: c.dettaglio, seme }, ok = async () => Response.json({ stato: 'lavoro', biglietto: await biglietto(segretoServer(), utente.id, codice) });
  // Un lavoro si prenota una volta: riprovare con lo stesso codice non consuma altro, e un codice già usato per un'altra foto si rifiuta.
  const gia = await prenotaScultura(utente.id, codice, await improntaLavoro(segretoServer(), foto, scelte), SECONDI, CANDIDATO) === 'gia';
  // Prenotato prima: se il motore lo conosce la foto non si rimanda. Se non lo conosce, la richiesta di prima si era persa per strada.
  if (gia && (await esitoScultura(codice)).stato !== 'sconosciuto') return ok();
  try { await avviaScultura(codice, foto, scelte); } catch (e) {
    // Solo un no certo libera la prenotazione. Se non si sa, resta: riprovando si riconosce il lavoro.
    if (e instanceof ErroreApi && e.codice === 'rifiuto') await annullaScultura(utente.id, codice, SECONDI).catch(() => null);
    throw e;
  }
  return ok();
});
