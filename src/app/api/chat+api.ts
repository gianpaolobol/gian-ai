import { ErroreApi, autentica, correggiUso, leggiJson, leggiRicordi, prenotaUso, quote, ricercaPer, rotta } from '@/server/contesto';
import { MAX_FONTI } from '@/server/github';
import { Esaurito, rispondi, type Messaggio } from '@/server/orchestratore';

/** Metrica approvata da Gian il 24/12/2026: ogni messaggio scritto vale 30 secondi di capacità. */
const SECONDI_MESSAGGIO = 30;

function valida(v: any): Messaggio[] {
  const ok = Array.isArray(v) && v.length > 0 && v.length <= 60 && v.at(-1)?.ruolo === 'user' &&
    v.every((m) => (m?.ruolo === 'user' || m?.ruolo === 'assistant') && typeof m.testo === 'string' && m.testo.trim());
  if (!ok) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (v.at(-1).testo.length > 12_000) throw new ErroreApi(413, 'dimensione', 'Il messaggio è troppo lungo: massimo 12.000 caratteri.');
  return v.map((m: Messaggio) => ({ ruolo: m.ruolo, testo: m.testo }));
}

export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const corpo = await leggiJson(req, 1_000_000);
  const messaggi = valida(corpo?.messaggi);
  const fonti = typeof corpo.fonti === 'string' && corpo.fonti ? corpo.fonti.slice(0, MAX_FONTI) : undefined;
  if (fonti && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  const conMemoria = corpo.memoria !== false;
  // In parallelo per non rallentare. Se la memoria non risponde la chat continua, ma l'app lo dice.
  const [ricordi] = await Promise.all([conMemoria ? leggiRicordi(req) : null, prenotaUso(utente.id, SECONDI_MESSAGGIO)]);
  try {
    const r = await rispondi(messaggi, quote, {
      proprietario: utente.proprietario,
      // Scelta fissa di Gian per il suo account. Per gli altri resta spento, qualunque cosa mandi l’app.
      consensoDati: utente.proprietario,
      scelto: typeof corpo.modello === 'string' ? corpo.modello : undefined,
      fonti,
      ricordi: ricordi ?? undefined,
      esterne: conMemoria ? 6 : 7,
      riservata: corpo.riservata !== false,
      vocale: corpo.vocale === true,
      // Senza un sì esplicito dell'app la ricerca resta spenta: vale per le chat nate da GitHub.
      ricerca: corpo.web === true && !fonti ? ricercaPer(utente.id, corpo.rifai !== true) : undefined,
    });
    return Response.json({ ...r, memoriaPersa: conMemoria && !ricordi });
  } catch (e) {
    await correggiUso(utente.id, -SECONDI_MESSAGGIO, e instanceof Esaurito ? e.pause : {}).catch(() => null);
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'I modelli gratuiti sono tutti occupati o esauriti. Riprova tra qualche minuto.');
    throw e;
  }
});
