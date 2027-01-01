import { soccorso, urgente } from '@/server/semantica';
import { FORMATO, type Avanza } from '@/lib/flusso';
import { flusso } from '@/server/flusso';
import { GIUDICE, PESI, contrassegna, giudicabile, quantoGiudicare, unisci, type Esito } from '@/server/apprendimento';
import { riconosci } from '@/server/argomenti';
import { ErroreApi, autentica, consegnaApp, fineTurno, iniziaChat, leggiConsenso, leggiJson, leggiRicordi, quoteConConsenso, registraEsiti, ricercaPer, rotta, segretoServer } from '@/server/contesto';
import { insieme } from '@/server/insieme';
import { TESTO_MAX } from '@/lib/limiti';
import { leggiAllegato } from '@/lib/opere';
import { FOTO_DA_CHIEDERE, FOTO_VIETATA, SCULTURA_SPENTA, comandoScultura, destinoFoto, domandeSullaFoto, fotoVietata, senzaFoto } from '@/lib/scultura-comando';
import { allegatoDi, capacitaDi, rispostaDiretta } from '@/server/capacita';
import { rifiuto } from '@/server/controllo';
import { attesta, chiusa, classe, provenienza, type Origine } from '@/server/provenienza';
import { ESAME } from '@/server/esame';
import { MAX_FONTI } from '@/server/github';
import { COMUNE, comuneAccesa, daComune } from '@/server/memoria';
import { MODELLI } from '@/server/modelli';
import { DATI, CONSENSO_A_VOCE, CONSENSO_DA_CHIEDERE, NESSUNO, WEB_DA_CHIEDERE } from '@/lib/consenso';
import { lettoriFoto, qualcunoPuo } from '@/server/destinatari';
import { redigi } from '@/server/invio';
import { linkPrivato, oscuraLink } from '@/server/ricerca';
import { firmaPermesso, permessoValido } from '@/server/permesso-foto';
import { pulisciFoto } from '@/server/scultura';
import { Esaurito, rispondi, type Messaggio, type Pause } from '@/server/orchestratore';
import { Turno } from '@/server/turno';

/** Metrica approvata da Gian il 24/12/2026: ogni messaggio scritto vale 30 secondi di capacità. */
const SECONDI_MESSAGGIO = 30;

function valida(v: any): Messaggio[] {
  const ok = Array.isArray(v) && v.length > 0 && v.length <= 60 && v.at(-1)?.ruolo === 'user' &&
    v.every((m) => (m?.ruolo === 'user' || m?.ruolo === 'assistant') && typeof m.testo === 'string' && m.testo.trim());
  if (!ok) throw new ErroreApi(400, 'formato', 'Richiesta non valida.');
  if (v.at(-1).testo.length > TESTO_MAX) throw new ErroreApi(413, 'dimensione', `Il messaggio è troppo lungo: massimo ${TESTO_MAX.toLocaleString('it-IT')} caratteri.`);
  return v.map((m: Messaggio) => ({ ruolo: m.ruolo, testo: m.testo }));
}

export const POST = async (req: Request) => req.headers.get('accept') === FORMATO
  ? flusso((avanza, stop) => gestore(avanza, AbortSignal.any([stop, req.signal]))(req)) : gestore()(req);

