import { ErroreApi, autentica, correggiUso, leggiJson, prenotaUso, quote, rotta, segretoServer } from '@/server/contesto';
import { CANDIDATO, CODICE, FOTO, avviaScultura, biglietto, esitoScultura, preparaMotore, pulisciFoto, ritiraScultura, sculturaAttiva, valido, type Scelte } from '@/server/scultura';

/** Come un messaggio scritto e come un'immagine. */
const SECONDI = 30;

/** Avvia, segue e ritira un modello 3D da una foto. Solo il proprietario: i minuti gratuiti sono del suo conto. Al massimo 8 richieste esterne. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  if (!sculturaAttiva()) throw new ErroreApi(503, 'spento', 'Il motore 3D non è collegato.');
  const c = await leggiJson(req, 8_500_000), codice = c?.codice;
  const errato = () => new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (typeof codice !== 'string' || !CODICE.test(codice)) throw errato();
  if ((c.azione === 'esito' || c.azione === 'ritira') && !(await valido(segretoServer(), utente.id, codice, c.biglietto))) throw new ErroreApi(403, 'biglietto', 'Questo lavoro non è più collegato al motore 3D. Rifallo.');
  if (c.azione === 'esito') return Response.json(await esitoScultura(codice));
  if (c.azione === 'ritira') return ritiraScultura(codice);
  const altezza = c.altezza_mm, seme = c.seme;
  if (c.azione !== 'avvia' || typeof c.foto !== 'string' || c.foto.length > 8_000_000 || !FOTO.test(c.foto) || typeof altezza !== 'number' || !(altezza >= 5 && altezza <= 1_000) || !['bozza', 'normale', 'fine'].includes(c.dettaglio) || !Number.isInteger(seme) || seme < 0 || seme > 2_147_483_646) throw errato();
  const foto = pulisciFoto(c.foto); if (!foto) throw errato();
  // Prima si guarda il conto, poi si prenota: finché lo Space si accende non si consuma nulla.
  if ((await preparaMotore()) === 'accensione') return Response.json({ stato: 'accensione' });
  await prenotaUso(utente.id, SECONDI);
  const indietro = () => correggiUso(utente.id, -SECONDI).catch(() => null);
  if ((await quote.prenota([CANDIDATO] as any, {}).catch(() => null)) !== CANDIDATO.id) { await indietro(); throw new ErroreApi(429, 'esaurito', 'Per ora i modelli 3D da foto sono finiti. Riprova più tardi.'); }
  try { await avviaScultura(codice, foto, { altezza_mm: altezza, dettaglio: c.dettaglio as Scelte['dettaglio'], seme }); } catch (e) { await indietro(); throw e; }
  return Response.json({ stato: 'lavoro', biglietto: await biglietto(segretoServer(), utente.id, codice) });
});
