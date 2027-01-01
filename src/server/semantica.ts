// [Codex] Relazioni verificabili localmente prima della consegna. Per un
// eventuale nuovo tentativo usare solo istruzioni fisse, mai dati delle fonti.
import { dataRoma, giornoRoma } from './coerenza';

export function verificaSignificato(q: string, risposta: string, ora: Date) {
  if (letterale(q)) return null;
  const prosa = risposta.split(/(?:^|\n)\s*(?:#{1,6}\s*)?\**fonti\**\s*:/i)[0]
    .replace(/https?:\/\/\S+|[*_]/g, '').replace(/\s+/g, ' ').trim();
  // [Codex] Solo richieste di calcolo isolate e risultati espliciti in cifre.
  const conto = /^(?:quanto (?:fa|è)|calcola|risolvi)\s+(\d{1,6})\s*([+×x*-])\s*(\d{1,6})\s*[?=.]?$/i.exec(q.trim());
  if (conto) {
    const [, a, op, b] = conto;
    const atteso = op === '+' ? Number(a) + Number(b) : op === '-' ? Number(a) - Number(b) : Number(a) * Number(b);
    const risultato = /^(?:(?:il )?risultato (?:è|vale) |(?:fa|è) )?(-?\d{1,13})[.!]?$/i.exec(risposta.trim());
    const uguaglianza = /^(\d{1,6})\s*([+×x*-])\s*(\d{1,6})\s*=\s*(-?\d{1,13})[.!]?$/i.exec(risposta.trim());
    const valore = risultato?.[1] ?? (uguaglianza && uguaglianza[1] === a && uguaglianza[3] === b && uguaglianza[2] === op ? uguaglianza[4] : null);
    if (valore != null && Number(valore) !== atteso) return 'Ricalcola il risultato e verifica i segni prima di rispondere.';
  }
  // [Codex] Art. 873 c.c. italiano, solo regola generale tra costruzioni.
  // Non estendere il minimo alle distanze dai confini o alle singole finestre.
  const costruzioni = /\b(?:costruzioni|fabbricati|edifici)\b/i.test(q) &&
    /\b(?:codice civile|art(?:icolo|\.)?\s*873)\b/i.test(q) &&
    !/\b(?:francese|svizzero|tedesco|spagnolo|austriaco|estero|confini|confine|finestre|vedute)\b/i.test(q);
  // [Codex] Un obbligo generale attribuito al confine è diverso da
  // un esempio geometrico o da una prescrizione urbanistica locale.
  if (costruzioni) {
    const obbligo = /\b(?:rispettando|de(?:ve|vi|vono) rispettare|impone|prescrive|occorre tenere) (?:(?:comunque|sempre) )?(?:una distanza (?:minima )?di )?(?:almeno )?(?:i )?(?:3|tre) (?:metri|m\.?) dal confine\b/gi;
    for (const m of prosa.matchAll(obbligo)) {
      const inizio = prosa.slice(Math.max(0, m.index - 200), m.index)
        .replace(/\bart\.|\bc\.c\./gi, '').split(/[.!?;]/).at(-1)!;
      const prima = inizio.split(/\b(?:ma|però|tuttavia|invece)\b/i).at(-1)!.trim();
      const dopo = prosa.slice(m.index + m[0].length, m.index + m[0].length + 150);
      // Conta chi impone il limite. «Non aderenti» non nega l'obbligo.
      // Un inciso non cambia la fonte. Prevale l'ultima norma citata.
      const soggetto = [...prima.matchAll(/\b(?:comun[ei]|comunal\w*|local[ei]|regolament\w*|piano|urbanistic\w*|codice(?: civile)?|873)\b/gi)].at(-1)?.[0];
      if (/\b(?:non|mai)(?: è tenuto a| necessariamente| sempre)?$|\b(?:esempio|se|qualora)\b[^,]*$|\b(?:falso|errato|sbagliato|non è (?:vero|corretto|esatto))\b[^,]*$/i.test(prima) ||
          (soggetto && !/^(?:codice(?: civile)?|873)$/i.test(soggetto))) continue;
      if (/^[»”"’')\s,:-]*(?:(?:è|sarebbe) (?:falso|errato|sbagliato)|non è (?:vero|corretto)|sbaglia|(?:ad esempio,\s*)?(?:solo )?(?:se|qualora|quando|come)\b[^.!?;]{0,90}\b(?:comunale|comune|locale|regolamento|urbanistico|piano))\b/i.test(dopo)) continue;
      return 'I tre metri dell’art. 873 c.c. riguardano il distacco tra costruzioni non unite o aderenti su fondi finitimi. Non presentarli come obbligo generale dal confine.';
    }
  }
  if (costruzioni && /\b(?:il codice(?: civile)?|l['’]art(?:icolo|\.)?\s*873(?: c\.c\.)?|la norma)\s+non (?:stabilisce|prevede|indica|fissa|impone) (?:alcun[ae] |una |nessuna )?(?:misura|distanz[ae]|minimo|limite)\b(?! (?:massim\w*|dal confine|dai confini|per le finestre))/i.test(prosa) &&
      !/\b(?:non è vero che|è falso che|è sbagliato dire che)\b/i.test(prosa))
    return 'L’art. 873 c.c. prevede almeno tre metri fra costruzioni su fondi finitimi non unite o aderenti. I regolamenti locali possono imporre una distanza maggiore.';
  // [Codex] Gli orari in una guida giornaliera includono anche il mattino.
  // Non confondere un orario isolato di aggiornamento con un palinsesto.
  if (/\b(?:tv|televisione|palinsest[oi])\b/i.test(q) &&
      /\b(?:stasera|questa sera|prima serata|domani sera)\b/i.test(q) &&
      !/\b(?:mattin[ao]|stamattina|pomeriggio|giornata)\b/i.test(q)) {
    const guida = prosa.split(/\bfonti\s*:/i)[0];
    const orari = [...guida.matchAll(/\b([01]?\d|2[0-3]):[0-5]\d\b/gi)];
    const soloMattina = orari.length >= 2 && orari.every(m => +m[1] >= 5 && +m[1] < 12);
    const limite = /\b(?:mostra|riporta|copre|include|contiene) (?:solo|soltanto) (?:il mattino|la mattina|(?:i )?programmi mattutini)\b/i.test(guida) ||
      /\b(?:non (?:ho|sono|risultano|trovo|dispongo|riporta)|mancano|nessun[ao]?)\b[^.!?]{0,60}\b(?:seral[ei]|sera|serata|stasera)\b/i.test(guida);
    if ((orari.length && /\bundefined\b/i.test(guida)) ||
        (soloMattina && !limite && !/\d:[0-5]\d\s*p\.?m\b/i.test(guida)))
      return 'Usa soltanto programmi verificati nella fascia serale richiesta. Se la guida mostra solo il mattino, dichiaralo.';
  }
  // Non confondere un palinsesto per oggi con una data futura.
  if (/\b(?:tv|televisione|palinsest[oi])\b/i.test(q) &&
      (/\b(?:oggi|stasera)\b/i.test(q) || new RegExp('\\b' + giornoRoma(ora, 0) + '\\b', 'i').test(q)) &&
      !/\b(?:domani|dopodomani|prossim[ao])\b/i.test(q) &&
      /\b(?:(?:consulta\w*|controlla\w*|riprova)\b[^!?]{0,160}a ridosso (?:dell['’]evento|della data)|(?:data|giornata) (?:è )?(?:ancora )?(?:futura|lontana)|(?:palinsesti|programmi) (?:ufficiali )?(?:saranno pubblicati (?:solo )?(?:pochi |alcuni )?giorni prima))\b/i.test(prosa))
    return 'La data richiesta è oggi a Roma. Usa le fonti della giornata oppure indica cosa manca, senza presentarla come futura.';
  const frasi = prosa.split(/[.!?;]+/);
  if (/\b(?:ricett\w*|cucin\w*|menu|menù|cena|pranzo|piatt\w*)/i.test(q) &&
      /\b(?:tutt[ei] (?:le ricette|i piatti|le proposte) |le ricette |i piatti )non (?:contengono|prevedono) (?:[^.!?]{0,60}\b)?derivati animali\b/i.test(prosa) &&
      frasi.some(f => !/\b(?:evita\w*|non|senza|sostitui\w*|vegetal[ei]|vegan\w*|di soia|di arachidi|di cacao|di mandorle)\b/i.test(f) &&
        /\b(?:con|aggiungi|usa|unisci) (?:il |le |del )?(?:uova|burro|parmigiano|ricotta|mozzarella)\b|\buova strapazzate\b/i.test(f)))
    return 'Distingui una dieta vegetariana da una vegana. Uova e latticini sono di origine animale.';
  if (/\bcodice civile\b|art\.?\s*873\b/i.test(q) && /\b(?:costruzioni|fabbricati|edifici)\b/i.test(q) &&
      frasi.some(f => !/\b(?:comunal\w*|local[ei]|regolament\w*|non|mai|errat\w*|sbagliat\w*)\b/i.test(f) &&
        /\b(?:la distanza|tale distanza|i (?:tre|3) metri)\b.{0,50}\b(?:si (?:calcola|misura)|deve essere (?:misurata|osservata)|vanno misurati) (?:a partire )?dal confine\b/i.test(f)))
    return 'Distingui la distanza tra fabbricati dalla distanza dal confine prevista da eventuali norme locali.';
  const giorni = q.match(/\b(?:oggi|stasera|domani|dopodomani|ieri)\b/gi);
  const normalizza = (g: string) => g.toLowerCase().replace(/^stasera$/, 'oggi');
  if (!giorni || new Set(giorni.map(normalizza)).size !== 1 || !/\b(?:notizie|eventi|meteo|tempo|concerti|previsioni|tv|programmi|spettacoli)\b|^e (?:dopo)?domani/i.test(q)) return null;
  const quando = normalizza(giorni[0]);
  const delta = ({ ieri: -1, domani: 1, dopodomani: 2 } as Record<string, number>)[quando] ?? 0;
  const { giorno, mese, anno } = dataRoma(ora, delta);
  const settimana = ['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'];
  const atteso = settimana[new Date(Date.UTC(anno, mese - 1, giorno)).getUTCDay()];
  const data = giornoRoma(ora, delta);
  const numero = (n: number) => String(n).padStart(2, '0');
  // [Codex] Solo date complete attribuite al giorno richiesto. Ignora date
  // distinte di pubblicazione, prevendita o di altri eventi.
  const riferimento = delta === 0 ? '(?:oggi|stasera)' : quando;
  const forma = String.raw`(?:\d{1,2}°? (?:gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre) \d{4}|\d{1,2}/\d{1,2}/\d{4}|\d{4}-\d{2}-\d{2})`;
  const giornoScritto = `(?:(${settimana.join('|')}),? )?(${forma})`;
  const legame = new RegExp(String.raw`\b${riferimento}\s*[(,:\-–]*\s*(?:è )?${giornoScritto}\b|\b${giornoScritto}\s*\(${riferimento}\)`, 'gi');
  for (const m of prosa.matchAll(legame)) {
    if (m[2]) {
      // Una rettifica può attribuire la data al giorno successivo.
      const prima = prosa.slice(Math.max(0, m.index - 20), m.index);
      const dopo = prosa.slice(m.index + m[0].length, m.index + m[0].length + 30);
      const altro = /^ (?:è |\()(oggi|stasera|domani|dopodomani|ieri)\b/i.exec(dopo);
      if (/\bnon (?:è |era |sarà )?$/i.test(prima) || (altro && normalizza(altro[1]) !== quando)) continue;
    }
    const nome = (m[1] || m[3])?.toLowerCase();
    const scritta = (m[2] || m[4]).toLowerCase().replace('°', '').replace(/(^|\/)0(?=\d\/|\d )/g, '$1');
    if ((nome && nome !== atteso) || ![data, `${giorno}/${mese}/${anno}`, `${anno}-${numero(mese)}-${numero(giorno)}`].includes(scritta))
      return 'Correggi la data del giorno richiesto usando il calendario italiano.';
  }
  return null;
}

export function avverti(q: string, t: string) {
  if (letterale(q) || !/\b(?:sindrome falloidea|amanita (?:falloide|phalloides)|intossicazione da funghi)\b/i.test(q)) return t;
  const avviso = 'Se sospetti un’ingestione, chiama subito il 112 o un Centro Antiveleni senza aspettare i sintomi.';
  if (/\b(?:aspetta|attendi) (?:i sintomi|prima di chiamare)|\bnon (?:serve |occorre )?chiamare\b/i.test(t) && !/\bnon (?:attendi|aspettare|aspetta)\b/i.test(t)) return soccorso;
  return t.startsWith(avviso) ? t : avviso + '\n\n' + t;
}

// [Codex] Solo il testo delle domande, mai il contenuto del file o le risposte
// generate. Un'indicazione di soccorso non deve attendere la rete dei modelli.
export const letterale = (q: string) => /^\s*(?:per favore[ ,]+)?(?:traduci|trascrivi|ricopia|copia|riporta letteralmente|cita(?!\s+(?:(?:le|delle|anche le)\s+)?fonti\b)|ripeti esattamente)\b/i.test(q);
const rischio = /\b(?:amanit[ae]|falloide\w*|fung(?:o|hi) (?:\w+ ){0,3}(?:velenos\w*|tossic\w*|sconosciut\w*|non identificat\w*|di bosco|raccolt\w*|selvatic\w*|dubbi\w*|sospett\w*))\b/i;
const consumo = /\b(?:ho|hai|ha|abbiamo|avete|hanno)\s+(?:appena |già |forse )?(?:ingerit|mangiat|assaggiat|consumat)[oaie]\b|\bingestione\b/i;
// Riferimenti: https://www.centroantiveleni.org/ e https://www.nhs.uk/conditions/poisoning/
export const soccorso = 'Possibile intossicazione da funghi. Chiama subito il 112 o un Centro Antiveleni, anche se non hai sintomi. Non aspettare e non provocare il vomito.';
const sintomi = /\b(?:vomito|nausea|mal[ei] di pancia|sto male|st[aò] male|avvelenament\w*|intossicazione)\b/i;
const didattica = (q: string) => letterale(q) || /^\s*(?:lezione|per una lezione|esercizio|esempio didattico|citazione)\b/i.test(q);

function haIngerito(testo: string, precedente: boolean) {
  // La negazione vale solo nella propria proposizione. Una virgola può
  // introdurre una precisazione sul fungo, non necessariamente un altro fatto.
  return testo.split(/[.!?;]|\b(?:ma|però|invece)\b/i).some(frase => {
    const t = frase.replace(/[,:\s]+/g, ' ');
    if (!consumo.test(t) || /\bnon (?:li |lo |ne )?(?:ho|ha|abbiamo) (?:ingerit|mangiat|assaggiat)[oaie]\b/i.test(t)) return false;
    return rischio.test(t) || (precedente && /\b(?:li|lo|ne|quest[oi]|quell[oi])\b/i.test(t)) ||
      (/\bfung(?:o|hi)\b/i.test(t) && sintomi.test(testo));
  });
}

export function urgente(domande: string[]) {
  const q = domande.at(-1) ?? '', prima = domande.at(-2) ?? '';
  if (didattica(q)) return false;
  const contesto = !didattica(prima) && rischio.test(prima);
  return haIngerito(q, contesto) || (contesto && haIngerito(prima, false) && sintomi.test(q));
}
