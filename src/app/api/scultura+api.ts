import { ErroreApi, autentica, conTurno, leggiJson, prenotaScultura, riprendiScultura, rotta, segnaScultura, segretoServer } from '@/server/contesto';
import { apriTappa, chiudiTappa } from '@/server/tappa';
import { CANDIDATO, CODICE, FOTO, avviaScultura, biglietto, esitoScultura, improntaLavoro, preparaMotore, pulisciFoto, ricontrolla, ritiraScultura, sculturaAttiva, valido, type Scelte } from '@/server/scultura';

/** Come un messaggio scritto e come un'immagine. */
const SECONDI = 30;

/** Avvia, segue e ritira un modello 3D da una foto. Solo il proprietario: i minuti gratuiti sono del suo conto. Al massimo 10 richieste esterne, turno compreso. */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  if (!sculturaAttiva()) throw new ErroreApi(503, 'spento', 'Il motore 3D non è collegato.');
  const c = await leggiJson(req, 8_500_000), codice = c?.codice;
  const errato = () => new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (typeof codice !== 'string' || !CODICE.test(codice)) throw errato();
  if (c.azione === 'esito' || c.azione === 'ritira') {
    const conto = await valido(segretoServer(), utente.id, codice, c.biglietto);
    if (!conto) throw new ErroreApi(403, 'biglietto', 'Questo lavoro non è più collegato al motore 3D. Rifallo.');
    return conTurno(utente.id, async () => { await ricontrolla(conto); return c.azione === 'esito' ? Response.json(await esitoScultura(codice)) : ritiraScultura(codice); });
  }
  const altezza = c.altezza_mm, seme = c.seme;
  if (c.azione !== 'avvia' || typeof c.foto !== 'string' || c.foto.length > 8_000_000 || !FOTO.test(c.foto) || typeof altezza !== 'number' || !(altezza >= 5 && altezza <= 1_000) || !['bozza', 'normale', 'fine'].includes(c.dettaglio) || !Number.isInteger(seme) || seme < 0 || seme > 2_147_483_646) throw errato();
  const foto = pulisciFoto(c.foto); if (!foto) throw errato();
  return conTurno(utente.id, async () => {
  // Prima si guarda il conto, poi si prenota: finché lo Space si accende non si consuma nulla.
  const conto = await preparaMotore(); if (!conto) return Response.json({ stato: 'accensione' });
  const scelte: Scelte = { altezza_mm: altezza, dettaglio: c.dettaglio, seme }, ok = async () => Response.json({ stato: 'lavoro', biglietto: await biglietto(segretoServer(), utente.id, codice, conto) });
  // Una prenotazione e un solo mittente per lavoro: lo decide il database, in una transazione. Chi non ha il turno aspetta e richiede.
  const impronta = await improntaLavoro(segretoServer(), foto, scelte), scopo = `scultura|${codice}|${impronta}`;
  // Seconda tappa di una ripresa: il motore non conosceva il lavoro. Vale meno dei 60 secondi in cui il database lo riserva a chi l'ha chiesto.
  const ripresa = c.continua === undefined ? null : await apriTappa<{ conto: string; tentativo: string }>(segretoServer(), scopo, utente.id, c.continua);
  // La tappa si può ripetere: chi spedisce lo decide il database, una volta sola.
  if (c.continua !== undefined && (ripresa?.conto !== conto || !(await riprendiScultura(utente.id, codice, ripresa.tentativo)))) return Response.json({ stato: 'attesa' });
  const p = ripresa ? { turno: 'nuovo' as const, tentativo: ripresa.tentativo } : await prenotaScultura(utente.id, codice, impronta, SECONDI, CANDIDATO);
  if (p.turno === 'gia') return ok();
  if (!('tentativo' in p)) return Response.json({ stato: 'attesa' });
  const { tentativo } = p, segna = (esito: 'avviato' | 'ignoto' | 'rifiutato') => segnaScultura(utente.id, codice, esito, SECONDI, tentativo).catch(() => null);
  // La spedizione di prima è rimasta incerta: se il motore conosce il lavoro la foto non si rimanda.
  if (p.turno === 'riprova') {
    if ((await esitoScultura(codice)).stato !== 'sconosciuto') { await segna('avviato'); return ok(); }
    // Spedire e segnare l'esito non sta più in dieci richieste: si fa con la prossima, che l'app manda subito. Fino ad allora nessun altro può spedire questo lavoro.
    return Response.json({ stato: 'attesa', continua: await chiudiTappa(segretoServer(), scopo, utente.id, { conto, tentativo }, Date.now(), 45_000) });
  }
  try { await avviaScultura(codice, foto, scelte); } catch (e) { await segna(e instanceof ErroreApi && e.codice === 'rifiuto' ? 'rifiutato' : 'ignoto'); throw e; }
  // Se questa scrittura si perde il lavoro resta «invio»: al prossimo tentativo si chiede al motore, senza rimandare la foto.
  await segna('avviato');
  return ok();
  });
});
