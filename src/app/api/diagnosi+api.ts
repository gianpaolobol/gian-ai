import { ErroreApi, autentica, conTurno, leggiConsenso, leggiJson, quote, rotta, statoModelli } from '@/server/contesto';
import { FORNITORI, MODELLI, baseDi, fornitoreAttivo, type Modello } from '@/server/modelli';
import { Esaurito, rispondi } from '@/server/orchestratore';

async function soloProprietario(req: Request) {
  const utente = await autentica(req);
  if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return utente;
}

function stato(m: Modello) {
  const f = FORNITORI[m.fornitore];
  const esito = f.sospeso ? `spento: ${f.sospeso}` : !process.env[f.chiave] ? 'chiave assente' : !baseDi(m.fornitore, process.env) ? 'identificativo del conto assente' : fornitoreAttivo(m.fornitore) ? 'pronto' : 'account gratuito da verificare';
  return { id: m.id, etichetta: m.etichetta, fornitore: f.nome, attivo: fornitoreAttivo(m.fornitore), esito };
}

/** Solo configurazione e contatori: nessuna richiesta ai fornitori. */
export const GET = rotta(async (req) => {
  await soloProprietario(req);
  return Response.json({ modelli: MODELLI.filter((m) => !FORNITORI[m.fornitore].sospeso).map(stato), contatori: await statoModelli() });
});

/** Una domanda vera a un solo modello, attraverso la stessa barriera dei costi della chat. Accesso, turno, permessi, fine e pause: ne restano cinque. */
export const POST = rotta(async (req) => {
  const utente = await soloProprietario(req);
  const id = (await leggiJson(req, 1_000))?.modello;
  const m = MODELLI.find((x) => x.id === id);
  if (!m) throw new ErroreApi(400, 'formato', 'Modello sconosciuto.');
  const s = stato(m);
  if (!s.attivo) return Response.json(s);
  return conTurno(utente.id, async () => {
  const inizio = Date.now();
  try {
    await rispondi([{ ruolo: 'user', testo: 'Rispondi solo: ok' }], quote, { proprietario: true, consenso: await leggiConsenso(utente.id), soltanto: m.id, esterne: 5 });
    return Response.json({ ...s, esito: 'funziona', ms: Date.now() - inizio });
  } catch (e) {
    if (!(e instanceof Esaurito)) throw e;
    await quote.pausa(e.pause);
    return Response.json({ ...s, esito: 'nessuna risposta utilizzabile' });
  }
  });
});
