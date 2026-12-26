/**
 * Riconosce l'argomento di una domanda con un piccolo modello nostro (Bayes su parole e pezzi di parola).
 * Gira sul server in meno di un millisecondo, senza chiamare nessuna AI. Si addestra all'avvio con gli esempi qui sotto:
 * per insegnargli qualcosa si aggiungono esempi, mai frasi vere degli utenti.
 */
export const ARGOMENTI = {
  conversazione: 'Conversazione', cultura: 'Cultura e storia', calcolo: 'Calcoli e logica', codice: 'Codice', scrittura: 'Scrittura', traduzione: 'Lingue',
  sintesi: 'Riassunti', leggi: 'Leggi ed edilizia', salute: 'Salute', natura: 'Natura e funghi', tecnica: 'Tecnica e stampa 3D', consigli: 'Consigli', ricerca: 'Risposte dal web',
} as const;
export type Argomento = keyof typeof ARGOMENTI;
/** Qui un errore può fare danni: niente esperimenti, risponde sempre la migliore conosciuta. */
export const DELICATI: ReadonlySet<Argomento> = new Set(['leggi', 'salute', 'natura']);

const ESEMPI: Record<Exclude<Argomento, 'ricerca'>, string> = {
  conversazione: 'ciao|buongiorno|ciao come stai|come va oggi|grazie mille|ok perfetto|chi sei|cosa sai fare|raccontami una barzelletta|mi annoio|buonanotte|sei simpatico|parliamo un po|che ne pensi di me|oggi sono stanco|dimmi qualcosa di bello|va bene grazie|ehi ci sei|sono felice oggi|fammi ridere',
  cultura: 'chi era Leonardo da Vinci|quando è caduto l’impero romano|parlami del rinascimento|chi ha scritto i promessi sposi|qual è la capitale dell’Australia|spiegami la seconda guerra mondiale|cos’è l’illuminismo|che cos’è il barocco|storia di Bologna nel medioevo|chi ha dipinto la Gioconda|perché scoppiò la rivoluzione francese|cosa significa esistenzialismo|chi era Palladio architetto|che stile è il liberty|dimmi della filosofia di Platone|quali sono i pianeti del sistema solare|come funziona un buco nero|cos’è la fotosintesi|spiegami la relatività|chi ha inventato il telefono|differenza tra gotico e romanico',
  calcolo: 'quanto fa 12 per 8|calcola il 22% di 350|quanto fa 15 diviso 4|risolvi questa equazione|qual è l’area di un cerchio di raggio 5|se un treno parte alle 8 a 90 km/h quanto ci mette|quanti metri quadri sono una stanza 4x5|calcola l’iva su 1200 euro|qual è la probabilità di fare sei con due dadi|percentuale di sconto da 80 a 60|converti 5 miglia in chilometri|risolvi il problema di logica|quanti giorni ci sono tra marzo e giugno|media tra 6 7 e 9|quanto fa la radice di 144|ho 3 mele ne mangio 1 quante restano|somma questi numeri|rata di un mutuo di 100000 euro al 3%|quanti litri contiene una vasca 2x1x0,5|dimostra che la somma degli angoli',
  codice: 'scrivi una funzione javascript|perché questo codice python dà errore|come faccio una query sql|correggi questo bug|cos’è una promise in javascript|crea uno script bash|come si centra un div in css|spiegami il ciclo for|errore undefined is not a function|come uso git merge|regex per validare una email|differenza tra let e const|scrivi una classe php|come creo una api rest|componente react con stato|ordina un array di oggetti|come installo un pacchetto npm|errore 500 sul server php|ottimizza questa query sqlite|scrivi un test in typescript|come faccio il deploy',
  scrittura: 'scrivi una mail al cliente|scrivi una lettera di reclamo|riscrivi questo testo in modo più formale|scrivi un racconto breve|scrivi un post per instagram|trova un titolo per l’articolo|scrivi una poesia sul mare|correggi questo testo|migliora questa frase|scrivi un messaggio di auguri|scrivi una descrizione del prodotto|rendi il testo più elegante|scrivi un discorso per il matrimonio|prepara un comunicato stampa|scrivi la didascalia|scrivi un invito alla festa|scrivi un sollecito di pagamento|rendi più corto questo messaggio|scrivi una presentazione di me|inventa uno slogan',
  traduzione: 'traduci in inglese|come si dice grazie in giapponese|traduci questa frase in spagnolo|cosa vuol dire questa parola in tedesco|traduci dal francese|come si scrive in inglese|qual è il plurale di|coniuga il verbo andare|traduci questa mail in inglese|significato di however in italiano|come si pronuncia thought|differenza tra since e for|traduzione di questa canzone|come si dice buongiorno in russo|qual è il congiuntivo di fare|sinonimo di bello|è corretto dire a me mi|analisi grammaticale della frase|translate this into italian|qué significa esta palabra',
  sintesi: 'riassumi questo testo|fammi un riassunto|dammi i punti principali|sintetizza l’articolo in cinque righe|di cosa parla questo documento|fai una sintesi della riunione|estrai le informazioni importanti|riassumi in tre frasi|riassunto del capitolo|quali sono i concetti chiave del testo|fai uno schema di questo testo|crea una tabella da questi dati|elenca i punti salienti|accorcia e riassumi|cosa dice in breve questo testo|trasforma questi appunti in un elenco|metti in ordine questi appunti|sintesi del verbale',
  leggi: 'serve la SCIA per abbattere un muro|cosa prevede il d.lgs 81/2008|quali permessi servono per una veranda|differenza tra cila e scia|come si fa una sanatoria edilizia|cosa dice il testo unico dell’edilizia|detrazione per ristrutturazione|quanto preavviso devo dare per lasciare l’affitto|cosa dice il codice civile sulle distanze|posso recedere dal contratto|come funziona l’accesso agli atti|obblighi del coordinatore della sicurezza|regolamento condominiale vincolante|regime forfettario limiti|come si paga l’imu|successione ereditaria quote|cos’è l’agibilità di un edificio|certificazione energetica obbligatoria quando|multa come fare ricorso|garanzia legale su un prodotto difettoso|norma sulle barriere architettoniche|visura catastale a cosa serve',
  salute: 'ho mal di testa da due giorni|cosa prendere per la febbre|quali sono i sintomi dell’influenza|a cosa serve la vitamina D|posso prendere ibuprofene e paracetamolo insieme|ho mal di schiena cosa faccio|pressione alta cosa mangiare|come dormire meglio|cos’è il colesterolo|quante proteine al giorno|sintomi di allergia|esercizi per la cervicale|cosa fare per una scottatura|tosse secca rimedi|quanto deve dormire un bambino|effetti collaterali di un farmaco|analisi del sangue valori|sono incinta cosa evitare|ansia come calmarsi|dolore al ginocchio quando corro',
  natura: 'come si riconosce un porcino|l’amanita falloide è velenosa|quali funghi crescono in autunno|differenza tra boletus edulis e boletus satanas|come si distingue un gallinaccio dal falso|che fungo ha le lamelle libere e la volva|quando fioriscono le orchidee|quale albero ha le foglie palmate|come riconosco una quercia|che uccello canta di notte|dove vivono i lupi in Italia|sindrome falloidea latenza|cosa sono le micorrize|quali piante crescono all’ombra|che insetto è questo|come si coltiva il basilico|habitat del tartufo bianco|spore bianche o brune|specie di amanita in Italia|ciclo di vita delle farfalle',
  tecnica: 'a che temperatura stampo il PLA|il PETG fa i fili come risolvo|quale riempimento per un pezzo resistente|la stampante 3D non aderisce al piatto|differenza tra stampa a resina e fdm|come scelgo l’ugello|warping dell’abs|come riparo una lavatrice che non scarica|che trapano serve per il cemento|come collego un relè|motore passo passo come funziona|quale colla per il pla|come si calibra l’estrusore|sostituire la guarnizione del rubinetto|raspberry pi non si avvia|quale vernice per esterni|spessore di un massetto|isolamento termico della parete|come montare un interruttore|supporti per sporgenze in stampa|che acciaio per una trave',
  consigli: 'cosa posso cucinare stasera|consigliami un regalo per mia sorella|organizza un viaggio di tre giorni a Lisbona|cosa visitare a Firenze|come arredo un soggiorno piccolo|aiutami a decidere tra due lavori|consigliami un film|idee per il compleanno|come risparmiare soldi|programma per imparare l’inglese|quale telefono mi conviene|ricetta della carbonara|come organizzo la settimana|pro e contro di comprare casa|strategia per trovare clienti|che pianta metto in bagno|come vestirmi per un colloquio|idee per un nome del negozio|come migliorare le vendite|piano di allenamento per principianti|cosa mettere in valigia',
};

