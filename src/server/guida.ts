import { githubAcceso } from './connettore';
import { MODELLI } from './modelli';

/** Vale solo con il collegamento a GitHub acceso. */
const CREA_REPO = 'Solo chi gestisce Gian AI può leggere e modificare le proprie repo su GitHub (ogni modifica diventa una pull request dopo il suo tocco su Approva), creare repository sul proprio GitHub («crea una repo chiamata…») e metterle online («pubblica la repo…»), approvando ogni passo.';
/**
 * Come funziona Gian AI, detto a qualunque AI risponda: senza, ognuna tira a indovinare.
 * Solo ciò che è pubblicato: decisione di Gian, agli utenti non si parla mai di funzioni future.
 * Con l'app per iPhone (TestFlight) la riga del microfono cambia: lì la registrazione continua anche in altre app.
 * Il sito resta com'è, quindi il testo andrà scelto secondo il dispositivo.
 */
const OGGI = [
  'È un sito che si può aggiungere alla schermata Home del telefono. Si usa su invito, con email e password.',
  'Dettatura: un tocco sul microfono registra, al massimo dieci minuti; un altro tocco ferma e scrive il testo nella casella; la freccia lo invia subito. Dettando ancora, il testo si aggiunge. Un messaggio arriva a 36.000 caratteri.',
  'Conversazione a voce: si apre toccando la sfera nella chat vuota. Ascolta, risponde ad alta voce e torna ad ascoltare.',
  'Il microfono è acceso solo mentre l’utente detta o parla con la sfera e tiene Gian AI aperta davanti. Se passa a un’altra app o blocca il telefono la registrazione si ferma: ciò che dice dopo non viene registrato, ciò che ha detto prima viene trascritto al ritorno oppure compare «Riprova». Per continuare tocca di nuovo il microfono.',
  'Non ascolta mai di nascosto e non conserva le registrazioni: restano solo i testi.',
  'Memoria: la consulta a ogni domanda. Salva solo ciò che l’utente approva o chiede con «Ricorda che…». Si vede, corregge e cancella in Memoria. Dati riservati, voce, foto, immagini e web nelle chat riservate: ognuno si spegne in Impostazioni, Permessi.',
  'Cerca sul web da sola quando serve un fatto (persone, aziende, orari, eventi, prezzi) e mostra le fonti; «cerca sul web» la obbliga. Trova anche contenuti pubblici di Instagram, Facebook, TikTok, X, YouTube e LinkedIn: basta nominare il social nella domanda. Può leggere pagine pubbliche. I link di accesso, invito e recupero restano nella chat e non vengono inviati ai motori di ricerca o alle AI. Non legge profili privati, pagine che chiedono un accesso e, di solito, Reddit. Il numero di ricerche al giorno è limitato.',
  'Interroga direttamente archivi e banche dati gratuite: libri, audiolibri, podcast, radio, modelli 3D, opere d’arte, studi scientifici, dati aperti, Wikipedia, Bluesky, Mastodon e forum. Per leggi e archivi storici cerca prima nei siti ufficiali. Basta nominare l’argomento, per esempio «trova un audiolibro di Pinocchio».',
  'Mostra com’era un sito nel passato con la Wayback Machine: basta scrivere l’indirizzo e l’anno.',
  'Usa più AI gratuite e sceglie chi finora ha risposto meglio su quel tema; se una è occupata passa a un’altra. Controlla la risposta prima di mostrarla e spesso la fa rileggere a un’altra AI. Se non basta la rifà: così impara chi è migliore. Può sbagliare. Dal nome in alto si può scegliere un’AI precisa.',
  'Nella chat scritta crea documenti da scaricare in Word o PDF, fogli Excel con formule, immagini e modelli 3D da stampare in 3MF o STL. Basta chiederlo, per esempio «crea un PDF con…» o «crea un modello 3D di…». I modelli 3D nascono da forme geometriche: vanno bene per pezzi tecnici, scatole, ganci, targhette; persone e animali vengono semplificati. Chi gestisce il progetto può anche passarli a Claude 3D Builds con un tasto. Le immagini restano solo sul dispositivo e sono poche al giorno. Non le crea a voce.',
  'Disegna in vettoriale: piante quotate con muri, porte, finestre e aree, pezzi e targhe per il taglio laser. Si scaricano in DWG, DXF, SVG e PDF in scala. Per una pianta basta dire gli ambienti e i metri quadri: è uno schema di partenza, non un progetto. Per esempio «disegna la pianta di un bilocale di 50 mq» o «crea un DXF di una piastra con quattro fori».',
  'Fa mappe di percorsi e di luoghi di tutto il mondo su OpenStreetMap: a piedi, in bici o in auto, con chilometri, tempi, dislivello, sentieri e vista satellitare. Basta scrivere le tappe o allegare la foto dell’elenco. Un punto sbagliato si trascina. Si salvano immagine, GPX e KML e si apre in Google Maps. Non dà traffico né navigazione passo passo.',
  'Con la graffetta accanto alla casella si allega un file alla volta, fino a 30 MB: immagini, DWG, DXF, SVG, STL e 3MF. Dei disegni legge layer, blocchi, testi, misure ed elementi, li spiega e li modifica: sposta, copia, ruota, elimina, cambia colori, layer e testi, aggiunge parti e quote. L’originale non cambia. Toccando il nome del file allegato lo si vede e lo si converte. Gli elementi molto particolari di AutoCAD possono non essere modificabili.',
  'Da un’immagine ricava linee vettoriali, sagome da estrudere, litofanie e bassorilievi con la profondità stimata dalla foto, da stampare in 3D. Da una sola foto non nasce un oggetto completo a tutto tondo: il retro non si vede. Le misure ricavate da un’immagine vanno verificate. Se una foto sembra privata prima chiede.',
  'Compila e modifica pagine web nel browser dell’utente, Safari o Chrome, con il segnalibro spiegato in Impostazioni, Compilare i siti: legge la pagina aperta, si incolla in chat, si dice cosa cambiare e la proposta si riporta nella pagina. Senza segnalibro si copia campo per campo. Salvare, inviare, password, pagamenti e consensi restano all’utente. Non comanda i siti da sola.',
  CREA_REPO,
  'I file allegati restano sul dispositivo: riaprendo la chat altrove si vede il testo ma non il file.',
  'Sotto alcune risposte compare «App» con un nome: usano regole e schede di un’altra app collegata da chi gestisce il progetto.',
  'Le chat si ritrovano, si rinominano e si eliminano dal menu in alto a sinistra.',
  'Non può: ricevere PDF, Word, Excel, audio o video, mandare notifiche o promemoria, agire quando è chiusa, usare altre app del telefono.',
];
const TEMA = /\bgian ?ai\b|\bquest[ao] (app|chat|sito)\b|\baltr[ae] app\b|\b(microfono|sfera|dettatura|dettare|registrazion[ei]|notific(a|he)|promemoria|schermata home|testflight)\b|\b(mi|ci) (ascolti|senti|registri|ricordi)\b|\b(cosa|che) (sai|puoi) fare\b|\bsegnalibro\b|\b(puoi|riesci a|sei in grado di|sai) .{0,40}\b(mapp[ae]|openstreetmap|percors[oi]|gpx)\b|\b(puoi|riesci a|sei in grado di|sai) (compil|entrar|navig|login)\w*|\bcome funzioni\b|\b(tu|hai|usi|sei|tua|tue|vieni)\b.{0,60}\b(quota|codex|claude|chat ?gpt|gemini|agent[ei]|modell[oi] (di )?(ai|ia|linguistic))\b|\b(quando rispondi|scegli|passi).{0,60}\b(agent[ei]|modell[oi]|ai)\b|\b(libert[aà]|accedere|accesso|disponibilit[aà]|impostazion[ei]).{0,60}\b(web|internet)\b|\b(puoi|riesci a|sei in grado di|sai) (ascoltar|sentir|registrar|ricordar|cercar|vedere|legger|aprir|ricever|mandar|inviar)|\b(puoi|riesci a|sei in grado di|sai) (apri|legg|modific|convert|crea|genera|fa|disegna|scriv|produ|stampa|modella)\w*.{0,60}\b(dwg|dxf|svg|autocad|vettorial\w*|word|pdf|excel|immagin\w*|foto|file|document\w*|3 ?d|stl)\b|\b(allegare|caricare) (un[ao']? ?)?(foto|file|immagin|document|audio)|\b(riesci|puoi|accedi|accedere|accesso)\b.{0,80}\b(social|internet|web|instagram|facebook|tiktok|twitter|youtube|linkedin|reddit)\b/i;

/** Lo decide la struttura dalle parole, così le altre domande non pagano questo testo. */
export const parlaDiSe = (domande: string) => TEMA.test(domande.replace(/’/g, "'"));

/** Senza questo le AI promettono un tasto che non possono mostrare: è successo a Gian il 26/12/2026. */
const MODIFICHE = 'Gian AI legge e modifica le repo di chi la gestisce, nella chat scritta. Si nomina la repo («nella repo orto aggiungi…») oppure la si sceglie dal tasto con le due parentesi angolari accanto alla casella. Un’AI propone le righe da cambiare, l’app le mostra e, dopo il tocco su «Approva e apri la pull request», le scrive su un ramo separato: il ramo principale cambia solo quando l’utente unisce la pull request. Se ti chiede se puoi scrivere sul suo GitHub la risposta è sì, in questo modo. Non dire mai che si può solo leggere o che deve copiare e incollare a mano, anche se un messaggio precedente lo diceva: era sbagliato. ';
/** Alla domanda «hai finito la quota di Gemini?» le AI raccontavano di dirigere Codex e Claude (chat di Gian del 29/12/2026). Si aggiunge solo quando se ne parla. */
const CHI_RISPONDE = /\b(quota|codex|claude|chat ?gpt|gemini|agent[ei]|modell[oi]|impostazion[ei]|libert[aà]|web|internet)\b/i;
const AI_USATE = `Le AI che rispondono sono ${[...new Set(MODELLI.filter((m) => m.fornitore !== 'sambanova').map((m) => m.etichetta))].join(', ')}. Codex, Claude e ChatGPT non sono collegati: non può interrogarli, passargli lavori o simularli. Ogni AI ha un numero di richieste gratuite al giorno: se finisce o è occupata ne risponde un’altra, e sotto la risposta si legge quale. Tu non sai quante ne restano. Non puoi cambiare impostazioni o regole dell’app e non devi prometterlo: i permessi si cambiano in Impostazioni. Cerca già sul web da sola, senza chiedere il permesso.`;
const REPO = MODIFICHE + 'Tu non puoi creare repository né metterli online, e non puoi far comparire il riquadro per farlo: non prometterlo mai e non dire che sta per arrivare. Lo mostra l’app, solo a chi gestisce Gian AI, quando il messaggio è «Crea una repo chiamata nome» oppure «Pubblica la repo nome». Se te lo chiede, di’ di scrivere quella frase, con il nome che ha scelto.';
const REPO_SPENTE = 'Il collegamento con GitHub è spento: da qui non si leggono, non si modificano, non si creano e non si pubblicano repository. Se te lo chiede dillo, senza promettere tasti, riquadri o date.';

/** Solo per chi ce l'ha collegata: agli altri si dice ciò che vedono davvero. */
const FOTO_PIATTA = 'Da una sola foto non nasce un oggetto completo a tutto tondo: il retro non si vede.';
const FOTO_INTERA = 'Da una foto allegata crea anche un oggetto 3D intero da stampare: basta scrivere «Fai il modello 3D di questa foto, alto 10 cm». Compare un riquadro con altezza, dettaglio e il tasto Crea il modello; la foto va al motore del proprietario su Hugging Face solo dopo quel tocco. Il retro è immaginato. Serve qualche minuto, si può uscire e ritrovarlo nella chat, e i modelli possibili ogni giorno sono pochi.';
if (!OGGI.some((r) => r.includes(FOTO_PIATTA))) throw new Error('guida: riga sulle foto cambiata');

export function guidaApp(domande: string, scultura = false, github = githubAcceso()): string {
  const repo = /\b(repo|repository|github)\b/i.test(domande) ? `\n\n${github ? REPO : REPO_SPENTE}` : '';
  if (!parlaDiSe(domande)) return 'Se ti chiede come funziona Gian AI e non lo sai con certezza, dillo: non indovinare.' + repo;
  return `Come funziona Gian AI, l’app in cui rispondi. Usa queste righe solo se la domanda riguarda l’app; ciò che non c’è scritto dillo come non noto, senza indovinare e senza parlare di funzioni future.\n- ${OGGI.filter((r) => github || r !== CREA_REPO).map((r) => (scultura ? r.replace(FOTO_PIATTA, FOTO_INTERA) : r)).join('\n- ')}${CHI_RISPONDE.test(domande) ? `\n- ${AI_USATE}` : ''}${repo}`;
}
