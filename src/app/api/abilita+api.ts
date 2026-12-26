import { ErroreAbilita, abilitaAttiva, elencoManifesti, prendiManifesto, prendiVoci, sospetto, ultimoCommit } from '@/server/abilita';
import { ErroreApi, autentica, elencaAbilita, leggiJson, prossimaAbilita, rotta, salvaAbilita, trattieniAbilita } from '@/server/contesto';

/** Cosa ha imparato dalle altre app e da quando. Solo per il proprietario. */
export const GET = rotta(async (req) => {
  if (!(await autentica(req)).proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  return Response.json({ collegata: abilitaAttiva(), abilita: await elencaAbilita() });
});

/**
 * Controlla un'abilità sola e dice quante ne restano: l'app richiama finché `restano` è zero. Così ogni richiesta resta entro le 10 esterne.
 * La fa partire chiunque apra l'app, ma chi non è il proprietario riceve solo il numero.
 */
export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const c = await leggiJson(req, 1_000);
  const forza = typeof c?.forza === 'string' && /^[a-z0-9-]{2,40}$/.test(c.forza) ? (c.forza as string) : null;
  if (forza && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  if (!abilitaAttiva()) return Response.json({ restano: 0 });
  const errore = (e: unknown) => { if (!(e instanceof ErroreAbilita)) throw e; return e.message; };
  let elenco: { id: string; manifesto: string }[];
  try { elenco = await elencoManifesti(); } catch (e) { const m = errore(e); if (utente.proprietario) return Response.json({ restano: 0, errore: m }); return Response.json({ restano: 0 }); }
  const a = await prossimaAbilita(utente.id, elenco, forza);
  if (!a?.id) return Response.json({ restano: 0 });
  const manifesto = elenco.find((x) => x.id === a.id)!.manifesto;
  let nome = '', firma = '', esito = 'uguale';
  try {
    const m = await prendiManifesto(a.id); nome = m.nome;
    firma = `${manifesto}:${await ultimoCommit(m)}`;
    if (firma !== a.vista || forza) {
      const nuove = await prendiVoci(m, firma.split(':')[1]), dubbio = sospetto(nuove.length, forza ? 0 : a.voci, forza ? 1 : m.minimo);
      if (dubbio) { await trattieniAbilita(a.id, nome, firma, dubbio); esito = 'trattenuta'; }
      else { await salvaAbilita({ id: a.id, nome, per_tutti: m.per === 'tutti', con_nomi: m.attivaConNomi, istruzioni: m.istruzioni, quando: m.quando, firma, voci: nuove }); esito = 'aggiornata'; }
    }
  } catch (e) {
    // Resta in uso la versione di prima. `vista` tiene il manifesto, così si riprova al prossimo giro e non subito.
    await trattieniAbilita(a.id, nome, `${manifesto}:`, errore(e)); esito = 'errore';
  }
  return Response.json({ restano: a.restano, ...(utente.proprietario ? { id: a.id, esito } : {}) });
});
