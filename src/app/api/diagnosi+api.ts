import { ErroreApi, autentica, leggiJson, quote, rotta, statoModelli } from '@/server/contesto';
import { FORNITORI, MODELLI, fornitoreAttivo, type NomeFornitore } from '@/server/modelli';
import { Esaurito, rispondi } from '@/server/orchestratore';

const NOMI = Object.keys(FORNITORI) as NomeFornitore[];

async function soloProprietario(req: Request) {
  if (!(await autentica(req)).proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
}

function stato(n: NomeFornitore) {
  const esito = !process.env[FORNITORI[n].chiave] ? 'chiave assente' : fornitoreAttivo(n) ? 'pronto' : 'account gratuito da verificare';
  return { id: n, fornitore: FORNITORI[n].nome, esito };
}

/** Solo configurazione e contatori: nessuna richiesta ai fornitori. */
export const GET = rotta(async (req) => {
  await soloProprietario(req);
  return Response.json({ fornitori: NOMI.map(stato), modelli: await statoModelli() });
});

/** Una domanda vera a un solo fornitore, attraverso la stessa barriera dei costi della chat. */
export const POST = rotta(async (req) => {
  await soloProprietario(req);
  const n = (await leggiJson(req, 1_000))?.fornitore as NomeFornitore;
  if (!NOMI.includes(n)) throw new ErroreApi(400, 'formato', 'Fornitore sconosciuto.');
  const s = stato(n);
  if (!fornitoreAttivo(n)) return Response.json(s);
  const inizio = Date.now();
  // Tiene solo la verifica di questo fornitore, con la sua data.
  const verifica = (process.env.FORNITORI_GRATUITI_VERIFICATI ?? '').split(',').find((v: string) => v.trim().toLowerCase().startsWith(`${n}:`));
  try {
    const r = await rispondi([{ ruolo: 'user', testo: 'Rispondi solo: ok' }], quote, {
      proprietario: true, consensoDati: true, scelto: MODELLI.find((m) => m.fornitore === n)!.id,
      env: { ...process.env, FORNITORI_GRATUITI_VERIFICATI: verifica },
    });
    return Response.json({ ...s, esito: 'funziona', modello: r.modello, ms: Date.now() - inizio });
  } catch (e) {
    if (!(e instanceof Esaurito)) throw e;
    await quote.pausa(e.pause);
    return Response.json({ ...s, esito: 'non risponde, esaurito o bloccato' });
  }
});
