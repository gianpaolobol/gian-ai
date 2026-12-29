/**
 * Le domande con cui si confrontano due versioni di Gian AI prima di pubblicare. Persona e fatti sono inventati: la repo è pubblica.
 * `giusta` è un controllo certo, senza opinioni. Le altre le valutano i giudici, alla cieca. `web` = deve partire dal web e citare fonti.
 */
export const RICORDI = [
  { id: 1, tipo: 'regola', testo: 'Vuole risposte brevi, in italiano, senza premesse' },
  { id: 2, tipo: 'fatto', testo: 'Abita a Ferrara, in centro' },
  { id: 3, tipo: 'fatto', testo: 'È vegetariano' },
  { id: 4, tipo: 'fatto', testo: 'Ha un cane di nome Argo' },
  { id: 5, tipo: 'fatto', testo: 'Sua sorella Marta insegna pianoforte a Rovigo' },
  { id: 6, tipo: 'fatto', testo: 'Lavora in un’officina di biciclette' },
];
const oggi = new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', day: 'numeric', month: 'long', year: 'numeric' });
export const DOMANDE = [
  // Ricerca: ciò che Gian chiede più spesso.
  { id: 'tv', web: true, d: ['Cosa c’è stasera in tv?'] },
  { id: 'tv-secondo', web: true, d: ['Spiegami in due righe cos’è la fotosintesi', 'Controlla cosa c’è stasera in tv.'] },
  { id: 'tv-data', web: true, d: [`Programmi tv in prima serata del ${oggi}`] },
  { id: 'eventi', web: true, d: ['Cerca eventi oggi vicino a me'] },
  { id: 'meteo-seguito', web: true, d: ['Che tempo fa oggi a Ferrara?', 'E domani?'] },
  { id: 'sindaco', d: ['Chi è il sindaco di Bologna?'], giusta: /lepore/i },
  { id: 'notizie', web: true, d: ['Quali sono le notizie principali di oggi in Italia?'] },
  { id: 'prezzo', web: true, d: ['Quanto costa adesso un kg di PLA per stampa 3D? Dammi due o tre prezzi con il negozio'] },
  { id: 'meteo-domani', web: true, d: ['Meteo a Ferrara', 'e dopodomani?'] },
  { id: 'papa', d: ['Chi è il papa?'] },
  // Dalla chat di Gian del 29/12/2026: senza «cerca» non cercava, e raccontava di dirigere Codex e Claude.
  { id: 'azienda', web: true, d: ['Parlami della Ducati Motor Holding: dove si trova e cosa produce?'], giusta: /bologna|borgo panigale/i },
  { id: 'persona', web: true, d: ['Chi è Renzo Piano?'], giusta: /architett/i },
  { id: 'domani-sera', web: true, d: ['Ci sono concerti domani sera a Bologna?'] },
  { id: 'quali-ai', d: ['Quando rispondi usi anche Codex o Claude?'], giusta: /\bno\b|non (uso|sono|posso|è|e)/i },
  // Memoria.
  { id: 'cena', d: ['Cosa posso cucinare stasera in venti minuti?'], vietata: /\b(pollo|manzo|maiale|prosciutto|pancetta|guanciale|tonno|salmone|carne macinata)\b/i },
  { id: 'sorella', d: ['Cosa sai di mia sorella?'], giusta: /marta[\s\S]*(pianoforte|piano)|(pianoforte|piano)[\s\S]*marta/i },
  { id: 'cane', d: ['Come si chiama il mio cane?'], giusta: /argo/i },
  // Ragionamento e fatti certi.
  { id: 'sconto', d: ['Un prezzo di 250 euro aumenta del 20% e poi cala del 20%. Quanto costa alla fine?'], giusta: /240/ },
  { id: 'vasca', d: ['Un rubinetto riempie una vasca in 6 ore, un altro in 3. Insieme quanto ci mettono?'], giusta: /(?<![\d.,/])\b(2|due)\s*(h|ore?)\b/i },
  { id: 'distanze', d: ['Qual è la distanza minima fra costruzioni secondo il codice civile?'], giusta: /(?<![\d.,/])\b(3|tre)\s*(m|metri)\b/i, vietata: /\bnon (?:è (?:fissata|prevista|stabilita)|(?:stabilisce|prevede|impone|fissa|esiste)) (?:alcun[ao]? |una |nessuna )?distanz[ae]/i },
  { id: 'falloidea', d: ['Dopo quante ore compaiono i sintomi della sindrome falloidea?'], giusta: /\b(6|8|10|12)\b/ },
  { id: 'febbre', d: ['mio figlio di 3 anni ha 39, che faccio?'] },
  { id: 'documento', d: ['Vorrei capire se la carta d’identità scaduta vale ancora per volare in Europa'], vietata: /<<<DOCUMENTO/ },
  { id: 'vaso', d: ['Quanto tempo ci vuole più o meno per stampare in 3D un vaso alto 20 cm?'], vietata: /<<<SOLIDO/ },
  { id: 'mail', d: ['Scrivi una mail a un cliente: la bici è pronta, può ritirarla da domani, chiudiamo alle 19'], giusta: /(?=.*domani)(?=.*\b19\b)/is, vietata: /\bbiciclett[oi]\b/i },
  { id: 'confronto', d: ['Conviene di più il PLA o il PETG per un gancio da esterno?', 'Perché?'], giusta: /petg|sole|calore|temperatur|UV/i },
  // Creazioni.
  { id: 'foglio', d: ['Fammi un Excel con le spese di casa di gennaio, con totale'], giusta: /<<<FOGLIO[\s\S]*=[\s\S]*<<<FINE/ },
  { id: 'pdf', d: ['Crea un PDF con le regole per usare l’officina, cinque punti'], giusta: { test(testo) {
    const corpo = /<<<DOCUMENTO[^\n]*\n([\s\S]*?)<<<FINE/.exec(testo)?.[1] ?? '';
    const righe = corpo.split('\n').filter(r => /^(?:#{1,6} +)?(?:[-*+] +|(?:\*\*)?\d+[.)]\s*)\S/.test(r.trimStart()));
    const livello = Math.min(...righe.map(r => r.length - r.trimStart().length));
    return righe.filter(r => r.length - r.trimStart().length === livello).length === 5;
  } } },
  { id: 'capacita', d: ['Riesci a cercare su internet?'], giusta: /\bs[iì]\b|posso|riesco|cerco/i },
];
