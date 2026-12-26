import { GIUDICE, PESI, contrassegna, giudicabile, quantoGiudicare, unisci, type Esito } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, autentica, correggiUso, iniziaChat, leggiJson, leggiRicordi, quote, registraEsiti, ricercaPer, rotta, segretoServer } from '@/server/contesto';
import { TESTO_MAX } from '@/lib/limiti';
import { leggiAllegato } from '@/lib/opere';
import { FOTO_DA_CHIEDERE, SCULTURA_SPENTA, comandoScultura, destinoFoto, domandeSullaFoto, senzaFoto } from '@/lib/scultura-comando';
import { allegatoDi, capacitaDi, rispostaDiretta } from '@/server/capacita';
import { rifiuto } from '@/server/controllo';
import { attesta, chiusa, classe, provenienza, type Origine } from '@/server/provenienza';
import { ESAME } from '@/server/esame';
import { MAX_FONTI } from '@/server/github';
import { MODELLI } from '@/server/modelli';
import { pulisciFoto } from '@/server/scultura';
import { Esaurito, rispondi, type Messaggio } from '@/server/orchestratore';

/** Metrica approvata da Gian il 24/12/2026: ogni messaggio scritto vale 30 secondi di capacità. */
const SECONDI_MESSAGGIO = 30;

function valida(v: any): Messaggio[] {
  const ok = Array.isArray(v) && v.length > 0 && v.length <= 60 && v.at(-1)?.ruolo === 'user' &&
    v.every((m) => (m?.ruolo === 'user' || m?.ruolo === 'assistant') && typeof m.testo === 'string' && m.testo.trim());
  if (!ok) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (v.at(-1).testo.length > TESTO_MAX) throw new ErroreApi(413, 'dimensione', `Il messaggio è troppo lungo: massimo ${TESTO_MAX.toLocaleString('it-IT')} caratteri.`);
  return v.map((m: Messaggio) => ({ ruolo: m.ruolo, testo: m.testo }));
}

