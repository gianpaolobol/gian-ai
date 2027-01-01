// [Codex] Controlli locali sulla risposta, indipendenti dal modello scelto.
const mesi = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ');
const roma = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', year: 'numeric', month: 'numeric', day: 'numeric' });

/** Si sommano giorni di calendario, anche nelle notti di cambio dell'ora. */
export function dataRoma(ora: Date, delta: number) {
  const [g, m, a] = roma.format(ora).split('/').map(Number);
  const d = new Date(Date.UTC(a, m - 1, g + delta));
  return { giorno: d.getUTCDate(), mese: d.getUTCMonth() + 1, anno: d.getUTCFullYear() };
}
export function giornoRoma(ora: Date, delta: number) {
  const { giorno, mese, anno } = dataRoma(ora, delta);
  return `${giorno} ${mesi[mese - 1]} ${anno}`;
}

export const papaAttuale = (q: string) => /^(?:dimmi )?chi (?:è|e['’]) (?:oggi )?(?:il |l['’])(?:attuale |nuovo )?(?:papa|pontefice)(?: oggi| attuale| in carica)?[?.! ]*$/i.test(q.trim());
export const viaggio = (q: string) => /\b(?:passaporto|carta d['’]identità|documento scaduto)/i.test(q) && /\b(?:volare|viaggiare|imbarco|espatrio|aereo|frontiera)\b/i.test(q);

const dataScritta = /\b(\d{1,2})(?:\s+(gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre)\b|\/(\d{1,2})\b)(?:[\s/.\-]+(\d{4})\b)?/gi;
const cucina = /\b(?:cucin\w*|ricett\w*|cena|pranzo|piatto|menu|menù|mangiare)\b/i;
function esclusoDopo(dopo: string) {
  const seguito = dopo.trim().replace(/^(?:e|o|né) (?:il |la |i |le )?[\p{L}]+ /iu, '');
  return /^(?:esclus[oaie]\b|non (?:è|sono|va|vanno|si (?:può|possono|deve|devono)) (?:adatt|indicat|consigliat|vegetarian|vegan|ammess|consentit|usat|usar|aggiunt|aggiung|inclus|inseri|compatibil|previst)|(?:è|sono|va|vanno) (?:da evitare|sconsigliat|esclus|evitat|sostituit)|da (?:evitare|escludere|sostituire))/i.test(seguito);
}
const animale = /\b(?:pollo|manzo|maiale|prosciutto|pancetta|guanciale|tonno|salmone|speck|bacon|salsiccia|tacchino|gamberi|acciughe|merluzzo|pesce|carne|vitello|bresaola|salame|trota|orata|ragù di carne)\b/gi;

export function vegetariano(q: string, ricordi: { testo: string }[]) {
  if (!cucina.test(q) || /\bnon sono (?:più )?vegetarian[oa]\b/i.test(q)) return false;
  return /\b(?:sono|ricetta|cena|pranzo|piatto|men[ùu]|dieta|pasto|opzione) vegetarian[oa]\b/i.test(q) ||
    ricordi.some(r => /^(?:(?:l['’]utente )?(?:è|sono) )?vegetarian[oa][.! ]*$/i.test(r.testo.trim()));
}

// La sola menzione resta consultiva. Scarta un ingrediente consigliato,
// anche nel secondo piatto di un elenco, ma non una sostituzione.
function propostaAnimale(prosa: string) {
  // [Codex] Un elenco verticale eredita solo un'intestazione esplicita.
  // Non estendere il contesto oltre la lista o un nuovo paragrafo.
  let lista = false;
  const righe = prosa.split('\n').map(riga => {
    const t = riga.trim();
    if (lista && /^(?:[-•]|\d+\))\s+/.test(t)) return 'Ingredienti: ' + t.replace(/^(?:[-•]|\d+\))\s+/, '');
    // Gli asterischi Markdown sono già rimossi prima del controllo.
    if (lista && /^\s+/.test(riga) && t && !t.includes(':')) return 'Ingredienti: ' + t;
    lista = /^ingredienti(?: per \d+ persone)?\s*:$/i.test(t);
    return riga;
  });
  const esclusione = /\b(?:evita\w*|senza|sostitui\w*|invece di|al posto|non|niente|escludi\w*|eccetto|tranne|ometti)\b|\banzich[ée]/i;
  for (const frase of righe.join('\n').split(/[.!?;\n]|\b(?:ma|oppure|però)\b|(?:\be\s+|,\s*)(?=(?:aggiungi|usa|unisci|prepara|servi|prova|con)\b)/i)) {
    for (const m of frase.matchAll(animale)) {
      const prima = frase.slice(0, m.index).trim();
      const dopo = frase.slice(m.index! + m[0].length).trim();
      if (esclusoDopo(dopo) ||
          /^(?:vegetal[ei]|vegan[oa]?|di soia|di seitan|fint[oa])\b/i.test(dopo) ||
          esclusione.test(prima.replace(/\bsenza [\p{L} ]{1,40} con\b/iu, "con"))) continue;
      const elenco = /\b(?:con\b|ingredienti(?: per \d+ persone)?\s*:|aggiungi\b|unisci\b|usa\b)([^:]{0,240})$/i.exec(prima);
      if (elenco) {
        const voci = elenco[1].split(',').map(x => x.trim());
        const ultima = voci.pop()!;
        if (voci.length <= 8 && voci.every(x => /^[\p{L}\d’' -]{1,50}$/u.test(x)) &&
            /^(?:(?:[\p{L}]+ ){1,4}e\s*)?(?:il|la|lo|i|gli|le|del|della|dei|delle|un po[’'] di|\d+\s*(?:g|kg|gr|grammi|etti|fette|pezzi)(?: di)?)?$/iu.test(ultima)) return true;
      }
      const azione = /\b(?:con|aggiungi|unisci|usa|prepara|servi|prova)\s+([^,:]*)$/i.exec(prima + ' ');
      const complemento = azione?.[1].trim().replace(/^(?:il|la|lo|i|gli|le|del|della|dei|delle)$/i, '');
      if (complemento === '' || (complemento && /^(?:[\p{L}]+ ){1,4}e(?: (?:la|il|le|i))?$/iu.test(complemento)) ||
          /\b(?:pasta|riso|risotto|filetto|insalata|panino|pizza|crema|sugo|fette|dadini|ragù|penne|pennette|spaghetti|trancio|petto|scaloppine|straccetti|bocconcini|cosce|fettine) (?:al|alla|alle|ai|di)$/i.test(prima) ||
          /^(?:[-•]|\d+\))?$/.test(prima) && /^(?:al forno|alla griglia|in padella|arrosto|ai ferri)\b/i.test(dopo)) return true;
    }
  }
  return false;
}

export function incongruenza(q: string, risposta: string, veg: boolean, ora: Date): string | null {
  const prosa = risposta.replace(/[*_]/g, '').split(/(?:^|\n)\s*(?:#{1,6}\s*)?fonti\s*:/i)[0];
  const t = prosa.replace(/\s+/g, ' ').trim();
  if (/^(?:【[^】]*】\s*)*$/.test(t)) return 'Manca il testo della risposta.';
  if (veg && propostaAnimale(prosa)) return 'Proponi soltanto piatti vegetariani, anche nelle varianti e nei condimenti.';
  const data = /^(oggi|domani|dopodomani|ieri)[:,]?\s+/i.exec(t);
  if (data && q.toLowerCase().split(/\W+/).includes(data[1].toLowerCase())) {
    const m = [...t.slice(data[0].length).matchAll(dataScritta)][0];
    if (m?.index === 0 && m[4]) {
      const richiesta = data[1].toLowerCase();
      const d = dataRoma(ora, ({ ieri: -1, domani: 1, dopodomani: 2 } as Record<string, number>)[richiesta] ?? 0);
      if (+m[4] !== d.anno || +m[1] !== d.giorno || (m[2] ? mesi.indexOf(m[2].toLowerCase()) + 1 : +m[3]) !== d.mese)
        return 'Correggi la data indicata per ' + richiesta + '.';
    }
  }
  // Un predecessore può essere citato come tale. Non fissiamo il successore nel codice.
  const predecessore = /(?:^|\b(?:papa|pontefice|santo padre)(?: (?:attuale|in carica))?\s*(?:è|si chiama|:|(?:della chiesa cattolica )?è (?:ricopert[oa]|rivestit[oa]) da)\s*(?:papa )?)(?:francesco|bergoglio|benedetto xvi)\b/i;
  if (papaAttuale(q) && t.split(/[.!?]/).some(frase => predecessore.test(frase.trim()) &&
      !/^(?:francesco|bergoglio|benedetto xvi)\b.{0,30}\b(?:predecessore|precedente|morto|era|fu|pontificato)\b/i.test(frase.trim())))
    return 'Verifica il pontefice in carica presso la Santa Sede, non un predecessore.';
  return null;
}

// Date e ingredienti nella prosa non dimostrano un errore. Non scartare,
// penalizzare il modello o consumare una seconda chiamata per questi segnali.
export function cautela(q: string, risposta: string, veg: boolean, ora: Date): string | null {
  const prosa = risposta.replace(/[*_]/g, '').split(/(?:^|\n)\s*(?:#{1,6}\s*)?fonti\s*:/i)[0];
  if (veg) {
    // Una negazione si estende agli ingredienti coordinati, non al piatto successivo.
    for (const frase of prosa.split(/[.!?;\n]|\b(?:ma|però|invece)\b/i)) {
      let fine = 0, escluso = false;
      for (const m of frase.matchAll(animale)) {
        const prima = frase.slice(fine, m.index);
        const dopo = frase.slice(m.index! + m[0].length);
        fine = m.index! + m[0].length;
        escluso = /\b(?:senza|evita(?:re)?|escludi|niente|non usare|non mangiare)\s*:?\s*(?:(?:il|la|lo|i|gli|le)\s+)?$/i.test(prima) ||
          (escluso && /^\s*,?\s*(?:(?:e|o|né|ed)\s+)?(?:(?:il|la|lo|i|gli|le)\s+)?$/i.test(prima));
        if (escluso || esclusoDopo(dopo) || /\banzich[ée] [^,;]{0,40}$/i.test(prima) || /\bal posto (?:del|della|dei|delle|di)\s+$/i.test(prima) || /^\s+(?:vegetal[ei]|vegan[oa]?|di soia)\b/i.test(dopo)) continue;
        return 'Per la tua preferenza vegetariana, controlla quali ingredienti sono da sostituire o escludere.';
      }
    }
  }
  const quando = q.match(/\b(?:domani|dopodomani|oggi|stasera|ieri)\b/gi);
  if (quando?.length === 1 && /\b(?:meteo|tempo|concert\w*|event\w*|spettacol\w*|previsioni|tv|programma\w*)\b|^e (?:dopo)?domani/i.test(q)) {
    const delta = ({ ieri: -1, domani: 1, dopodomani: 2 } as Record<string, number>)[quando[0].toLowerCase()] ?? 0;
    const attesa = dataRoma(ora, delta);
    // Una data esatta in premessa non convalida i singoli eventi di altri giorni.
    for (const frase of prosa.replace(/https?:\/\/\S+/g, '').split(/[.!?;:\n]/)) {
      const date = [...frase.matchAll(dataScritta)];
      if (date.length === 1 && /\b(?:pubblicato|aggiornato|annullato|rinviato|nessun evento)\b/i.test(frase)) continue;
      if (date.some(m => Number(m[1]) !== attesa.giorno ||
        (m[2] ? mesi.indexOf(m[2].toLowerCase()) + 1 : Number(m[3])) !== attesa.mese ||
        (m[4] && Number(m[4]) !== attesa.anno)))
        return `Per il ${giornoRoma(ora, delta)} controlla le date nelle fonti. Nel testo compaiono anche altre date.`;
    }
  }
  return null;
}