/** Parole tipiche: valgono come un esempio ciascuna e coprono ciò che le frasi non dicono. */
const LESSICO: Record<Exclude<Argomento, 'ricerca'>, string> = {
  conversazione: 'ciao salve buongiorno buonasera buonanotte grazie prego scusa perfetto ok va bene stai simpatico ridere barzelletta annoio triste felice stanco solo amico chiacchiera divertente bravo domani presentati chiami senti ascolti',
  cultura: 'storia storico guerra impero re regina imperatore papa secolo medioevo rinascimento barocco gotico romanico arte pittore scultore architetto architettura filosofia filosofo scrittore romanzo letteratura poeta autore inventato inventore scoperta scienza scienziato pianeta universo stella galassia gravità atomo fisica chimica evoluzione capitale nazione geografia fiume montagna religione mito dio musica compositore opera sinfonia cinema regista rivoluzione movimento corrente significato origine nacque morì costruita secondo mondiale',
  calcolo: 'calcola calcolo quanto somma sottrai moltiplica dividi diviso meno più per percentuale sconto iva interesse rata mutuo area perimetro volume raggio cerchio triangolo quadrato metri quadri cubi chilometri miglia converti conversione equazione incognita radice potenza media probabilità statistica logica indovinello numero numeri frazione velocità tempo distanza giorni ore litri peso totale dimostra teorema derivata integrale',
  codice: 'codice programma programmazione funzione variabile array oggetto classe metodo ciclo while python javascript typescript php java sql query database tabella css html react node npm git github commit merge branch bug errore null undefined eccezione compilare script bash terminale api rest json regex algoritmo server deploy framework libreria import cors debug test sviluppatore frontend backend docker',
  scrittura: 'scrivi scrivere scrivimi riscrivi correggi testo mail email lettera messaggio racconto storia poesia articolo titolo slogan post didascalia discorso presentazione invito auguri comunicato descrizione formale elegante gentile tono frase paragrafo bozza copy biografia curriculum sollecito reclamo rispondi cliente brillante incipit personaggio',
  traduzione: 'traduci traduzione traduttore inglese francese spagnolo tedesco portoghese russo cinese giapponese arabo latino italiano lingua dice pronuncia pronunciare vocabolo parola plurale singolare verbo coniuga congiuntivo grammatica sinonimo contrario aggettivo avverbio translate english meaning significa accento corretto dire',
  sintesi: 'riassumi riassunto riassumere sintesi sintetizza sintetico punti chiave salienti principali breve accorcia schema schematizza elenco estrai concetti documento verbale riunione appunti capitolo articolo righe tabella ordina importanti contenuto',
  leggi: 'legge normativa norma decreto dlgs dpr articolo comma codice civile penale contratto affitto locazione inquilino proprietario condominio assemblea amministratore scia cila permesso costruire edilizia sanatoria abuso catasto catastale visura agibilità urbanistica vincolo soprintendenza cantiere sicurezza coordinatore ape detrazione bonus tasse imu irpef fattura forfettario successione eredità testamento notaio avvocato ricorso multa sanzione garanzia recesso privacy gdpr obbligo obbligatorio vietato licenza lavoro licenziamento preavviso contributi pensione distanze',
  salute: 'dolore male mal testa febbre tosse raffreddore influenza sintomo sintomi malattia medico dottore farmaco farmaci medicina pillola antibiotico ibuprofene paracetamolo aspirina dose pressione cuore sangue analisi colesterolo diabete glicemia allergia pelle stomaco intestino schiena ginocchio spalla cervicale muscolo sonno dormire insonnia ansia stress dieta vitamina proteine calorie peso dimagrire gravidanza incinta bambino neonato vaccino ferita scottatura infezione virus tumore terapia cura',
  natura: 'fungo funghi porcino porcini boletus amanita falloide muscaria ovolo gallinaccio finferlo russula lattario tartufo lamelle volva anello gambo cappello spore commestibile velenoso tossico micologo bosco albero quercia faggio castagno pino abete foglia foglie pianta piante fiore fiori fiorire erba seme insetto farfalla ape uccello animale lupo volpe cervo pesce serpente rana habitat specie genere famiglia ecosistema crescono',
  tecnica: 'stampa stampante stampare 3d pla petg abs asa tpu nylon resina filamento ugello estrusore piatto letto adesione warping riempimento infill supporti slicer layer retraction temperatura materiale colla vernice trapano vite bullone tassello motore elettrico relè cavo presa interruttore circuito arduino raspberry sensore lavatrice lavastoviglie caldaia rubinetto lavandino guarnizione tubo perdita riparare ripara montare smontare sostituire muro cemento massetto intonaco cartongesso isolamento trave acciaio legno saldare guasto pezzo rotto',
  consigli: 'consiglia consigliami consigli consiglio suggerisci suggerimento idea idee regalo viaggio viaggiare vacanza visitare vedere itinerario albergo ristorante ricetta cucinare cucino cena pranzo ingredienti film serie libro leggere arredare arredo casa camera soggiorno colori vestire vestito comprare acquistare conviene scegliere decidere organizzare organizza pianificare programma allenamento risparmiare investire lavoro colloquio carriera clienti vendite negozio marketing nome compleanno festa pro contro migliore',
};