export const POST = rotta(async (req) => {
  const utente = await autentica(req);
  const corpo = await leggiJson(req, 2_000_000);
  let messaggi = valida(corpo?.messaggi);
  const fonti = typeof corpo.fonti === 'string' && corpo.fonti ? corpo.fonti.slice(0, MAX_FONTI) : undefined;
  if (fonti && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  let immagine = typeof corpo.immagine === 'string' ? corpo.immagine : undefined;
  if (immagine && !(immagine.length < 1_400_000 && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(immagine))) throw new ErroreApi(400, 'immagine', 'Questa immagine non si può inviare. Prova con una più piccola.');
  // Anche qui solo i punti dell'immagine: niente posizione, telefono o altro nascosto nel file.
  if (immagine) { const p = pulisciFoto(immagine, { minimo: 1, massimo: 4_096 }); if (!p) throw new ErroreApi(400, 'immagine', 'Questa immagine non si può inviare. Prova con un’altra.'); immagine = p; }
  // Decide il server, con le prove firmate delle risposte precedenti. L'app può solo chiudere di più, mai aprire.
  const storia = await provenienza(segretoServer(), utente.id, corpo.messaggi, corpo.seme), prima = storia.origini;
  if (corpo.riservata !== false) prima.add('?');
  if (fonti) prima.add('g');
  // Stessa regola dell'app, qualunque cosa mandi. `guarda` è il tasto premuto dall'utente per quella foto: nessuna parola lo sostituisce.
  const locale = async (testo: string, altro: object = {}) => Response.json({ testo, prova: await attesta(segretoServer(), utente.id, storia, testo, ['f']), modello: 'Gian AI', fornitore: '', id: '', memoria: 0, web: false, ricordi: [], memoriaPersa: false, ...altro });
  const sulla = domandeSullaFoto(messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo)), originale = allegatoDi(messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo));
  if (sulla) {
    const adesso = sulla.domande.at(-1)!;
    if (comandoScultura(adesso, sulla.foto)) return locale(SCULTURA_SPENTA);
    const destino = destinoFoto(sulla.foto, sulla.domande, corpo.guarda);
    if (destino !== 'libera') {
      // Rilievi, litofanie e ricalchi li fa il dispositivo: non servono AI e non valgono come permesso.
      const diretta = corpo.vocale === true ? null : rispostaDiretta(messaggi.at(-1)!.testo, sulla.foto);
      if (diretta) return locale(diretta);
      if (destino === 'chiedi') return locale(FOTO_DA_CHIEDERE, { chiediFoto: true });
      immagine = undefined; messaggi = senzaFoto(messaggi, sulla.foto);
    }
  } else immagine = undefined;
  const conMemoria = corpo.memoria !== false;
  // In parallelo per non rallentare. Se la memoria non risponde la chat continua, ma l'app lo dice.
  const intere = messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo), domande = intere.map((d) => leggiAllegato(d).testo), allegato = originale;
  // Un modello 3D o un disegno si scrive come codice, qualunque cosa rappresenti.
  const creato = capacitaDi(intere, '', allegatoDi(intere)?.tipo ?? null), tipo = creato === 'solido' || creato === 'disegno' || creato === 'ritocco' ? { argomento: 'codice' as const, sicurezza: 1, delicato: false } : riconosci(domande);
  // Rifare la risposta con un'altra AI è un giudizio dell'utente su quella di prima.
  const scartata = corpo.rifai === true && typeof corpo.precedente === 'string' ? MODELLI.find((m) => corpo.precedente.startsWith(`${m.etichetta} · `))?.etichetta : undefined;
  const cambiata = scartata && MODELLI.find((m) => m.id === corpo.modello)?.etichetta !== scartata;
  const esiti: Esito[] = cambiata ? [{ argomento: / · Web( ·|$)/.test(corpo.precedente) ? 'ricerca' : tipo.argomento, ia: scartata, voto: 0.2, peso: PESI.rifatta }] : [];
  const [ricordi, inizio] = await Promise.all([conMemoria ? leggiRicordi(req) : null, iniziaChat(utente.id, SECONDI_MESSAGGIO, tipo.argomento, esiti, fonti ? null : domande.slice(-2).join('\n').slice(-3_000))]);
  const { classifica } = inizio;
  try {
    const r = await rispondi(messaggi, quote, {
      proprietario: utente.proprietario,
      // Scelta fissa di Gian per il suo account. Per gli altri resta spento, qualunque cosa mandi l’app.
      consensoDati: utente.proprietario,
      scelto: typeof corpo.modello === 'string' ? corpo.modello : undefined,
      fonti,
      immagine,
      ricordi: ricordi ?? undefined,
      // Per scrivere geometria lo spazio serve tutto al formato.
      abilita: creato === 'solido' || creato === 'disegno' || creato === 'ritocco' ? undefined : inizio.abilita,
      esterne: (conMemoria ? 6 : 7) - (inizio.richieste - 1),
      impara: classifica ? { ...tipo, classifica: unisci(classifica, ESAME), registra: registraEsiti, rileggi: corpo.web === true && !prima.has('g'), rifatta: corpo.rifai === true } : undefined,
      riservata: chiusa(prima),
      vocale: corpo.vocale === true,
      // Senza un sì esplicito dell'app la ricerca resta spenta: vale per le chat nate da GitHub.
      soloSeChiesta: prima.has('a') || prima.has('f') || prima.has('?'),
      ricerca: corpo.web === true && !prima.has('g') && !allegato ? ricercaPer(utente.id, corpo.rifai !== true) : undefined,
    });
    // Il giudizio parte dopo, da una richiesta separata: la risposta non aspetta. Mai per GitHub, voce e risposte dal web.
    const domanda = domande.at(-1)!;
    const adesso = new Set<Origine>([...(r.memoria ? ['m'] : []), ...(r.abilita ? ['a'] : []), ...(allegato || immagine ? ['f'] : []), ...(fonti ? ['g'] : [])] as Origine[]);
    const provata = classe(adesso, prima, r.web), libera = provata === 'ordinario' || provata === 'pubblico';
    const daGiudicare = (libera || process.env.RILETTURA_RISERVATA === 'stesso-fornitore') && classifica && !r.esiti && !rifiuto(r.testo) && r.id && !allegato && !r.abilita && !r.web && r.modello !== GIUDICE && !fonti && corpo.web === true && corpo.vocale !== true && !r.testo.includes('<<<') && giudicabile(domanda, r.testo, messaggi.length === 1)
      && Math.random() < quantoGiudicare(classifica.find((p) => p.argomento === tipo.argomento && p.ia === r.modello)?.peso ?? 0);
    const { esiti: letti, ...consegna } = r;
    // Se è già stata riletta prima di consegnarla, dopo resta solo da registrare il voto.
    const giudizio = daGiudicare || letti ? await contrassegna(segretoServer(), { utente: utente.id, chiuso: !libera, ia: r.modello, argomento: tipo.argomento, domanda: String(corpo.messaggi.at(-1).testo), risposta: r.testo, esiti: letti, presso: !libera ? MODELLI.find((m) => m.id === r.id)?.fornitore : undefined }) : undefined;
    return Response.json({ ...consegna, prova: await attesta(segretoServer(), utente.id, storia, r.testo, adesso), memoriaPersa: conMemoria && !ricordi, giudizio });
  } catch (e) {
    await correggiUso(utente.id, -SECONDI_MESSAGGIO, e instanceof Esaurito ? e.pause : {}).catch(() => null);
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'I modelli gratuiti sono tutti occupati o esauriti. Riprova tra qualche minuto.');
    throw e;
  }
});