const gestore = (avanza?: Avanza, stop?: AbortSignal) => rotta(async (req) => {
  const verifica = () => { if (stop?.aborted) throw new ErroreApi(499, 'annullata', 'Richiesta annullata.'); };
  verifica();
  const utente = await autentica(req);
  verifica();
  const corpo = await leggiJson(req, 2_000_000);
  let messaggi = valida(corpo?.messaggi);
  const fonti = typeof corpo.fonti === 'string' && corpo.fonti ? corpo.fonti.slice(0, MAX_FONTI) : undefined;
  if (fonti && !utente.proprietario) throw new ErroreApi(403, 'riservato', 'Riservato al proprietario.');
  let immagine = typeof corpo.immagine === 'string' ? corpo.immagine : undefined;
  if (immagine && !(immagine.length < 1_400_000 && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/]+=*$/.test(immagine))) throw new ErroreApi(400, 'immagine', 'Questa immagine non si può inviare. Prova con una più piccola.');
  // Anche qui solo i punti dell'immagine: niente posizione, telefono o altro nascosto nel file.
  const ricevuta = immagine;
  if (immagine) { const p = pulisciFoto(immagine, { minimo: 1, massimo: 4_096 }); if (!p) throw new ErroreApi(400, 'immagine', 'Questa immagine non si può inviare. Prova con un’altra.'); immagine = p; }
  // Decide il server, con le prove firmate delle risposte precedenti. L'app può solo chiudere di più, mai aprire.
  const storia = await provenienza(segretoServer(), utente.id, corpo.messaggi, corpo.seme), prima = storia.origini;
  // Il segno dell'app serve solo quando le firme non dicono nulla. Con una fonte già dimostrata la chat è chiusa da sola: segnarla anche come
  // sconosciuta spegneva la ricerca dal secondo messaggio in poi (segnalato da Gian il 26/12/2026).
  if (corpo.riservata !== false && !prima.size) prima.add('?');
  if (fonti) prima.add('g');
  // La pagina aperta da un link con una chiave è riservata come un file: stessi permessi, stesse AI, e la chat resta chiusa anche dopo (rilievo di Dot sulla PR 50).
  if (utente.proprietario && linkPrivato(messaggi.at(-1)!.testo)) prima.add('f');
  // Stessa regola dell'app, qualunque cosa mandi. `guarda` è il permesso firmato da questo server quando l'utente ha premuto il tasto: nessuna parola lo sostituisce.
  const locale = async (testo: string, altro: object = {}, origini: Origine[] = ['f']) => Response.json({ testo, prova: await attesta(segretoServer(), utente.id, storia, testo, origini), modello: 'Gian AI', fornitore: '', id: '', memoria: 0, web: false, ricordi: [], memoriaPersa: false, ...altro });
  if (urgente(messaggi.filter(m => m.ruolo === 'user').slice(-2).map(m => leggiAllegato(m.testo).testo)))
    return locale(soccorso);
  const sulla = domandeSullaFoto(messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo)), originale = allegatoDi(messaggi.filter((m) => m.ruolo === 'user').map((m) => m.testo));
  let lettori: string[] | undefined, inPiu = 0;
  if (sulla) {
    const adesso = sulla.domande.at(-1)!;
    if (comandoScultura(adesso, sulla.foto)) return locale(SCULTURA_SPENTA);
    // Il tasto: non si manda ancora la foto, solo la sua impronta. Torna il permesso, valido per quella e per poco.
    if (typeof corpo.permetti === 'string' && /^[\w-]{43}$/.test(corpo.permetti)) {
      if (fotoVietata(sulla.domande)) return locale(FOTO_VIETATA);
      if (!lettoriFoto().length) throw new ErroreApi(503, 'foto', 'In questo momento nessuna AI può leggere la foto. Non è stata mandata.');
      return Response.json({ permesso: await firmaPermesso(segretoServer(), utente.id, sulla.foto.id, corpo.permetti, sulla.domande, lettoriFoto()) });
    }
    const valido = await permessoValido(segretoServer(), utente.id, sulla.foto.id, ricevuta, sulla.domande, corpo.guarda); lettori = valido?.lettori;
    // Il permesso generale si legge solo se può servire: è una richiesta in più.
    let sempre = false; if (immagine && !valido && destinoFoto(sulla.domande, 0, true) === 'libera') { inPiu = 1; sempre = (await leggiConsenso(utente.id).catch(() => NESSUNO)).includes('foto'); }
    let destino = destinoFoto(sulla.domande, valido?.n ?? 0, sempre);
    // L'app credeva di poterla mandare, ma il permesso è scaduto: si chiede di nuovo, non si risponde alla cieca.
    if (immagine && corpo.guarda && destino === 'senza') destino = 'chiedi';
    if (destino !== 'libera') {
      // Rilievi, litofanie e ricalchi li fa il dispositivo: non servono AI e non valgono come permesso.
      const diretta = corpo.vocale === true ? null : rispostaDiretta(messaggi.at(-1)!.testo, sulla.foto);
      if (diretta) return locale(diretta);
      if (destino === 'vietata' && (immagine || sulla.domande.length < 2 || fotoVietata([adesso]))) return locale(FOTO_VIETATA);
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
  // Il turno resta aperto finché la risposta non è uscita: chi elimina l'account aspetta.
  verifica();
  const turno = new Turno(), pause: Pause = {};
  const [salvati, inizio] = await insieme([conMemoria ? leggiRicordi(req) : null, iniziaChat(utente.id, SECONDI_MESSAGGIO, tipo.argomento, esiti, fonti ? null : domande.slice(-2).map(oscuraLink).join('\n').slice(-3_000), turno)]).catch((e) => { turno.concludi(); throw e; });
  const { classifica, consenso } = inizio, crea = creato === 'solido' || creato === 'disegno' || creato === 'ritocco', abilita = crea ? undefined : inizio.abilita.filter((x) => !COMUNE.test(x.id));
  // La memoria comune segue l'interruttore della memoria. Prima i ricordi salvati qui: li ha approvati lui.
  const comuni = conMemoria && utente.proprietario && comuneAccesa() ? daComune(inizio.abilita) : [], ricordi = comuni.length ? [...(salvati ?? []), ...comuni] : salvati;
  try {
    if (inPiu && !consenso.includes('foto')) throw new ErroreApi(403, 'consenso_foto', 'Il permesso per la foto è cambiato. Riprova.');
    verifica();
    // Dati riservati senza il permesso della persona: non parte nulla, nemmeno verso un motore di ricerca.
    const chiuso = chiusa(prima) || Boolean(fonti || allegato || ricordi?.length || abilita?.length), daSola = corpo.vocale !== true && !fonti && typeof corpo.modello !== 'string' && rispostaDiretta(messaggi.at(-1)!.testo, allegato);
    if (!daSola && !qualcunoPuo({ proprietario: utente.proprietario, consenso, chiuso, soloMemoria: !fonti && !allegato && !abilita?.length && [...prima].every((x) => x === 'm') })) {
      return await consegnaApp(turno, corpo.vocale === true ? await locale(CONSENSO_A_VOCE, {}, []) : await locale(CONSENSO_DA_CHIEDERE, { chiediConsenso: 'dati' }, []), -SECONDI_MESSAGGIO);
    }
    const r = await rispondi(messaggi, quoteConConsenso(utente.id, consenso), {
      proprietario: utente.proprietario,
      consenso, avanza, stop,
      // [Codex] L'orchestratore ha concluso con almeno un invio libero oltre alla chiusura.
      spazioMisure: () => { if (turno.misure.length) { turno.richieste = 8; turno.spazioMisure = true; } },
      misure: process.env.MONITOR_0018 === 'applicata' ? turno.misure : undefined,
      scelto: typeof corpo.modello === 'string' ? corpo.modello : undefined,
      fonti,
      immagine,
      lettori,
      ricordi: ricordi ?? undefined,
      // Per scrivere geometria lo spazio serve tutto al formato.
      abilita,
      ultime: (p) => Object.assign(pause, p),
      esterne: (conMemoria ? 6 : 7) - inPiu,
      impara: { ...tipo, classifica: unisci(classifica, ESAME), esperienza: classifica, registra: registraEsiti, rileggi: corpo.web === true && !prima.has('g') && corpo.github !== true, rifatta: corpo.rifai === true },
      riservata: chiusa(prima),
      soloMemoria: [...prima].every((x) => x === 'm'),
      vocale: corpo.vocale === true,
      // Senza un sì esplicito dell'app la ricerca resta spenta: vale per le chat nate da GitHub.
      // Il proprietario ha scelto, solo per sé, il web anche con GitHub e con i file (29/12/2026). Al motore va comunque solo la sua ultima domanda.
      aperto: utente.proprietario,
      soloSeChiesta: prima.has('f') && !utente.proprietario,
      soloUltima: prima.has('a') || prima.has('f') || prima.has('g') || corpo.github === true,
      ricerca: corpo.web === true && (utente.proprietario || (!prima.has('g') && corpo.github !== true && !allegato)) ? ricercaPer(utente.id, corpo.rifai !== true, consenso) : undefined,
    });
    verifica();
    if (r.chiediWeb) return await consegnaApp(turno, await locale(WEB_DA_CHIEDERE, { chiediConsenso: 'web' }, []), -SECONDI_MESSAGGIO, pause);
    // Il giudizio parte dopo, da una richiesta separata: la risposta non aspetta. Mai per GitHub, voce e risposte dal web.
    const domanda = domande.at(-1)!;
    const adesso = new Set<Origine>([...(r.memoria ? ['m'] : []), ...(r.abilita ? ['a'] : []), ...(allegato || immagine ? ['f'] : []), ...(fonti ? ['g'] : [])] as Origine[]);
    const provata = classe(adesso, prima, r.web), 
      // Con i soli ricordi si valuta lo stesso: al giudice vanno domanda e risposta, presso chi riceve già i ricordi. Altrimenti chi usa la memoria non insegna nulla.
      libera = provata === 'ordinario' || provata === 'pubblico' || ([...adesso, ...prima].every((x) => x === 'm') && DATI.every((x) => consenso.includes(x)));
    const daGiudicare = (libera || process.env.RILETTURA_RISERVATA === 'stesso-fornitore') && !r.esiti && !rifiuto(r.testo) && r.id && !allegato && !r.abilita && !r.web && r.modello !== GIUDICE && !fonti && corpo.github !== true && corpo.web === true && corpo.vocale !== true && !r.testo.includes('<<<') && giudicabile(domanda, r.testo, messaggi.length === 1)
      // Il giudice vedrebbe un testo diverso da quello mandato a chi ha risposto: si rinuncia.
      && redigi(domanda) === domanda && redigi(r.testo) === r.testo
      && Math.random() < quantoGiudicare(classifica.find((p) => p.argomento === tipo.argomento && p.ia === r.modello)?.peso ?? 0);
    const { esiti: letti, ...consegna } = r;
    // Se è già stata riletta prima di consegnarla, dopo resta solo da registrare il voto.
    const giudizio = daGiudicare || letti ? await contrassegna(segretoServer(), { utente: utente.id, chiuso: !libera, ia: r.modello, argomento: tipo.argomento, domanda: String(corpo.messaggi.at(-1).testo), risposta: r.testo, esiti: letti, presso: !libera ? MODELLI.find((m) => m.id === r.id)?.fornitore : undefined }) : undefined;
    return await consegnaApp(turno, Response.json({ ...consegna, prova: await attesta(segretoServer(), utente.id, storia, r.testo, adesso), memoriaPersa: conMemoria && !salvati, giudizio }), 0, pause);
  } catch (e) {
    await fineTurno(turno, -SECONDI_MESSAGGIO, e instanceof Esaurito ? { ...pause, ...e.pause } : pause);
    if (e instanceof Esaurito) throw new ErroreApi(503, 'esaurito', 'I modelli gratuiti sono tutti occupati o esauriti. Riprova tra qualche minuto.');
    throw e;
  }
});
