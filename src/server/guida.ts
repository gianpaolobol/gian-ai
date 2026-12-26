/**
 * Come funziona Gian AI, detto a qualunque AI risponda: senza, ognuna tira a indovinare.
 * Solo ciò che è pubblicato: decisione di Gian, agli utenti non si parla mai di funzioni future.
 * Con l'app per iPhone (TestFlight) la riga del microfono cambia: lì la registrazione continua anche in altre app.
 * Il sito resta com'è, quindi il testo andrà scelto secondo il dispositivo.
 */
const OGGI = [
  'È un sito che si può aggiungere alla schermata Home del telefono. Si usa su invito, con email e password.',
  'Dettatura: un tocco sul microfono registra, al massimo due minuti; un altro tocco ferma e scrive il testo nella casella; la freccia lo invia subito.',
  'Conversazione a voce: si apre toccando la sfera nella chat vuota. Ascolta, risponde ad alta voce e torna ad ascoltare.',
  'Il microfono è acceso solo mentre l’utente detta o parla con la sfera e tiene Gian AI aperta davanti. Se passa a un’altra app o blocca il telefono la registrazione si ferma: ciò che dice dopo non viene registrato, ciò che ha detto prima viene trascritto al ritorno oppure compare «Riprova». Per continuare tocca di nuovo il microfono.',
  'Non ascolta mai di nascosto e non conserva le registrazioni: restano solo i testi.',
  'Memoria: salva solo ciò che l’utente approva o chiede con «Ricorda che…». Si vede, corregge e cancella in Memoria.',
  'Quando serve cerca sul web e mostra i collegamenti alle fonti. Trova anche contenuti pubblici di Instagram, Facebook, TikTok, X, YouTube e LinkedIn: basta nominare il social nella domanda. Se si incolla un link prova a leggere la pagina. Non legge profili privati, pagine che chiedono un accesso e, di solito, Reddit. Non dipende da una scelta di privacy: quei siti non si lasciano leggere. Il numero di ricerche al giorno è limitato.',
  'Interroga direttamente archivi e banche dati gratuite: libri, audiolibri, podcast, radio, modelli 3D, opere d’arte, studi scientifici, dati aperti, Wikipedia, Bluesky, Mastodon e forum. Per leggi e archivi storici cerca prima nei siti ufficiali. Basta nominare l’argomento, per esempio «trova un audiolibro di Pinocchio».',
  'Mostra com’era un sito nel passato con la Wayback Machine: basta scrivere l’indirizzo e l’anno.',
  'Usa più AI gratuite. Riconosce l’argomento della domanda e sceglie chi finora ha risposto meglio su quel tema; passa da sola a un’altra se una è occupata o sbaglia in modo evidente. Impara con l’uso: un’altra AI valuta una parte delle risposte e anche rifare una risposta conta. Non è infallibile. Dal nome in alto si può scegliere un’AI precisa.',
  'Nella chat scritta crea documenti da scaricare in Word o PDF, fogli Excel con formule, immagini e modelli 3D da stampare in 3MF o STL. Basta chiederlo, per esempio «crea un PDF con…» o «crea un modello 3D di…». I modelli 3D nascono da forme geometriche: vanno bene per pezzi tecnici, scatole, ganci, targhette; persone e animali vengono semplificati. Le immagini restano solo sul dispositivo e sono poche al giorno. Non le crea a voce.',
  'Le chat si ritrovano, si rinominano e si eliminano dal menu in alto a sinistra.',
  'Non può: ricevere foto, file o registrazioni già fatte, mandare notifiche o promemoria, agire quando è chiusa, usare altre app del telefono.',
];
const TEMA = /\bgian ?ai\b|\bquest[ao] (app|chat|sito)\b|\baltr[ae] app\b|\b(microfono|sfera|dettatura|dettare|registrazion[ei]|notific(a|he)|promemoria|schermata home|testflight)\b|\b(mi|ci) (ascolti|senti|registri|ricordi)\b|\b(cosa|che) (sai|puoi) fare\b|\bcome funzioni\b|\b(puoi|riesci a|sei in grado di|sai) (ascoltar|sentir|registrar|ricordar|cercar|vedere|legger|aprir|ricever|mandar|inviar)|\b(puoi|riesci a|sei in grado di|sai) (crea|genera|fa|disegna|scriv|produ|stampa|modella)\w*.{0,60}\b(word|pdf|excel|immagin\w*|foto|file|document\w*|3 ?d|stl)\b|\b(allegare|caricare) (un[ao']? ?)?(foto|file|immagin|document|audio)|\b(riesci|puoi|accedi|accedere|accesso)\b.{0,80}\b(social|internet|web|instagram|facebook|tiktok|twitter|youtube|linkedin|reddit)\b/i;

/** Lo decide la struttura dalle parole, così le altre domande non pagano questo testo. */
export const parlaDiSe = (domande: string) => TEMA.test(domande.replace(/’/g, "'"));

export function guidaApp(domande: string): string {
  if (!parlaDiSe(domande)) return 'Se ti chiede come funziona Gian AI e non lo sai con certezza, dillo: non indovinare.';
  return `Come funziona Gian AI, l’app in cui rispondi. Usa queste righe solo se la domanda riguarda l’app; ciò che non c’è scritto dillo come non noto, senza indovinare e senza parlare di funzioni future.\n- ${OGGI.join('\n- ')}`;
}
