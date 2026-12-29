import { ErroreAbilita, abilitaAttiva, elencoManifesti, fileDi, prendiManifesto, prendiVoci, sospetto, ultimoCommit, type Manifesto } from '@/server/abilita';
import { githubAcceso } from '@/server/connettore';
import { ErroreApi, autentica, conTurno, elencaAbilita, leggiJson, prossimaAbilita, rotta, salvaAbilita, segretoServer, trattieniAbilita } from '@/server/contesto';
import { apriTappa, chiudiTappa } from '@/server/tappa';

/** Cosa ha imparato dalle altre app e da quando. Solo per il proprietario. */
export const GET = rotta(async (req) => {
  const utente = await autentica(req); if (!utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return conTurno(utente.id, async () => Response.json({ collegata: abilitaAttiva(), spento: !githubAcceso(), abilita: await elencaAbilita() }));
});

/** L'app è cambiata: ciò che serve per leggerne i file nella richiesta dopo. */
type Cambiata = { id: string; firma: string; voci: number; restano: number; forza: boolean; m: Manifesto };
const errore = (e: unknown) => { if (!(e instanceof ErroreAbilita)) throw e; return e.message; };

/**
 * Controlla un'abilità sola e dice quante ne restano: l'app richiama finché `restano` è zero. Se quell'app è cambiata si rileggono i
 * suoi file: subito se sono al massimo due, altrimenti risponde `continua` e si leggono con una seconda richiesta. Così ognuna resta entro le 10 esterne:
 * al massimo 10 la prima e 8 la seconda, turno compreso.
 * La fa partire chiunque apra l'app, ma chi non è il proprietario riceve solo il numero: `continua` è chiuso e non si legge.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const c = await leggiJson(req, 40_000);
  const forza = typeof c?.forza === 'string' && /^[a-z0-9-]{2,40}$/.test(c.forza) ? (c.forza as string) : null;
  if (forza && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  if (!abilitaAttiva()) return Response.json({ restano: 0 });
  const fatto = (t: { id: string; restano: number }, esito: string) => Response.json({ restano: t.restano, ...(utente.proprietario ? { id: t.id, esito } : {}) });
  // Resta in uso la versione di prima. `vista` tiene il manifesto, così si riprova al prossimo giro e non subito.
  const ferma = async (t: Omit<Cambiata, 'voci' | 'forza' | 'm'>, nome: string, e: unknown) => { await trattieniAbilita(t.id, nome, `${t.firma.split(':')[0]}:`, errore(e)); return fatto(t, 'errore'); };

  const applica = async (t: Cambiata) => {
    const { m } = t;
    try {
      const nuove = await prendiVoci(m, t.firma.split(':')[1]), dubbio = sospetto(nuove.length, t.forza ? 0 : t.voci, t.forza ? 1 : m.minimo);
      if (dubbio) { await trattieniAbilita(t.id, m.nome, t.firma, dubbio); return fatto(t, 'trattenuta'); }
      await salvaAbilita({ id: t.id, nome: m.nome, per_tutti: m.per === 'tutti', con_nomi: m.attivaConNomi, istruzioni: m.istruzioni, quando: m.quando, firma: t.firma, voci: nuove });
      return fatto(t, 'aggiornata');
    } catch (e) { return ferma(t, m.nome, e); }
  };

  if (c?.continua !== undefined) {
    const t = await apriTappa<Cambiata>(segretoServer(), 'abilita', utente.id, c.continua);
    if (!t) throw new ErroreApi(409, 'abilita', 'Il controllo è scaduto. Riprova.');
    return conTurno(utente.id, () => applica(t));
  }
  return conTurno(utente.id, async () => {
    let elenco: { id: string; manifesto: string }[];
    try { elenco = await elencoManifesti(); } catch (e) { const m = errore(e); return Response.json({ restano: 0, ...(utente.proprietario ? { errore: m } : {}) }); }
    const a = await prossimaAbilita(utente.id, elenco, forza);
    if (!a?.id) return Response.json({ restano: 0 });
    const t = { id: a.id, restano: a.restano, firma: `${elenco.find((x) => x.id === a.id)!.manifesto}:` };
    let nome = '', m: Manifesto;
    try { m = await prendiManifesto(a.id); nome = m.nome; t.firma += await ultimoCommit(m); } catch (e) { return ferma(t, nome, e); }
    if (t.firma === a.vista && !forza) return fatto(t, 'uguale');
    const nuova: Cambiata = { ...t, voci: a.voci, forza: Boolean(forza), m };
    return fileDi(m).length <= 2 ? applica(nuova) : Response.json({ restano: a.restano, continua: await chiudiTappa(segretoServer(), 'abilita', utente.id, nuova) });
  });
});