const piano = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[’']/g, ' ').replace(/\d+([.,]\d+)?/g, ' #num ').replace(/[+*/=×÷]/g, ' #segno ').replace(/[^\p{L}#%\s]/gu, ' ');
const COMUNI = new Set('il lo la i gli le un uno una di a da in con su per tra fra e o ma che mi ti si ci vi del della dei delle dal al alla nel nella sul sulla ho hai questo questa sono'.split(' '));
/** Radici di parola, coppie e pezzi di quattro lettere: reggono plurali, verbi e piccoli errori della dettatura. */
export function tratti(testo: string): string[] {
  const parole = piano(testo.slice(0, 1_200)).split(/\s+/).filter(Boolean);
  const utili = parole.filter((p) => !COMUNI.has(p));
  const f = utili.map((p) => `p:${p.slice(0, 6)}`);
  for (let i = 0; i < parole.length - 1; i++) f.push(`c:${parole[i].slice(0, 5)}_${parole[i + 1].slice(0, 5)}`);
  for (const p of utili) if (p.length > 5 && p[0] !== '#') for (let i = 0; i + 4 <= p.length; i++) f.push(`q:${p.slice(i, i + 4)}`);
  return f;
}
const PESI: Record<string, number> = { p: 1, c: 0.5, q: 0.15 };

/** `delicato` = c'è almeno un sospetto che riguardi salute, leggi o natura. */
export type Riconosciuto = { argomento: Argomento; sicurezza: number; delicato: boolean };
export type Classificatore = (testo: string) => Riconosciuto;
export function addestra(esempi: [string, Argomento][]): Classificatore {
  const conti = new Map<Argomento, Map<string, number>>(), totali = new Map<Argomento, number>(), vocabolario = new Set<string>();
  for (const [testo, a] of esempi) {
    const m = conti.get(a) ?? new Map<string, number>(); conti.set(a, m);
    for (const f of new Set(tratti(testo))) { m.set(f, (m.get(f) ?? 0) + 1); totali.set(a, (totali.get(a) ?? 0) + 1); vocabolario.add(f); }
  }
  // Il lessico c'è sempre: vale quanto un'apparizione negli esempi.
  for (const [a, parole] of Object.entries(LESSICO) as [Argomento, string][]) for (const f of new Set(parole.split(' ').flatMap((p) => tratti(p)))) {
    const m = conti.get(a) ?? new Map<string, number>(); conti.set(a, m);
    m.set(f, (m.get(f) ?? 0) + 1); totali.set(a, (totali.get(a) ?? 0) + 1); vocabolario.add(f);
  }
  const liscio = 0.1;
  return (testo) => {
    const noti = [...new Set(tratti(testo))].filter((f) => vocabolario.has(f));
    if (!noti.length) return { argomento: testo.trim().length < 25 ? 'conversazione' : 'cultura', sicurezza: 0, delicato: false };
    const punti = [...conti].map(([a, m]) => ({ a, p: noti.reduce((s, f) => s + PESI[f[0]] * Math.log(((m.get(f) ?? 0) + liscio) / (totali.get(a)! + liscio * vocabolario.size)), 0) })).sort((x, y) => y.p - x.p);
    const somma = punti.reduce((s, x) => s + Math.exp(x.p - punti[0].p), 0);
    const rischio = punti.reduce((s, x) => s + (DELICATI.has(x.a) ? Math.exp(x.p - punti[0].p) : 0), 0) / somma;
    return { argomento: punti[0].a, sicurezza: 1 / somma, delicato: rischio > 0.2 };
  };
}
export const esempi = (): [string, Argomento][] => Object.entries(ESEMPI).flatMap(([a, t]) => t.split('|').map((x) => [x, a as Argomento] as [string, Argomento]));
let modello: Classificatore | null = null;

/** Conta soprattutto l'ultima domanda; se è troppo breve o incerta aiuta quella prima. */
export function riconosci(domande: string[]): Riconosciuto {
  modello ??= addestra(esempi());
  const ultima = domande.at(-1) ?? '';
  if (/```/.test(ultima)) return { argomento: 'codice', sicurezza: 1, delicato: false };
  const r = modello(ultima);
  if (r.sicurezza < 0.5 && domande.length > 1) { const con = modello(`${domande.at(-2)!.slice(0, 400)} ${ultima}`); if (con.sicurezza > r.sicurezza) return con; }
  return r;
}
